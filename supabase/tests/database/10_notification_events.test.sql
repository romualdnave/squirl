-- Push notifications: which event queues which notification, for whom, when.
begin;
select plan(56);

\set alex '\'a0000000-0000-0000-0000-00000000000a\''
\set sam '\'b0000000-0000-0000-0000-00000000000b\''

-- As on a project where nothing has been sent yet.
delete from private.notifications;
delete from private.share_notices;
delete from private.share_checks;
delete from private.sent_once;

-------------------------------------------------------------------------------
-- The split, as in the app (src/app/budget/split.spec.ts, same cases)
-------------------------------------------------------------------------------

select results_eq(
  $$ select share, round(coefficient::numeric, 4) from private.split_shares(258900, 'prorata', '{240000,185000}', '{null,null}') $$,
  $$ values (146202::bigint, 0.5647), (112698::bigint, 0.4353) $$,
  'by income, rounded to the cent, the rest to the last member'
);
select is_empty(
  $$ select * from private.split_shares(1000, 'prorata', '{2000,null}', '{null,null}') $$,
  'incomplete while an income is missing'
);
select is_empty(
  $$ select * from private.split_shares(1000, 'prorata', '{0,0}', '{null,null}') $$,
  'incomplete while all incomes are zero'
);
select results_eq(
  $$ select share from private.split_shares(1000, 'prorata', '{0,3000}', '{null,null}') $$,
  $$ values (0::bigint), (1000::bigint) $$,
  'a zero income next to another one'
);
select results_eq(
  $$ select share from private.split_shares(1001, 'equal', '{null,null}', '{null,null}') $$,
  $$ values (501::bigint), (500::bigint) $$,
  'in halves, the odd cent to the last member'
);
select results_eq(
  $$ select share from private.split_shares(1001, 'manual', '{null}', '{40}') $$,
  $$ values (1001::bigint) $$,
  'everything to a member alone'
);
select results_eq(
  $$ select share from private.split_shares(10000, 'manual', '{null,null}', '{null,30}') $$,
  $$ values (7000::bigint), (3000::bigint) $$,
  'the manual percentage of one member, the rest to the other'
);
select results_eq(
  $$ select share from private.split_shares(10000, 'manual', '{null,null}', '{60.5,10}') $$,
  $$ values (6050::bigint), (3950::bigint) $$,
  'the first manual percentage wins'
);
select is_empty(
  $$ select * from private.split_shares(10000, 'manual', '{null,null}', '{null,null}') $$,
  'manual without a percentage is incomplete'
);
select is_empty(
  $$ select * from private.split_shares(1000, 'equal', '{}', '{}') $$,
  'nothing to split without members'
);

-------------------------------------------------------------------------------
-- A household of two
-------------------------------------------------------------------------------

select
  (date_trunc('month', private.today()) + interval '1 month')::date as next,
  (date_trunc('month', private.today()) + interval '2 months')::date as later
\gset

insert into auth.users (id, email) values (:alex, 'alex@example.test'), (:sam, 'sam@example.test');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.create_household('Alex & Sam', 'Alex', '{Logement}') as household \gset
select public.create_invite() as code \gset
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
select public.join_household(:'code', 'Sam');

reset role;
select results_eq(
  $$ select user_id, type, data ->> 'name', data ->> 'household' from private.notifications $$,
  format($$ values (%L::uuid, 'N1', 'Sam', 'Alex & Sam') $$, :alex),
  'N1: the member already there hears that the other one joined'
);
delete from private.notifications;

-- N4 and N5: Alex prepares next month, split by income.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.prepare_month(:'next') as next_id \gset
insert into public.lines (month_id, label, kind, budget, category_id)
select :'next_id', 'Loyer', 'charge', 2160, id from public.categories;
select id as line_id from public.lines where month_id = :'next_id' \gset

