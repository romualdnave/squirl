-- Reminders of what is left of a share, until it is paid (R6).
--
-- They used to stop on the 5th of the month, so that a share raised later by a
-- new line was announced once to the other member, never to the author, and
-- then forgotten until the month closed, when the treasury counts it as paid.

-- The day the share was last set or changed, in Paris. Null for the shares
-- recorded before this migration.
alter table private.share_notices add column changed_on date;

-- As before, and records the day of the change.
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
  v_changed_on date;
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
      v_changed_on := (v_check.changed_at at time zone 'Europe/Paris')::date;

      for v_share in select * from private.month_shares(v_check.month_id) where not planned loop
        select * into v_notice from private.share_notices
        where month_id = v_check.month_id and user_id = v_share.user_id;

        if v_notice.month_id is null then
          -- N6: the split just became complete.
          if v_share.user_id = any (v_check.authors) then
            insert into private.share_notices (month_id, user_id, share, told, changed_on)
            values (v_check.month_id, v_share.user_id, v_share.share, false, v_changed_on);
          else
            insert into private.notifications (user_id, type, month, data)
            values (v_share.user_id, 'N6', v_month.month, jsonb_build_object(
              'share', v_share.share,
              'coefficient', v_share.coefficient,
              'budget', private.month_budget(v_check.month_id)
            ));
            insert into private.share_notices (month_id, user_id, share, told, changed_on)
            values (v_check.month_id, v_share.user_id, v_share.share, true, v_changed_on);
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
          update private.share_notices set share = v_share.share, changed_on = v_changed_on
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

-- As before, with the reminders after the 5th. The 5th of the month itself is
-- no longer the last reminder.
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
  v_closes boolean;
  v_first date;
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

  -- R6 after the 5th: what is left of a share, 3 days after it last changed,
  -- then every week, and on the morning of the day the month closes. A share
  -- that has not changed since the 5th was in the daily reminders below: the
  -- weekly ones follow them. Before the other shares, so that a month about to
  -- close gives the combined notification its title.
  for v_month in
    select * from public.months
    where source = 'app'
      and month = case when v_day <= 5 then (v_current - interval '1 month')::date else v_current end
  loop
    begin
      v_closes := v_day = 5;
      for v_share in
        select s.*, n.changed_on
        from private.month_shares(v_month.id) s
        left join private.share_notices n on n.month_id = v_month.id and n.user_id = s.user_id
        where not s.planned and s.paid < s.share
      loop
        v_first := case
          when v_share.changed_on >= v_month.month + 4 then v_share.changed_on + 3
          else v_month.month + 11
        end;
        if v_closes or (v_today >= v_first and (v_today - v_first) % 7 = 0) then
          insert into private.notifications (user_id, type, month, data)
          values (v_share.user_id, 'R6', v_month.month, jsonb_build_object(
            'rest', v_share.share - v_share.paid,
            'paid', v_share.paid,
            'last', v_closes
          ));
        end if;
      end loop;
    exception when others then
      raise warning 'daily notifications of month % failed: %', v_month.id, sqlerrm;
    end;
  end loop;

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
              'paid', v_share.paid,
              'last', false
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
