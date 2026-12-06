-- Declining an invitation (issue #72): the invited person can say no, from
-- the invitation link, signed out or signed in. The code then stops working
-- for everyone and the household's members hear of it (N11). Cancelling an
-- invitation needs nothing new: members delete their unused codes (policy
-- "members revoke their invites").

alter table public.invites add column declined_at timestamptz;

-- A declined code shows nothing.
create or replace function public.invite_preview(p_code text)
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
    and i.declined_at is null
    and i.expires_at > now()
$$;

-- A declined code cannot be used.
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

  if v_invite.code is null or v_invite.used_at is not null or v_invite.declined_at is not null
     or v_invite.expires_at <= now() then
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
    update public.share_payments set user_id = v_user
    where user_id = v_planned
      and month_id in (select id from public.months where household_id = v_invite.household_id);
  end if;

  update public.invites set used_at = now(), used_by = v_user where code = v_invite.code;
  return v_invite.household_id;
end;
$$;

-- N11 shares the "member joins" setting.
create or replace function private.notification_topic(p_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_type in ('N1', 'N11') then 'member_joined'
    when p_type = 'N2' then 'month_closed'
    when p_type = 'N3' then 'operation'
    when p_type = 'N4' then 'month_prepared'
    when p_type in ('N5', 'N8') then 'income'
    when p_type in ('N6', 'N6+', 'R6', 'N9', 'N10') then 'share'
    when p_type = 'N7' then 'share_paid'
  end
$$;

-- Declines a valid invitation: true when it did. Anyone holding the code may,
-- signed in or not; a code is declined once, so N11 leaves once per code.
create function public.decline_invite(p_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid;
begin
  update public.invites
  set declined_at = now()
  where code = lower(trim(p_code))
    and used_at is null
    and declined_at is null
    and expires_at > now()
  returning household_id into v_household;

  if v_household is null then
    return false;
  end if;

  perform private.notify_members(
    v_household, null, 'N11', null,
    jsonb_build_object('household', (select name from public.households where id = v_household))
  );
  return true;
end;
$$;

revoke all on function public.decline_invite(text) from public;
grant execute on function public.decline_invite(text) to anon, authenticated;
