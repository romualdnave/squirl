-- Declaring a line paid, whatever was spent on it. Until now a line was paid
-- only when its payments added up to its budget; one that cost less stayed "to
-- pay". The flag only says that nothing more is expected: the budget, on which
-- the members' shares rest, and the money left do not change.
--
-- Nothing is converted: existing lines keep the status they had. A month being
-- prepared does not copy the flag (prepare_month lists the columns it copies).

alter table public.lines add column settled boolean not null default false;

grant update (settled) on public.lines to authenticated;

-- Marks lines as paid, each with its payment, or without any (an amount of 0
-- or null). In one transaction: never a payment without its line marked, nor
-- the other way round. A line already marked, by the other member a moment
-- before, is left as it is rather than paid twice. An envelope only gets its
-- payment: it fills up over the month and is never marked.
--
-- Security invoker: row level security applies, so the lines must belong to the
-- caller's household and their month must not be locked.
create function public.settle_lines(
  p_lines uuid[],
  p_amounts numeric[],
  p_paid_on date default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_item record;
  v_line public.lines;
begin
  for v_item in
    -- Always in the same order, so that two calls wait for each other without a deadlock.
    select i.line_id, i.amount from unnest(p_lines, p_amounts) as i(line_id, amount) order by i.line_id
  loop
    select * into v_line from public.lines where id = v_item.line_id for update;
    if v_line.id is null then
      raise exception 'Unknown line' using errcode = 'P0002';
    end if;
    if v_line.kind = 'catchup'
       or exists (select 1 from public.lines where parent_id = v_line.id) then
      raise exception 'This line cannot be marked as paid' using errcode = 'check_violation';
    end if;
    continue when v_line.settled and v_line.kind <> 'envelope';

    if coalesce(v_item.amount, 0) <> 0 then
      insert into public.payments (line_id, amount, paid_on)
      values (v_line.id, v_item.amount, coalesce(p_paid_on, current_date));
    end if;
    update public.lines set settled = true where id = v_line.id and kind <> 'envelope';
  end loop;
end;
$$;

revoke all on function public.settle_lines(uuid[], numeric[], date) from public, anon;
grant execute on function public.settle_lines(uuid[], numeric[], date) to authenticated;

-- Deleting the last payment of a line makes it "to pay" again.
create function private.reopen_emptied_line()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.lines set settled = false
  where id = old.line_id and settled
    and not exists (select 1 from public.payments where line_id = old.line_id);
  return old;
end;
$$;

create trigger payments_reopen_line
  after delete on public.payments
  for each row execute function private.reopen_emptied_line();

-- The same function as before, except for the flag: it follows the payments onto
-- the "Other" sub-line, and a line with sub-lines never carries it itself.
create or replace function public.add_sub_line(
  p_parent uuid,
  p_label text,
  p_budget numeric default 0,
  p_other_label text default 'Divers'
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_parent public.lines;
  v_other uuid;
  v_id uuid;
  v_position integer;
begin
  select * into v_parent from public.lines where id = p_parent;
  if v_parent.id is null then
    raise exception 'Unknown line' using errcode = 'P0002';
  end if;
  if v_parent.parent_id is not null then
    raise exception 'A sub-line cannot have sub-lines' using errcode = 'check_violation';
  end if;

  select coalesce(max(position) + 1, 0) into v_position from public.lines where parent_id = p_parent;

  if exists (select 1 from public.payments where line_id = p_parent) then
    insert into public.lines (month_id, parent_id, label, kind, budget, position, recurring, settled)
    values (v_parent.month_id, p_parent, trim(p_other_label), v_parent.kind, v_parent.budget, v_position, v_parent.recurring, v_parent.settled)
    returning id into v_other;
    update public.payments set line_id = v_other where line_id = p_parent;
    v_position := v_position + 1;
  end if;
  if v_parent.settled then
    update public.lines set settled = false where id = p_parent;
  end if;

  insert into public.lines (month_id, parent_id, label, kind, budget, position, recurring)
  values (v_parent.month_id, p_parent, trim(p_label), v_parent.kind, coalesce(p_budget, 0), v_position, v_parent.recurring)
  returning id into v_id;
  return v_id;
end;
$$;
