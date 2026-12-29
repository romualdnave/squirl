-- What the database refuses, and notifications that do not depend on other households.
begin;
select plan(23);

\set alex '\'a0000000-0000-0000-0000-00000000000a\''
\set eve '\'e0000000-0000-0000-0000-00000000000e\''
\set sam '\'b0000000-0000-0000-0000-00000000000b\''

insert into auth.users (id, email) values
  (:alex, 'alex@example.test'), (:eve, 'eve@example.test'), (:sam, 'sam@example.test');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.create_household('Alex', 'Alex') as alex_home \gset
select public.prepare_month('2027-01-01') as alex_month \gset
select set_config('request.jwt.claims', json_build_object('sub', :eve)::text, true);
select public.create_household('Eve', 'Eve') as eve_home \gset
select public.prepare_month('2027-01-01') as eve_month \gset

-- Amounts
insert into public.lines (month_id, label, budget) values (:'eve_month', 'Rent', 1000000) returning id as line \gset
select throws_ok(format($$ update public.lines set budget = 'NaN' where id = %L $$, :'line'), '23514', null, 'a budget is a number');
select throws_ok(format($$ update public.lines set budget = 1000000.01 where id = %L $$, :'line'), '23514', null, 'a budget has a limit');
select throws_ok(format($$ insert into public.payments (line_id, amount) values (%L, 'NaN') $$, :'line'), '23514', null, 'a payment is a number');
select throws_ok(format($$ insert into public.receipts (month_id, label, amount) values (%L, 'x', 'NaN') $$, :'eve_month'), '23514', null, 'an income entry is a number');
select throws_ok(format($$ insert into public.month_members (month_id, user_id, income) values (%L, auth.uid(), 'NaN') $$, :'eve_month'), '23514', null, 'an income is a number');
select throws_ok(format($$ insert into public.treasury_moves (household_id, direction, label, amount) values (%L, 'in', 'x', 'NaN') $$, :'eve_home'), '23514', null, 'a treasury move is a number');
select throws_ok(format($$ insert into public.share_payments (month_id, user_id, amount) values (%L, auth.uid(), 'NaN') $$, :'eve_month'), '23514', null, 'a share is a number');
select throws_ok(format($$ update public.households set treasury_opening = 'NaN' where id = %L $$, :'eve_home'), '23514', null, 'an opening balance is a number');
select throws_ok(format($$ insert into public.share_payments (month_id, user_id, amount, paid_on) values (%L, auth.uid(), 1, 'infinity') $$, :'eve_month'), '23514', null, 'a date is a real one');
select throws_ok(format($$ insert into public.months (household_id, month) values (%L, 'infinity') $$, :'eve_home'), '23514', null, 'a month is a real one');

-- Devices
select throws_ok($$ select public.save_push_subscription('https://localhost/x', 'k', 'a') $$, '23514', null, 'not a push service');
select throws_ok($$ select public.save_push_subscription('https://fcm.googleapis.com@example.test/x', 'k', 'a') $$, '23514', null, 'nor an address that looks like one');
select throws_ok($$ select public.save_push_subscription('https://fcm.googleapis.com.example.test/x', 'k', 'a') $$, '23514', null, 'nor a longer name');
select lives_ok($$ select public.save_push_subscription('https://web.push.apple.com/x', 'k', 'a') $$, 'Apple');
select lives_ok($$ select public.save_push_subscription('https://wns2-par02p.notify.windows.com/w/?token=x', 'k', 'a') $$, 'Microsoft');
select lives_ok($$ select public.save_push_subscription('https://updates.push.services.mozilla.com/wpush/v2/x', 'k', 'a') $$, 'Mozilla');
select public.save_push_subscription('https://fcm.googleapis.com/' || n, 'k', 'a') from generate_series(1, 12) n;
select is(
  (select count(*)::int from public.push_subscriptions), 10, 'ten devices at most'
);
select public.save_push_subscription('https://fcm.googleapis.com/12', 'k', 'a');
select public.send_test_notification('https://fcm.googleapis.com/12') from generate_series(1, 5);
select throws_ok(
  $$ select public.send_test_notification('https://fcm.googleapis.com/12') $$,
  'P0001', 'Too many test notifications', 'five test notifications in a row at most'
);

-- Invitations
select matches(public.create_invite(), '^([a-z]+-){5}[1-9][0-9]{3}$', 'five words and four digits');

-- A household whose figures cannot be worked out, as before these limits.
reset role;
set constraints all immediate;
alter table public.lines drop constraint lines_budget_range;
update public.lines set budget = 'NaN' where id = :'line';
update public.months set split_mode = 'equal' where id in (:'eve_month', :'alex_month');
insert into public.lines (month_id, label, budget) values (:'alex_month', 'Rent', 1000);
delete from private.notifications;
delete from private.share_notices;
delete from private.share_checks;
insert into private.share_checks (month_id, authors) values (:'eve_month', array[:sam]::uuid[]), (:'alex_month', array[:sam]::uuid[]);
select lives_ok($$ select private.push_tick() $$, 'the tick goes on');
select results_eq(
  $$ select user_id, type from private.notifications $$,
  format($$ values (%L::uuid, 'N6') $$, :alex),
  'and the other household hears of its shares'
);
delete from private.notifications;
delete from private.share_notices;
select lives_ok($$ select private.daily_notifications('2027-01-02') $$, 'so does the daily task');
select results_eq(
  $$ select user_id, type from private.notifications $$,
  format($$ values (%L::uuid, 'N6') $$, :alex),
  'with the same result'
);

select * from finish();
rollback;
