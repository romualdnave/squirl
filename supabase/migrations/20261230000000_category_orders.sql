-- The order of the categories is each member's own. The categories stay the
-- household's, and `categories.position` stays the order of a member who has
-- not chosen one. `reorder_categories`, which changes that shared order, is
-- kept for devices still on an older version of the app.

create table public.category_orders (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- A category missing here (added since) comes last; an id of a deleted one is ignored.
  category_ids uuid[] not null default '{}',
  updated_at timestamptz not null default now()
);

alter table public.category_orders enable row level security;
revoke all on public.category_orders from anon, authenticated;
grant select on public.category_orders to authenticated;

create policy "members read their category order" on public.category_orders
  for select to authenticated using (user_id = (select auth.uid()));

-- Saves the caller's order. Ids that are not of their household are left out.
create function public.save_category_order(p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_household uuid := private.my_household();
begin
  if v_household is null then
    raise exception 'Not a member of a household' using errcode = '42501';
  end if;
  insert into public.category_orders (user_id, category_ids)
  select v_user, coalesce(array_agg(o.id order by o.rank), '{}')
  from (
    select c.id, min(i.rank) as rank
    from unnest(p_ids) with ordinality as i(id, rank)
    join public.categories c on c.id = i.id and c.household_id = v_household
    group by c.id
  ) o
  on conflict (user_id) do update
    set category_ids = excluded.category_ids, updated_at = excluded.updated_at;
end;
$$;

revoke all on function public.save_category_order(uuid[]) from public, anon;
grant execute on function public.save_category_order(uuid[]) to authenticated;
