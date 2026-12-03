-- Sub-lines added to a line that may already have payments.
begin;
select plan(9);

\set alex '\'a0000000-0000-0000-0000-00000000000a\''
\set eve '\'e0000000-0000-0000-0000-00000000000e\''

select date_trunc('month', private.today())::date as cur \gset

insert into auth.users (id, email) values (:alex, 'alex@example.test'), (:eve, 'eve@example.test');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.create_household('Home', 'Alex') is not null as created \gset
select public.prepare_month(:'cur') as month_id \gset

insert into public.lines (id, month_id, label, kind, budget) values
  ('10000000-0000-0000-0000-000000000001', :'month_id', 'Loans', 'charge', 1050),
  ('10000000-0000-0000-0000-000000000002', :'month_id', 'Insurance', 'charge', 22);
insert into public.payments (line_id, amount) values ('10000000-0000-0000-0000-000000000001', 1050);

select public.add_sub_line('10000000-0000-0000-0000-000000000001', ' Main loan ', 870, 'Other') as first_id \gset

select results_eq(
  $$ select label, budget, position from public.lines
     where parent_id = '10000000-0000-0000-0000-000000000001' order by position $$,
  $$ values ('Other'::text, 1050.00::numeric(12,2), 0), ('Main loan', 870.00, 1) $$,
  'the payments of the line move onto an "Other" sub-line that keeps its budget'
);
select is(
  (select count(*) from public.payments p join public.lines l on l.id = p.line_id where l.label = 'Other')::int,
  1, 'the payment now belongs to the "Other" sub-line'
);
select is_empty(
  $$ select 1 from public.payments where line_id = '10000000-0000-0000-0000-000000000001' $$,
  'the line keeps no payment of its own'
);

select lives_ok(
  $$ select public.add_sub_line('10000000-0000-0000-0000-000000000001', 'Loan 2', 68) $$,
  'a second sub-line is simply added'
);
select is(
  (select count(*) from public.lines where parent_id = '10000000-0000-0000-0000-000000000001')::int,
  3, 'no second "Other" sub-line'
);

select lives_ok(
  $$ select public.add_sub_line('10000000-0000-0000-0000-000000000002', 'Alex') $$,
  'a line without payments gets its first sub-line directly'
);
select is(
  (select count(*) from public.lines where parent_id = '10000000-0000-0000-0000-000000000002')::int,
  1, 'only the requested sub-line'
);

select throws_ok(
  format('select public.add_sub_line(%L, %L)', :'first_id', 'Too deep'),
  '23514', 'A sub-line cannot have sub-lines', 'one level only'
);

-- Another household cannot reach the line.
select set_config('request.jwt.claims', json_build_object('sub', :eve)::text, true);
select throws_ok(
  $$ select public.add_sub_line('10000000-0000-0000-0000-000000000002', 'Intruder') $$,
  'P0002', 'Unknown line', 'outsiders cannot add sub-lines'
);
reset role;

select * from finish();
rollback;
