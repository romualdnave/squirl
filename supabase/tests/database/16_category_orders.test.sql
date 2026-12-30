-- Each member's own order of the categories.
begin;
select plan(13);

\set alex '\'a0000000-0000-0000-0000-00000000000a\''
\set sam '\'b0000000-0000-0000-0000-00000000000b\''
\set eve '\'e0000000-0000-0000-0000-00000000000e\''

insert into auth.users (id, email) values
  (:alex, 'alex@example.test'), (:sam, 'sam@example.test'), (:eve, 'eve@example.test');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :eve)::text, true);
select throws_ok(
  $$ select public.save_category_order('{}') $$,
  '42501', 'Not a member of a household', 'an order needs a household'
);
select public.create_household('Eve', 'Eve', p_categories => array['Eve only']) as eve_home \gset
select id as eve_category from public.categories \gset

select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.create_household('Alex', 'Alex', p_categories => array['Housing', 'Daily life', 'Kids']) as home \gset
select id as housing from public.categories where name = 'Housing' \gset
select id as daily from public.categories where name = 'Daily life' \gset
select id as kids from public.categories where name = 'Kids' \gset
reset role;
insert into public.household_members (household_id, user_id, display_name) values (:'home', :sam, 'Sam');
set local role authenticated;

-- Sam's order: another household's category and a repeated one are left out.
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
select is((select count(*) from public.category_orders)::int, 0, 'no order until one is chosen');
select lives_ok(
  format($$ select public.save_category_order(array[%L, %L, %L, %L, %L]::uuid[]) $$,
    :'kids', :'eve_category', :'housing', :'kids', :'daily'),
  'a member saves their order'
);
select is(
  (select category_ids from public.category_orders),
  array[:'kids', :'housing', :'daily']::uuid[],
  'it holds the household''s categories, once each'
);
select results_eq(
  $$ select name from public.categories order by position $$,
  $$ values ('Housing'::text), ('Daily life'), ('Kids') $$,
  'the household''s order is untouched'
);

-- Alex neither sees nor changes it.
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select is((select count(*) from public.category_orders)::int, 0, 'another member''s order is not readable');
select public.save_category_order(array[:'daily', :'housing', :'kids']::uuid[]);
select is(
  (select category_ids from public.category_orders),
  array[:'daily', :'housing', :'kids']::uuid[],
  'each member has their own'
);
select throws_ok(
  $$ update public.category_orders set category_ids = '{}' $$,
  '42501', null, 'an order is not changed directly'
);
select throws_ok(
  format($$ insert into public.category_orders (user_id) values (%L) $$, :eve),
  '42501', null, 'nor added directly'
);

select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
select is(
  (select category_ids from public.category_orders),
  array[:'kids', :'housing', :'daily']::uuid[],
  'Sam''s order did not change'
);
select public.save_category_order(array[:'housing', :'kids', :'daily']::uuid[]);
select is(
  (select category_ids from public.category_orders),
  array[:'housing', :'kids', :'daily']::uuid[],
  'a new order replaces the previous one'
);

set local role anon;
select throws_ok($$ select * from public.category_orders $$, '42501', null, 'signed out: no reading');
select throws_ok($$ select public.save_category_order('{}') $$, '42501', null, 'signed out: no saving');

select * from finish();
rollback;
