-- A negative treasury caught up in the next month's budget.
begin;
select plan(14);

set constraints all immediate;

\set alex '\'a0000000-0000-0000-0000-00000000000a\''

select
  (date_trunc('month', private.today()) - interval '1 month')::date as prev,
  date_trunc('month', private.today())::date as cur
\gset

-- The household's clock is pinned on the 5th: last month is still open.
select set_config('squirl.today', (:'cur'::date + 4)::text, true) is not null as pinned \gset

insert into auth.users (id, email) values (:alex, 'alex@example.test');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.create_household('Alex', 'Alex') as household \gset

-- Last month overruns its budget by 45.20; the treasury started at 0.
select public.prepare_month(:'prev') as prev_id \gset
insert into public.lines (id, month_id, label, budget)
values ('10000000-0000-0000-0000-000000000001', :'prev_id', 'Groceries', 100);
insert into public.payments (line_id, amount) values ('10000000-0000-0000-0000-000000000001', 145.20);

select throws_ok(
  format($$ select public.catch_up_treasury(%L, 'Catch-up') $$, :'prev_id'),
  'P0001', 'This month is not closed', 'an open month is not caught up'
);

-- From the 6th, it is closed: the treasury is at -45.20.
select set_config('squirl.today', (:'cur'::date + 5)::text, true) is not null as pinned \gset
select is((select balance from public.household_treasury), -45.20::numeric(12,2), 'the overrun makes the treasury negative');

-- This month is not prepared yet: the catch-up waits for it.
select is(public.catch_up_treasury(:'prev_id', ' Catch-up of last month '), 45.20::numeric, 'the catch-up brings the treasury back to 0');
select results_eq(
  format($$ select catchup_amount, catchup_label from public.months where id = %L $$, :'prev_id'),
  $$ values (45.20::numeric(12,2), 'Catch-up of last month'::text) $$,
  'the catch-up is kept on the closed month'
);
select throws_ok(
  format($$ select public.catch_up_treasury(%L, 'Again') $$, :'prev_id'),
  'P0001', 'Already caught up', 'a month is caught up once'
);

select public.prepare_month(:'cur') as cur_id \gset
select results_eq(
  format($$ select label, kind, budget, recurring, catchup_of from public.lines where month_id = %L and kind = 'catchup' $$, :'cur_id'),
  format($$ values ('Catch-up of last month'::text, 'catchup'::text, 45.20::numeric(12,2), false, %L::uuid) $$, :'prev_id'),
  'preparing the next month adds the catch-up line'
);

select throws_ok(
  format($$ update public.lines set budget = 10 where month_id = %L $$, :'cur_id'),
  '23514', 'The amount of a catch-up line is fixed', 'its amount is fixed'
);
select throws_ok(
  format($$ insert into public.lines (month_id, label, kind, budget) values (%L, 'Fake', 'catchup', 1) $$, :'cur_id'),
  '23514', 'A catch-up line is added by Squirl', 'a member cannot add one'
);

-- Deleting it while its month is open cancels the catch-up.
delete from public.lines where kind = 'catchup';
select is(
  (select catchup_amount from public.months where id = :'prev_id'), null, 'deleting the line cancels the catch-up'
);

-- The next month exists now: the line is added at once.
select public.catch_up_treasury(:'prev_id', 'Catch-up') is not null as caught \gset
select is(
  (select count(*) from public.lines where month_id = :'cur_id' and kind = 'catchup')::int, 1,
  'with the next month prepared, the line is added at once'
);

-- Deleting the closed month keeps the line, without its link.
select public.prepare_month((:'prev'::date - interval '1 month')::date) as older_id \gset
reset role;
insert into public.lines (month_id, label, kind, budget, catchup_of)
values (:'cur_id', 'Older catch-up', 'catchup', 1, :'older_id');
delete from public.months where id = :'older_id';
set local role authenticated;
select results_eq(
  $$ select catchup_of from public.lines where label = 'Older catch-up' $$,
  $$ values (null::uuid) $$,
  'deleting a caught-up month keeps its catch-up line'
);
delete from public.lines where label = 'Older catch-up';

-- Put off for both members.
select lives_ok(format($$ select public.dismiss_catchup(%L) $$, :'prev_id'), 'the offer can be put off');
select ok((select catchup_dismissed from public.months where id = :'prev_id'), 'the offer is put off');

-- A deposit brings the treasury back above 0: nothing to catch up.
delete from public.lines where kind = 'catchup';
insert into public.treasury_moves (household_id, direction, label, amount, occurred_on)
values (:'household', 'in', 'Bonus', 100, :'cur');
select throws_ok(
  format($$ select public.catch_up_treasury(%L, 'Catch-up') $$, :'prev_id'),
  'P0001', 'The treasury is not negative', 'a treasury at or above 0 needs no catch-up'
);
reset role;

select * from finish();
rollback;
