-- "Part versée": each member declares that they paid their share of a month
-- into the shared account. Squirl makes no transfer: a declaration changes no
-- budget, delta or treasury figure, so it stays possible on a locked month.
-- Either member may mark either share (a forgotten one, or the planned
-- member's); the author is recorded. A share is paid once its payments add up
-- to it; a negative payment gives back an overpayment.

create table public.share_payments (
  id uuid primary key default gen_random_uuid(),
  month_id uuid not null references public.months (id) on delete cascade,
  -- The member whose share this is, or the planned member's placeholder.
  -- No foreign key, like month_members: the history stays readable.
  user_id uuid not null,
  amount numeric(12, 2) not null check (amount <> 0),
  paid_on date not null default private.today(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- An overpayment left in the treasury: the deposit that holds it.
  move_id uuid references public.treasury_moves (id) on delete cascade
);
create index share_payments_month_idx on public.share_payments (month_id);

-- A member of the month's household, or its planned member.
create function private.is_share_holder(p_month_id uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.months m
    where m.id = p_month_id
      and (
        exists (select 1 from public.household_members hm
                where hm.household_id = m.household_id and hm.user_id = p_user)
        or exists (select 1 from public.planned_members pm
                   where pm.household_id = m.household_id and pm.id = p_user)
      )
  )
$$;

alter table public.share_payments enable row level security;

create policy "members read share payments" on public.share_payments
  for select to authenticated using (private.can_read_month(month_id));
create policy "members add share payments" on public.share_payments
  for insert to authenticated
  with check (
    private.can_read_month(month_id)
    and private.is_share_holder(month_id, user_id)
    and created_by = (select auth.uid())
    and move_id is null
  );
create policy "members remove share payments" on public.share_payments
  for delete to authenticated using (private.can_read_month(month_id));

revoke all on public.share_payments from anon;
revoke update on public.share_payments from authenticated;

-- Leaves an overpaid amount in the treasury: a deposit dated today, and a
-- negative payment that settles the share. Deleting the deposit brings the
-- overpayment back.
create function public.keep_overpayment(
  p_month_id uuid,
  p_user_id uuid,
  p_amount numeric,
  p_label text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid := private.my_household();
  v_move uuid;
begin
  if not private.can_read_month(p_month_id) or not private.is_share_holder(p_month_id, p_user_id) then
    raise exception 'Not a member of this household' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'The amount must be positive' using errcode = '23514';
  end if;

  insert into public.treasury_moves (household_id, direction, label, amount, occurred_on, created_by)
  values (v_household, 'in', trim(p_label), p_amount, private.today(), auth.uid())
  returning id into v_move;

  insert into public.share_payments (month_id, user_id, amount, paid_on, created_by, move_id)
  values (p_month_id, p_user_id, -p_amount, private.today(), auth.uid(), v_move);
  return v_move;
end;
$$;

revoke execute on function public.keep_overpayment(uuid, uuid, numeric, text) from anon, public;
grant execute on function public.keep_overpayment(uuid, uuid, numeric, text) to authenticated;

-------------------------------------------------------------------------------
-- Joining: the planned member's payments follow them, like their incomes.
-------------------------------------------------------------------------------

create or replace function public.join_household(p_code text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_invite public.invites;
  v_planned uuid;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  select * into v_invite from public.invites where code = lower(trim(p_code)) for update;

  if v_invite.code is null or v_invite.used_at is not null or v_invite.expires_at <= now() then
    raise exception 'Invalid or expired invitation' using errcode = 'P0001', hint = 'invalid_invite';
  end if;
  if exists (select 1 from public.household_members where user_id = v_user) then
    raise exception 'Already a member of a household' using errcode = 'P0001', hint = 'already_member';
  end if;
  if (select count(*) from public.household_members where household_id = v_invite.household_id) >= 2 then
    raise exception 'The household is full' using errcode = 'P0001', hint = 'household_full';
  end if;

  insert into public.household_members (household_id, user_id, display_name)
  values (v_invite.household_id, v_user, trim(p_display_name));

  delete from public.planned_members where household_id = v_invite.household_id
  returning id into v_planned;
  if v_planned is not null then
    update public.month_members set user_id = v_user
    where user_id = v_planned
      and month_id in (select id from public.months where household_id = v_invite.household_id);
    update public.share_payments set user_id = v_user
    where user_id = v_planned
      and month_id in (select id from public.months where household_id = v_invite.household_id);
  end if;

  update public.invites set used_at = now(), used_by = v_user where code = v_invite.code;
  return v_invite.household_id;
end;
$$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.share_payments;
  end if;
end
$$;
