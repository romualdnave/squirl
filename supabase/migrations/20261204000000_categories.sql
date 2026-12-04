-- The groups of budget lines are called categories in the interface: the
-- database uses the same word. Renaming keeps every row, grant and the
-- realtime publication; the functions that name the old table are replaced.

alter table public.sections rename to categories;
alter table public.categories rename constraint sections_pkey to categories_pkey;
alter table public.categories rename constraint sections_household_id_fkey to categories_household_id_fkey;
alter table public.categories rename constraint sections_name_check to categories_name_check;
alter index public.sections_household_idx rename to categories_household_idx;

alter policy "members read sections" on public.categories rename to "members read categories";
alter policy "members add sections" on public.categories rename to "members add categories";
alter policy "members change sections" on public.categories rename to "members change categories";
alter policy "members remove sections" on public.categories rename to "members remove categories";

alter table public.lines rename column section_id to category_id;
alter table public.lines rename constraint lines_section_id_fkey to lines_category_id_fkey;
alter index public.lines_section_idx rename to lines_category_idx;

-------------------------------------------------------------------------------
-- Line integrity check: a line's category belongs to its household.
-------------------------------------------------------------------------------

create or replace function private.check_line()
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

  if new.category_id is not null then
    select household_id into v_household from public.months where id = new.month_id;
    if not exists (
      select 1 from public.categories where id = new.category_id and household_id = v_household
    ) then
      raise exception 'Unknown category' using errcode = 'check_violation';
    end if;
  end if;

  return null;
end;
$$;

-------------------------------------------------------------------------------
-- Household creation: the suggested categories come from the client, in the
-- user's language. The parameter is renamed, so the function is recreated.
-------------------------------------------------------------------------------

drop function public.create_household(text, text, text[], numeric);

create function public.create_household(
  p_name text,
  p_display_name text,
  p_categories text[] default '{}',
  p_treasury_opening numeric default 0
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_household uuid;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if exists (select 1 from public.household_members where user_id = v_user) then
    raise exception 'Already a member of a household' using errcode = 'P0001', hint = 'already_member';
  end if;

  insert into public.households (name, created_by, treasury_opening)
  values (trim(p_name), v_user, coalesce(p_treasury_opening, 0))
  returning id into v_household;

  insert into public.household_members (household_id, user_id, display_name)
  values (v_household, v_user, trim(p_display_name));

  insert into public.categories (household_id, name, position)
  select v_household, trim(c.name), c.position::integer - 1
  from unnest(coalesce(p_categories, '{}')) with ordinality as c(name, position)
  where trim(c.name) <> '';

  return v_household;
end;
$$;

revoke all on function public.create_household(text, text, text[], numeric) from public, anon;
grant execute on function public.create_household(text, text, text[], numeric) to authenticated;

-------------------------------------------------------------------------------
-- Month preparation: copied lines keep their category.
-------------------------------------------------------------------------------

create or replace function public.prepare_month(p_month date)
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
  join public.household_members hm on hm.household_id = v_household and hm.user_id = mm.user_id
  where mm.month_id = v_previous.id and mm.manual_share is not null;

  -- Copy recurring top-level lines, then their sub-lines, mapping old ids to new.
  create temporary table line_map (old_id uuid primary key, new_id uuid not null) on commit drop;

  insert into line_map (old_id, new_id)
  select l.id, gen_random_uuid()
  from public.lines l
  where l.month_id = v_previous.id and l.parent_id is null and l.recurring;

  insert into line_map (old_id, new_id)
  select c.id, gen_random_uuid()
  from public.lines c
  join line_map p on p.old_id = c.parent_id;

  insert into public.lines (id, month_id, parent_id, category_id, label, kind, budget, position, recurring)
  select map.new_id, v_id, parent_map.new_id, l.category_id, l.label, l.kind, l.budget, l.position, l.recurring
  from public.lines l
  join line_map map on map.old_id = l.id
  left join line_map parent_map on parent_map.old_id = l.parent_id
  order by l.parent_id nulls first;

  drop table line_map;
  return v_id;
end;
$$;
