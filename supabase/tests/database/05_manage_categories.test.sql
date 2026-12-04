-- Managing categories: unique names, usage, order and deletion.
begin;
select plan(16);

set constraints all immediate;

\set alex '\'a0000000-0000-0000-0000-00000000000a\''
\set eve '\'e0000000-0000-0000-0000-00000000000e\''

select
  (date_trunc('month', private.today()) - interval '1 month')::date as prev,
  date_trunc('month', private.today())::date as cur
\gset

-- The household's clock is pinned on the 5th: last month is still open.
select set_config('squirl.today', (:'cur'::date + 4)::text, true) is not null as pinned \gset

insert into auth.users (id, email) values (:alex, 'alex@example.test'), (:eve, 'eve@example.test');

set local role authenticated;

-- Eve's household, to check that nothing crosses households.
select set_config('request.jwt.claims', json_build_object('sub', :eve)::text, true);
select public.create_household('Eve', 'Eve', p_categories => array['Eve only']) is not null as eve_home \gset
select id as eve_category from public.categories \gset

-- Alex's household: last month (locked from the 6th) and this month.
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.create_household('Alex', 'Alex', p_categories => array['Housing', 'Daily life', 'Kids']) is not null as alex_home \gset
select id as housing from public.categories where name = 'Housing' \gset
select id as daily from public.categories where name = 'Daily life' \gset
select id as kids from public.categories where name = 'Kids' \gset

select public.prepare_month(:'prev') as prev_id \gset
insert into public.lines (month_id, category_id, label, recurring) values
  (:'prev_id', :'kids', 'Nursery', true),
  (:'prev_id', :'kids', 'Clothes', true),
  (:'prev_id', :'housing', 'Rent', true);
select public.prepare_month(:'cur') as cur_id \gset
-- From the 6th, last month is closed.
select set_config('squirl.today', (:'cur'::date + 5)::text, true) is not null as pinned \gset

select ok(private.month_locked((select household_id from public.months where id = :'prev_id'), :'prev'),
  'last month is locked');

-- Unique names.
select throws_ok(
  $$ insert into public.categories (household_id, name, position)
     select household_id, ' housing ', 9 from public.categories limit 1 $$,
  '23505', null, 'a name already used, whatever its case and spaces, is refused'
);
select lives_ok(
  $$ insert into public.categories (household_id, name, position)
     select household_id, 'Car', 3 from public.categories limit 1 $$,
  'a new name is accepted'
);
select lives_ok(
  $$ insert into public.categories (household_id, name, position)
     select household_id, 'Eve only', 4 from public.categories limit 1 $$,
  'another household''s name can be reused'
);

-- Usage: months, locked months, lines (sub-lines aside).
select results_eq(
  format(
    $$ select months, locked_months, lines from public.category_usage() where category_id = %L $$,
    :'kids'
  ),
  $$ values (2, 1, 4) $$,
  'usage counts the months, the locked ones and the lines'
);
select results_eq(
  format(
    $$ select months, locked_months, lines from public.category_usage() where category_id = %L $$,
    :'daily'
  ),
  $$ values (0, 0, 0) $$,
  'an unused category has no usage'
);
select is(
  (select count(*) from public.category_usage() where category_id = :'eve_category')::int, 0,
  'usage leaves other households out'
);

-- Order.
select lives_ok(
  format($$ select public.reorder_categories(array[%L, %L, %L]::uuid[]) $$, :'kids', :'housing', :'daily'),
  'categories can be reordered'
);
select results_eq(
  $$ select name from public.categories where name in ('Housing', 'Daily life', 'Kids') order by position $$,
  $$ values ('Kids'::text), ('Housing'), ('Daily life') $$,
  'the new order is kept'
);

-- Deletion.
select throws_ok(
  format($$ select public.delete_category(%L, %L) $$, :'kids', :'eve_category'),
  'P0002', 'Unknown target category', 'lines cannot move to another household''s category'
);
select throws_ok(
  format($$ select public.delete_category(%L) $$, :'eve_category'),
  'P0002', 'Unknown category', 'another household''s category cannot be deleted'
);
select lives_ok(
  format($$ select public.delete_category(%L, %L) $$, :'kids', :'daily'),
  'a category is deleted, its lines moved'
);
select is(
  (select count(*) from public.lines where category_id = :'daily')::int, 4,
  'its lines moved, in every month'
);
select is(
  (select count(*) from public.lines where month_id = :'prev_id' and category_id = :'daily')::int, 2,
  'locked months included'
);
select lives_ok(
  format($$ select public.delete_category(%L) $$, :'housing'),
  'a category is deleted, its lines left without category'
);
select is(
  (select count(*) from public.lines where category_id is null and label = 'Rent')::int, 2,
  'its lines have no category any more'
);

select * from finish();
rollback;
