-- Revoked refresh tokens are kept for 30 days; nobody is signed out.
begin;
select plan(8);

\set alex '\'a0000000-0000-0000-0000-00000000000a\''
\set sam '\'b0000000-0000-0000-0000-00000000000b\''
\set phone '\'a1000000-0000-0000-0000-00000000000a\''
\set tablet '\'b1000000-0000-0000-0000-00000000000b\''

insert into auth.users (id, email) values
  (:alex, 'alex@example.test'), (:sam, 'sam@example.test');
insert into auth.sessions (id, user_id) values (:phone, :alex), (:tablet, :sam);

insert into auth.refresh_tokens (token, parent, revoked, updated_at, session_id, user_id) values
  -- Alex uses the app: each token replaces the one before.
  ('alex-1', null, true, now() - interval '32 days', :phone, :alex),
  ('alex-2', 'alex-1', true, now() - interval '31 days', :phone, :alex),
  ('alex-3', 'alex-2', true, now() - interval '29 days', :phone, :alex),
  ('alex-4', 'alex-3', false, now() - interval '29 days', :phone, :alex),
  -- Sam has not opened it for two months.
  ('sam-1', null, true, now() - interval '61 days', :tablet, :sam),
  ('sam-2', 'sam-1', true, now() - interval '60 days', :tablet, :sam),
  ('sam-3', 'sam-2', false, now() - interval '60 days', :tablet, :sam);

select is(private.purge_refresh_tokens(), 3, 'returns how many tokens it deleted');
select results_eq(
  $$ select token::text from auth.refresh_tokens where session_id = 'a1000000-0000-0000-0000-00000000000a' order by token $$,
  $$ values ('alex-3'), ('alex-4') $$,
  'revoked for more than 30 days: deleted; for less: kept'
);
select results_eq(
  $$ select token::text from auth.refresh_tokens where session_id = 'b1000000-0000-0000-0000-00000000000b' order by token $$,
  $$ values ('sam-2'), ('sam-3') $$,
  'the current token and its parent are kept, whatever their age'
);
select is(private.purge_refresh_tokens(), 0, 'nothing left to delete');
select is(
  (select count(*)::int from auth.sessions where user_id in (:alex, :sam)),
  2, 'the sessions are untouched'
);

select results_eq(
  $$ select schedule, command from cron.job where jobname = 'squirl-cleanup' $$,
  $$ values ('17 3 * * *', 'select private.purge_cron_history(); select private.purge_refresh_tokens(); select private.purge_notices();') $$,
  'part of the nightly cleanup'
);

set local role authenticated;
select throws_ok($$ select private.purge_refresh_tokens() $$, '42501', null, 'members cannot run it');
reset role;
set local role anon;
select throws_ok($$ select private.purge_refresh_tokens() $$, '42501', null, 'nor can visitors');
reset role;

select * from finish();
rollback;
