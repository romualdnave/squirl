-- Stricter limits on what the database accepts, and notifications of one
-- household that never depend on another's.

-------------------------------------------------------------------------------
-- Amounts and dates: real ones, within what a household budget can hold.
-- numeric also accepts NaN, which passes ">= 0"; between leaves it out.
-------------------------------------------------------------------------------

alter table public.households
  add constraint households_treasury_opening_range check (treasury_opening between -1000000 and 1000000),
  add constraint households_treasury_opening_month_range
    check (treasury_opening_month between '2000-01-01' and '2199-12-31');
alter table public.months
  add constraint months_month_range check (month between '2000-01-01' and '2199-12-31'),
  add constraint months_catchup_amount_range check (catchup_amount between 0 and 1000000);
alter table public.month_members
  add constraint month_members_income_range check (income between 0 and 1000000);
alter table public.lines
  add constraint lines_budget_range check (budget between 0 and 1000000);
alter table public.payments
  add constraint payments_amount_range check (amount between -1000000 and 1000000),
  add constraint payments_paid_on_range check (paid_on between '2000-01-01' and '2199-12-31');
alter table public.receipts
  add constraint receipts_amount_range check (amount between 0 and 1000000),
  add constraint receipts_received_on_range check (received_on between '2000-01-01' and '2199-12-31');
alter table public.treasury_moves
  add constraint treasury_moves_amount_range check (amount between 0 and 1000000),
  add constraint treasury_moves_occurred_on_range check (occurred_on between '2000-01-01' and '2199-12-31');
alter table public.share_payments
  add constraint share_payments_amount_range check (amount between -1000000 and 1000000),
  add constraint share_payments_paid_on_range check (paid_on between '2000-01-01' and '2199-12-31');

-------------------------------------------------------------------------------
-- Scheduled tasks: a month that fails is skipped, with a warning in the logs.
-- Otherwise the same functions as before.
-------------------------------------------------------------------------------

create or replace function private.process_share_checks(p_now timestamptz default now())
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_check private.share_checks;
  v_month public.months;
  v_share record;
  v_notice private.share_notices;
  v_settled boolean;
begin
  for v_check in select * from private.share_checks for update skip locked loop
    begin
      select * into v_month from public.months where id = v_check.month_id;
      if v_month.id is null
         or private.month_locked(v_month.household_id, v_month.month)
         or v_month.source = 'import' then
        delete from private.share_checks where month_id = v_check.month_id;
        continue;
      end if;
      v_settled := v_check.changed_at + interval '15 minutes' <= p_now;

      for v_share in select * from private.month_shares(v_check.month_id) where not planned loop
        select * into v_notice from private.share_notices
        where month_id = v_check.month_id and user_id = v_share.user_id;

        if v_notice.month_id is null then
          -- N6: the split just became complete.
          if v_share.user_id = any (v_check.authors) then
            insert into private.share_notices values (v_check.month_id, v_share.user_id, v_share.share, false);
          else
            insert into private.notifications (user_id, type, month, data)
            values (v_share.user_id, 'N6', v_month.month, jsonb_build_object(
              'share', v_share.share,
              'coefficient', v_share.coefficient,
              'budget', private.month_budget(v_check.month_id)
            ));
            insert into private.share_notices values (v_check.month_id, v_share.user_id, v_share.share, true);
          end if;
        elsif v_settled and v_notice.share <> v_share.share then
          -- N6+: the share changed since the member was told.
          if not (v_share.user_id = any (v_check.authors)) then
            insert into private.notifications (user_id, type, month, data)
            values (v_share.user_id, 'N6+', v_month.month, jsonb_build_object(
              'before', v_notice.share,
              'share', v_share.share,
              'paid', v_share.paid
            ));
          end if;
          update private.share_notices set share = v_share.share
          where month_id = v_check.month_id and user_id = v_share.user_id;
        end if;
      end loop;

      if v_settled then
        delete from private.share_checks where month_id = v_check.month_id;
      end if;
    exception when others then
      raise warning 'share check of month % failed: %', v_check.month_id, sqlerrm;
      delete from private.share_checks where month_id = v_check.month_id;
    end;
  end loop;
end;
$$;

