-- Households, members and invitations.
begin;
select plan(28);

\set alex '\'a0000000-0000-0000-0000-00000000000a\''
\set sam '\'b0000000-0000-0000-0000-00000000000b\''
\set eve '\'e0000000-0000-0000-0000-00000000000e\''

insert into auth.users (id, email) values
  (:alex, 'alex@example.test'), (:sam, 'sam@example.test'), (:eve, 'eve@example.test');

-- Anonymous visitors see nothing.
set local role anon;
select throws_ok('select * from public.households', '42501', null, 'anon cannot read households');
select throws_ok(
  $$ select public.create_household('Home', 'Anon') $$, '42501', null,
  'anon cannot create a household'
);
reset role;

-- Alex creates a household.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);

select isnt(
  public.create_household('Alex & Sam', ' Alex ', array['Housing', 'Bills', ' ']),
  null, 'create_household returns the new id'
);
select results_eq(
  'select name, position from public.categories order by position',
  $$ values ('Housing'::text, 0), ('Bills', 1) $$,
  'non-blank categories are created in order'
);
select results_eq(
  'select display_name from public.household_members',
  $$ values ('Alex'::text) $$,
  'the creator is the first member, name trimmed'
);
select throws_ok(
  $$ select public.create_household('Again', 'Alex') $$, 'P0001', 'Already a member of a household',
  'an account belongs to one household only'
);
select throws_ok(
  $$ insert into public.household_members (household_id, user_id, display_name)
     select household_id, 'e0000000-0000-0000-0000-00000000000e', 'Eve' from public.household_members $$,
  '42501', null, 'members cannot be added directly'
);

select matches(public.create_invite(), '^[a-z]+-[a-z]+-[a-z]+-[1-9][0-9]{3}$', 'invite codes are readable: three words and four digits');
select is((select count(*) from public.invites)::int, 1, 'the invite is visible to its household');

-- A new invite replaces the unused one.
select public.create_invite() as code \gset
select is((select count(*) from public.invites)::int, 1, 'creating an invite revokes the previous one');
reset role;

-- Anyone holding the code sees who invites them, and nothing else.
set local role anon;
select results_eq(
  format('select household_name, inviter_name, planned_name, months from public.invite_preview(%L)', upper(:'code')),
  $$ values ('Alex & Sam'::text, 'Alex'::text, null::text, 0) $$,
  'invite_preview shows the household and the inviter'
);
select is_empty($$ select * from public.invite_preview('acorn-oak-000') $$, 'unknown codes show nothing');
reset role;

-- Eve, outside the household, sees nothing of it.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :eve)::text, true);
select is_empty('select * from public.households', 'outsiders do not see the household');
select is_empty('select * from public.invites', 'outsiders do not see invites');
select is_empty('select * from public.categories', 'outsiders do not see categories');
select throws_ok('select public.create_invite()', '42501', null, 'outsiders cannot invite');

-- Sam joins with the code.
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
select isnt(public.join_household(:'code', 'Sam'), null, 'join_household returns the household');
select is((select count(*) from public.household_members)::int, 2, 'both members are visible');
select is_empty(
  format('select * from public.invite_preview(%L)', :'code'), 'a used code shows nothing'
);
select is_empty(
  $$ update public.household_members set display_name = 'Bob'
     where user_id = 'a0000000-0000-0000-0000-00000000000a' returning user_id $$,
  'members cannot rename each other'
);
select isnt_empty(
  $$ update public.household_members set display_name = 'Samuel'
     where user_id = 'b0000000-0000-0000-0000-00000000000b' returning user_id $$,
  'members rename themselves'
);
select throws_ok('select public.create_invite()', 'P0001', 'The household is full', 'two members at most');

-- The code cannot be used twice.
select set_config('request.jwt.claims', json_build_object('sub', :eve)::text, true);
select throws_ok(
  format('select public.join_household(%L, %L)', :'code', 'Eve'),
  'P0001', 'Invalid or expired invitation', 'a code is single use'
);
reset role;

-- An expired code is refused.
insert into public.invites (code, household_id, expires_at)
select 'old-code-123', household_id, now() - interval '1 minute' from public.household_members where user_id = :alex;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :eve)::text, true);
select throws_ok(
  $$ select public.join_household('old-code-123', 'Eve') $$,
  'P0001', 'Invalid or expired invitation', 'an expired code is refused'
);

-- The creator leaves: Sam becomes the creator. Then Sam leaves: everything goes.
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select lives_ok('select public.leave_household()', 'a member can leave');
reset role;
select is(
  (select h.created_by from public.households h join public.household_members m on m.household_id = h.id where m.user_id = :sam),
  :sam::uuid, 'the remaining member becomes creator'
);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
select lives_ok('select public.leave_household()', 'the last member can leave');
reset role;
select is(
  (select count(*) from public.households where name = 'Alex & Sam' and created_by = :sam)::int,
  0, 'the last member to leave deletes the household'
);

select * from finish();
rollback;
