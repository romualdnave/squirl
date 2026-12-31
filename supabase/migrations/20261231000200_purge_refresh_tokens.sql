-- Supabase Auth keeps a session's used refresh tokens, revoked, for as long
-- as the session lives, and on a phone nobody signs out. The nightly cleanup
-- deletes them too, after a month.

create function private.purge_refresh_tokens(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  -- The parent of a session's current token stays: a phone that missed the
  -- last answer comes back with it, and must not be signed out.
  delete from auth.refresh_tokens r
  where r.revoked
    and r.updated_at < p_now - interval '30 days'
    and not exists (
      select 1 from auth.refresh_tokens child
      where child.parent = r.token and child.revoked is not true
    );
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function private.purge_refresh_tokens(timestamptz) from public, anon, authenticated;

-- Same name: replaces the job's command.
select cron.schedule(
  'squirl-cleanup',
  '17 3 * * *',
  'select private.purge_cron_history(); select private.purge_refresh_tokens();'
);
