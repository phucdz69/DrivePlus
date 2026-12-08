-- ============================================================================
-- 06_wallet_and_payments.sql
-- Ví mô phỏng (wallets), Biến động số dư (wallet_transactions),
-- Thanh toán (payments), Chuẩn hóa payment_method, Kiểm tra số dư trước
-- khi đặt chuyến & Tự động khấu trừ / ghi nhận thanh toán khi hoàn thành.
-- Hợp nhất từ: 019, 021(cancel_fee ref_type), 034(wallet_topup_demo 1B),
--              035(payments_select_assigned_driver).
-- Idempotent: An toàn khi chạy trên DB mới hoặc chạy lại nhiều lần.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. BẢNG WALLETS (VÍ NGƯỜI DÙNG)
-- ----------------------------------------------------------------------------
create table if not exists public.wallets (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  balance    bigint not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

drop trigger if exists wallets_set_updated_at on public.wallets;
create trigger wallets_set_updated_at
  before update on public.wallets
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_profile_wallet()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.wallets (user_id, balance)
  values (new.id, 0)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_profile_created_create_wallet on public.profiles;
create trigger on_profile_created_create_wallet
  after insert on public.profiles
  for each row execute function public.handle_new_profile_wallet();

insert into public.wallets (user_id, balance)
select p.id, 0
  from public.profiles p
on conflict (user_id) do nothing;

-- ----------------------------------------------------------------------------
-- 2. BẢNG WALLET_TRANSACTIONS & PAYMENTS
-- ----------------------------------------------------------------------------
create table if not exists public.wallet_transactions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  type          text not null check (type in ('topup', 'payment', 'refund', 'adjustment')),
  amount        bigint not null check (amount <> 0),
  balance_after bigint not null check (balance_after >= 0),
  ref_type      text,
  ref_id        uuid,
  note          text,
  created_at    timestamptz not null default now()
);

do $$
declare
  r record;
begin
  for r in (
    select c.conname
      from pg_constraint c
      join pg_class t on c.conrelid = t.oid
      join pg_namespace n on t.relnamespace = n.oid
     where n.nspname = 'public'
       and t.relname = 'wallet_transactions'
       and c.contype = 'c'
       and pg_get_constraintdef(c.oid) ilike '%ref_type%'
  ) loop
    execute format('alter table public.wallet_transactions drop constraint %I', r.conname);
  end loop;
end;
$$;

alter table public.wallet_transactions
  add constraint wallet_transactions_ref_type_check
  check (ref_type in ('booking', 'maintenance', 'cancel_fee'));

create index if not exists idx_wallet_transactions_user_created
  on public.wallet_transactions (user_id, created_at desc);

create unique index if not exists idx_wallet_tx_cancel_fee_uniq
  on public.wallet_transactions (ref_id)
  where ref_type = 'cancel_fee';

create table if not exists public.payments (
  id            uuid primary key default gen_random_uuid(),
  ref_type      text not null check (ref_type in ('booking', 'maintenance')),
  ref_id        uuid not null,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  amount        bigint not null check (amount >= 0),
  wallet_amount bigint not null default 0 check (wallet_amount >= 0),
  cash_amount   bigint not null default 0 check (cash_amount >= 0),
  method        text not null check (method in ('cash', 'wallet')),
  status        text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'refunded')),
  note          text,
  paid_at       timestamptz,
  created_at    timestamptz not null default now(),
  constraint payments_ref_type_ref_id_key unique (ref_type, ref_id),
  constraint payments_amount_split_check check (wallet_amount + cash_amount = amount)
);

