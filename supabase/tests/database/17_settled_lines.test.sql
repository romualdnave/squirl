-- Declaring a line paid, whatever was spent on it.
begin;
select plan(21);

\set alex '\'a0000000-0000-0000-0000-00000000000a\''
\set eve '\'e0000000-0000-0000-0000-00000000000e\''
\set nanny '\'10000000-0000-0000-0000-000000000001\''
\set power '\'10000000-0000-0000-0000-000000000002\''
\set food '\'10000000-0000-0000-0000-000000000003\''

select date_trunc('month', private.today())::date as cur \gset

insert into auth.users (id, email) values (:alex, 'alex@example.test'), (:eve, 'eve@example.test');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.create_household('Home', 'Alex') as home \gset
select public.prepare_month(:'cur') as month_id \gset

insert into public.lines (id, month_id, label, kind, budget) values
  (:nanny, :'month_id', 'Nanny', 'charge', 545),
  (:power, :'month_id', 'Power', 'charge', 80),
  (:food, :'month_id', 'Food', 'envelope', 400);
select is((select count(*) from public.lines where settled)::int, 0, 'a new line is not marked as paid');

-- A payment and the flag, together.
select public.settle_lines(array[:nanny]::uuid[], array[480], :'cur');
select results_eq(
  format('select amount, paid_on from public.payments where line_id = %L', :nanny),
  format('values (480.00::numeric(12,2), %L::date)', :'cur'),
  'the payment is added, on its date'
);
select ok((select settled from public.lines where id = :nanny), 'and the line is marked as paid');
select is((select budget from public.lines where id = :nanny), 545.00, 'its budget does not change');
select public.settle_lines(array[:nanny]::uuid[], array[545], :'cur');
select is((select sum(amount) from public.payments where line_id = :nanny), 480.00, 'a line already marked is not paid twice');

-- Without a payment.
select public.settle_lines(array[:power]::uuid[], array[0]);
select ok((select settled from public.lines where id = :power), 'a line can be marked as paid without any payment');
select is_empty(format('select 1 from public.payments where line_id = %L', :power), 'none is added');
update public.lines set settled = false where id = :power;
select ok(not (select settled from public.lines where id = :power), 'a line can be opened again');

-- All or nothing.
select throws_ok(
  format($$ select public.settle_lines(array[%L, 'ffffffff-0000-0000-0000-000000000000']::uuid[], array[80, 10]) $$, :power),
  'P0002', 'Unknown line', 'a line that is gone is refused'
);
select is_empty(format('select 1 from public.payments where line_id = %L', :power), 'and nothing is written for the other lines');

-- An envelope fills up, without ever being marked.
select public.settle_lines(array[:food]::uuid[], array[25]);
select results_eq(
  format('select l.settled, p.amount from public.lines l join public.payments p on p.line_id = l.id where l.id = %L', :food),
  'values (false, 25.00::numeric(12,2))',
  'an envelope only gets its payment'
);

-- Payments of a line marked as paid.
insert into public.payments (line_id, amount, label) values (:nanny, 40, 'Advance');
delete from public.payments where line_id = :nanny and label = 'Advance';
select ok((select settled from public.lines where id = :nanny), 'the line stays paid while it has a payment');
delete from public.payments where line_id = :nanny;
select ok(not (select settled from public.lines where id = :nanny), 'deleting the last one opens it again');

-- Sub-lines.
select public.settle_lines(array[:nanny]::uuid[], array[480]);
select public.add_sub_line(:nanny, 'Meals', 60, 'Other') as meals \gset
select results_eq(
  format('select label, settled from public.lines where parent_id = %L order by position', :nanny),
  $$ values ('Other'::text, true), ('Meals', false) $$,
  'the flag follows the payments onto the "Other" sub-line'
);
select ok(not (select settled from public.lines where id = :nanny), 'the line no longer carries it');
select throws_ok(
  format('select public.settle_lines(array[%L]::uuid[], array[1])', :nanny),
  '23514', 'This line cannot be marked as paid', 'a line with sub-lines is not marked itself'
);
select lives_ok(
  format('select public.settle_lines(array[%L]::uuid[], array[60])', :'meals'),
  'its sub-lines are'
);

-- The next month starts with nothing paid.
select public.prepare_month((:'cur'::date + interval '1 month')::date) as next_id \gset
select results_eq(
  format('select count(*)::int, count(*) filter (where settled)::int from public.lines where month_id = %L', :'next_id'),
  'values (5, 0)',
  'a prepared month copies the lines, none marked as paid'
);

-- Another household, and a locked month.
select set_config('request.jwt.claims', json_build_object('sub', :eve)::text, true);
select throws_ok(
  format('select public.settle_lines(array[%L]::uuid[], array[80])', :power),
  'P0002', 'Unknown line', 'outsiders cannot mark a line as paid'
);
reset role;
insert into public.months (id, household_id, month)
values ('20000000-0000-0000-0000-000000000001', :'home', (:'cur'::date - interval '3 months')::date);
insert into public.lines (id, month_id, label, budget)
values ('10000000-0000-0000-0000-000000000009', '20000000-0000-0000-0000-000000000001', 'Old', 50);
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select throws_ok(
  $$ select public.settle_lines(array['10000000-0000-0000-0000-000000000009']::uuid[], array[50]) $$,
  'P0002', 'Unknown line', 'nor anyone in a locked month'
);
select set_config('request.jwt.claims', null, true);
set local role anon;
select throws_ok(
  format('select public.settle_lines(array[%L]::uuid[], array[80])', :power),
  '42501', null, 'nor without signing in'
);
reset role;

select * from finish();
rollback;
