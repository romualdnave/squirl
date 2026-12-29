-- Months: preparation, lock, unlock, totals and treasury.
begin;
select plan(46);

-- Deferred integrity checks fire at the end of each statement in this test.
set constraints all immediate;

\set alex '\'a0000000-0000-0000-0000-00000000000a\''
\set sam '\'b0000000-0000-0000-0000-00000000000b\''
\set eve '\'e0000000-0000-0000-0000-00000000000e\''

-- The previous and the current month, on the household's clock.
select
  (date_trunc('month', private.today()) - interval '1 month')::date as prev,
  date_trunc('month', private.today())::date as cur,
  (date_trunc('month', private.today()) + interval '1 month')::date as next
\gset

-- The household's clock is pinned on the 5th of this month: last month is
-- still open until midnight.
select set_config('squirl.today', (:'cur'::date + 4)::text, true) is not null as pinned \gset

insert into auth.users (id, email) values
  (:alex, 'alex@example.test'), (:sam, 'sam@example.test'), (:eve, 'eve@example.test');

-- Alex creates the household and invites Sam.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.create_household('Alex & Sam', 'Alex', array['Housing', 'Daily life'], 1000) as household \gset
select public.create_invite() as code \gset
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
select public.join_household(:'code', 'Sam') is not null as joined \gset

-- Last month, as Alex.
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.prepare_month(:'prev') as prev_id \gset
select is((select count(*) from public.lines)::int, 0, 'a first month starts empty');
select lives_ok(
  format($$ update public.months set split_mode = 'manual', comment = 'First month' where id = %L $$, :'prev_id'),
  'an open month can be changed'
);
insert into public.month_members (month_id, user_id, income, manual_share) values
  (:'prev_id', :alex, 2400, 60), (:'prev_id', :sam, 1850, 40);

insert into public.lines (id, month_id, category_id, label, kind, budget, comment, position, recurring)
select v.id::uuid, :'prev_id', s.id, v.label, v.kind, v.budget, v.comment, v.position, v.recurring
from (values
  ('10000000-0000-0000-0000-000000000001', 'Housing', 'Loans', 'charge', 0, 'Annual fee', 0, true),
  ('10000000-0000-0000-0000-000000000002', 'Daily life', 'Groceries', 'envelope', 400, null, 1, true),
  ('10000000-0000-0000-0000-000000000003', 'Daily life', 'Gift', 'envelope', 30, null, 2, false)
) as v(id, category, label, kind, budget, comment, position, recurring)
join public.categories s on s.name = v.category;

insert into public.lines (id, month_id, parent_id, label, budget, position) values
  ('20000000-0000-0000-0000-000000000001', :'prev_id', '10000000-0000-0000-0000-000000000001', 'Loan 1', 600, 0),
  ('20000000-0000-0000-0000-000000000002', :'prev_id', '10000000-0000-0000-0000-000000000001', 'Insurance', 50, 1);

insert into public.payments (line_id, amount, paid_on) values
  ('20000000-0000-0000-0000-000000000001', 600, :'prev'),
  ('20000000-0000-0000-0000-000000000002', 52.40, :'prev'),
  ('10000000-0000-0000-0000-000000000002', 380, :'prev'),
  ('10000000-0000-0000-0000-000000000002', -15, :'prev'),
  ('10000000-0000-0000-0000-000000000003', 30, :'prev');
insert into public.receipts (month_id, label, amount, received_on) values (:'prev_id', 'Health refund', 20, :'prev');

-- A member corrects the date of a payment.
select results_eq(
  format($$ update public.payments set paid_on = %L::date + 12 where line_id = '10000000-0000-0000-0000-000000000003' returning paid_on $$, :'prev'),
  format($$ values (%L::date + 12) $$, :'prev'), 'the date of a payment can be corrected in an open month'
);

-- Integrity rules.
select throws_ok(
  format($$ insert into public.lines (month_id, parent_id, label) values (%L, '20000000-0000-0000-0000-000000000001', 'Too deep') $$, :'prev_id'),
  '23514', 'A sub-line cannot have sub-lines', 'one level of sub-lines only'
);
select throws_ok(
  $$ insert into public.payments (line_id, amount) values ('10000000-0000-0000-0000-000000000001', 10) $$,
  '23514', 'A line with sub-lines has no payments of its own', 'no payment on a line with sub-lines'
);
select throws_ok(
  format($$ insert into public.lines (month_id, parent_id, label) values (%L, '10000000-0000-0000-0000-000000000002', 'Extra') $$, :'prev_id'),
  '23514', 'A line with sub-lines has no payments of its own', 'no sub-line under a line with payments'
);
select throws_ok(
  format($$ insert into public.receipts (month_id, label, amount) values (%L, 'Nothing', 0) $$, :'prev_id'),
  '23514', null, 'a receipt is positive'
);
select throws_ok(
  format($$ insert into public.payments (line_id, amount, created_by) values ('10000000-0000-0000-0000-000000000002', 5, %L) $$, :sam),
  '42501', null, 'a payment is recorded in the caller''s name'
);

