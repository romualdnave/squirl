-- The planned member: a household of one declares the second member by first
-- name before inviting them, and enters their incomes in the meantime. The
-- planned member has a placeholder id, used as user_id in month_members (which
-- has no foreign key). Whoever joins the household takes the place: the rows
-- keyed by the placeholder move to their account, locked months included,
-- since these incomes were entered for them.

create table public.planned_members (
  -- At most one per household.
  household_id uuid primary key references public.households (id) on delete cascade,
  id uuid not null unique default gen_random_uuid(),
  display_name text not null check (char_length(trim(display_name)) between 1 and 40),
  created_at timestamptz not null default now()
);

alter table public.planned_members enable row level security;

-- Read by the members; written only through the functions below.
create policy "members read the planned member" on public.planned_members
  for select to authenticated using (household_id = private.my_household());

revoke all on public.planned_members from anon;
revoke insert, update, delete on public.planned_members from authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.planned_members;
  end if;
end
$$;

-------------------------------------------------------------------------------
-- Declare, rename, remove
-------------------------------------------------------------------------------

-- Declares the planned member, or renames them. Only while the household has
-- a single member.
create function public.plan_member(p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid := private.my_household();
  v_id uuid;
begin
  if v_household is null then
    raise exception 'Not a member of a household' using errcode = '42501';
  end if;
  if (select count(*) from public.household_members where household_id = v_household) >= 2 then
    raise exception 'The household is full' using errcode = 'P0001', hint = 'household_full';
  end if;

  insert into public.planned_members (household_id, display_name)
  values (v_household, trim(p_display_name))
  on conflict (household_id) do update set display_name = excluded.display_name
  returning id into v_id;
  return v_id;
end;
$$;

-- Removes the planned member. The incomes entered for them stay, unread, like
-- those of a member who left.
create function public.unplan_member()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.planned_members where household_id = private.my_household();
$$;

-------------------------------------------------------------------------------
-- Household creation: the planned member's first name, optional
-------------------------------------------------------------------------------

drop function public.create_household(text, text, text[], numeric);

create function public.create_household(
  p_name text,
  p_display_name text,
  p_categories text[] default '{}',
  p_treasury_opening numeric default 0,
  p_planned_name text default null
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

  insert into public.categories (household_id, name, position)
  select v_household, trim(c.name), c.position::integer - 1
  from unnest(coalesce(p_categories, '{}')) with ordinality as c(name, position)
  where trim(c.name) <> '';

  if nullif(trim(p_planned_name), '') is not null then
    insert into public.planned_members (household_id, display_name)
    values (v_household, trim(p_planned_name));
  end if;

  return v_household;
end;
$$;

-------------------------------------------------------------------------------
-- Invitations: what is ready for the newcomer, and taking the place
-------------------------------------------------------------------------------

-- What an invitation leads to, readable without an account: the household's
-- name, the inviter's first name and, when a place is planned, its first name
-- and the months ready for it (no amount).
drop function public.invite_preview(text);

create function public.invite_preview(p_code text)
returns table (
  household_name text,
  inviter_name text,
  planned_name text,
  months integer,
  first_month date,
  last_month date,
  income_first date,
  income_last date
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    h.name,
    coalesce(m.display_name, ''),
    p.display_name,
    (select count(*)::integer from public.months mo where mo.household_id = h.id),
    (select min(mo.month) from public.months mo where mo.household_id = h.id),
    (select max(mo.month) from public.months mo where mo.household_id = h.id),
    (select min(mo.month) from public.months mo
      join public.month_members mm on mm.month_id = mo.id
      where mo.household_id = h.id and mm.user_id = p.id and mm.income is not null),
    (select max(mo.month) from public.months mo
      join public.month_members mm on mm.month_id = mo.id
      where mo.household_id = h.id and mm.user_id = p.id and mm.income is not null)
  from public.invites i
  join public.households h on h.id = i.household_id
  left join public.household_members m
    on m.household_id = i.household_id and m.user_id = i.created_by
  left join public.planned_members p on p.household_id = i.household_id
  where i.code = lower(trim(p_code))
    and i.used_at is null
    and i.expires_at > now()
$$;

-- Joins the household of a valid invitation, taking the planned member's
-- place if there is one. The code is used up only here.
create or replace function public.join_household(p_code text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_invite public.invites;
  v_planned uuid;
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

  delete from public.planned_members where household_id = v_invite.household_id
  returning id into v_planned;
  if v_planned is not null then
    update public.month_members set user_id = v_user
    where user_id = v_planned
      and month_id in (select id from public.months where household_id = v_invite.household_id);
  end if;

  update public.invites set used_at = now(), used_by = v_user where code = v_invite.code;
  return v_invite.household_id;
end;
$$;

-------------------------------------------------------------------------------
-- Month preparation: the planned member's manual share is carried too
-------------------------------------------------------------------------------

create or replace function public.prepare_month(p_month date)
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
  where mm.month_id = v_previous.id
    and mm.manual_share is not null
    and (
      exists (select 1 from public.household_members hm
        where hm.household_id = v_household and hm.user_id = mm.user_id)
      or exists (select 1 from public.planned_members pm
        where pm.household_id = v_household and pm.id = mm.user_id)
    );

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

  insert into public.lines (id, month_id, parent_id, category_id, label, kind, budget, position, recurring)
  select map.new_id, v_id, parent_map.new_id, l.category_id, l.label, l.kind, l.budget, l.position, l.recurring
  from public.lines l
  join line_map map on map.old_id = l.id
  left join line_map parent_map on parent_map.old_id = l.parent_id
  order by l.parent_id nulls first;

  drop table line_map;
  return v_id;
end;
$$;

-------------------------------------------------------------------------------
-- Who may call what
-------------------------------------------------------------------------------

revoke all on function
  public.plan_member(text),
  public.unplan_member(),
  public.create_household(text, text, text[], numeric, text),
  public.invite_preview(text)
from public, anon;

grant execute on function
  public.plan_member(text),
  public.unplan_member(),
  public.create_household(text, text, text[], numeric, text),
  public.invite_preview(text)
to authenticated;

grant execute on function public.invite_preview(text) to anon;
