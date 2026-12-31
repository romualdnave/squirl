-- Preparing a month with adjusted budgets and one-off lines taken back.
begin;
select plan(9);

\set alex '\'a0000000-0000-0000-0000-00000000000a\''
\set eve '\'e0000000-0000-0000-0000-00000000000e\''

select date_trunc('month', private.today())::date as cur \gset
select (:'cur'::date - interval '1 month')::date as prev, (:'cur'::date + interval '1 month')::date as next \gset

-- Early in the month, so that the month before is still open.
select set_config('squirl.today', (:'cur'::date + 2)::text, true) is not null as pinned \gset

insert into auth.users (id, email) values (:alex, 'alex@example.test'), (:eve, 'eve@example.test');

-- Another household, with a line that must stay out of reach.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :eve)::text, true);
select public.create_household('Away', 'Eve') as away \gset
select public.prepare_month(:'prev') as eve_prev \gset
insert into public.lines (id, month_id, label, budget, recurring) values
  ('90000000-0000-0000-0000-000000000001', :'eve_prev', 'Secret', 10, false);

select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.create_household('Home', 'Alex') as home \gset
select public.prepare_month(:'prev') as prev_id \gset

insert into public.lines (id, month_id, label, kind, budget, position, recurring) values
  ('10000000-0000-0000-0000-000000000001', :'prev_id', 'Loans', 'charge', 0, 0, true),
  ('10000000-0000-0000-0000-000000000002', :'prev_id', 'Power', 'charge', 80, 1, true),
  ('10000000-0000-0000-0000-000000000003', :'prev_id', 'Gifts', 'envelope', 0, 2, false),
  ('10000000-0000-0000-0000-000000000004', :'prev_id', 'Trip', 'envelope', 300, 3, false);
insert into public.lines (id, month_id, parent_id, label, budget, position) values
  ('20000000-0000-0000-0000-000000000001', :'prev_id', '10000000-0000-0000-0000-000000000001', 'Loan 1', 600, 0),
  ('20000000-0000-0000-0000-000000000002', :'prev_id', '10000000-0000-0000-0000-000000000001', 'Insurance', 50, 1),
  ('20000000-0000-0000-0000-000000000003', :'prev_id', '10000000-0000-0000-0000-000000000003', 'Kids', 100, 0);
reset role;
insert into public.lines (id, month_id, label, kind, budget, position, recurring) values
  ('10000000-0000-0000-0000-000000000005', :'prev_id', 'Catch-up', 'catchup', 40, 4, false);
set local role authenticated;

select throws_ok(
  format($$ select public.prepare_month(%L, '{"10000000-0000-0000-0000-000000000002": -1}') $$, :'cur'),
  '23514', null, 'a budget cannot be negative'
);
select is((select count(*) from public.months)::int, 1, 'and nothing is created');

select public.prepare_month(
  :'cur',
  '{"10000000-0000-0000-0000-000000000002": 95.5, "20000000-0000-0000-0000-000000000002": 45,
    "20000000-0000-0000-0000-000000000003": 120, "10000000-0000-0000-0000-000000000004": 1}',
  array['10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000005',
        '90000000-0000-0000-0000-000000000001']::uuid[]
) as cur_id \gset

select results_eq(
  format($$ select l.label, l.budget, l.previous_budget, p.label from public.lines l
            left join public.lines p on p.id = l.parent_id where l.month_id = %L order by l.label $$, :'cur_id'),
  $$ values ('Gifts'::text, 0.00::numeric(12,2), 100.00::numeric(12,2), null::text),
            ('Insurance', 45.00, 50.00, 'Loans'),
            ('Kids', 120.00, 100.00, 'Gifts'),
            ('Loan 1', 600.00, 600.00, 'Loans'),
            ('Loans', 0.00, 650.00, null),
            ('Power', 95.50, 80.00, null) $$,
  'budgets are adjusted, one-off lines are taken back with their sub-lines, and the rest stays out'
);
select ok(
  not (select recurring from public.lines where month_id = :'cur_id' and label = 'Gifts'),
  'a line taken back stays a one-off'
);
select is(
  (select budget from public.lines where id = '10000000-0000-0000-0000-000000000002'), 80.00,
  'the month before does not change'
);

-- The month after: the line taken back is not carried over by itself.
select public.prepare_month(:'next') as next_id \gset
select is(
  (select count(*) from public.lines where month_id = :'next_id' and label in ('Gifts', 'Kids'))::int,
  0, 'it is not copied again the month after'
);
select is(
  (select previous_budget from public.lines where month_id = :'next_id' and label = 'Power'),
  95.50, 'the previous budget is the one of the month just before'
);
insert into public.lines (month_id, label, budget) values (:'next_id', 'New', 20);
select is(
  (select previous_budget from public.lines where month_id = :'next_id' and label = 'New'),
  null, 'a new line has none'
);

reset role;
select ok(
  not has_function_privilege('anon', 'public.prepare_month(date, jsonb, uuid[])', 'execute'),
  'preparing a month needs an account'
);

select * from finish();
rollback;
