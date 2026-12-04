-- Managing categories after the household is created: unique names, usage
-- counts for the warnings, the order in one go, and deletion that moves the
-- lines elsewhere. A category is shared by every month: moving its lines also
-- touches locked months, which only changes how they are grouped, never an
-- amount.

-- Two categories of a household cannot share a name (case and outer spaces
-- ignored).
create unique index categories_name_unique
  on public.categories (household_id, lower(trim(name)));

-- For each category of the caller's household: the months that use it, how
-- many of them are locked, and its lines (sub-lines aside).
create function public.category_usage()
returns table (category_id uuid, months integer, locked_months integer, lines integer)
language sql
stable
set search_path = ''
as $$
  select
    c.id,
    count(distinct m.id)::integer,
    count(distinct m.id) filter (where private.month_locked(m.household_id, m.month))::integer,
    count(l.id)::integer
  from public.categories c
  left join public.lines l on l.category_id = c.id and l.parent_id is null
  left join public.months m on m.id = l.month_id
  where c.household_id = private.my_household()
  group by c.id
$$;

-- Puts the caller's categories in the given order.
create function public.reorder_categories(p_ids uuid[])
returns void
language sql
set search_path = ''
as $$
  update public.categories c
  set position = o.position::integer - 1
  from unnest(p_ids) with ordinality as o(id, position)
  where c.id = o.id and c.household_id = private.my_household();
$$;

-- Deletes a category after moving its lines, in every month, to another
-- category of the household, or to none when p_target is null.
create function public.delete_category(p_id uuid, p_target uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid := private.my_household();
begin
  if v_household is null then
    raise exception 'Not a member of a household' using errcode = '42501';
  end if;
  if not exists (select 1 from public.categories where id = p_id and household_id = v_household) then
    raise exception 'Unknown category' using errcode = 'P0002';
  end if;
  if p_target is not null and (
    p_target = p_id
    or not exists (select 1 from public.categories where id = p_target and household_id = v_household)
  ) then
    raise exception 'Unknown target category' using errcode = 'P0002';
  end if;

  update public.lines set category_id = p_target where category_id = p_id;
  delete from public.categories where id = p_id;
end;
$$;

revoke all on function
  public.category_usage(),
  public.reorder_categories(uuid[]),
  public.delete_category(uuid, uuid)
from public, anon;

grant execute on function
  public.category_usage(),
  public.reorder_categories(uuid[]),
  public.delete_category(uuid, uuid)
to authenticated;
