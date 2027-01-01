-- The history of notifications: what each member's list keeps, and who reads it.
begin;
select plan(24);

\set alex '\'a0000000-0000-0000-0000-00000000000a\''
\set sam '\'b0000000-0000-0000-0000-00000000000b\''

delete from private.notifications;

insert into auth.users (id, email) values (:alex, 'alex@example.test'), (:sam, 'sam@example.test');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.create_household('Home', 'Alex') as home \gset
reset role;
insert into public.household_members (household_id, user_id, display_name) values (:'home', :sam, 'Sam');
delete from private.notifications;

-- Neither member has a device: the list fills all the same.
create function pg_temp.queue(p_user uuid, p_type text, p_month date, p_data jsonb, p_age interval default '1 hour')
returns void language sql as $$
  insert into private.notifications (user_id, type, month, data, created_at)
  values (p_user, p_type, p_month, p_data, now() - p_age);
$$;

select pg_temp.queue(:alex, 'N3', '2026-12-01', '{"author":"Sam","label":"Bread","amount":300,"kind":"expense"}', '3 hours');
select pg_temp.queue(:alex, 'N3', '2026-12-01', '{"author":"Sam","label":"Milk","amount":200,"kind":"expense"}', '2 hours');
select pg_temp.queue(:alex, 'R6', '2026-12-01', '{"rest":1000}');
select pg_temp.queue(:alex, 'R6', '2027-01-01', '{"rest":4000}');
select pg_temp.queue(:alex, 'N1', null, '{"name":"Sam","household":"Home"}');
select pg_temp.queue(:alex, 'test', null, '{}');
select pg_temp.queue(:sam, 'N2', '2026-11-01', '{"delta":0,"treasury":0}');

select is_empty(
  $$ select * from public.push_claim(now()) $$,
  'nothing goes to the sender without a device'
);
select is(
  (select count(*) from public.notices where user_id = :alex)::int, 4,
  'one notice for the entries sent together, and one per other subject; none for a test'
);
select results_eq(
  $$ select jsonb_path_query(entries, '$[*].label') #>> '{}' from public.notices where type = 'N3' $$,
  $$ values ('Bread'), ('Milk') $$,
  'the entries keep what each one says, oldest first'
);
select is((select count(*) from public.notices where user_id = :sam)::int, 1, 'each member has their own');
select is((select count(*) from public.notices where read_at is not null)::int, 0, 'unread at first');

-- The next reminder about the same month takes the previous one's place.
select pg_temp.queue(:alex, 'R6', '2026-12-01', '{"rest":900,"last":true}');
select public.push_claim(now() + interval '1 day');
select results_eq(
  format('select month, entries from public.notices where user_id = %L and type = %L order by month', :alex, 'R6'),
  $$ values ('2026-12-01'::date, '[{"rest":900,"last":true}]'::jsonb), ('2027-01-01', '[{"rest":4000}]') $$,
  'only the last reminder about a month stays'
);

-- Entries sent at another time make another notice.
select pg_temp.queue(:alex, 'N3', '2026-12-01', '{"author":"Sam","label":"Eggs","amount":400,"kind":"expense"}');
select public.push_claim(now() + interval '2 days');
select is((select count(*) from public.notices where type = 'N3')::int, 2, 'later entries are told apart');

-- A type turned off in the profile.
insert into public.notification_settings (user_id, muted) values (:alex, '{operation}');
select pg_temp.queue(:alex, 'N3', '2026-12-01', '{"author":"Sam","label":"Tea","amount":500,"kind":"expense"}');
select public.push_claim(now() + interval '3 days');
select is((select count(*) from public.notices where type = 'N3')::int, 2, 'a muted type is left out');

-- With a device, the sender gets the same as before.
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
values (:sam, 'https://fcm.googleapis.com/fcm/send/sam', 'key', 'auth');
select pg_temp.queue(:sam, 'N9', '2026-12-01', '{"name":"Alex","rest":100}');
select results_eq(
  $$ select user_id, notifications #>> '{0,type}', notifications #> '{0,data}' from public.push_claim(now() + interval '4 days') $$,
  format($$ values (%L::uuid, 'N9', '{"name":"Alex","rest":100}'::jsonb) $$, :sam),
  'a device still receives it'
);
select is((select count(*) from public.notices where user_id = :sam and type = 'N9')::int, 1, 'and the list keeps it');

-- Reading.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select is((select count(*) from public.notices)::int, 5, 'a member reads their own list only');
select public.read_notices((select max(created_at) from public.notices where type = 'N1'));
select is(
  (select count(*) from public.notices where read_at is null)::int, 2,
  'marked as read up to the latest one shown, not what arrived since'
);
select public.read_notices(now() + interval '10 days');
select is((select count(*) from public.notices where read_at is null)::int, 0, 'then all of it');
select throws_ok($$ update public.notices set read_at = null $$, '42501', null, 'not changed directly');
select throws_ok($$ delete from public.notices $$, '42501', null, 'nor deleted');
select throws_ok(
  format($$ insert into public.notices (user_id, type, entries) values (%L, 'N1', '[]') $$, :sam),
  '42501', null, 'nor written for someone'
);
select throws_ok($$ select private.purge_notices() $$, '42501', null, 'members do not run the cleanup');
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
select is((select count(*) from public.notices where read_at is null)::int, 2, 'the other member''s stay unread');
reset role;
set local role anon;
select throws_ok($$ select * from public.notices $$, '42501', null, 'signed out: no reading');
select throws_ok($$ select public.read_notices(now()) $$, '42501', null, 'signed out: no marking');
reset role;

-- Kept 90 days.
update public.notices set created_at = now() - interval '91 days' where type = 'N1';
update public.notices set created_at = now() - interval '89 days' where type = 'N2';
select is(private.purge_notices(), 1, 'older than 90 days: deleted');
select is((select count(*) from public.notices where type = 'N2')::int, 1, 'younger: kept');

-- Leaving the household empties the list.
delete from public.household_members where user_id = :alex;
select is((select count(*) from public.notices where user_id = :alex)::int, 0, 'gone with the household');
select is((select count(*) from public.notices where user_id = :sam)::int, 2, 'the other member keeps theirs');

select * from finish();
rollback;
