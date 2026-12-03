-- Adds a sub-line ("poste") to a line. A line has either payments or
-- sub-lines: when it already has payments, they move onto a first sub-line
-- named after p_other_label (the client's "Other", in the user's language),
-- which takes over the line's budget, so that nothing paid is lost.
--
-- Security invoker: row level security applies, so the line must belong to the
-- caller's household and its month must not be locked.
create function public.add_sub_line(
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
    insert into public.lines (month_id, parent_id, label, kind, budget, position, recurring)
    values (v_parent.month_id, p_parent, trim(p_other_label), v_parent.kind, v_parent.budget, v_position, v_parent.recurring)
    returning id into v_other;
    update public.payments set line_id = v_other where line_id = p_parent;
    v_position := v_position + 1;
  end if;

  insert into public.lines (month_id, parent_id, label, kind, budget, position, recurring)
  values (v_parent.month_id, p_parent, trim(p_label), v_parent.kind, coalesce(p_budget, 0), v_position, v_parent.recurring)
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.add_sub_line(uuid, text, numeric, text) from public, anon;
grant execute on function public.add_sub_line(uuid, text, numeric, text) to authenticated;