create or replace function private.daily_notifications(p_today date default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := coalesce(p_today, private.today());
  v_day integer := extract(day from v_today);
  v_current date := date_trunc('month', v_today)::date;
  v_month public.months;
  v_share record;
  v_notice private.share_notices;
  v_member record;
  v_delta numeric;
  v_balance numeric;
  v_prepared date;
  v_last3 date;
begin
  if p_today is null and extract(hour from now() at time zone 'Europe/Paris') <> 8 then
    return;
  end if;
  insert into private.sent_once (key) values ('daily:' || v_today) on conflict do nothing;
  if not found then
    return;
  end if;

  -- N2: the month that closed on the 5th at midnight, once.
  if v_day = 6 then
    for v_month in
      select * from public.months where month = (v_current - interval '1 month')::date
    loop
      begin
        insert into private.sent_once (key) values ('N2:' || v_month.id) on conflict do nothing;
        if found then
          select delta into v_delta from public.month_summaries where id = v_month.id;
          select balance into v_balance from public.household_treasury where household_id = v_month.household_id;
          perform private.notify_members(
            v_month.household_id, null, 'N2', v_month.month,
            jsonb_build_object(
              'delta', round(v_delta * 100)::bigint,
              'treasury', round(v_balance * 100)::bigint
            )
          );
        end if;
      exception when others then
        raise warning 'daily notifications of month % failed: %', v_month.id, sqlerrm;
      end;
    end loop;
  end if;

  -- N6 and R6: shares of the current month, from the 1st to the 5th.
  if v_day <= 5 then
    for v_month in
      select * from public.months where month = v_current and source = 'app'
    loop
      begin
        for v_share in
          select * from private.month_shares(v_month.id) where not planned and paid < share
        loop
          select * into v_notice from private.share_notices
          where month_id = v_month.id and user_id = v_share.user_id;
          if v_notice.month_id is null or not v_notice.told then
            insert into private.notifications (user_id, type, month, data)
            values (v_share.user_id, 'N6', v_month.month, jsonb_build_object(
              'share', v_share.share,
              'coefficient', v_share.coefficient,
              'budget', private.month_budget(v_month.id)
            ));
            insert into private.share_notices values (v_month.id, v_share.user_id, v_share.share, true)
            on conflict (month_id, user_id) do update set share = excluded.share, told = true;
          else
            insert into private.notifications (user_id, type, month, data)
            values (v_share.user_id, 'R6', v_month.month, jsonb_build_object(
              'rest', v_share.share - v_share.paid,
              'last', v_day = 5
            ));
          end if;
        end loop;
      exception when others then
        raise warning 'daily notifications of month % failed: %', v_month.id, sqlerrm;
      end;
    end loop;
  end if;

  -- N5: incomes still missing for a prepared month in prorata mode, not yet
  -- closed: 3 days after preparation if before the last 3 days of the month
  -- before, then every day of those 3 days and until the 5th.
  for v_month in
    select m.* from public.months m
    where m.split_mode = 'prorata'
      and m.source = 'app'
      and not private.month_closed(m.household_id, m.month)
  loop
    begin
      v_prepared := (v_month.created_at at time zone 'Europe/Paris')::date;
      v_last3 := v_month.month - 3;
      if v_today > v_prepared and (
        (v_today = v_prepared + 3 and v_today < v_last3)
        or (v_today >= v_last3 and v_today <= v_month.month + 4)
      ) then
        for v_member in
          select s.user_id, s.display_name, s.planned
          from private.split_members(v_month.household_id) s
          left join public.month_members mm on mm.month_id = v_month.id and mm.user_id = s.user_id
          where mm.income is null
        loop
          if v_member.planned then
            -- Whoever enters the planned member's income is reminded.
            perform private.notify_members(
              v_month.household_id, null, 'N5', v_month.month,
              jsonb_build_object('planned', v_member.display_name)
            );
          else
            insert into private.notifications (user_id, type, month)
            values (v_member.user_id, 'N5', v_month.month);
          end if;
        end loop;
      end if;
    exception when others then
      raise warning 'daily notifications of month % failed: %', v_month.id, sqlerrm;
    end;
  end loop;
end;
$$;

create or replace function private.notification_data(p_notification private.notifications)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month_id uuid := (p_notification.data ->> 'monthId')::uuid;
  v_mine record;
  v_holder record;
begin
  if p_notification.type = 'N4' then
    return p_notification.data || jsonb_build_object(
      'budget', private.month_budget(v_month_id),
      'lines', (select count(*) from public.lines where month_id = v_month_id and parent_id is null),
      'mode', (select split_mode from public.months where id = v_month_id)
    );
  elsif p_notification.type = 'N7' then
    -- What is left of the recipient's own share, and whether both are paid.
    select * into v_mine from private.month_shares(v_month_id) where user_id = p_notification.user_id;
    select * into v_holder from private.month_shares(v_month_id)
    where user_id = (p_notification.data ->> 'holder')::uuid;
    return p_notification.data || jsonb_build_object(
      'rest', case when v_mine.share is not null then greatest(v_mine.share - v_mine.paid, 0) end,
      'holderRest', case when v_holder.share is not null then greatest(v_holder.share - v_holder.paid, 0) end
    );
  end if;
  return p_notification.data;
exception when others then
  -- What was known when it was queued, rather than holding the others back.
  raise warning 'notification % kept its first data: %', p_notification.id, sqlerrm;
  return p_notification.data;
end;
$$;

-------------------------------------------------------------------------------
-- Devices: only the browsers' push services (the sender checks it too, see
-- functions/_shared/webpush.ts), ten per account, and few test notifications.
-------------------------------------------------------------------------------

