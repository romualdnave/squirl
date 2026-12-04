-- The planned member: declared before the invitation, then taken over on join.
begin;
select plan(21);

set constraints all immediate;

\set alex '\'a0000000-0000-0000-0000-00000000000a\''
\set sam '\'b0000000-0000-0000-0000-00000000000b\''
\set eve '\'e0000000-0000-0000-0000-00000000000e\''

select
  (date_trunc('month', private.today()) - interval '1 month')::date as prev,
  date_trunc('month', private.today())::date as cur
\gset

-- The household's clock is pinned on the 5th: last month is still open.
select set_config('squirl.today', (:'cur'::date + 4)::text, true) is not null as pinned \gset

insert into auth.users (id, email) values
  (:alex, 'alex@example.test'), (:sam, 'sam@example.test'), (:eve, 'eve@example.test');

set local role authenticated;

-- Eve's household, created with a planned member.
select set_config('request.jwt.claims', json_build_object('sub', :eve)::text, true);
select public.create_household('Eve', 'Eve', p_planned_name => ' Lou ') is not null as eve_home \gset
select results_eq(
  $$ select display_name from public.planned_members $$,
  $$ values ('Lou'::text) $$,
  'the planned member can be declared with the household'
);

-- Alex's household, without one.
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.create_household('Alex & Sam', 'Alex', p_planned_name => '  ') is not null as alex_home \gset
select is_empty($$ select * from public.planned_members $$,
  'a blank first name declares nobody, and other households'' planned members stay hidden');

select public.plan_member(' Sammy ') as planned \gset
select results_eq(
  $$ select display_name from public.planned_members $$,
  $$ values ('Sammy'::text) $$,
  'plan_member declares the planned member'
);
select is(public.plan_member('Sam'), :'planned'::uuid, 'plan_member again renames, keeping the id');
select results_eq(
  $$ select display_name from public.planned_members $$,
  $$ values ('Sam'::text) $$,
  'the new first name is kept'
);
select throws_ok(
  $$ select public.plan_member('   ') $$, '23514', null, 'a first name is needed'
);
select throws_ok(
  $$ insert into public.planned_members (household_id, display_name)
     select household_id, 'Other' from public.planned_members $$,
  '42501', null, 'the table is written only through the functions'
);

-- Last month (locked from the 6th) and this month, with the
-- planned member's income and manual share entered by Alex.
select public.prepare_month(:'prev') as prev_id \gset
insert into public.month_members (month_id, user_id, income, manual_share) values
  (:'prev_id', :alex, 2750, null),
  (:'prev_id', :'planned', 2250, 45);
select public.prepare_month(:'cur') as cur_id \gset
-- From the 6th, last month is closed.
select set_config('squirl.today', (:'cur'::date + 5)::text, true) is not null as pinned \gset
select ok(private.month_locked((select household_id from public.months where id = :'prev_id'), :'prev'),
  'last month is locked');
select results_eq(
  format($$ select user_id, income, manual_share from public.month_members where month_id = %L $$, :'cur_id'),
  format($$ values (%L::uuid, null::numeric, 45.00::numeric) $$, :'planned'),
  'preparing a month carries the planned member''s manual share, not the incomes'
);
insert into public.month_members (month_id, user_id, income) values (:'cur_id', :'planned', 2300)
  on conflict (month_id, user_id) do update set income = excluded.income;

-- The invitation shows the place that is ready, without any amount.
select public.create_invite() as code \gset
reset role;
set local role anon;
select results_eq(
  format('select * from public.invite_preview(%L)', :'code'),
  format(
    $$ values ('Alex & Sam'::text, 'Alex'::text, 'Sam'::text, 2, %L::date, %L::date, %L::date, %L::date) $$,
    :'prev', :'cur', :'prev', :'cur'
  ),
  'invite_preview shows the planned first name and the months ready'
);
reset role;
set local role authenticated;

-- Sam joins: the incomes entered for the place become theirs, locked month included.
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
select public.join_household(:'code', 'Sam') is not null as joined \gset
select is_empty($$ select * from public.planned_members $$, 'joining takes the planned member''s place');
select results_eq(
  format($$ select income from public.month_members where user_id = %L order by income $$, :sam),
  $$ values (2250.00::numeric), (2300.00::numeric) $$,
  'the incomes entered for the place are now Sam''s, in every month'
);
select is(
  (select count(*) from public.month_members where user_id = :'planned')::int, 0,
  'nothing stays under the placeholder'
);
select results_eq(
  format($$ select manual_share from public.month_members where user_id = %L and month_id = %L $$, :sam, :'prev_id'),
  $$ values (45.00::numeric) $$,
  'the manual share follows too'
);

-- A full household cannot plan anyone.
select throws_ok(
  $$ select public.plan_member('Kim') $$, 'P0001', 'The household is full', 'two members at most'
);

-- Joining without a planned member changes no income.
select set_config('request.jwt.claims', json_build_object('sub', :eve)::text, true);
select public.unplan_member();
select is_empty($$ select * from public.planned_members $$, 'unplan_member removes the planned member');
select public.unplan_member();
select pass('unplan_member without a planned member does nothing');

-- Other households cannot reach the planned member.
select public.plan_member('Lou') as eve_planned \gset
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.unplan_member();
select set_config('request.jwt.claims', json_build_object('sub', :eve)::text, true);
select results_eq(
  $$ select display_name from public.planned_members $$,
  $$ values ('Lou'::text) $$,
  'another household cannot remove it'
);

-- Outsiders cannot plan anyone.
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid())::text, true);
select throws_ok($$ select public.plan_member('Kim') $$, '42501', null, 'outsiders cannot plan anyone');

reset role;
set local role anon;
select throws_ok($$ select public.plan_member('Kim') $$, '42501', null, 'anonymous callers cannot plan anyone');
select throws_ok($$ select * from public.planned_members $$, '42501', null, 'anonymous callers read nothing');

select * from finish();
rollback;
