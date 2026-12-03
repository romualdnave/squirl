-- Operations that take several steps or need more rights than the caller has.
-- Every function checks who is calling and works on the caller's household.

-------------------------------------------------------------------------------
-- Household
-------------------------------------------------------------------------------

-- Creates a household with its creator as first member, and the given
-- sections (their names come from the client, in the user's language).
create function public.create_household(
  p_name text,
  p_display_name text,
  p_sections text[] default '{}',
  p_treasury_opening numeric default 0
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_household uuid;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if exists (select 1 from public.household_members where user_id = v_user) then
    raise exception 'Already a member of a household' using errcode = 'P0001', hint = 'already_member';
  end if;

  insert into public.households (name, created_by, treasury_opening)
  values (trim(p_name), v_user, coalesce(p_treasury_opening, 0))
  returning id into v_household;

  insert into public.household_members (household_id, user_id, display_name)
  values (v_household, v_user, trim(p_display_name));

  insert into public.sections (household_id, name, position)
  select v_household, trim(s.name), s.position::integer - 1
  from unnest(coalesce(p_sections, '{}')) with ordinality as s(name, position)
  where trim(s.name) <> '';

  return v_household;
end;
$$;

-- Leaves the household. The last member to leave deletes it with all its data;
-- if the creator leaves first, the other member becomes the creator.
create function public.leave_household()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_household uuid;
begin
  delete from public.household_members where user_id = v_user
  returning household_id into v_household;
  if v_household is null then
    return;
  end if;

  if not exists (select 1 from public.household_members where household_id = v_household) then
    delete from public.households where id = v_household;
  else
    update public.households
    set created_by = (
      select user_id from public.household_members
      where household_id = v_household order by joined_at limit 1
    )
    where id = v_household and (created_by is null or created_by = v_user);
  end if;
end;
$$;

-------------------------------------------------------------------------------
-- Invitations
-------------------------------------------------------------------------------

-- A readable single-use code such as "acorn-maple-417", valid 48 hours.
-- Creating one revokes the household's previous unused codes.
create function public.create_invite()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_household uuid := private.my_household();
  v_words text[] := array[
    'acorn', 'alder', 'aspen', 'beech', 'birch', 'bramble', 'cedar', 'chestnut',
    'clover', 'cone', 'elder', 'elm', 'fern', 'fig', 'hazel', 'heather', 'holly',
    'ivy', 'juniper', 'larch', 'laurel', 'linden', 'maple', 'meadow', 'moss',
    'oak', 'olive', 'pine', 'poplar', 'reed', 'rowan', 'sage', 'spruce', 'thyme',
    'walnut', 'willow'
  ];
  v_code text;
begin
  if v_household is null then
    raise exception 'Not a member of a household' using errcode = '42501';
  end if;
  if (select count(*) from public.household_members where household_id = v_household) >= 2 then
    raise exception 'The household is full' using errcode = 'P0001', hint = 'household_full';
  end if;

  delete from public.invites where household_id = v_household and used_at is null;

  loop
    v_code := v_words[1 + floor(random() * array_length(v_words, 1))::int]
      || '-' || v_words[1 + floor(random() * array_length(v_words, 1))::int]
      || '-' || (100 + floor(random() * 900))::int;
    exit when not exists (select 1 from public.invites where code = v_code);
  end loop;

  insert into public.invites (code, household_id, created_by, expires_at)
  values (v_code, v_household, v_user, now() + interval '48 hours');
  return v_code;
end;
$$;

-- What an invitation leads to, readable without an account: only the
-- household's name and the first name of the person who invited.
create function public.invite_preview(p_code text)
returns table (household_name text, inviter_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select h.name, coalesce(m.display_name, '')
  from public.invites i
  join public.households h on h.id = i.household_id
  left join public.household_members m
    on m.household_id = i.household_id and m.user_id = i.created_by
  where i.code = lower(trim(p_code))
    and i.used_at is null
    and i.expires_at > now()
$$;

-- Joins the household of a valid invitation. The code is used up only here.
create function public.join_household(p_code text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_invite public.invites;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  select * into v_invite from public.invites where code = lower(trim(p_code)) for update;

  if v_invite.code is null or v_invite.used_at is not null or v_invite.expires_at <= now() then
    raise exception 'Invalid or expired invitation' using errcode = 'P0001', hint = 'invalid_invite';
  end if;
  if exists (select 1 from public.household_members where user_id = v_user) then
    raise exception 'Already a member of a household' using errcode = 'P0001', hint = 'already_member';
  end if;
  if (select count(*) from public.household_members where household_id = v_invite.household_id) >= 2 then
    raise exception 'The household is full' using errcode = 'P0001', hint = 'household_full';
  end if;

  insert into public.household_members (household_id, user_id, display_name)
  values (v_invite.household_id, v_user, trim(p_display_name));

  update public.invites set used_at = now(), used_by = v_user where code = v_invite.code;
  return v_invite.household_id;
end;
$$;

-------------------------------------------------------------------------------
-- Months
-------------------------------------------------------------------------------

-- Prepares a month from the latest earlier one: recurring lines with their
-- sub-lines and budgets, the split mode and the manual shares. Payments,
-- receipts, incomes and comments are not copied.
create function public.prepare_month(p_month date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid := private.my_household();
  v_month date := date_trunc('month', p_month)::date;
  v_previous public.months;
  v_id uuid;
begin
  if v_household is null then
    raise exception 'Not a member of a household' using errcode = '42501';
  end if;
  if exists (select 1 from public.months where household_id = v_household and month = v_month) then
    raise exception 'This month already exists' using errcode = 'P0001', hint = 'month_exists';
  end if;

  select * into v_previous from public.months
  where household_id = v_household and month < v_month
  order by month desc limit 1;

  insert into public.months (household_id, month, split_mode)
  values (v_household, v_month, coalesce(v_previous.split_mode, 'prorata'))
  returning id into v_id;

  if v_previous.id is null then
    return v_id;
  end if;

  insert into public.month_members (month_id, user_id, manual_share)
  select v_id, mm.user_id, mm.manual_share
  from public.month_members mm
  join public.household_members hm on hm.household_id = v_household and hm.user_id = mm.user_id
  where mm.month_id = v_previous.id and mm.manual_share is not null;

  -- Copy recurring top-level lines, then their sub-lines, mapping old ids to new.
  create temporary table line_map (old_id uuid primary key, new_id uuid not null) on commit drop;

  insert into line_map (old_id, new_id)
  select l.id, gen_random_uuid()
  from public.lines l
  where l.month_id = v_previous.id and l.parent_id is null and l.recurring;

  insert into line_map (old_id, new_id)
  select c.id, gen_random_uuid()
  from public.lines c
  join line_map p on p.old_id = c.parent_id;

  insert into public.lines (id, month_id, parent_id, section_id, label, kind, budget, position, recurring)
  select map.new_id, v_id, parent_map.new_id, l.section_id, l.label, l.kind, l.budget, l.position, l.recurring
  from public.lines l
  join line_map map on map.old_id = l.id
  left join line_map parent_map on parent_map.old_id = l.parent_id
  order by l.parent_id nulls first;

  drop table line_map;
  return v_id;
end;
$$;

-- Unlocks a locked month until midnight (Europe/Paris). Creator only.
create function public.unlock_month(p_month_id uuid, p_reason text default null)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_month public.months;
  v_until timestamptz := ((private.today() + 1)::timestamp at time zone 'Europe/Paris');
begin
  select m.* into v_month
  from public.months m
  join public.households h on h.id = m.household_id
  where m.id = p_month_id and m.household_id = private.my_household();

  if v_month.id is null then
    raise exception 'Unknown month' using errcode = 'P0002';
  end if;
  if (select created_by from public.households where id = v_month.household_id) is distinct from v_user then
    raise exception 'Only the creator of the household can unlock a month' using errcode = '42501';
  end if;
  if not private.month_closed(v_month.household_id, v_month.month) then
    raise exception 'This month is not locked' using errcode = 'P0001', hint = 'not_locked';
  end if;

  update public.months set unlocked_until = v_until where id = p_month_id;
  if v_month.unlocked_until is null or v_month.unlocked_until <= now() then
    insert into public.month_unlocks (month_id, unlocked_by, reason)
    values (p_month_id, v_user, nullif(trim(p_reason), ''));
  end if;
  return v_until;
end;
$$;

-- Locks again a month unlocked with unlock_month. Creator only.
create function public.relock_month(p_month_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_household uuid;
begin
  select household_id into v_household from public.months
  where id = p_month_id and household_id = private.my_household();
  if v_household is null then
    raise exception 'Unknown month' using errcode = 'P0002';
  end if;
  if (select created_by from public.households where id = v_household) is distinct from v_user then
    raise exception 'Only the creator of the household can lock a month' using errcode = '42501';
  end if;

  update public.months set unlocked_until = null where id = p_month_id;
  update public.month_unlocks set relocked_at = now()
  where month_id = p_month_id and relocked_at is null;
end;
$$;

-------------------------------------------------------------------------------
-- Who may call what
-------------------------------------------------------------------------------

revoke all on function
  public.create_household(text, text, text[], numeric),
  public.leave_household(),
  public.create_invite(),
  public.invite_preview(text),
  public.join_household(text, text),
  public.prepare_month(date),
  public.unlock_month(uuid, text),
  public.relock_month(uuid)
from public, anon;

grant execute on function
  public.create_household(text, text, text[], numeric),
  public.leave_household(),
  public.create_invite(),
  public.invite_preview(text),
  public.join_household(text, text),
  public.prepare_month(date),
  public.unlock_month(uuid, text),
  public.relock_month(uuid)
to authenticated;

grant execute on function public.invite_preview(text) to anon;
