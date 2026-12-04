-- Categories: the renamed table, its access rules and the line check.
begin;
select plan(10);

set constraints all immediate;

\set alex '\'a0000000-0000-0000-0000-00000000000a\''
\set eve '\'e0000000-0000-0000-0000-00000000000e\''

select has_table('public', 'categories', 'the categories table exists');
select hasnt_table('public', 'sections', 'the old sections table is gone');
select has_column('public', 'lines', 'category_id', 'a line points to its category');
select hasnt_column('public', 'lines', 'section_id', 'the old column is gone');

insert into auth.users (id, email) values (:alex, 'alex@example.test'), (:eve, 'eve@example.test');

-- Two households, each with its own categories.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :eve)::text, true);
select public.create_household('Eve', 'Eve', p_categories => array['Eve only']) is not null as eve_home \gset
select id as eve_category from public.categories \gset

select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.create_household('Alex', 'Alex', p_categories => array['Housing']) is not null as alex_home \gset
select results_eq(
  'select name from public.categories',
  $$ values ('Housing'::text) $$,
  'a member sees only the categories of their household'
);
select id as housing from public.categories \gset

select public.prepare_month(date_trunc('month', private.today())::date) as month_id \gset

select lives_ok(
  format(
    $$ insert into public.lines (month_id, category_id, label) values (%L, %L, 'Rent') $$,
    :'month_id', :'housing'
  ),
  'a line can use a category of its household'
);
select throws_ok(
  format(
    $$ insert into public.lines (month_id, category_id, label) values (%L, %L, 'Intruder') $$,
    :'month_id', :'eve_category'
  ),
  '23514', 'Unknown category',
  'a line cannot use a category of another household'
);

-- Members manage their categories.
select lives_ok(
  $$ insert into public.categories (household_id, name, position)
     select household_id, 'Car', 1 from public.categories limit 1 $$,
  'a member adds a category'
);
select lives_ok(
  format($$ update public.categories set name = 'Home' where id = %L $$, :'housing'),
  'a member renames a category'
);
select results_eq(
  format(
    $$ select c.name from public.lines l join public.categories c on c.id = l.category_id where l.month_id = %L $$,
    :'month_id'
  ),
  $$ values ('Home'::text) $$,
  'a renamed category keeps its lines'
);

select * from finish();
rollback;
