-- Push notifications, second part: the events (spec §12.1 to §12.3).
--
-- Triggers put notifications in the outbox when a member acts (never for the
-- author, never without a signed-in member, so the one-off import notifies
-- nobody). Share notifications compare the shares with what each member was
-- last told; the shares are computed here exactly as the app does
-- (src/app/budget/split.ts, same test cases). A daily task at 8:00 (Paris)
-- sends the month's review on the 6th, income reminders and share reminders.

-------------------------------------------------------------------------------
-- Shares, as the app computes them
-------------------------------------------------------------------------------

-- The split of a budget (cents) between members in the household's order.
-- Same rules and same rounding as split() in the app: each share is rounded
-- to the cent (half up, in double precision like JavaScript) and the last
-- member gets the rest. No row when the split is incomplete.
create function private.split_shares(
  p_budget bigint,
  p_mode text,
  p_incomes bigint[],
  p_manual numeric[]
)
returns table (idx integer, share bigint, coefficient double precision)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_count integer := coalesce(array_length(p_incomes, 1), 0);
  v_coefficients double precision[] := '{}';
  v_total bigint := 0;
  v_index integer;
  v_set double precision;
  v_given bigint := 0;
  v_share bigint;
begin
  if v_count = 0 then
    return;
  end if;
  if p_mode = 'equal' then
    for i in 1 .. v_count loop
      v_coefficients := v_coefficients || (1::double precision / v_count);
    end loop;
  elsif p_mode = 'prorata' then
    for i in 1 .. v_count loop
      if p_incomes[i] is null then
        return;
      end if;
      v_total := v_total + p_incomes[i];
    end loop;
    if v_total <= 0 then
      return;
    end if;
    for i in 1 .. v_count loop
      v_coefficients := v_coefficients || (p_incomes[i]::double precision / v_total::double precision);
    end loop;
  elsif p_mode = 'manual' then
    for i in 1 .. v_count loop
      if p_manual[i] is not null then
        v_index := i;
        exit;
      end if;
    end loop;
    if v_index is null then
      return;
    end if;
    if v_count = 1 then
      v_coefficients := array[1::double precision];
    else
      v_set := p_manual[v_index]::double precision / 100;
      for i in 1 .. v_count loop
        v_coefficients := v_coefficients || (case when i = v_index then v_set else 1 - v_set end);
      end loop;
    end if;
  else
    return;
  end if;

  for i in 1 .. v_count loop
    if i = v_count then
      v_share := p_budget - v_given;
    else
      v_share := floor(p_budget::double precision * v_coefficients[i] + 0.5)::bigint;
    end if;
    v_given := v_given + v_share;
    idx := i;
    share := v_share;
    coefficient := v_coefficients[i];
    return next;
  end loop;
end;
$$;

-- A month's budget in cents: lines without sub-lines, and sub-lines.
create function private.month_budget(p_month_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(round(l.budget * 100)), 0)::bigint
  from public.lines l
  where l.month_id = p_month_id
    and not exists (select 1 from public.lines c where c.parent_id = l.id)
$$;