reset role;
select results_eq(
  $$ select user_id, type, month from private.notifications order by type $$,
  format($$ values (%L::uuid, 'N4', %L::date), (%L::uuid, 'N5', %L::date) $$, :sam, :'next', :sam, :'next'),
  'N4 and N5: the other member hears the month is ready and their income is needed'
);
select results_eq(
  $$ select n.data ->> 'author', (d ->> 'budget')::bigint, (d ->> 'lines')::int, d ->> 'mode'
     from private.notifications n, private.notification_data(n) d where n.type = 'N4' $$,
  $$ values ('Alex', 216000::bigint, 1, 'prorata') $$,
  'N4 says who prepared it, with the budget and lines when it leaves'
);
delete from private.notifications;

-- N3: entries, grouped by author.
set local role authenticated;
insert into public.payments (line_id, amount) values (:'line_id', 84.20), (:'line_id', -18);
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
insert into public.receipts (month_id, label, amount) values (:'next_id', 'Remboursement mutuelle', 300);

reset role;
select results_eq(
  $$ select user_id, data ->> 'author', data ->> 'kind', (data ->> 'amount')::bigint, data ->> 'label',
            data ->> 'category', group_key, wait
     from private.notifications where type = 'N3' order by id $$,
  format($$ values
    (%1$L::uuid, 'Alex', 'expense', 8420::bigint, 'Loyer', 'Logement', 'N3:' || %2$L, '2 minutes'::interval),
    (%1$L::uuid, 'Alex', 'refund', 1800::bigint, 'Loyer', 'Logement', 'N3:' || %2$L, '2 minutes'::interval),
    (%2$L::uuid, 'Sam', 'income', 30000::bigint, 'Remboursement mutuelle', null, 'N3:' || %1$L, '2 minutes'::interval)
  $$, :sam, :alex),
  'N3: each entry goes to the other member, grouped with the author''s next ones'
);
select is(
  (select count(*)::int from private.notifications where user_id = :sam and type = 'N3' and group_key = 'N3:' || :alex),
  2, 'two entries of Alex''s, grouped'
);
select results_eq(
  $$ select n.data ->> 'line', n.data ->> 'receipt' from private.notifications n
     where n.type = 'N3' order by n.id $$,
  format($$ values (%1$L, null::text), (%1$L, null::text), (null::text, %2$L) $$,
    :'line_id', (select id from public.receipts where label = 'Remboursement mutuelle')),
  'N3 names the line or the income entry it is about, for its link'
);
delete from private.notifications;

-- Nothing without a signed-in member (the import).
select set_config('request.jwt.claims', '', true);
insert into public.payments (line_id, amount) values (:'line_id', 1);
insert into public.months (household_id, month, source) values (:'household', :'later', 'import');
select is((select count(*)::int from private.notifications), 0, 'the import notifies nobody');
delete from public.months where month = :'later';
delete from public.payments where amount = 1;

-------------------------------------------------------------------------------
-- N6, N6+: shares
-------------------------------------------------------------------------------

-- Alex enters both incomes: 55 % and 45 % of 2 160 €.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
insert into public.month_members (month_id, user_id, income) values
  (:'next_id', :alex, 2750), (:'next_id', :sam, 2250);

reset role;
select results_eq(
  format($$ select user_id, share, paid from private.month_shares(%L) $$, :'next_id'),
  format($$ values (%L::uuid, 118800::bigint, 0::bigint), (%L::uuid, 97200::bigint, 0::bigint) $$, :alex, :sam),
  'the shares, as the app computes them'
);
select private.process_share_checks(now());
select results_eq(
  $$ select user_id, type, (data ->> 'share')::bigint, (data ->> 'budget')::bigint from private.notifications $$,
  format($$ values (%L::uuid, 'N6', 97200::bigint, 216000::bigint) $$, :sam),
  'N6: Sam hears their share; Alex completed the split and saw it'
);
select results_eq(
  $$ select user_id, share, told from private.share_notices order by told $$,
  format($$ values (%L::uuid, 118800::bigint, false), (%L::uuid, 97200::bigint, true) $$, :alex, :sam),
  'each member''s share is recorded, Alex''s as not told yet'
);
select private.process_share_checks(now() + interval '16 minutes');
select is((select count(*)::int from private.notifications), 1, 'N6 is sent once');
delete from private.notifications;

