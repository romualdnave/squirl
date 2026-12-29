-- Push notifications: devices, settings, outbox and what the sender receives.
begin;
select plan(23);

\set alex '\'a0000000-0000-0000-0000-00000000000a\''
\set sam '\'b0000000-0000-0000-0000-00000000000b\''

-- As on a project where the sender has never run.
delete from private.push_keys;

insert into auth.users (id, email, raw_user_meta_data) values
  (:alex, 'alex@example.test', '{"locale": "en"}'),
  (:sam, 'sam@example.test', '{}');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);

-- Devices
select lives_ok(
  $$ select public.save_push_subscription('https://fcm.googleapis.com/alex-phone', 'BKey', 'auth1', 'Android · Chrome') $$,
  'a member saves this device'
);
select lives_ok(
  $$ select public.save_push_subscription('https://fcm.googleapis.com/alex-phone', 'BKey2', 'auth2', 'Android · Chrome') $$,
  'saving the same device again updates it'
);
select results_eq(
  $$ select count(*)::int, max(p256dh) from public.push_subscriptions $$,
  $$ values (1, 'BKey2') $$,
  'one row per device'
);
select throws_ok(
  $$ insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://fcm.googleapis.com/x', 'k', 'a') $$,
  '42501', null, 'devices are saved through the function only'
);
select throws_ok(
  $$ select public.save_push_subscription('http://fcm.googleapis.com/plain', 'k', 'a') $$,
  '23514', null, 'a push endpoint is https'
);
select lives_ok(
  $$ select public.save_push_subscription('https://fcm.googleapis.com/alex-laptop', 'BKey3', 'auth3') $$,
  'a second device'
);

select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
select is((select count(*)::int from public.push_subscriptions), 0, 'a member sees only their devices');
select lives_ok(
  $$ select public.save_push_subscription('https://fcm.googleapis.com/alex-laptop', 'BKey4', 'auth4') $$,
  'whoever signs in last on a device takes it'
);
select is((select count(*)::int from public.push_subscriptions), 1, 'the device is now Sam''s');
select throws_ok(
  $$ select public.send_test_notification('https://fcm.googleapis.com/alex-phone') $$,
  'P0002', null, 'a test notification only goes to one''s own device'
);

-- Settings
select is(
  public.set_notification_muted('{operation, operation}'), '{operation}',
  'a member mutes a type'
);
select throws_ok(
  $$ select public.set_notification_muted('{nonsense}') $$,
  '23514', null, 'only known types'
);
select throws_ok(
  $$ update public.notification_settings set muted = '{}' $$,
  '42501', null, 'settings change through the function only'
);

-- The sender's functions are not for members.
select throws_ok($$ select public.push_claim() $$, '42501', null, 'members cannot claim notifications');
select throws_ok($$ select * from public.push_keys() $$, '42501', null, 'members cannot read the private key');
select is(public.push_public_key(), null, 'no public key before the sender has run');

select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select lives_ok(
  $$ select public.send_test_notification('https://fcm.googleapis.com/alex-phone') $$,
  'a member asks for a test notification on this device'
);

-- The sender
reset role;
set local role service_role;

select public.store_push_keys('BPublic1', '{"d": "one"}');
select public.store_push_keys('BPublic2', '{"d": "two"}');
select is(
  (select public_key from public.push_keys()), 'BPublic1',
  'the first key pair stored is kept'
);

reset role;
-- Sam muted operations; two entries of Alex's, two minutes apart at most, go together.
insert into private.notifications (user_id, type, data, group_key, wait, created_at) values
  (:sam, 'N3', '{"n": 1}', 'N3:alex', '2 minutes', now() - interval '3 minutes'),
  (:alex, 'N3', '{"n": 2}', 'N3:sam', '2 minutes', now() - interval '3 minutes'),
  (:alex, 'N3', '{"n": 3}', 'N3:sam', '2 minutes', now() - interval '1 minute');

set local role service_role;
select results_eq(
  $$ select lang, jsonb_array_length(subscriptions), notifications -> 0 ->> 'type'
     from public.push_claim() $$,
  $$ values ('en', 1, 'test') $$,
  'only the test notification is due, for the asking device, in the recipient''s language'
);
select is(
  (select count(*)::int from public.push_claim(now() + interval '30 seconds')),
  0, 'grouped entries wait two minutes after the latest one'
);
select results_eq(
  $$ select jsonb_array_length(notifications), jsonb_array_length(subscriptions)
     from public.push_claim(now() + interval '61 seconds') $$,
  $$ values (2, 1) $$,
  'then they leave together; Sam''s muted operation is dropped'
);

reset role;
select is(
  (select count(*)::int from private.notifications where sent_at is null),
  0, 'everything due was taken once'
);
select lives_ok($$ select private.push_tick() $$, 'the tick does nothing without the sender''s address');

select * from finish();
rollback;
