-- A household renamed on one device shows at once on the other one: the
-- households table joins the realtime publication, like its members.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.households;
  end if;
end
$$;