-- The members the split counts, in the app's order: the members by arrival,
-- then the planned member while the household has a single member.
create function private.split_members(p_household uuid)
returns table (idx integer, user_id uuid, display_name text, planned boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select (row_number() over (order by m.planned, m.joined_at))::integer, m.user_id, m.display_name, m.planned
  from (
    select hm.user_id, hm.display_name, hm.joined_at, false as planned
    from public.household_members hm
    where hm.household_id = p_household
    union all
    select pm.id, pm.display_name, null, true
    from public.planned_members pm
    where pm.household_id = p_household
      and (select count(*) from public.household_members hm where hm.household_id = p_household) < 2
  ) m
$$;

-- Each member's share of a month (cents), with what they paid. No row while
-- the split is incomplete.
create function private.month_shares(p_month_id uuid)
returns table (
  user_id uuid,
  display_name text,
  planned boolean,
  share bigint,
  coefficient double precision,
  paid bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month public.months;
  v_users uuid[];
  v_names text[];
  v_planned boolean[];
  v_incomes bigint[];
  v_manual numeric[];
begin
  select * into v_month from public.months where id = p_month_id;
  if v_month.id is null then
    return;
  end if;

  select
    array_agg(s.user_id order by s.idx),
    array_agg(s.display_name order by s.idx),
    array_agg(s.planned order by s.idx),
    array_agg(round(mm.income * 100)::bigint order by s.idx),
    array_agg(mm.manual_share order by s.idx)
  into v_users, v_names, v_planned, v_incomes, v_manual
  from private.split_members(v_month.household_id) s
  left join public.month_members mm on mm.month_id = p_month_id and mm.user_id = s.user_id;

  return query
  select
    v_users[x.idx],
    v_names[x.idx],
    v_planned[x.idx],
    x.share,
    x.coefficient,
    coalesce((
      select round(sum(sp.amount) * 100)::bigint
      from public.share_payments sp
      where sp.month_id = p_month_id and sp.user_id = v_users[x.idx]
    ), 0)
  from private.split_shares(private.month_budget(p_month_id), v_month.split_mode, v_incomes, v_manual) x
  order by x.idx;
end;
$$;

-------------------------------------------------------------------------------
-- Helpers
-------------------------------------------------------------------------------

-- What has been sent once and must not be sent again ("N2:<month id>", a
-- day of the daily task...).
create table private.sent_once (
  key text primary key,
  sent_at timestamptz not null default now()
);

-- Queues a notification for each real member of a household but `p_except`.
create function private.notify_members(
  p_household uuid,
  p_except uuid,
  p_type text,
  p_month date,
  p_data jsonb,
  p_group_key text default null,
  p_wait interval default '0 seconds'
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.notifications (user_id, type, month, data, group_key, wait)
  select hm.user_id, p_type, p_month, p_data, p_group_key, p_wait
  from public.household_members hm
  where hm.household_id = p_household
    and hm.user_id is distinct from p_except;
$$;

create function private.member_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select display_name from public.household_members where user_id = p_user
$$;

-------------------------------------------------------------------------------
-- N1: a member joins
-------------------------------------------------------------------------------

create function private.on_member_joined()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    perform private.notify_members(
      new.household_id, new.user_id, 'N1', null,
      jsonb_build_object(
        'name', new.display_name,
        'household', (select name from public.households where id = new.household_id)
      )
    );
  end if;
  return null;
end;
$$;

create trigger household_members_notify
  after insert on public.household_members
  for each row execute function private.on_member_joined();

-------------------------------------------------------------------------------
-- N3: an expense, a refund or an income is added
-------------------------------------------------------------------------------

create function private.on_payment_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line public.lines;
  v_top public.lines;
  v_month public.months;
begin
  if auth.uid() is null then
    return null;
  end if;
  select * into v_line from public.lines where id = new.line_id;
  select * into v_top from public.lines where id = coalesce(v_line.parent_id, v_line.id);
  select * into v_month from public.months where id = v_line.month_id;
  perform private.notify_members(
    v_month.household_id, auth.uid(), 'N3', v_month.month,
    jsonb_build_object(
      'author', private.member_name(auth.uid()),
      'kind', case when new.amount > 0 then 'expense' else 'refund' end,
      'label', v_line.label,
      'amount', abs(round(new.amount * 100))::bigint,
      'category', (select name from public.categories where id = v_top.category_id)
    ),
    'N3:' || auth.uid(), '2 minutes'
  );
  return null;
end;
$$;

create trigger payments_notify
  after insert on public.payments
  for each row execute function private.on_payment_added();

create function private.on_receipt_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month public.months;
begin
  if auth.uid() is null then
    return null;
  end if;
  select * into v_month from public.months where id = new.month_id;
  perform private.notify_members(
    v_month.household_id, auth.uid(), 'N3', v_month.month,
    jsonb_build_object(
      'author', private.member_name(auth.uid()),
      'kind', 'income',
      'label', new.label,
      'amount', round(new.amount * 100)::bigint
    ),
    'N3:' || auth.uid(), '2 minutes'
  );
  return null;
end;
$$;

create trigger receipts_notify
  after insert on public.receipts
  for each row execute function private.on_receipt_added();

-------------------------------------------------------------------------------
-- N4 and N5: a month is prepared
-------------------------------------------------------------------------------

create function private.on_month_prepared()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or private.month_closed(new.household_id, new.month) then
    return null;
  end if;
  -- Its budget and lines are read when the notification leaves.
  perform private.notify_members(
    new.household_id, auth.uid(), 'N4', new.month,
    jsonb_build_object('author', private.member_name(auth.uid()), 'monthId', new.id)
  );
  -- A new month has no income yet.
  if new.split_mode = 'prorata' then
    perform private.notify_members(new.household_id, auth.uid(), 'N5', new.month, '{}');
  end if;
  return null;
end;
$$;

create trigger months_notify
  after insert on public.months
  for each row execute function private.on_month_prepared();

-------------------------------------------------------------------------------
-- N6 and N6+: shares computed, shares changed
-------------------------------------------------------------------------------

-- The share each member was last told about, per month. `told` is false when
-- the member computed it themselves (they saw it on screen) and has not
-- received N6 yet: they get it on the 1st if it is still unpaid.
create table private.share_notices (
  month_id uuid not null references public.months (id) on delete cascade,
  user_id uuid not null,
  share bigint not null,
  told boolean not null,
  primary key (month_id, user_id)
);

-- Months whose shares may have changed, with who changed them. No foreign
-- key: lines deleted with their month mark it too.
create table private.share_checks (
  month_id uuid primary key,
  authors uuid[] not null,
  changed_at timestamptz not null default now()
);

create function private.touch_shares(p_month_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.share_checks (month_id, authors, changed_at)
  select p_month_id, array[auth.uid()], now()
  where auth.uid() is not null
    and exists (select 1 from public.months where id = p_month_id)
  on conflict (month_id) do update
    set authors = (select array_agg(distinct a) from unnest(private.share_checks.authors || excluded.authors) a),
        changed_at = excluded.changed_at;
$$;

create function private.on_shares_input()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'months' then
    perform private.touch_shares(new.id);
  elsif tg_op = 'DELETE' then
    perform private.touch_shares(old.month_id);
  else
    perform private.touch_shares(new.month_id);
  end if;
  return null;
end;
$$;

create trigger lines_shares
  after insert or delete or update of budget, parent_id on public.lines
  for each row execute function private.on_shares_input();
create trigger month_members_shares
  after insert or delete or update of income, manual_share on public.month_members
  for each row execute function private.on_shares_input();
create trigger months_shares
  after insert or update of split_mode on public.months
  for each row execute function private.on_shares_input();

-- Run every minute: N6 as soon as a month's split is complete, N6+ fifteen
-- minutes after the last change, until the month is locked.
create function private.process_share_checks(p_now timestamptz default now())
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
  end loop;
end;
$$;

-------------------------------------------------------------------------------
-- N7 and N10: a share is marked paid
-------------------------------------------------------------------------------

create function private.on_share_paid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month public.months;
  v_data jsonb;
begin
  if auth.uid() is null or new.amount <= 0 then
    return null;
  end if;
  select * into v_month from public.months where id = new.month_id;
  v_data := jsonb_build_object(
    'monthId', new.month_id,
    'holder', new.user_id,
    'amount', round(new.amount * 100)::bigint,
    'paidOn', new.paid_on
  );
  if new.user_id = auth.uid() then
    -- N7: the other member hears that this share is paid.
    perform private.notify_members(
      v_month.household_id, auth.uid(), 'N7', v_month.month,
      v_data || jsonb_build_object('name', private.member_name(auth.uid()))
    );
  elsif exists (select 1 from public.household_members where user_id = new.user_id) then
    -- N10: the member whose share the other one marked.
    insert into private.notifications (user_id, type, month, data)
    values (new.user_id, 'N10', v_month.month,
            v_data || jsonb_build_object('name', private.member_name(auth.uid())));
  end if;
  return null;
end;
$$;

create trigger share_payments_notify
  after insert on public.share_payments
  for each row execute function private.on_share_paid();

-------------------------------------------------------------------------------
-- What a notification says when it leaves
-------------------------------------------------------------------------------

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
end;
$$;

-------------------------------------------------------------------------------
-- The daily task, at 8:00 in Paris
-------------------------------------------------------------------------------

-- N2 on the 6th; N5 reminders; N6 on the 1st for whoever has not received it;
-- R6 from the 1st to the 5th while a share is unpaid. Called at 6:00 and
-- 7:00 UTC: it acts only at 8:00 in Paris, once a day. Tests pass the day.
create function private.daily_notifications(p_today date default null)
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
    end loop;
  end if;

  -- N6 and R6: shares of the current month, from the 1st to the 5th.
  if v_day <= 5 then
    for v_month in
      select * from public.months where month = v_current and source = 'app'
    loop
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
  end loop;
end;
$$;

-------------------------------------------------------------------------------
-- Scheduling
-------------------------------------------------------------------------------

create or replace function private.push_tick(p_now timestamptz default now())
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := (select value from private.settings where key = 'push_url');
begin
  delete from private.notifications where sent_at < p_now - interval '30 days';
  delete from private.sent_once where sent_at < p_now - interval '400 days';
  perform private.process_share_checks(p_now);

  if v_url is not null and exists (
    select 1 from private.notifications where sent_at is null and created_at + wait <= p_now
  ) then
    perform net.http_post(
      url := v_url,
      body := '{}'::jsonb,
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 20000
    );
  end if;
end;
$$;

revoke all on function
  private.split_shares(bigint, text, bigint[], numeric[]),
  private.month_budget(uuid),
  private.split_members(uuid),
  private.month_shares(uuid),
  private.notify_members(uuid, uuid, text, date, jsonb, text, interval),
  private.member_name(uuid),
  private.touch_shares(uuid),
  private.process_share_checks(timestamptz),
  private.daily_notifications(date),
  private.push_tick(timestamptz)
from public, authenticated;

select cron.schedule('squirl-daily', '0 6,7 * * *', 'select private.daily_notifications()');
