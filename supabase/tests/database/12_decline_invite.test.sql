-- Declining an invitation (N11) and cancelling one.
begin;
select plan(16);

\set alex '\'a0000000-0000-0000-0000-00000000000a\''
\set sam '\'b0000000-0000-0000-0000-00000000000b\''

insert into auth.users (id, email) values
  (:alex, 'alex@example.test'), (:sam, 'sam@example.test');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.create_household('Foyer Alex', 'Alex', p_planned_name => 'Camille') as household \gset
select public.create_invite() as code \gset

-- Signed out, the invited person declines.
reset role;
delete from private.notifications;
set local role anon;
select set_config('request.jwt.claims', '{}', true);
select is(public.decline_invite(upper(:'code')), true, 'anyone holding the code declines it, signed out too');
select is_empty(format('select * from public.invite_preview(%L)', :'code'), 'a declined code shows nothing');
select is(public.decline_invite(:'code'), false, 'a code is declined once');
select is(public.decline_invite('acorn-oak-fern-1234'), false, 'an unknown code declines nothing');

reset role;
select results_eq(
  $$ select user_id, type, month, data ->> 'household' from private.notifications $$,
  format($$ values (%L::uuid, 'N11', null::date, 'Foyer Alex') $$, :alex),
  'N11: the household''s members hear of it, once'
);
select is(private.notification_topic('N11'), 'member_joined', 'N11 follows the "member joins" setting');
select isnt(
  (select declined_at from public.invites where code = :'code'), null, 'the decline is dated'
);

-- Nobody can join with it any more.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
select throws_ok(
  format('select public.join_household(%L, %L)', :'code', 'Sam'),
  'P0001', 'Invalid or expired invitation', 'a declined code cannot be used'
);

-- The household sees when its invitation was declined.
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select results_eq(
  $$ select code, declined_at is not null from public.invites $$,
  format($$ values (%L, true) $$, :'code'),
  'members read the declined invitation'
);
select is_empty(
  $$ select * from public.invites where declined_at is null $$,
  'no valid invitation is left'
);

-- A new code replaces the declined one.
select public.create_invite() as code2 \gset
select results_eq(
  $$ select count(*)::int from public.invites $$, $$ values (1) $$,
  'creating a code deletes the declined one'
);

-- Signed in without a household, the invited person declines the new code.
reset role;
delete from private.notifications;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
select is(public.decline_invite(:'code2'), true, 'a signed-in account declines too');
reset role;
select results_eq(
  $$ select count(*)::int from private.notifications where type = 'N11' $$, $$ values (1) $$,
  'one N11 per declined code'
);

-- Cancelling: the members delete their unused codes, nobody is notified.
delete from private.notifications;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.create_invite() as code3 \gset
delete from public.invites where used_at is null;
select is_empty(format('select * from public.invite_preview(%L)', :'code3'), 'a cancelled code shows nothing');
select is(public.decline_invite(:'code3'), false, 'a cancelled code cannot be declined');
reset role;
select is_empty($$ select * from private.notifications $$, 'cancelling notifies nobody');

select * from finish();
rollback;