-- Totals of last month: budget 600 + 50 + 400 + 30, paid 1047.40 - 20 received.
select results_eq(
  format('select budget, paid_lines, receipts, paid, delta, closed, locked from public.month_summaries where id = %L', :'prev_id'),
  $$ values (1080.00::numeric(12,2), 1047.40::numeric(12,2), 20.00::numeric(12,2), 1027.40::numeric(12,2), 52.60::numeric(12,2), false, false) $$,
  'month totals ignore the budget of a line with sub-lines and subtract receipts'
);
select is((select balance from public.household_treasury), 1000.00::numeric(12,2), 'an open month does not count in the treasury');

-- Sam prepares this month.
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
select public.prepare_month(:'cur') as cur_id \gset
select throws_ok(
  format('select public.prepare_month(%L)', :'cur'), 'P0001', 'This month already exists', 'a month is prepared once'
);
select results_eq(
  format($$ select l.label, l.budget, l.comment, p.label as parent from public.lines l
            left join public.lines p on p.id = l.parent_id where l.month_id = %L order by l.label $$, :'cur_id'),
  $$ values ('Groceries'::text, 400.00::numeric(12,2), null::text, null::text),
            ('Insurance', 50.00, null, 'Loans'),
            ('Loan 1', 600.00, null, 'Loans'),
            ('Loans', 0.00, null, null) $$,
  'recurring lines and their sub-lines are copied, without comments'
);
select is(
  (select count(*) from public.lines l join public.categories s on s.id = l.category_id where l.month_id = :'cur_id' and l.parent_id is null)::int,
  2, 'copied lines keep their category'
);
select is(
  (select count(*) from public.payments p join public.lines l on l.id = p.line_id where l.month_id = :'cur_id')::int,
  0, 'payments are not copied'
);
select results_eq(
  format('select split_mode, comment from public.months where id = %L', :'cur_id'),
  $$ values ('manual'::text, null::text) $$,
  'the split mode is copied, the comment is not'
);
select results_eq(
  format('select user_id, income, manual_share from public.month_members where month_id = %L order by manual_share desc', :'cur_id'),
  format($$ values (%L::uuid, null::numeric(12,2), 60.00::numeric(5,2)), (%L::uuid, null, 40.00) $$, :alex, :sam),
  'manual shares are copied, incomes are not'
);

-- Up to the 5th at midnight, last month stays open next to this one.
select results_eq(
  format('select closed, locked from public.month_summaries where id = %L', :'prev_id'),
  $$ values (false, false) $$, 'preparing a month does not close the previous one'
);
select lives_ok(
  format($$ update public.months set comment = 'Late debit' where id = %L $$, :'prev_id'),
  'a late debit still goes into last month until the 5th'
);

-- From the 6th, last month is closed and locked.
select set_config('squirl.today', (:'cur'::date + 5)::text, true) is not null as pinned \gset
select results_eq(
  format('select closed, locked from public.month_summaries where id = %L', :'prev_id'),
  $$ values (true, true) $$, 'a month is locked from the 6th of the next month'
);
select results_eq(
  format('select closed, locked from public.month_summaries where id = %L', :'cur_id'),
  $$ values (false, false) $$, 'the current month stays open'
);
select is((select balance from public.household_treasury), 1052.60::numeric(12,2), 'the delta of a closed month goes to the treasury');

select throws_ok(
  $$ insert into public.payments (line_id, amount) values ('10000000-0000-0000-0000-000000000002', 10) $$,
  '42501', null, 'no payment in a locked month'
);
select is_empty(
  $$ update public.lines set budget = 999 where id = '10000000-0000-0000-0000-000000000002' returning id $$,
  'lines of a locked month cannot change'
);
select is_empty(
  $$ update public.payments set paid_on = paid_on - 1 where line_id = '10000000-0000-0000-0000-000000000002' returning id $$,
  'payments of a locked month cannot be corrected'
);
select is_empty(
  $$ delete from public.payments p using public.lines l where l.id = p.line_id and l.label = 'Gift' returning p.id $$,
  'payments of a locked month cannot be removed'
);
select is_empty(
  format($$ update public.months set comment = 'Late' where id = %L returning id $$, :'prev_id'),
  'a locked month cannot change'
);
select throws_ok(
  format($$ update public.months set unlocked_until = now() + interval '1 day' where id = %L $$, :'prev_id'),
  '42501', null, 'the lock cannot be lifted by hand'
);

