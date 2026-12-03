-- Squirl: tables, integrity rules and row level security.
--
-- Access model: an account belongs to at most one household. Members read
-- everything in their household. They write into a month only while it is
-- not locked. A month is closed once it is over and a later month has been
-- prepared; a closed month is locked unless its household creator has
-- unlocked it until midnight (see unlock_month).
--
-- Amounts are numeric(12,2) euros. The client works in integer cents.

create schema if not exists private;
grant usage on schema private to authenticated;

-------------------------------------------------------------------------------
-- Tables
-------------------------------------------------------------------------------

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Treasury balance at the start of treasury_opening_month.
  treasury_opening numeric(12, 2) not null default 0,
  treasury_opening_month date check (extract(day from treasury_opening_month) = 1)
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null unique references auth.users (id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 40),
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table public.invites (
  code text primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references auth.users (id) on delete set null
);
create index invites_household_idx on public.invites (household_id);

create table public.sections (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  position integer not null default 0
);
create index sections_household_idx on public.sections (household_id);

create table public.months (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- First day of the calendar month.
  month date not null check (extract(day from month) = 1),
  split_mode text not null default 'prorata' check (split_mode in ('prorata', 'equal', 'manual')),
  comment text check (char_length(comment) <= 2000),
  source text not null default 'app' check (source in ('app', 'import')),
  unlocked_until timestamptz,
  created_at timestamptz not null default now(),
  unique (household_id, month)
);

create table public.month_unlocks (
  id uuid primary key default gen_random_uuid(),
  month_id uuid not null references public.months (id) on delete cascade,
  unlocked_by uuid references auth.users (id) on delete set null,
  unlocked_at timestamptz not null default now(),
  relocked_at timestamptz,
  reason text check (char_length(reason) <= 500)
);
create index month_unlocks_month_idx on public.month_unlocks (month_id);

create table public.month_members (
  month_id uuid not null references public.months (id) on delete cascade,
  -- No foreign key: the history of a member who left stays readable.
  user_id uuid not null,
  income numeric(12, 2) check (income >= 0),
  -- Percentage for the manual split mode.
  manual_share numeric(5, 2) check (manual_share between 0 and 100),
  primary key (month_id, user_id)
);

