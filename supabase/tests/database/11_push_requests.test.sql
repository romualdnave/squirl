-- Push notifications, the requests: a member asks the other one for their
-- income (N8) or their share (N9), once a day, within their windows.
begin;
select plan(17);

\set alex '\'a0000000-0000-0000-0000-00000000000a\''
\set sam '\'b0000000-0000-0000-0000-00000000000b\''

-- Today is 10 December 2026; January 2027 is prepared.
select set_config('squirl.today', '2026-12-10', true);

insert into auth.users (id, email) values (:alex, 'alex@example.test'), (:sam, 'sam@example.test');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.create_household('Alex & Sam', 'Alex', '{Logement}') as household \gset
select public.create_invite() as code \gset
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
select public.join_household(:'code', 'Sam');
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.prepare_month('2027-01-01') as jan \gset
insert into public.lines (month_id, label, kind, budget) values (:'jan', 'Loyer', 'charge', 2160);
insert into public.month_members (month_id, user_id, income) values (:'jan', :alex, 2750);

reset role;
delete from private.notifications;
set local role authenticated;

-- N8
select isnt(
  public.request_reminder(:'jan', :sam, 'income'), null,
  'Alex asks Sam for their income'
);
reset role;
select results_eq(
  $$ select user_id, type, month, data ->> 'name' from private.notifications $$,
  format($$ values (%L::uuid, 'N8', '2027-01-01'::date, 'Alex') $$, :sam),
  'Sam hears it'
);
set local role authenticated;
select results_eq(
  $$ select kind, from_user, to_user, day from public.push_requests $$,
  format($$ values ('income', %L::uuid, %L::uuid, '2026-12-10'::date) $$, :alex, :sam),
  'both members see the request, to show when it was made'
);
select throws_ok(
  format($$ select public.request_reminder(%L, %L, 'income') $$, :'jan', :sam),
  'P0001', 'Already asked today', 'once a day'
);
select set_config('squirl.today', '2026-12-11', true);
select isnt(public.request_reminder(:'jan', :sam, 'income'), null, 'again the next day');
select set_config('squirl.today', '2026-12-29', true);
select throws_ok(
  format($$ select public.request_reminder(%L, %L, 'income') $$, :'jan', :sam),
  'P0001', 'This member cannot be asked', 'not once the daily reminders start, 3 days before the month'
);
select set_config('squirl.today', '2026-12-28', true);
select isnt(public.request_reminder(:'jan', :sam, 'income'), null, 'the day before they start');
select throws_ok(
  format($$ select public.request_reminder(%L, %L, 'income') $$, :'jan', :alex),
  'P0001', 'This member cannot be asked', 'not oneself'
);

-- N9: once the split is complete.
select set_config('squirl.today', '2026-12-20', true);
select throws_ok(
  format($$ select public.request_reminder(%L, %L, 'share') $$, :'jan', :sam),
  'P0001', 'This member cannot be asked', 'no share before the split is complete'
);
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
insert into public.month_members (month_id, user_id, income) values (:'jan', :sam, 2250);
select throws_ok(
  format($$ select public.request_reminder(%L, %L, 'income') $$, :'jan', :alex),
  'P0001', 'This member cannot be asked', 'nor an income already entered'
);
select isnt(public.request_reminder(:'jan', :alex, 'share'), null, 'Sam asks Alex for their share');
reset role;
select results_eq(
  $$ select user_id, type, data ->> 'name', (data ->> 'rest')::bigint from private.notifications where type = 'N9' $$,
  format($$ values (%L::uuid, 'N9', 'Sam', 118800::bigint) $$, :alex),
  'Alex hears what is left to pay'
);
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
insert into public.share_payments (month_id, user_id, amount, paid_on) values (:'jan', :alex, 1188, '2026-12-21');
select set_config('squirl.today', '2026-12-21', true);
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
select throws_ok(
  format($$ select public.request_reminder(%L, %L, 'share') $$, :'jan', :alex),
  'P0001', 'This member cannot be asked', 'not once the share is paid'
);
select set_config('squirl.today', '2027-01-01', true);
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select throws_ok(
  format($$ select public.request_reminder(%L, %L, 'share') $$, :'jan', :sam),
  'P0001', 'This member cannot be asked', 'not from the 1st, when the reminders start'
);

-- Never toward a planned member; never from outside the household.
reset role;
delete from public.household_members where user_id = :sam;
insert into public.planned_members (household_id, display_name) values (:'household', 'Sam') returning id as planned \gset
set local role authenticated;
select set_config('squirl.today', '2026-12-20', true);
select throws_ok(
  format($$ select public.request_reminder(%L, %L, 'share') $$, :'jan', :'planned'),
  'P0001', 'This member cannot be asked', 'not a planned member'
);
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
select throws_ok(
  format($$ select public.request_reminder(%L, %L, 'share') $$, :'jan', :alex),
  '42501', null, 'not from outside the household'
);
select throws_ok(
  $$ insert into public.push_requests (month_id, kind, from_user, to_user, day)
     values (gen_random_uuid(), 'share', gen_random_uuid(), gen_random_uuid(), current_date) $$,
  '42501', null, 'requests are made through the function only'
);

select * from finish();
rollback;
