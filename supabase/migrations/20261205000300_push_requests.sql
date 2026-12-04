-- Push notifications, the requests (spec §12.1, N8 and N9): from the split
-- screen, a member asks the other one for their missing income or their
-- unpaid share. Once a day at most; never toward a planned member.

create table public.push_requests (
  id bigint generated always as identity primary key,
  month_id uuid not null references public.months (id) on delete cascade,
  kind text not null check (kind in ('income', 'share')),
  from_user uuid not null references auth.users (id) on delete cascade,
  to_user uuid not null references auth.users (id) on delete cascade,
  -- The day in Paris: one request of a kind per day.
  day date not null,
  requested_at timestamptz not null default now(),
  unique (month_id, kind, to_user, day)
);

alter table public.push_requests enable row level security;

create policy "members read requests" on public.push_requests
  for select to authenticated using (private.can_read_month(month_id));

revoke all on public.push_requests from anon;
revoke insert, update, delete on public.push_requests from authenticated;

/**
 * Whether a member may be asked, today, for their income ('income') or their
 * share ('share') of a month. Income: in prorata mode, while it is missing,
 * until the day before the last 3 days of the month before (the daily N5
 * reminders take over). Share: once the split is complete, while it is not
 * paid, until the 1st (the R6 reminders take over).
 */
create function private.can_request(p_month_id uuid, p_user uuid, p_kind text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month public.months;
  v_share record;
begin
  select * into v_month from public.months where id = p_month_id;
  if v_month.id is null or v_month.source <> 'app'
    or not exists (select 1 from public.household_members
                   where household_id = v_month.household_id and user_id = p_user) then
    return false;
  end if;
  if p_kind = 'income' then
    return v_month.split_mode = 'prorata'
      and private.today() < v_month.month - 3
      and not exists (select 1 from public.month_members
                      where month_id = p_month_id and user_id = p_user and income is not null);
  elsif p_kind = 'share' then
    select * into v_share from private.month_shares(p_month_id) where user_id = p_user;
    return private.today() < v_month.month
      and v_share.share is not null
      and v_share.paid < v_share.share;
  end if;
  return false;
end;
$$;

/** Asks the other member; returns when. */
create function public.request_reminder(p_month_id uuid, p_user uuid, p_kind text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month public.months;
  v_share record;
  v_at timestamptz;
begin
  select * into v_month from public.months where id = p_month_id;
  if v_month.id is null or v_month.household_id is distinct from private.my_household() then
    raise exception 'Not a member of this household' using errcode = '42501';
  end if;
  if p_user = auth.uid() or not private.can_request(p_month_id, p_user, p_kind) then
    raise exception 'This member cannot be asked' using errcode = 'P0001', hint = 'cannot_request';
  end if;

  insert into public.push_requests (month_id, kind, from_user, to_user, day)
  values (p_month_id, p_kind, auth.uid(), p_user, private.today())
  on conflict do nothing
  returning requested_at into v_at;
  if v_at is null then
    raise exception 'Already asked today' using errcode = 'P0001', hint = 'already_requested';
  end if;

  if p_kind = 'income' then
    insert into private.notifications (user_id, type, month, data)
    values (p_user, 'N8', v_month.month,
            jsonb_build_object('name', private.member_name(auth.uid()), 'monthId', p_month_id));
  else
    select * into v_share from private.month_shares(p_month_id) where user_id = p_user;
    insert into private.notifications (user_id, type, month, data)
    values (p_user, 'N9', v_month.month, jsonb_build_object(
      'name', private.member_name(auth.uid()),
      'monthId', p_month_id,
      'rest', v_share.share - v_share.paid
    ));
  end if;
  return v_at;
end;
$$;

revoke all on function private.can_request(uuid, uuid, text) from public, authenticated;
revoke all on function public.request_reminder(uuid, uuid, text) from public, anon;
grant execute on function public.request_reminder(uuid, uuid, text) to authenticated;