-- Sam raises the budget: Alex hears it 15 minutes after the last change.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
update public.lines set budget = 2205 where id = :'line_id';
reset role;
select private.process_share_checks(now() + interval '5 minutes');
select is((select count(*)::int from private.notifications), 0, 'N6+ waits 15 minutes after the change');
select private.process_share_checks(now() + interval '16 minutes');
select results_eq(
  $$ select user_id, type, (data ->> 'before')::bigint, (data ->> 'share')::bigint, (data ->> 'paid')::bigint
     from private.notifications $$,
  format($$ values (%L::uuid, 'N6+', 118800::bigint, 121275::bigint, 0::bigint) $$, :alex),
  'N6+: Alex''s share changed; Sam made the change and is not told'
);
select is(
  (select count(*)::int from private.share_checks), 0, 'the change is handled once'
);
delete from private.notifications;

-------------------------------------------------------------------------------
-- N10, N7: shares marked paid
-------------------------------------------------------------------------------

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
insert into public.share_payments (month_id, user_id, amount, paid_on) values (:'next_id', :sam, 500, :'next');
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
insert into public.share_payments (month_id, user_id, amount, paid_on) values (:'next_id', :sam, 492.25, :'next');
reset role;
select results_eq(
  $$ select user_id, type, data ->> 'name', (data ->> 'amount')::bigint from private.notifications order by id $$,
  format($$ values (%L::uuid, 'N10', 'Alex', 50000::bigint), (%L::uuid, 'N7', 'Sam', 49225::bigint) $$, :sam, :alex),
  'N10 when the other member marks one''s share, N7 when a member pays their own'
);
select results_eq(
  $$ select (d ->> 'rest')::bigint, (d ->> 'holderRest')::bigint
     from private.notifications n, private.notification_data(n) d where n.type = 'N7' $$,
  $$ values (121275::bigint, 0::bigint) $$,
  'N7 says what is left of the recipient''s share, and that the payer''s is paid'
);
delete from private.notifications;

-------------------------------------------------------------------------------
-- The daily task
-------------------------------------------------------------------------------

select private.daily_notifications(:'next');
select results_eq(
  $$ select user_id, type, (data ->> 'share')::bigint from private.notifications $$,
  format($$ values (%L::uuid, 'N6', 121275::bigint) $$, :alex),
  'on the 1st, N6 to whoever was not told and has not paid; Sam paid'
);
delete from private.notifications;
select private.daily_notifications(:'next');
select is((select count(*)::int from private.notifications), 0, 'once a day');

select private.daily_notifications((:'next'::date + 1));
select results_eq(
  $$ select user_id, type, (data ->> 'rest')::bigint, (data ->> 'last')::boolean from private.notifications $$,
  format($$ values (%L::uuid, 'R6', 121275::bigint, false) $$, :alex),
  'R6 the next days'
);
delete from private.notifications;
select private.daily_notifications((:'next'::date + 4));
select results_eq(
  $$ select type, (data ->> 'last')::boolean from private.notifications $$,
  $$ values ('R6', false) $$,
  'still on the 5th, which is not the last reminder'
);
delete from private.notifications;
select private.daily_notifications((:'next'::date + 5));
select is(
  (select count(*)::int from private.notifications where type in ('R6', 'N6')),
  0, 'no longer every day after the 5th'
);
delete from private.notifications;

-- R6 after the 5th: weekly, from the 12th for a share that has not changed since.
create function pg_temp.unpaid(p_day date) returns table (member uuid, rest bigint, paid bigint, last boolean)
language plpgsql as $$
begin
  delete from private.notifications;
  delete from private.sent_once where key like 'daily:%';
  perform private.daily_notifications(p_day);
  return query
    select user_id, (data ->> 'rest')::bigint, (data ->> 'paid')::bigint, (data ->> 'last')::boolean
    from private.notifications where type = 'R6' order by user_id;
