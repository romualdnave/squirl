-- The scheduler logs every run of every job and never forgets: about 1,440
-- rows a day for squirl-push alone. A month is enough to look into a failure.

create function private.purge_cron_history(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  -- A run without an end (still going, or cut short) counts from its start.
  delete from cron.job_run_details
  where coalesce(end_time, start_time) < p_now - interval '30 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function private.purge_cron_history(timestamptz) from public, anon, authenticated;

select cron.schedule('squirl-cleanup', '17 3 * * *', 'select private.purge_cron_history();');
