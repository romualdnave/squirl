-- The sender is woken up with the secret only the database and it know.
begin;
select plan(8);

\set alex '\'a0000000-0000-0000-0000-00000000000a\''

insert into auth.users (id, email) values (:alex, 'alex@example.test');
delete from net.http_request_queue;
delete from private.settings where key = 'push_url';

select ok(
  (select value ~ '^[0-9a-f]{64}$' from private.settings where key = 'push_secret'),
  'a random secret is kept in the database'
);
select value as secret from private.settings where key = 'push_secret' \gset

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select throws_ok($$ select * from private.settings $$, '42501', null, 'members cannot read it');
select throws_ok($$ select private.push_now() $$, '42501', null, 'nor wake the sender up');

-- A test notification, without the sender's address: nothing is called.
select public.save_push_subscription('https://fcm.googleapis.com/alex-phone', 'BKey', 'auth1', 'Android · Chrome');
select lives_ok(
  $$ select public.send_test_notification('https://fcm.googleapis.com/alex-phone') $$,
  'a test notification is kept until the sender is known'
);
reset role;
select is_empty($$ select * from net.http_request_queue $$, 'no call without the sender''s address');

-- With it, the test notification wakes the sender up at once, with the secret.
insert into private.settings (key, value) values ('push_url', 'https://sender.example.test/push');
set local role authenticated;
select public.send_test_notification('https://fcm.googleapis.com/alex-phone');
reset role;
select results_eq(
  $$ select url, headers ->> 'x-push-secret' from net.http_request_queue $$,
  format($$ values ('https://sender.example.test/push', %L) $$, :'secret'),
  'a test notification leaves at once, the secret in a header'
);

-- So does the scheduler's tick, for what is due.
delete from net.http_request_queue;
select private.push_tick(now() + interval '1 minute');
select results_eq(
  $$ select url, headers ->> 'x-push-secret' from net.http_request_queue $$,
  format($$ values ('https://sender.example.test/push', %L) $$, :'secret'),
  'the scheduler calls the sender with the secret'
);

-- Nothing due: no call.
update private.notifications set sent_at = now();
delete from net.http_request_queue;
select private.push_tick(now() + interval '1 minute');
select is_empty($$ select * from net.http_request_queue $$, 'nothing due, no call');

select * from finish();
rollback;