create table public.lines (
  id uuid primary key default gen_random_uuid(),
  month_id uuid not null references public.months (id) on delete cascade,
  -- Set for a sub-line ("poste"); one level only.
  parent_id uuid references public.lines (id) on delete cascade,
  section_id uuid references public.sections (id) on delete set null,
  label text not null check (char_length(trim(label)) between 1 and 80),
  kind text not null default 'charge' check (kind in ('charge', 'envelope', 'saving', 'pot')),
  -- Ignored for a line that has sub-lines: its budget is the sum of theirs.
  budget numeric(12, 2) not null default 0 check (budget >= 0),
  comment text check (char_length(comment) <= 2000),
  position integer not null default 0,
  recurring boolean not null default true,
  created_at timestamptz not null default now()
);
create index lines_month_idx on public.lines (month_id);
create index lines_parent_idx on public.lines (parent_id);
create index lines_section_idx on public.lines (section_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  line_id uuid not null references public.lines (id) on delete cascade,
  -- Negative for a refund.
  amount numeric(12, 2) not null check (amount <> 0),
  paid_on date not null default current_date,
  label text check (char_length(label) <= 80),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index payments_line_idx on public.payments (line_id);

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  month_id uuid not null references public.months (id) on delete cascade,
  label text not null check (char_length(trim(label)) between 1 and 80),
  amount numeric(12, 2) not null check (amount > 0),
  received_on date not null default current_date,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index receipts_month_idx on public.receipts (month_id);

create table public.treasury_moves (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  label text not null check (char_length(trim(label)) between 1 and 80),
  amount numeric(12, 2) not null check (amount > 0),
  occurred_on date not null default current_date,
  source text not null default 'app' check (source in ('app', 'import')),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index treasury_moves_household_idx on public.treasury_moves (household_id, occurred_on);

-------------------------------------------------------------------------------
-- Helpers used by the policies. Security definer so that they can read the
-- tables they check without recursing into row level security.
-------------------------------------------------------------------------------

-- Months close on the household's clock, not the server's.
create function private.today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Europe/Paris')::date
$$;

create function private.my_household()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select household_id from public.household_members where user_id = auth.uid()
$$;

-- A month is closed once it is over and a later month exists.
create function private.month_closed(p_household uuid, p_month date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (p_month + interval '1 month')::date <= private.today()
     and exists (
       select 1 from public.months n
       where n.household_id = p_household and n.month > p_month
     )
$$;

-- A closed month is locked unless it is temporarily unlocked.
create function private.month_locked(p_household uuid, p_month date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.month_closed(p_household, date_trunc('month', p_month)::date)
     and not coalesce((
       select m.unlocked_until > now() from public.months m
       where m.household_id = p_household and m.month = date_trunc('month', p_month)::date
     ), false)
$$;

create function private.can_read_month(p_month_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.months m
    where m.id = p_month_id and m.household_id = private.my_household()
  )
$$;

create function private.can_write_month(p_month_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.months m
    where m.id = p_month_id
      and m.household_id = private.my_household()
      and not private.month_locked(m.household_id, m.month)
  )
$$;

create function private.can_read_line(p_line_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_read_month((select month_id from public.lines where id = p_line_id))
$$;

create function private.can_write_line(p_line_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_write_month((select month_id from public.lines where id = p_line_id))
$$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;

-------------------------------------------------------------------------------
-- Integrity checks that a CHECK constraint cannot express. Deferred to the end
-- of the transaction so that a function can, for instance, add the first
-- sub-line of a line and move its payments onto it in one go.
-------------------------------------------------------------------------------

create function private.check_line()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parent public.lines;
  v_household uuid;
begin
  if not exists (select 1 from public.lines where id = new.id) then
    return null; -- deleted later in the same transaction
  end if;

  if new.parent_id is not null then
    select * into v_parent from public.lines where id = new.parent_id;
    if v_parent.parent_id is not null then
      raise exception 'A sub-line cannot have sub-lines' using errcode = 'check_violation';
    end if;
    if v_parent.month_id <> new.month_id then
      raise exception 'A sub-line belongs to the month of its line' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.lines where parent_id = new.id) then
      raise exception 'A line with sub-lines cannot become a sub-line' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.payments where line_id = new.parent_id) then
      raise exception 'A line with sub-lines has no payments of its own' using errcode = 'check_violation';
    end if;
  end if;

  if new.section_id is not null then
    select household_id into v_household from public.months where id = new.month_id;
    if not exists (
      select 1 from public.sections where id = new.section_id and household_id = v_household
    ) then
      raise exception 'Unknown section' using errcode = 'check_violation';
    end if;
  end if;

  return null;
end;
$$;

create constraint trigger lines_check
after insert or update of parent_id, month_id, section_id on public.lines
deferrable initially deferred
for each row execute function private.check_line();

create function private.check_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.lines where parent_id = new.line_id)
     and exists (select 1 from public.payments where id = new.id) then
    raise exception 'A line with sub-lines has no payments of its own' using errcode = 'check_violation';
  end if;
  return null;
end;
$$;

create constraint trigger payments_check
after insert or update of line_id on public.payments
deferrable initially deferred
for each row execute function private.check_payment();

-------------------------------------------------------------------------------
-- Row level security
-------------------------------------------------------------------------------

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.invites enable row level security;
alter table public.sections enable row level security;
alter table public.months enable row level security;
alter table public.month_unlocks enable row level security;
alter table public.month_members enable row level security;
alter table public.lines enable row level security;
alter table public.payments enable row level security;
alter table public.receipts enable row level security;
alter table public.treasury_moves enable row level security;

-- Nothing is reachable without an account.
revoke all on all tables in schema public from anon;

-- Columns a client may change. Everything else goes through the functions.
revoke insert, update on public.households from authenticated;
grant update (name, treasury_opening, treasury_opening_month) on public.households to authenticated;

revoke insert, update, delete on public.household_members from authenticated;
grant update (display_name) on public.household_members to authenticated;

revoke insert, update on public.invites from authenticated;

revoke insert, update, delete on public.months from authenticated;
grant insert (household_id, month, split_mode, comment) on public.months to authenticated;
grant update (split_mode, comment) on public.months to authenticated;

revoke insert, update, delete on public.month_unlocks from authenticated;

revoke update on public.lines from authenticated;
grant update (parent_id, section_id, label, kind, budget, comment, position, recurring)
  on public.lines to authenticated;

revoke update on public.payments from authenticated;
grant update (line_id, amount, paid_on, label) on public.payments to authenticated;

revoke update on public.receipts from authenticated;
grant update (label, amount, received_on) on public.receipts to authenticated;

revoke update on public.treasury_moves from authenticated;
grant update (direction, label, amount, occurred_on) on public.treasury_moves to authenticated;

-- households
create policy "members read their household" on public.households
  for select to authenticated using (id = (select private.my_household()));
create policy "members update their household" on public.households
  for update to authenticated
  using (id = (select private.my_household()))
  with check (id = (select private.my_household()));

-- household_members
create policy "members see each other" on public.household_members
  for select to authenticated using (household_id = (select private.my_household()));
create policy "members rename themselves" on public.household_members
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- invites
create policy "members see their invites" on public.invites
  for select to authenticated using (household_id = (select private.my_household()));
create policy "members revoke their invites" on public.invites
  for delete to authenticated using (household_id = (select private.my_household()));

-- sections
create policy "members read sections" on public.sections
  for select to authenticated using (household_id = (select private.my_household()));
create policy "members add sections" on public.sections
  for insert to authenticated with check (household_id = (select private.my_household()));
create policy "members change sections" on public.sections
  for update to authenticated
  using (household_id = (select private.my_household()))
  with check (household_id = (select private.my_household()));
create policy "members remove sections" on public.sections
  for delete to authenticated using (household_id = (select private.my_household()));

-- months
create policy "members read months" on public.months
  for select to authenticated using (household_id = (select private.my_household()));
create policy "members add months" on public.months
  for insert to authenticated with check (household_id = (select private.my_household()));
create policy "members change open months" on public.months
  for update to authenticated
  using (private.can_write_month(id))
  with check (private.can_write_month(id));

-- month_unlocks
create policy "members read unlocks" on public.month_unlocks
  for select to authenticated using (private.can_read_month(month_id));

-- month_members
create policy "members read incomes" on public.month_members
  for select to authenticated using (private.can_read_month(month_id));
create policy "members add incomes" on public.month_members
  for insert to authenticated with check (private.can_write_month(month_id));
create policy "members change incomes" on public.month_members
  for update to authenticated
  using (private.can_write_month(month_id))
  with check (private.can_write_month(month_id));
create policy "members remove incomes" on public.month_members
  for delete to authenticated using (private.can_write_month(month_id));

-- lines
create policy "members read lines" on public.lines
  for select to authenticated using (private.can_read_month(month_id));
create policy "members add lines" on public.lines
  for insert to authenticated with check (private.can_write_month(month_id));
create policy "members change lines" on public.lines
  for update to authenticated
  using (private.can_write_month(month_id))
  with check (private.can_write_month(month_id));
create policy "members remove lines" on public.lines
  for delete to authenticated using (private.can_write_month(month_id));

-- payments
create policy "members read payments" on public.payments
  for select to authenticated using (private.can_read_line(line_id));
create policy "members add payments" on public.payments
  for insert to authenticated
  with check (private.can_write_line(line_id) and created_by = (select auth.uid()));
create policy "members change payments" on public.payments
  for update to authenticated
  using (private.can_write_line(line_id))
  with check (private.can_write_line(line_id));
create policy "members remove payments" on public.payments
  for delete to authenticated using (private.can_write_line(line_id));

-- receipts
create policy "members read receipts" on public.receipts
  for select to authenticated using (private.can_read_month(month_id));
create policy "members add receipts" on public.receipts
  for insert to authenticated
  with check (private.can_write_month(month_id) and created_by = (select auth.uid()));
create policy "members change receipts" on public.receipts
  for update to authenticated
  using (private.can_write_month(month_id))
  with check (private.can_write_month(month_id));
create policy "members remove receipts" on public.receipts
  for delete to authenticated using (private.can_write_month(month_id));

-- treasury_moves: locked with the month of their date.
create policy "members read treasury moves" on public.treasury_moves
  for select to authenticated using (household_id = (select private.my_household()));
create policy "members add treasury moves" on public.treasury_moves
  for insert to authenticated
  with check (
    household_id = (select private.my_household())
    and created_by = (select auth.uid())
    and source = 'app'
    and not private.month_locked(household_id, occurred_on)
  );
create policy "members change treasury moves" on public.treasury_moves
  for update to authenticated
  using (
    household_id = (select private.my_household())
    and not private.month_locked(household_id, occurred_on)
  )
  with check (
    household_id = (select private.my_household())
    and not private.month_locked(household_id, occurred_on)
  );
create policy "members remove treasury moves" on public.treasury_moves
  for delete to authenticated
  using (
    household_id = (select private.my_household())
    and not private.month_locked(household_id, occurred_on)
  );

-------------------------------------------------------------------------------
-- Totals, computed on read so that a correction never leaves a stale figure.
-------------------------------------------------------------------------------

create view public.month_summaries
with (security_invoker = true)
as
select
  m.id,
  m.household_id,
  m.month,
  private.month_closed(m.household_id, m.month) as closed,
  private.month_locked(m.household_id, m.month) as locked,
  coalesce(b.budget, 0)::numeric(12, 2) as budget,
  coalesce(p.paid, 0)::numeric(12, 2) as paid_lines,
  coalesce(r.received, 0)::numeric(12, 2) as receipts,
  (coalesce(p.paid, 0) - coalesce(r.received, 0))::numeric(12, 2) as paid,
  (coalesce(b.budget, 0) - coalesce(p.paid, 0) + coalesce(r.received, 0))::numeric(12, 2) as delta
from public.months m
left join lateral (
  -- Lines without sub-lines, and sub-lines: the parent's own budget is ignored.
  select sum(l.budget) as budget
  from public.lines l
  where l.month_id = m.id
    and not exists (select 1 from public.lines c where c.parent_id = l.id)
) b on true
left join lateral (
  select sum(pm.amount) as paid
  from public.payments pm
  join public.lines l on l.id = pm.line_id
  where l.month_id = m.id
) p on true
left join lateral (
  select sum(rc.amount) as received from public.receipts rc where rc.month_id = m.id
) r on true;

-- Treasury = opening balance + deltas of closed months + deposits - withdrawals.
create view public.household_treasury
with (security_invoker = true)
as
select
  h.id as household_id,
  (
    h.treasury_opening
    + coalesce((
      select sum(s.delta) from public.month_summaries s
      where s.household_id = h.id
        and s.closed
        and (h.treasury_opening_month is null or s.month >= h.treasury_opening_month)
    ), 0)
    + coalesce((
      select sum(case t.direction when 'in' then t.amount else -t.amount end)
      from public.treasury_moves t
      where t.household_id = h.id
        and (h.treasury_opening_month is null or t.occurred_on >= h.treasury_opening_month)
    ), 0)
  )::numeric(12, 2) as balance
from public.households h;

revoke all on public.month_summaries, public.household_treasury from anon;
grant select on public.month_summaries, public.household_treasury to authenticated;

-------------------------------------------------------------------------------
-- Realtime: postgres_changes respects row level security.
-------------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.household_members, public.sections, public.months, public.month_members,
      public.lines, public.payments, public.receipts, public.treasury_moves;
  end if;
end
$$;