end;
$$;
select is_empty(format($$ select * from pg_temp.unpaid(%L::date + 10) $$, :'next'), 'nothing on the 11th');
select results_eq(
  format($$ select * from pg_temp.unpaid(%L::date + 11) $$, :'next'),
  format($$ values (%L::uuid, 121275::bigint, 0::bigint, false) $$, :alex),
  'a week after the daily reminders; Sam paid'
);
select is_empty(format($$ select * from pg_temp.unpaid(%L::date + 12) $$, :'next'), 'not the day after');
select is((select count(*)::int from pg_temp.unpaid(:'next'::date + 18)), 1, 'every week');

-- Sam adds a line of 100 € on the 14th: both have something left to pay.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
insert into public.lines (month_id, label, kind, budget) values (:'next_id', 'Chaudière', 'charge', 100);
reset role;
update private.share_checks set changed_at = ((:'next'::date + 13) + time '23:30') at time zone 'Europe/Paris';
select private.process_share_checks(((:'next'::date + 14) + time '00:00') at time zone 'Europe/Paris');
select results_eq(
  $$ select distinct changed_on from private.share_notices $$,
  format($$ values (%L::date + 13) $$, :'next'),
  'the day of the change is kept, in Paris, for the author too'
);
select is_empty(format($$ select * from pg_temp.unpaid(%L::date + 15) $$, :'next'), 'not before 3 days');
select results_eq(
  format($$ select * from pg_temp.unpaid(%L::date + 16) $$, :'next'),
  format($$ values (%L::uuid, 126775::bigint, 0::bigint, false), (%L::uuid, 4500::bigint, 99225::bigint, false) $$, :alex, :sam),
  '3 days after the change, to each member with something left, the author included'
);
select is((select count(*)::int from pg_temp.unpaid(:'next'::date + 23)), 2, 'then a week later');
select results_eq(
  format($$ select * from pg_temp.unpaid(%L::date + 4) $$, :'later'),
  format($$ values (%L::uuid, 126775::bigint, 0::bigint, true), (%L::uuid, 4500::bigint, 99225::bigint, true) $$, :alex, :sam),
  'the last reminder on the morning of the day the month closes'
);
select is_empty(format($$ select * from pg_temp.unpaid(%L::date + 5) $$, :'later'), 'none once closed');
insert into public.share_payments (month_id, user_id, amount, paid_on)
values (:'next_id', :sam, 45, :'next'), (:'next_id', :alex, 1267.75, :'next');
select is_empty(format($$ select * from pg_temp.unpaid(%L::date + 23) $$, :'next'), 'none once paid');
delete from public.share_payments where amount in (45, 1267.75);
delete from public.lines where label = 'Chaudière';
delete from private.share_checks;
delete from private.notifications;
delete from private.sent_once;

-- N2 on the 6th of the month after: 2 205 € − 66,20 € paid + 300 € received.
select set_config('squirl.today', (:'later'::date + 5)::text, true) is not null as pinned \gset
select private.daily_notifications((:'later'::date + 5));
select results_eq(
  $$ select user_id, type, (data ->> 'delta')::bigint, (data ->> 'treasury')::bigint
     from private.notifications where type = 'N2' order by user_id $$,
  format($$ values (%L::uuid, 'N2', 243880::bigint, 243880::bigint), (%L::uuid, 'N2', 243880::bigint, 243880::bigint) $$,
    :alex, :sam),
  'N2: the review of the month closed on the 5th, to both members'
);
delete from private.notifications;
delete from private.sent_once where key like 'daily:%';
select private.daily_notifications((:'later'::date + 5));
select is(
  (select count(*)::int from private.notifications where type = 'N2'), 0,
  'N2 once a month, even if the day runs again'
);
select set_config('squirl.today', '', true);
delete from private.notifications;

