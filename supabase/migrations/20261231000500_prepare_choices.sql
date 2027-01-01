-- Preparing a month with choices (#136): budgets adjusted before the month is
-- created, and one-off lines of the month before taken back for this month
-- only. All in one transaction, by line id.

-- The budget the line had in the month it was copied from, to show what a
-- month being prepared changes. Null for a line that was not copied.
alter table public.lines add column previous_budget numeric(12, 2);

-- p_budgets: new budgets by line id of the month before, {"<id>": 95.5}.
-- p_extra: its non-recurring lines to copy as well; they stay non-recurring.
-- The app before this one calls it with the month alone.
drop function public.prepare_month(date);

create function public.prepare_month(
  p_month date,
  p_budgets jsonb default '{}',
  p_extra uuid[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid := private.my_household();
  v_month date := date_trunc('month', p_month)::date;
  v_previous public.months;
  v_id uuid;
begin
  if v_household is null then
    raise exception 'Not a member of a household' using errcode = '42501';
  end if;
  if exists (select 1 from public.months where household_id = v_household and month = v_month) then
    raise exception 'This month already exists' using errcode = 'P0001', hint = 'month_exists';
  end if;

  select * into v_previous from public.months
  where household_id = v_household and month < v_month
  order by month desc limit 1;

  insert into public.months (household_id, month, split_mode)
  values (v_household, v_month, coalesce(v_previous.split_mode, 'prorata'))
  returning id into v_id;

  if v_previous.id is null then
    return v_id;
  end if;

  insert into public.month_members (month_id, user_id, manual_share)
  select v_id, mm.user_id, mm.manual_share
  from public.month_members mm
  where mm.month_id = v_previous.id
    and mm.manual_share is not null
    and (
      exists (select 1 from public.household_members hm
        where hm.household_id = v_household and hm.user_id = mm.user_id)
      or exists (select 1 from public.planned_members pm
        where pm.household_id = v_household and pm.id = mm.user_id)
    );

  -- Copy recurring top-level lines and those taken back for this month, then
  -- their sub-lines, mapping old ids to new. A catch-up line is never taken back.
  create temporary table line_map (old_id uuid primary key, new_id uuid not null) on commit drop;

  insert into line_map (old_id, new_id)
  select l.id, gen_random_uuid()
  from public.lines l
  where l.month_id = v_previous.id and l.parent_id is null
    and (l.recurring or (l.id = any (p_extra) and l.kind <> 'catchup'));

  insert into line_map (old_id, new_id)
  select c.id, gen_random_uuid()
  from public.lines c
  join line_map p on p.old_id = c.parent_id;

  insert into public.lines (id, month_id, parent_id, category_id, label, kind, budget, position, recurring, previous_budget)
  select map.new_id, v_id, parent_map.new_id, l.category_id, l.label, l.kind,
    -- Only for lines copied here: any other id is ignored.
    coalesce((p_budgets ->> l.id::text)::numeric, l.budget),
    l.position, l.recurring,
    -- A line with sub-lines had the sum of theirs.
    coalesce((select sum(c.budget) from public.lines c where c.parent_id = l.id), l.budget)
  from public.lines l
  join line_map map on map.old_id = l.id
  left join line_map parent_map on parent_map.old_id = l.parent_id
  order by l.parent_id nulls first;

  drop table line_map;
  return v_id;
end;
$$;

revoke all on function public.prepare_month(date, jsonb, uuid[]) from public, anon;
grant execute on function public.prepare_month(date, jsonb, uuid[]) to authenticated;
