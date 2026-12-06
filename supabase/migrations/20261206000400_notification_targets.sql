-- N3 carries what it is about: the line of an expense or a refund, the entry
-- of an income. Its link opens the month on it.

create or replace function private.on_payment_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line public.lines;
  v_top public.lines;
  v_month public.months;
begin
  if auth.uid() is null then
    return null;
  end if;
  select * into v_line from public.lines where id = new.line_id;
  select * into v_top from public.lines where id = coalesce(v_line.parent_id, v_line.id);
  select * into v_month from public.months where id = v_line.month_id;
  perform private.notify_members(
    v_month.household_id, auth.uid(), 'N3', v_month.month,
    jsonb_build_object(
      'author', private.member_name(auth.uid()),
      'kind', case when new.amount > 0 then 'expense' else 'refund' end,
      'label', v_line.label,
      'amount', abs(round(new.amount * 100))::bigint,
      'category', (select name from public.categories where id = v_top.category_id),
      'line', v_line.id
    ),
    'N3:' || auth.uid(), '2 minutes'
  );
  return null;
end;
$$;

create or replace function private.on_receipt_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month public.months;
begin
  if auth.uid() is null then
    return null;
  end if;
  select * into v_month from public.months where id = new.month_id;
  perform private.notify_members(
    v_month.household_id, auth.uid(), 'N3', v_month.month,
    jsonb_build_object(
      'author', private.member_name(auth.uid()),
      'kind', 'income',
      'label', new.label,
      'amount', round(new.amount * 100)::bigint,
      'receipt', new.id
    ),
    'N3:' || auth.uid(), '2 minutes'
  );
  return null;
end;
$$;
