-- Every table the app listens to is in the realtime publication (see liveTables in src/app/core/live.ts).
begin;
select plan(1);

select set_eq(
  $$ select tablename::text from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' $$,
  array[
    'households', 'household_members', 'planned_members', 'categories', 'months',
    'month_members', 'lines', 'payments', 'receipts', 'treasury_moves', 'share_payments',
    'notices'
  ],
  'the households and their data stream to the other device'
);

select * from finish();
rollback;