-- Treasury moves follow the lock of the month of their date.
select throws_ok(
  format($$ insert into public.treasury_moves (household_id, direction, label, amount, occurred_on) values (%L, 'out', 'Late', 10, %L) $$, :'household', :'prev'),
  '42501', null, 'no treasury move dated in a locked month'
);
select lives_ok(
  format($$ insert into public.treasury_moves (household_id, direction, label, amount, occurred_on) values (%L, 'out', 'Weekend', 100, %L) $$, :'household', :'cur'),
  'a treasury move in the current month'
);
select is((select balance from public.household_treasury), 952.60::numeric(12,2), 'withdrawals reduce the treasury');

-- Only the creator unlocks.
select throws_ok(
  format('select public.unlock_month(%L)', :'prev_id'), '42501', null, 'only the creator can unlock'
);
select throws_ok(
  format('select public.unlock_month(%L)', :'cur_id'), '42501', null, 'only the creator can unlock, whatever the month'
);
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select throws_ok(
  format('select public.unlock_month(%L)', :'cur_id'), 'P0001', 'This month is not locked', 'an open month needs no unlock'
);
-- An unlock lasts until midnight on the real clock, so the pinned date must not
-- be behind it; it stays on the 6th or later, where last month is closed.
select set_config('squirl.today', greatest(
  :'cur'::date + 5, (now() at time zone 'Europe/Paris')::date
)::text, true) is not null as pinned \gset
select ok(
  public.unlock_month(:'prev_id', 'Forgot a payment') > now(), 'the creator unlocks until midnight'
);
select results_eq(
  format('select unlocked_by, reason, relocked_at is null from public.month_unlocks where month_id = %L', :'prev_id'),
  format($$ values (%L::uuid, 'Forgot a payment'::text, true) $$, :alex),
  'the unlock is recorded'
);
select lives_ok(
  $$ insert into public.payments (line_id, amount) values ('10000000-0000-0000-0000-000000000002', 10) $$,
  'an unlocked month accepts payments'
);
select isnt_empty(
  $$ update public.payments set paid_on = paid_on where line_id = '10000000-0000-0000-0000-000000000002' returning id $$,
  'payments of an unlocked month can be corrected again'
);

-- Sam sees the unlock too and benefits from it.
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
select results_eq(
  format('select closed, locked from public.month_summaries where id = %L', :'prev_id'),
  $$ values (true, false) $$, 'an unlocked month is closed but not locked'
);
select is((select balance from public.household_treasury), 942.60::numeric(12,2), 'a correction in an unlocked month updates the treasury');

-- Alex locks it again.
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.relock_month(:'prev_id');
select throws_ok(
  $$ insert into public.payments (line_id, amount) values ('10000000-0000-0000-0000-000000000002', 10) $$,
  '42501', null, 'a relocked month refuses payments again'
);
select is(
  (select count(*) from public.month_unlocks where relocked_at is not null)::int, 1, 'the relock is recorded'
);

-- A month closes on its own date, whether or not a later month exists.
select ok(not private.month_closed(:'household'::uuid, :'next'), 'next month is not closed');
select set_config('squirl.today', (:'next'::date + interval '1 month 5 days')::date::text, true) is not null as pinned \gset
select ok(private.month_closed(:'household'::uuid, :'next'), 'a month closes without a month after it');
select set_config('squirl.today', (:'next'::date + interval '1 month 4 days')::date::text, true) is not null as pinned \gset
select ok(not private.month_closed(:'household'::uuid, :'next'), 'a month is still open on the 5th of the next month');
select set_config('squirl.today', (:'cur'::date + 5)::text, true) is not null as pinned \gset

-- Outsiders see nothing.
select set_config('request.jwt.claims', json_build_object('sub', :eve)::text, true);
select is_empty('select * from public.lines', 'outsiders do not see lines');
select is_empty('select * from public.month_summaries', 'outsiders do not see totals');
reset role;

select * from finish();
rollback;