alter table public.push_subscriptions
  add constraint push_subscriptions_endpoint_service check (
    endpoint ~ '^https://(fcm\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'
  );

create or replace function public.save_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_device text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('push:' || v_user, 0));
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, device)
  values (v_user, p_endpoint, p_p256dh, p_auth, nullif(trim(p_device), ''))
  on conflict (endpoint) do update
    set user_id = excluded.user_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        device = excluded.device,
        -- Same account: still the same device, enabled on the same day.
        created_at = case when public.push_subscriptions.user_id = excluded.user_id
                          then public.push_subscriptions.created_at else now() end
  returning id into v_id;
  -- Ten devices at most: the oldest ones make room.
  delete from public.push_subscriptions
  where id in (
    select id from public.push_subscriptions
    where user_id = v_user
    order by (id = v_id) desc, created_at desc
    offset 10
  );
  return v_id;
end;
$$;

create or replace function public.send_test_notification(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subscription uuid;
begin
  select id into v_subscription from public.push_subscriptions
  where endpoint = p_endpoint and user_id = auth.uid();
  if v_subscription is null then
    raise exception 'Notifications are not enabled on this device' using errcode = 'P0002';
  end if;
  -- Five in ten minutes at most.
  perform pg_advisory_xact_lock(hashtextextended('push:' || auth.uid(), 0));
  if (select count(*) from private.notifications
      where user_id = auth.uid() and type = 'test' and created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'Too many test notifications' using errcode = 'P0001', hint = 'too_many_tests';
  end if;
  insert into private.notifications (user_id, type, subscription_id)
  values (auth.uid(), 'test', v_subscription);
  perform private.push_now();
end;
$$;

-------------------------------------------------------------------------------
-- Invitations: five words and four digits, about 540 billion codes, and a
-- single valid code per household even when several are asked for at once.
-- Codes already sent in the shorter form stay valid until they expire.
-------------------------------------------------------------------------------

create or replace function public.create_invite()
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
  v_bytes bytea;
  v_code text;
begin
  if v_household is null then
    raise exception 'Not a member of a household' using errcode = '42501';
  end if;
  -- One at a time per household: calls made together cannot leave two codes.
  perform 1 from public.households where id = v_household for no key update;
  if (select count(*) from public.household_members where household_id = v_household) >= 2 then
    raise exception 'The household is full' using errcode = 'P0001', hint = 'household_full';
  end if;

  delete from public.invites where household_id = v_household and used_at is null;

  loop
    -- A version 4 UUID: bytes 0 to 5 and 9 to 15 are random.
    v_bytes := uuid_send(gen_random_uuid());
    v_code := v_words[1 + (get_byte(v_bytes, 0) * 256 + get_byte(v_bytes, 1)) % array_length(v_words, 1)]
      || '-' || v_words[1 + (get_byte(v_bytes, 2) * 256 + get_byte(v_bytes, 3)) % array_length(v_words, 1)]
      || '-' || v_words[1 + (get_byte(v_bytes, 4) * 256 + get_byte(v_bytes, 5)) % array_length(v_words, 1)]
      || '-' || v_words[1 + (get_byte(v_bytes, 9) * 256 + get_byte(v_bytes, 10)) % array_length(v_words, 1)]
      || '-' || v_words[1 + (get_byte(v_bytes, 11) * 256 + get_byte(v_bytes, 12)) % array_length(v_words, 1)]
      || '-' || (1000 + (get_byte(v_bytes, 13) * 256 + get_byte(v_bytes, 14)) % 9000);
    exit when not exists (select 1 from public.invites where code = v_code);
  end loop;

  insert into public.invites (code, household_id, created_by, expires_at)
  values (v_code, v_household, v_user, now() + interval '48 hours');
  return v_code;
end;
$$;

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

  -- The household first, as create_invite does: people joining at the same
  -- moment are counted one after the other.
  perform 1 from public.households
  where id = (select household_id from public.invites where code = lower(trim(p_code)))
  for no key update;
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