create index if not exists idx_payments_user_created
  on public.payments (user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 3. RLS & QUYỀN TRUY CẬP VÍ / THANH TOÁN
-- ----------------------------------------------------------------------------
alter table public.wallets enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.payments enable row level security;

drop policy if exists "wallets_select_own" on public.wallets;
create policy "wallets_select_own" on public.wallets
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "wallet_transactions_select_own" on public.wallet_transactions;
create policy "wallet_transactions_select_own" on public.wallet_transactions
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "payments_select_own" on public.payments;
create policy "payments_select_own" on public.payments
  for select to authenticated
  using (auth.uid() = user_id);

-- Cho phép tài xế xem trạng thái thanh toán của chuyến/đơn mình phụ trách (035)
drop policy if exists "payments_select_assigned_driver" on public.payments;
create policy "payments_select_assigned_driver" on public.payments
  for select to authenticated
  using (
    (ref_type = 'booking' and exists (
      select 1 from public.bookings b
       where b.id = ref_id and b.driver_id = auth.uid()
    ))
    or
    (ref_type = 'maintenance' and exists (
      select 1 from public.maintenance_appointments m
       where m.id = ref_id and m.driver_id = auth.uid()
    ))
  );

revoke all on public.wallets from public, anon, authenticated;
grant select on public.wallets to authenticated;

revoke all on public.wallet_transactions from public, anon, authenticated;
grant select on public.wallet_transactions to authenticated;

revoke all on public.payments from public, anon, authenticated;
grant select on public.payments to authenticated;

-- ----------------------------------------------------------------------------
-- 4. CHUẨN HÓA PAYMENT_METHOD TRƯỚC KHI CHECK CONSTRAINT
-- ----------------------------------------------------------------------------
create or replace function public.normalize_payment_method()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.payment_method is null or lower(btrim(new.payment_method)) not in ('cash', 'wallet') then
    new.payment_method := 'cash';
  else
    new.payment_method := lower(btrim(new.payment_method));
  end if;
  return new;
end;
$$;

drop trigger if exists a_bookings_normalize_payment_method on public.bookings;
create trigger a_bookings_normalize_payment_method
  before insert or update of payment_method on public.bookings
  for each row execute function public.normalize_payment_method();

drop trigger if exists a_maintenance_normalize_payment_method on public.maintenance_appointments;
create trigger a_maintenance_normalize_payment_method
  before insert or update of payment_method on public.maintenance_appointments
  for each row execute function public.normalize_payment_method();

revoke execute on function public.normalize_payment_method() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. RPC VÍ MÔ PHỎNG & TRIGGER THANH TOÁN TỰ ĐỘNG
-- ----------------------------------------------------------------------------

-- Nạp tiền mô phỏng (bản mới nhất 034: tối đa 1.000.000.000đ/lần)
create or replace function public.wallet_topup_demo(p_amount bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id     uuid := auth.uid();
  v_new_balance bigint;
begin
  if v_user_id is null then
    raise exception 'Yêu cầu đăng nhập để nạp tiền' using errcode = '42501';
  end if;

  if p_amount is null or p_amount < 1000 or p_amount > 1000000000 then
    raise exception 'Số tiền nạp mô phỏng mỗi lần phải từ 1.000đ đến 1.000.000.000đ' using errcode = '22003';
  end if;

  insert into public.wallets (user_id, balance)
  values (v_user_id, 0)
  on conflict (user_id) do nothing;

  update public.wallets
     set balance = balance + p_amount
   where user_id = v_user_id
  returning balance into v_new_balance;

  insert into public.wallet_transactions (
    user_id, type, amount, balance_after, ref_type, ref_id, note
  ) values (
    v_user_id, 'topup', p_amount, v_new_balance, null, null, 'Nạp tiền mô phỏng'
  );

  return v_new_balance;
end;
$$;

create or replace function public.my_wallet()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_balance bigint;
begin
  if v_user_id is null then
    raise exception 'Yêu cầu đăng nhập' using errcode = '42501';
  end if;

  insert into public.wallets (user_id, balance)
  values (v_user_id, 0)
  on conflict (user_id) do nothing;

  select balance into v_balance
    from public.wallets
   where user_id = v_user_id;

  return coalesce(v_balance, 0);
end;
$$;

create or replace function public.my_wallet_transactions(p_limit int default 30)
returns table (
  id            uuid,
  type          text,
  amount        bigint,
  balance_after bigint,
  ref_type      text,
  ref_id        uuid,
  note          text,
  created_at    timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id      uuid := auth.uid();
  v_actual_limit int := least(greatest(coalesce(p_limit, 30), 1), 100);
begin
  if v_user_id is null then
    raise exception 'Yêu cầu đăng nhập' using errcode = '42501';
  end if;

  return query
  select t.id, t.type, t.amount, t.balance_after, t.ref_type, t.ref_id, t.note, t.created_at
    from public.wallet_transactions t
   where t.user_id = v_user_id
   order by t.created_at desc
   limit v_actual_limit;
end;
$$;

-- Trigger kiểm tra số dư ví trước khi insert booking payment_method = 'wallet'
create or replace function public.check_booking_wallet_balance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_balance bigint;
  v_price   bigint;
  v_user_id uuid;
begin
  if new.payment_method = 'wallet' then
    v_user_id := coalesce(new.user_id, auth.uid());
    v_price := coalesce(round(new.estimated_price)::bigint, 0);

    if v_price > 0 then
      select balance into v_balance
        from public.wallets
       where user_id = v_user_id;

      v_balance := coalesce(v_balance, 0);

      if v_balance < v_price then
        raise exception 'Số dư ví (%đ) không đủ để đặt chuyến (ước tính %đ). Vui lòng nạp thêm tiền hoặc chọn thanh toán tiền mặt.',
          to_char(v_balance, 'FM999,999,999,999'),
          to_char(v_price, 'FM999,999,999,999')
          using errcode = 'P0001',
                detail = 'INSUFFICIENT_WALLET_BALANCE';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_check_booking_wallet_balance on public.bookings;
create trigger trg_check_booking_wallet_balance
  before insert on public.bookings
  for each row execute function public.check_booking_wallet_balance();

-- Trigger tự thanh toán khi booking -> 'completed'
create or replace function public.process_booking_payment_on_complete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_amount         bigint;
  v_wallet_balance bigint;
  v_wallet_deduct  bigint;
  v_shortfall      bigint;
  v_balance_after  bigint;
begin
  if exists (
    select 1 from public.payments where ref_type = 'booking' and ref_id = new.id
  ) then
    return new;
  end if;

  v_amount := coalesce(round(new.estimated_price)::bigint, 0);

  if v_amount = 0 then
    insert into public.payments (
      ref_type, ref_id, user_id, amount, wallet_amount, cash_amount, method, status, note, paid_at
    ) values (
      'booking', new.id, new.user_id, 0, 0, 0, new.payment_method, 'paid', 'Miễn phí (0đ)', now()
    ) on conflict (ref_type, ref_id) do nothing;
    return new;
  end if;

  if new.payment_method = 'cash' then
    insert into public.payments (
      ref_type, ref_id, user_id, amount, wallet_amount, cash_amount, method, status, note, paid_at
    ) values (
      'booking', new.id, new.user_id, v_amount, 0, v_amount, 'cash', 'paid',
      'Thanh toán tiền mặt trực tiếp cho tài xế', now()
    ) on conflict (ref_type, ref_id) do nothing;

  elsif new.payment_method = 'wallet' then
    begin
      insert into public.wallets (user_id, balance)
      values (new.user_id, 0)
      on conflict (user_id) do nothing;

      select balance into v_wallet_balance
        from public.wallets
       where user_id = new.user_id
         for update;

      v_wallet_balance := coalesce(v_wallet_balance, 0);

      if v_wallet_balance >= v_amount then
        update public.wallets
           set balance = balance - v_amount
         where user_id = new.user_id;

        v_balance_after := v_wallet_balance - v_amount;

        insert into public.wallet_transactions (
          user_id, type, amount, balance_after, ref_type, ref_id, note
        ) values (
          new.user_id, 'payment', -v_amount, v_balance_after, 'booking', new.id,
          'Thanh toán chuyến đi #' || substr(new.id::text, 1, 8)
        );

        insert into public.payments (
          ref_type, ref_id, user_id, amount, wallet_amount, cash_amount, method, status, note, paid_at
        ) values (
          'booking', new.id, new.user_id, v_amount, v_amount, 0, 'wallet', 'paid',
          'Thanh toán ví thành công', now()
        ) on conflict (ref_type, ref_id) do nothing;
      else
        v_wallet_deduct := greatest(v_wallet_balance, 0);
        v_shortfall := v_amount - v_wallet_deduct;

        if v_wallet_deduct > 0 then
          update public.wallets
             set balance = 0
           where user_id = new.user_id;

          insert into public.wallet_transactions (
            user_id, type, amount, balance_after, ref_type, ref_id, note
          ) values (
            new.user_id, 'payment', -v_wallet_deduct, 0, 'booking', new.id,
            'Trừ ví ' || to_char(v_wallet_deduct, 'FM999,999,999,999') || 'đ (thiếu ' ||
              to_char(v_shortfall, 'FM999,999,999,999') || 'đ chuyển sang tiền mặt)'
          );
        end if;

        insert into public.payments (
          ref_type, ref_id, user_id, amount, wallet_amount, cash_amount, method, status, note, paid_at
        ) values (
          'booking', new.id, new.user_id, v_amount, v_wallet_deduct, v_shortfall, 'wallet', 'paid',
          case
            when v_wallet_deduct > 0 then
              'Ví không đủ: đã trừ ví ' || to_char(v_wallet_deduct, 'FM999,999,999,999') ||
                'đ, còn thiếu ' || to_char(v_shortfall, 'FM999,999,999,999') || 'đ thu bằng tiền mặt'
            else
              'Ví 0đ: toàn bộ ' || to_char(v_amount, 'FM999,999,999,999') || 'đ chuyển sang thu bằng tiền mặt'
          end,
          now()
        ) on conflict (ref_type, ref_id) do nothing;
      end if;

    exception when others then
      raise warning 'Lỗi xử lý thanh toán ví cho booking %: %', new.id, sqlerrm;
      insert into public.payments (
        ref_type, ref_id, user_id, amount, wallet_amount, cash_amount, method, status, note, paid_at
      ) values (
        'booking', new.id, new.user_id, v_amount, 0, v_amount, 'wallet', 'failed',
        'Lỗi xử lý ví: ' || sqlerrm || ' -> Chuyển thu tiền mặt', null
      ) on conflict (ref_type, ref_id) do nothing;
    end;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_booking_process_payment_on_complete on public.bookings;
create trigger trg_booking_process_payment_on_complete
  after update on public.bookings
  for each row
  when (new.status = 'completed' and (old.status is distinct from 'completed'))
  execute function public.process_booking_payment_on_complete();

-- Trigger tự thanh toán khi maintenance_appointments -> 'completed'
create or replace function public.process_maintenance_payment_on_complete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_amount         bigint;
  v_wallet_balance bigint;
  v_wallet_deduct  bigint;
  v_shortfall      bigint;
  v_balance_after  bigint;
begin
  if exists (
    select 1 from public.payments where ref_type = 'maintenance' and ref_id = new.id
  ) then
    return new;
  end if;

  if coalesce(new.repair_quote, 0) > 0 or coalesce(new.transport_fee, 0) > 0 then
    v_amount := round(coalesce(new.repair_quote, 0) + coalesce(new.transport_fee, 0))::bigint;
  else
    v_amount := coalesce(round(new.total_price)::bigint, 0);
  end if;

  if v_amount = 0 then
    insert into public.payments (
      ref_type, ref_id, user_id, amount, wallet_amount, cash_amount, method, status, note, paid_at
    ) values (
      'maintenance', new.id, new.user_id, 0, 0, 0, new.payment_method, 'paid', 'Miễn phí (0đ)', now()
    ) on conflict (ref_type, ref_id) do nothing;
    return new;
  end if;

  if new.payment_method = 'cash' then
    insert into public.payments (
      ref_type, ref_id, user_id, amount, wallet_amount, cash_amount, method, status, note, paid_at
    ) values (
      'maintenance', new.id, new.user_id, v_amount, 0, v_amount, 'cash', 'paid',
      'Thanh toán tiền mặt tại cơ sở bảo dưỡng', now()
    ) on conflict (ref_type, ref_id) do nothing;

  elsif new.payment_method = 'wallet' then
    begin
      insert into public.wallets (user_id, balance)
      values (new.user_id, 0)
      on conflict (user_id) do nothing;

      select balance into v_wallet_balance
        from public.wallets
       where user_id = new.user_id
         for update;

      v_wallet_balance := coalesce(v_wallet_balance, 0);

      if v_wallet_balance >= v_amount then
        update public.wallets
           set balance = balance - v_amount
         where user_id = new.user_id;

        v_balance_after := v_wallet_balance - v_amount;

        insert into public.wallet_transactions (
          user_id, type, amount, balance_after, ref_type, ref_id, note
        ) values (
          new.user_id, 'payment', -v_amount, v_balance_after, 'maintenance', new.id,
          'Thanh toán dịch vụ bảo dưỡng #' || substr(new.id::text, 1, 8)
        );

        insert into public.payments (
          ref_type, ref_id, user_id, amount, wallet_amount, cash_amount, method, status, note, paid_at
        ) values (
          'maintenance', new.id, new.user_id, v_amount, v_amount, 0, 'wallet', 'paid',
          'Thanh toán ví bảo dưỡng thành công', now()
        ) on conflict (ref_type, ref_id) do nothing;
      else
        v_wallet_deduct := greatest(v_wallet_balance, 0);
        v_shortfall := v_amount - v_wallet_deduct;

        if v_wallet_deduct > 0 then
          update public.wallets
             set balance = 0
           where user_id = new.user_id;

          insert into public.wallet_transactions (
            user_id, type, amount, balance_after, ref_type, ref_id, note
          ) values (
            new.user_id, 'payment', -v_wallet_deduct, 0, 'maintenance', new.id,
            'Trừ ví ' || to_char(v_wallet_deduct, 'FM999,999,999,999') || 'đ (thiếu ' ||
              to_char(v_shortfall, 'FM999,999,999,999') || 'đ chuyển sang tiền mặt)'
          );
        end if;

        insert into public.payments (
          ref_type, ref_id, user_id, amount, wallet_amount, cash_amount, method, status, note, paid_at
        ) values (
          'maintenance', new.id, new.user_id, v_amount, v_wallet_deduct, v_shortfall, 'wallet', 'paid',
          case
            when v_wallet_deduct > 0 then
              'Ví không đủ: đã trừ ví ' || to_char(v_wallet_deduct, 'FM999,999,999,999') ||
                'đ, còn thiếu ' || to_char(v_shortfall, 'FM999,999,999,999') || 'đ thanh toán tiền mặt tại cơ sở'
            else
              'Ví 0đ: toàn bộ ' || to_char(v_amount, 'FM999,999,999,999') || 'đ chuyển sang thanh toán tiền mặt tại cơ sở'
          end,
          now()
        ) on conflict (ref_type, ref_id) do nothing;
      end if;

    exception when others then
      raise warning 'Lỗi xử lý thanh toán ví cho lịch bảo dưỡng %: %', new.id, sqlerrm;
      insert into public.payments (
        ref_type, ref_id, user_id, amount, wallet_amount, cash_amount, method, status, note, paid_at
      ) values (
        'maintenance', new.id, new.user_id, v_amount, 0, v_amount, 'wallet', 'failed',
        'Lỗi xử lý ví: ' || sqlerrm || ' -> Chuyển thu tiền mặt', null
      ) on conflict (ref_type, ref_id) do nothing;
    end;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_maintenance_process_payment_on_complete on public.maintenance_appointments;
create trigger trg_maintenance_process_payment_on_complete
  after update on public.maintenance_appointments
  for each row
  when (new.status = 'completed' and (old.status is distinct from 'completed'))
  execute function public.process_maintenance_payment_on_complete();

revoke execute on function public.wallet_topup_demo(bigint)               from public, anon;
revoke execute on function public.my_wallet()                             from public, anon;
revoke execute on function public.my_wallet_transactions(integer)         from public, anon;
grant  execute on function public.wallet_topup_demo(bigint)               to authenticated;
grant  execute on function public.my_wallet()                             to authenticated;
grant  execute on function public.my_wallet_transactions(integer)         to authenticated;

revoke execute on function public.handle_new_profile_wallet()             from public, anon, authenticated;
revoke execute on function public.check_booking_wallet_balance()          from public, anon, authenticated;
revoke execute on function public.process_booking_payment_on_complete()     from public, anon, authenticated;
revoke execute on function public.process_maintenance_payment_on_complete() from public, anon, authenticated;

commit;
