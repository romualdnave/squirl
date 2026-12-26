-- Reads of lines, payments and receipts looked the account's household up again
-- for each row. They now compare each row with a list computed once per query.
-- Who sees what does not change.

create function private.my_month_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.months where household_id = private.my_household()
$$;

create function private.my_line_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select l.id
  from public.lines l
  join public.months m on m.id = l.month_id
  where m.household_id = private.my_household()
$$;

revoke all on function private.my_month_ids(), private.my_line_ids() from public;
grant execute on function private.my_month_ids(), private.my_line_ids() to authenticated;

alter policy "members read lines" on public.lines
  using (month_id in (select private.my_month_ids()));
alter policy "members read receipts" on public.receipts
  using (month_id in (select private.my_month_ids()));
alter policy "members read payments" on public.payments
  using (line_id in (select private.my_line_ids()));

drop function private.can_read_line(uuid);
