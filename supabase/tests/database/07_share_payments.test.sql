-- "Part versée": declared payments of each member's share.
begin;
select plan(15);

set constraints all immediate;

\set alex '\'a0000000-0000-0000-0000-00000000000a\''
\set sam '\'b0000000-0000-0000-0000-00000000000b\''
\set eve '\'e0000000-0000-0000-0000-00000000000e\''

select
  (date_trunc('month', private.today()) - interval '1 month')::date as prev,
  date_trunc('month', private.today())::date as cur
\gset

-- The household's clock is pinned on the 6th: last month is locked.
select set_config('squirl.today', (:'cur'::date + 5)::text, true) is not null as pinned \gset

insert into auth.users (id, email) values
  (:alex, 'alex@example.test'), (:sam, 'sam@example.test'), (:eve, 'eve@example.test');

set local role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', :eve)::text, true);
select public.create_household('Eve', 'Eve') is not null as eve_home \gset

-- Alex's household, with Sam planned; last month and this month.
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.create_household('Alex & Sam', 'Alex', p_planned_name => 'Sam') as household \gset
select id as planned from public.planned_members \gset
select public.prepare_month(:'prev') as prev_id \gset
select public.prepare_month(:'cur') as cur_id \gset
select ok(private.month_locked(:'household'::uuid, :'prev'), 'last month is locked');

select lives_ok(
  format($$ insert into public.share_payments (month_id, user_id, amount) values (%L, %L, 1188) $$, :'cur_id', :alex),
  'a member marks their share paid'
);
select lives_ok(
  format($$ insert into public.share_payments (month_id, user_id, amount, paid_on) values (%L, %L, 972, %L) $$,
    :'prev_id', :'planned', :'prev'),
  'the planned member''s share is marked by the member, even on a locked month'
);
select results_eq(
  format($$ select amount, paid_on, created_by from public.share_payments where month_id = %L $$, :'cur_id'),
  format($$ values (1188.00::numeric(12,2), %L::date, %L::uuid) $$, (:'cur'::date + 5), :alex),
  'a payment is dated today by default and records its author'
);
select throws_ok(
  format($$ insert into public.share_payments (month_id, user_id, amount, created_by) values (%L, %L, 10, %L) $$,
    :'cur_id', :alex, :sam),
  '42501', null, 'a payment is recorded in the caller''s name'
);
select throws_ok(
  format($$ insert into public.share_payments (month_id, user_id, amount) values (%L, %L, 10) $$, :'cur_id', :eve),
  '42501', null, 'only a member''s share, or the planned member''s'
);
select throws_ok(
  format($$ insert into public.share_payments (month_id, user_id, amount) values (%L, %L, 0) $$, :'cur_id', :alex),
  '23514', null, 'a payment is not zero'
);
select throws_ok(
  $$ update public.share_payments set amount = 1 $$,
  '42501', null, 'a payment is cancelled, not changed'
);

-- An overpayment left in the treasury: a deposit and a negative payment.
select public.keep_overpayment(:'cur_id', :alex, 13.50, ' Trop versé ') as move \gset
select results_eq(
  format($$ select direction, label, amount from public.treasury_moves where id = %L $$, :'move'),
  $$ values ('in'::text, 'Trop versé'::text, 13.50::numeric(12,2)) $$,
  'the overpayment becomes a deposit'
);
select is(
  (select sum(amount) from public.share_payments where month_id = :'cur_id' and user_id = :alex),
  1174.50::numeric, 'a negative payment settles the share'
);
delete from public.treasury_moves where id = :'move';
select is(
  (select sum(amount) from public.share_payments where month_id = :'cur_id' and user_id = :alex),
  1188.00::numeric, 'deleting the deposit brings the overpayment back'
);

-- Eve sees nothing and cannot cancel.
select set_config('request.jwt.claims', json_build_object('sub', :eve)::text, true);
select is_empty($$ select * from public.share_payments $$, 'outsiders do not see share payments');
select throws_ok(
  format($$ select public.keep_overpayment(%L, %L, 10, 'x') $$, :'cur_id', :alex),
  '42501', null, 'outsiders cannot keep an overpayment'
);

-- Sam joins: the payments marked for the planned place become theirs.
select set_config('request.jwt.claims', json_build_object('sub', :alex)::text, true);
select public.create_invite() as code \gset
select set_config('request.jwt.claims', json_build_object('sub', :sam)::text, true);
select public.join_household(:'code', 'Sam') is not null as joined \gset
select results_eq(
  format($$ select user_id, amount from public.share_payments where month_id = %L $$, :'prev_id'),
  format($$ values (%L::uuid, 972.00::numeric(12,2)) $$, :sam),
  'the planned member''s payments follow them'
);

-- Either member cancels a payment, locked month included.
select isnt_empty(
  format($$ delete from public.share_payments where month_id = %L returning id $$, :'prev_id'),
  'a payment is cancelled, even on a locked month'
);
reset role;

select * from finish();
rollback;