-------------------------------------------------------------------------------
-- N5: reminders for a missing income
-------------------------------------------------------------------------------

-- The month after next, prepared 20 days before it starts.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.prepare_month(:'later') as later_id \gset
reset role;
update public.months set created_at = ((:'later'::date - 20) + time '10:00') at time zone 'Europe/Paris'
where id = :'later_id';
select results_eq(
  $$ select user_id, type from private.notifications where type = 'N5' $$,
  format($$ values (%L::uuid, 'N5') $$, :sam),
  'N5 at preparation, to the other member'
);

create function pg_temp.reminded(p_day date) returns setof uuid language plpgsql as $$
begin
  delete from private.notifications;
  delete from private.sent_once where key like 'daily:%';
  perform private.daily_notifications(p_day);
  return query select user_id from private.notifications where type = 'N5' order by user_id;
end;
$$;

select results_eq(
  format($$ select pg_temp.reminded(%L::date - 17) $$, :'later'),
  format($$ values (%L::uuid), (%L::uuid) $$, :alex, :sam),
  'a reminder 3 days after preparation, to each member whose income is missing'
);
select is_empty(format($$ select pg_temp.reminded(%L::date - 16) $$, :'later'), 'not the day after');
select is_empty(format($$ select pg_temp.reminded(%L::date - 4) $$, :'later'), 'nor before the last 3 days');
select results_eq(
  format($$ select count(*)::int from pg_temp.reminded(%L::date - 3) $$, :'later'),
  $$ values (2) $$, 'every day of the last 3 days of the month before'
);
select results_eq(
  format($$ select count(*)::int from pg_temp.reminded(%L::date + 4) $$, :'later'),
  $$ values (2) $$, 'and until the 5th'
);
select is_empty(format($$ select pg_temp.reminded(%L::date + 5) $$, :'later'), 'not after the 5th');

set local role authenticated;
insert into public.month_members (month_id, user_id, income) values (:'later_id', :alex, 2750);
reset role;
select results_eq(
  format($$ select pg_temp.reminded(%L::date - 1) $$, :'later'),
  format($$ values (%L::uuid) $$, :sam),
  'only those whose income is still missing'
);

-------------------------------------------------------------------------------
-- The daily task runs at 8:00 in Paris only
-------------------------------------------------------------------------------

delete from private.sent_once;
select private.daily_notifications();
select is(
  (select count(*)::int from private.sent_once),
  case when extract(hour from now() at time zone 'Europe/Paris') = 8 then 1 else 0 end,
  'the scheduled call acts only at 8:00 in Paris'
);
select ok(
  exists (select 1 from cron.job where jobname = 'squirl-daily' and schedule = '0 6,7 * * *'),
  'scheduled at 6:00 and 7:00 UTC, which is 8:00 in Paris in winter and in summer'
);

-------------------------------------------------------------------------------
-- Never for the author, and the combined claim
-------------------------------------------------------------------------------

select is(
  (select count(*)::int from private.notifications n
   where n.type in ('N1', 'N3', 'N4', 'N7', 'N10') and n.user_id = (n.data ->> 'authorId')::uuid),
  0, 'nothing goes to the author'
);

delete from private.notifications;
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
values (:sam, 'https://fcm.googleapis.com/sam', 'k', 'a');
insert into private.notifications (user_id, type, month, data) values
  (:sam, 'N4', :'next', jsonb_build_object('author', 'Alex', 'monthId', :'next_id')),
  (:sam, 'N6', :'next', '{"share": 97200}');
set local role service_role;
select results_eq(
  $$ select jsonb_array_length(notifications), notifications -> 0 -> 'data' ->> 'budget'
     from public.push_claim() $$,
  $$ values (2, '220500') $$,
  'events due together leave together, with what they say when they leave'
);

select * from finish();
rollback;
