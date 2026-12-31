-- The history of notifications, behind the bell of the header (spec §12).
--
-- The outbox (private.notifications) keeps what was sent for a month, mixed
-- with what was dropped, and works some texts out only when they leave. Each
-- member now has a list of their own, written as notifications leave: what
-- they said then, whether or not a device received them, without the types
-- the member muted. It starts empty.

-- One row per notification of the list. A member's entries sent together make
-- one: `entries` holds the data of each, oldest first. The app writes the
-- text, in its current language.
create table public.notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null,
  -- The month it is about, if any.
  month date,
  entries jsonb not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notices_user_idx on public.notices (user_id, created_at desc);
create index notices_created_idx on public.notices (created_at);

alter table public.notices enable row level security;
revoke all on public.notices from anon, authenticated;
grant select on public.notices to authenticated;

create policy "members read their notices" on public.notices
  for select to authenticated using (user_id = (select auth.uid()));

-- Marks the caller's notices as read, up to the latest one they were shown.
create function public.read_notices(p_until timestamptz)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notices set read_at = now()
  where user_id = auth.uid() and read_at is null and created_at <= p_until;
$$;

revoke all on function public.read_notices(timestamptz) from public, anon;
grant execute on function public.read_notices(timestamptz) to authenticated;

-- As before, and keeps what leaves in each recipient's list, even without a
-- device. A reminder takes the place of the previous one about the same month.
create or replace function public.push_claim(p_now timestamptz default now())
returns table (user_id uuid, lang text, subscriptions jsonb, notifications jsonb)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with due as (
    update private.notifications n
    set sent_at = p_now
    where n.id in (
      select c.id from private.notifications c
      where c.sent_at is null
        and c.created_at + c.wait <= p_now
        and (
          c.group_key is null
          or not exists (
            select 1 from private.notifications o
            where o.sent_at is null
              and o.user_id = c.user_id
              and o.group_key = c.group_key
              and o.created_at + o.wait > p_now
          )
        )
      for update skip locked
    )
    returning n.*
  ),
  kept as (
    select d.*
    from due d
    left join public.notification_settings s on s.user_id = d.user_id
    where private.notification_topic(d.type) is null
       or not coalesce(private.notification_topic(d.type) = any (s.muted), false)
  ),
  -- What each one says, worked out once: the list and the devices agree.
  told as materialized (
    select k.id, k.user_id, k.type, k.month, k.subscription_id, k.created_at,
           private.notification_data(k::private.notifications) as data
    from kept k
  ),
  -- One notice per member's entries, whatever their months, and otherwise per
  -- type and month: the same grouping as the message (compose, in texts.ts).
  listed as (
    select t.user_id, t.type,
           (array_agg(t.month order by t.created_at desc, t.id desc))[1] as month,
           case when t.type = 'N3'
             then jsonb_agg(t.data order by t.created_at, t.id)
             else jsonb_build_array((array_agg(t.data order by t.created_at desc, t.id desc))[1])
           end as entries
    from told t
    where t.type <> 'test'
    group by t.user_id, t.type,
             case when t.type = 'N3' then t.data ->> 'author' else t.month::text end
  ),
  replaced as (
    delete from public.notices o
    using listed l
    where l.type in ('N5', 'N8', 'R6', 'N9')
      and o.user_id = l.user_id
      and o.type = l.type
      and o.month = l.month
  ),
  added as (
    insert into public.notices (user_id, type, month, entries, created_at)
    select l.user_id, l.type, l.month, l.entries, p_now from listed l
  )
  select
    k.user_id,
    coalesce(nullif(u.raw_user_meta_data ->> 'locale', ''), 'fr'),
    (
      select jsonb_agg(jsonb_build_object('id', ps.id, 'endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth))
      from public.push_subscriptions ps
      where ps.user_id = k.user_id
        and (k.subscription_id is null or ps.id = k.subscription_id)
    ),
    jsonb_agg(
      jsonb_build_object(
        'id', k.id,
        'type', k.type,
        'month', k.month,
        'data', k.data,
        'createdAt', k.created_at
      )
      order by k.created_at, k.id
    )
  from told k
  join auth.users u on u.id = k.user_id
  group by k.user_id, k.subscription_id, u.raw_user_meta_data
  having exists (
    select 1 from public.push_subscriptions ps
    where ps.user_id = k.user_id and (k.subscription_id is null or ps.id = k.subscription_id)
  );
end;
$$;

-- The list is about the household: leaving it empties the list.
create function private.on_member_left()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notices where user_id = old.user_id;
  return null;
end;
$$;

revoke all on function private.on_member_left() from public, anon, authenticated;

create trigger household_members_forget_notices
  after delete on public.household_members
  for each row execute function private.on_member_left();

-- Kept 90 days, then deleted by the nightly cleanup.
create function private.purge_notices(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  delete from public.notices where created_at < p_now - interval '90 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function private.purge_notices(timestamptz) from public, anon, authenticated;

-- Same name: replaces the job's command.
select cron.schedule(
  'squirl-cleanup',
  '17 3 * * *',
  'select private.purge_cron_history(); select private.purge_refresh_tokens(); select private.purge_notices();'
);

-- The bell follows on every device of the member.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notices;
  end if;
end
$$;
