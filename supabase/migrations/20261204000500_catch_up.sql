-- Bringing a negative treasury back to 0 after a month closes (spec §12.1):
-- a "catch-up" line in the next month's budget, so the members' shares cover
-- it. No payment is expected on it: its surplus raises the treasury when that
-- month closes. If the next month is not prepared yet, the line is added when
-- it is. The offer can also be put off ("Plus tard"), for both members.

alter table public.lines drop constraint lines_kind_check;
alter table public.lines add constraint lines_kind_check
  check (kind in ('charge', 'envelope', 'saving', 'pot', 'catchup'));

-- The closed month a catch-up line makes up for.
alter table public.lines
  add column catchup_of uuid references public.months (id) on delete set null;

-- On the closed month: the catch-up decided for it, and whether its offer was
-- put off. Written only through the functions below.
alter table public.months
  add column catchup_amount numeric(12, 2) check (catchup_amount > 0),
  add column catchup_label text check (char_length(trim(catchup_label)) between 1 and 80),
  add column catchup_dismissed boolean not null default false;

-- Adds the catch-up line of a closed month to the month after it, last.
create function private.add_catchup_line(p_closed public.months, p_next uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.lines (month_id, label, kind, budget, position, recurring, catchup_of)
  select p_next, p_closed.catchup_label, 'catchup', p_closed.catchup_amount,
         -- Last, after the lines a preparation copies next.
         greatest(1000, coalesce((select max(position) + 1 from public.lines where month_id = p_next and parent_id is null), 0)),
         false, p_closed.id
  where not exists (select 1 from public.lines where catchup_of = p_closed.id);
$$;

-- Decides to catch up a negative treasury in the budget of the month after a
-- closed one: the amount brings the treasury back to 0.
create function public.catch_up_treasury(p_month_id uuid, p_label text)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month public.months;
  v_balance numeric;
  v_next uuid;
begin
  select * into v_month from public.months
  where id = p_month_id and household_id = private.my_household()
  for update;
  if v_month.id is null then
    raise exception 'Not a member of this household' using errcode = '42501';
  end if;
  if not private.month_closed(v_month.household_id, v_month.month) then
    raise exception 'This month is not closed' using errcode = 'P0001', hint = 'not_closed';
  end if;
  if v_month.catchup_amount is not null then
    raise exception 'Already caught up' using errcode = 'P0001', hint = 'already_caught_up';
  end if;
  select balance into v_balance from public.household_treasury where household_id = v_month.household_id;
  if v_balance >= 0 then
    raise exception 'The treasury is not negative' using errcode = 'P0001', hint = 'treasury_not_negative';
  end if;

  update public.months
  set catchup_amount = -v_balance, catchup_label = trim(p_label)
  where id = v_month.id
  returning * into v_month;

  select id into v_next from public.months
  where household_id = v_month.household_id and month = (v_month.month + interval '1 month')::date;
  if v_next is not null then
    if private.month_locked(v_month.household_id, (v_month.month + interval '1 month')::date) then
      raise exception 'The next month is locked' using errcode = 'P0001', hint = 'next_locked';
    end if;
    perform private.add_catchup_line(v_month, v_next);
  end if;
  return -v_balance;
end;
$$;

-- Puts the offer off, for both members.
create function public.dismiss_catchup(p_month_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.months set catchup_dismissed = true
  where id = p_month_id and household_id = private.my_household();
$$;

revoke all on function public.catch_up_treasury(uuid, text), public.dismiss_catchup(uuid) from anon, public;
grant execute on function public.catch_up_treasury(uuid, text), public.dismiss_catchup(uuid) to authenticated;

-- Preparing the month after a caught-up one adds its line.
create function private.add_pending_catchup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_previous public.months;
begin
  select * into v_previous from public.months
  where household_id = new.household_id
    and month = (new.month - interval '1 month')::date
    and catchup_amount is not null;
  if v_previous.id is not null then
    perform private.add_catchup_line(v_previous, new.id);
  end if;
  return new;
end;
$$;

create trigger months_add_pending_catchup
  after insert on public.months
  for each row execute function private.add_pending_catchup();

-- Only Squirl's functions add a catch-up line; its amount and kind are fixed.
create function private.guard_catchup_line()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and (new.kind = 'catchup' or new.catchup_of is not null)
     and current_user = 'authenticated' then
    raise exception 'A catch-up line is added by Squirl' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and (
    (old.kind = 'catchup') <> (new.kind = 'catchup')
    or (old.kind = 'catchup' and new.budget <> old.budget)
    -- Its closed month may go (set null), never be swapped for another.
    or (new.catchup_of is not null and new.catchup_of is distinct from old.catchup_of)
  ) then
    raise exception 'The amount of a catch-up line is fixed' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger lines_guard_catchup
  before insert or update on public.lines
  for each row execute function private.guard_catchup_line();

-- Deleting the line (while its month is open) cancels the catch-up: the offer
-- comes back if the treasury is still negative.
create function private.cancel_catchup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.months set catchup_amount = null, catchup_label = null
  where id = old.catchup_of;
  return old;
end;
$$;

create trigger lines_cancel_catchup
  after delete on public.lines
  for each row when (old.catchup_of is not null)
  execute function private.cancel_catchup();
