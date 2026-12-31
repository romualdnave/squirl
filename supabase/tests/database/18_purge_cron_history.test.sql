-- The scheduler's run history is kept for 30 days.
begin;
select plan(6);

-- Only the runs below: the local scheduler logs its own.
delete from cron.job_run_details;

insert into cron.job_run_details (jobid, runid, status, start_time, end_time) values
  (1, -1, 'succeeded', now() - interval '31 days', now() - interval '31 days'),
  (2, -2, 'failed', now() - interval '31 days', now() - interval '31 days'),
  (1, -3, 'succeeded', now() - interval '29 days', now() - interval '29 days'),
  (2, -4, 'running', now() - interval '31 days', null),
  (2, -5, 'running', now() - interval '29 days', null),
  -- Started more than 30 days ago, ended since.
  (1, -6, 'succeeded', now() - interval '31 days', now() - interval '29 days');

select is(private.purge_cron_history(), 3, 'returns how many runs it deleted');
select results_eq(
  $$ select runid from cron.job_run_details where runid < 0 order by runid desc $$,
  $$ values (-3::bigint), (-5::bigint), (-6::bigint) $$,
  'older runs are deleted, whatever their job; without an end, their start counts'
);
select is(private.purge_cron_history(), 0, 'nothing left to delete');

select ok(
  exists (
    select 1 from cron.job
    where jobname = 'squirl-cleanup' and schedule = '17 3 * * *'
      and command like 'select private.purge_cron_history();%'
  ),
  'scheduled every night'
);

set local role authenticated;
select throws_ok($$ select private.purge_cron_history() $$, '42501', null, 'members cannot run it');
reset role;
set local role anon;
select throws_ok($$ select private.purge_cron_history() $$, '42501', null, 'nor can visitors');
reset role;

select * from finish();
rollback;
