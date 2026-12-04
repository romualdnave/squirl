-- A month closes on the 5th of the following month at midnight, whether the
-- next month has been prepared or not: December closes in the night from the
-- 5th to the 6th of January. From the 1st to the 5th, the month that just
-- ended and the new month are both open, so late end-of-month debits can
-- still be entered in the right month. Preparing a month no longer closes the
-- previous one.

-- The household's clock. Tests may pin the date with the `squirl.today`
-- setting; clients cannot change settings through the API.
create or replace function private.today()
returns date
language sql
stable
set search_path = ''
as $$
  select coalesce(
    nullif(current_setting('squirl.today', true), '')::date,
    (now() at time zone 'Europe/Paris')::date
  )
$$;

-- A month is closed from the 6th of the following month (Europe/Paris).
create or replace function private.month_closed(p_household uuid, p_month date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (date_trunc('month', p_month) + interval '1 month 5 days')::date <= private.today()
$$;
