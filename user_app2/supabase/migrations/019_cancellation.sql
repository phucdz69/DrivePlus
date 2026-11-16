-- Migration 019: cancellation
-- Hủy chuyến có lý do và phí cho khách hàng & tài xế, điều chỉnh hàng chờ tái điều phối

-- ============================================================================
-- 1. BẢNG CẤU HÌNH PHÍ HỦY CHUYẾN (cancellation_rules)
-- ============================================================================
create table if not exists public.cancellation_rules (
  id text primary key default 'default',
  free_grace_seconds int not null default 120,    -- Miễn phí nếu khách hủy trong 120s sau khi tài xế nhận
  fee_flat bigint not null default 10000,          -- Phí cố định khi hủy sau thời gian miễn phí, tài xế CHƯA đến
  fee_arrived_percent numeric not null default 30, -- Phí khi tài xế ĐÃ đến (% giá chuyến)
  fee_arrived_min bigint not null default 10000,   -- Phí tối thiểu khi tài xế ĐÃ đến
  rounding int not null default 500,               -- Làm tròn phí hủy đến 500đ
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Trigger cập nhật updated_at
drop trigger if exists cancellation_rules_set_updated_at on public.cancellation_rules;
create trigger cancellation_rules_set_updated_at
  before update on public.cancellation_rules
  for each row execute function public.set_updated_at();

-- RLS: authenticated chỉ SELECT, cấm ghi
alter table public.cancellation_rules enable row level security;

drop policy if exists "cancellation_rules_select_all" on public.cancellation_rules;
create policy "cancellation_rules_select_all" on public.cancellation_rules
  for select to authenticated
  using (true);

revoke all on public.cancellation_rules from public, anon;
revoke insert, update, delete on public.cancellation_rules from authenticated;
grant select on public.cancellation_rules to authenticated;

-- Seed dòng cấu hình mặc định (id = 'default')
insert into public.cancellation_rules (
  id, free_grace_seconds, fee_flat, fee_arrived_percent, fee_arrived_min, rounding, is_active
) values (
  'default', 120, 10000, 30, 10000, 500, true
) on conflict (id) do nothing;


-- ============================================================================
-- 2. BẢNG NHẬT KÝ HỦY CHUYẾN (booking_cancellations)
-- ============================================================================
create table if not exists public.booking_cancellations (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  cancelled_by text not null check (cancelled_by in ('customer', 'driver', 'system')),
  actor_id uuid references auth.users(id),
  from_status text not null,
  reason text not null,
  note text,
  fee bigint not null default 0 check (fee >= 0),
  fee_paid bigint not null default 0 check (fee_paid >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_booking_cancellations_booking_id
  on public.booking_cancellations (booking_id);

alter table public.booking_cancellations enable row level security;

-- Không cấp quyền SELECT, INSERT, UPDATE, DELETE cho anon và authenticated
-- Chỉ hàm security definer và service_role được ghi / đọc
revoke all on public.booking_cancellations from public, anon, authenticated;


-- ============================================================================
-- 3. CỘT MỚI TRÊN bookings (requeued_at) & CẬP NHẬT CONSTRAINT VÍ
-- ============================================================================
alter table public.bookings
  add column if not exists requeued_at timestamptz;

-- Không cấp quyền UPDATE cột requeued_at cho authenticated (chỉ sửa qua RPC)

-- Mở rộng ràng buộc ref_type của bảng wallet_transactions để hỗ trợ 'cancel_fee'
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

-- Đảm bảo tính idempotent: mỗi chuyến đi chỉ bị trừ phí hủy một lần trong ví
create unique index if not exists idx_wallet_tx_cancel_fee_uniq
  on public.wallet_transactions (ref_id)
  where ref_type = 'cancel_fee';


-- ============================================================================
-- 4. SỬA cancel_unmatched_bookings (DÙNG coalesce(requeued_at, created_at))
-- ============================================================================
create or replace function public.cancel_unmatched_bookings(p_after interval default interval '3 minutes')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
  v_cancelled_ids uuid[];
begin
  -- Tìm và chuyển sang 'cancelled' các booking thỏa mãn:
  -- - status = 'pending'
  -- - driver_id is null
  -- - mốc thời gian (requeued_at nếu có, ngược lại là created_at) <= now() - p_after
  -- - không có lời mời nào đang 'offered' còn hạn
  with target_bookings as (
    select b.id
    from public.bookings b
    where b.status = 'pending'
      and b.driver_id is null
      and coalesce(b.requeued_at, b.created_at) <= now() - p_after
      and not exists (
        select 1
        from public.booking_offers o
        where o.booking_id = b.id
          and o.status = 'offered'
          and o.expires_at > now()
      )
    for update skip locked
  ),
  updated as (
    update public.bookings b
    set status = 'cancelled'
    from target_bookings tb
    where b.id = tb.id
    returning b.id
  )
  select coalesce(array_agg(id), '{}') into v_cancelled_ids
  from updated;

  v_count := coalesce(array_length(v_cancelled_ids, 1), 0);

  if v_count > 0 then
    -- Ghi nhật ký hủy hệ thống cho các chuyến timeout
    insert into public.booking_cancellations (
      booking_id,
      cancelled_by,
      actor_id,
      from_status,
      reason,
      note,
      fee,
      fee_paid
    )
    select id, 'system', null, 'pending', 'unmatched_timeout', 'Không tìm thấy tài xế sau thời gian chờ', 0, 0
    from unnest(v_cancelled_ids) as id;

    -- Chuyển các lời mời còn sót sang 'cancelled'
    update public.booking_offers
    set status = 'cancelled',
        responded_at = coalesce(responded_at, now())
    where booking_id = any(v_cancelled_ids)
      and status = 'offered';
  end if;

  return v_count;
end;
$$;

revoke execute on function public.cancel_unmatched_bookings(interval) from public, anon, authenticated;


-- ============================================================================
-- 5. HÀM TÍNH PHÍ HỦY CHUYẾN DÙNG CHUNG (_calc_booking_cancel_fee)
-- ============================================================================
create or replace function public._calc_booking_cancel_fee(
  p_booking uuid,
  out fee bigint,
  out is_free boolean,
  out reason_code text,
  out free_until timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_price numeric;
  v_rule record;
  v_accepted_at timestamptz;
  v_grace_interval interval;
  v_raw_fee numeric;
  v_rounded_fee numeric;
begin
  select b.status, coalesce(b.estimated_price, 0)
  into v_status, v_price
  from public.bookings b
  where b.id = p_booking;

  if not found then
    raise exception 'Không tìm thấy chuyến đi' using errcode = 'P0002';
  end if;

  select * into v_rule
  from public.cancellation_rules
  where id = 'default' and is_active = true
  limit 1;

  if not found then
    v_rule.free_grace_seconds := 120;
    v_rule.fee_flat := 10000;
    v_rule.fee_arrived_percent := 30;
    v_rule.fee_arrived_min := 10000;
    v_rule.rounding := 500;
  end if;

  if v_status = 'pending' then
    fee := 0;
    is_free := true;
    reason_code := 'pending_free';
    free_until := null;
    return;

  elsif v_status = 'accepted' then
    -- Thời điểm nhận cuốc lấy từ booking_offers.responded_at của lời mời accepted
    select o.responded_at into v_accepted_at
    from public.booking_offers o
    where o.booking_id = p_booking and o.status = 'accepted'
    order by o.responded_at desc nulls last
    limit 1;

    v_grace_interval := (coalesce(v_rule.free_grace_seconds, 120) || ' seconds')::interval;
    if v_accepted_at is not null then
      free_until := v_accepted_at + v_grace_interval;
    else
      free_until := now() + v_grace_interval;
    end if;

    if now() <= free_until then
      fee := 0;
      is_free := true;
      reason_code := 'grace_period_free';
      return;
    else
      fee := coalesce(v_rule.fee_flat, 10000);
      is_free := false;
      reason_code := 'accepted_flat_fee';
      free_until := null;
      return;
    end if;

  elsif v_status = 'arrived' then
    v_raw_fee := v_price * (coalesce(v_rule.fee_arrived_percent, 30) / 100.0);
    if coalesce(v_rule.rounding, 500) > 0 then
      v_rounded_fee := round(v_raw_fee / v_rule.rounding) * v_rule.rounding;
    else
      v_rounded_fee := round(v_raw_fee);
    end if;
    fee := greatest(coalesce(v_rule.fee_arrived_min, 10000), v_rounded_fee::bigint);
    is_free := false;
    reason_code := 'arrived_fee';
    free_until := null;
    return;

  elsif v_status = 'in_progress' then
    raise exception 'Chuyến đi đang diễn ra, không thể hủy (cannot_cancel_in_progress)'
      using errcode = 'P0001', detail = 'cannot_cancel_in_progress';

  elsif v_status = 'completed' then
    raise exception 'Chuyến đi đã hoàn thành, không thể hủy (already_completed)'
      using errcode = 'P0001', detail = 'already_completed';

  elsif v_status = 'cancelled' then
    raise exception 'Chuyến đi đã bị hủy trước đó (already_cancelled)'
      using errcode = 'P0001', detail = 'already_cancelled';

  else
    raise exception 'Trạng thái chuyến đi không hợp lệ để tính phí: %', v_status
      using errcode = 'P0001', detail = 'invalid_booking_status';
  end if;
end;
$$;

revoke execute on function public._calc_booking_cancel_fee(uuid) from public, anon, authenticated;


-- ============================================================================
-- 6. HÀM XEM TRƯỚC PHÍ HỦY (cancel_fee_preview)
-- ============================================================================
create or replace function public.cancel_fee_preview_for_user(
  p_booking uuid,
  p_user uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking_user uuid;
  v_calc record;
  v_res jsonb;
begin
  if p_user is null then
    raise exception 'Yêu cầu đăng nhập (unauthenticated)'
      using errcode = '42501', detail = 'unauthenticated';
  end if;

  select user_id into v_booking_user
  from public.bookings
  where id = p_booking;

  if not found then
    raise exception 'Không tìm thấy chuyến đi' using errcode = 'P0002';
  end if;

  if v_booking_user <> p_user then
    raise exception 'Không có quyền xem thông tin chuyến này'
      using errcode = '42501', detail = 'permission_denied';
  end if;

  select * into v_calc from public._calc_booking_cancel_fee(p_booking);

  v_res := jsonb_build_object(
    'fee', v_calc.fee,
    'free', v_calc.is_free,
    'reason_code', v_calc.reason_code
  );

  if v_calc.free_until is not null then
    v_res := v_res || jsonb_build_object('free_until', v_calc.free_until);
  end if;

  return v_res;
end;
$$;

create or replace function public.cancel_fee_preview(p_booking uuid)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select public.cancel_fee_preview_for_user(p_booking, auth.uid());
$$;

revoke execute on function public.cancel_fee_preview_for_user(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.cancel_fee_preview(uuid) from public, anon;
grant execute on function public.cancel_fee_preview(uuid) to authenticated;


-- ============================================================================
-- 7. HÀM KHÁCH HÀNG HỦY CHUYẾN (cancel_booking_by_customer)
-- ============================================================================
create or replace function public.cancel_booking_by_customer_for_user(
  p_booking uuid,
  p_user uuid,
  p_reason text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_b record;
  v_calc record;
  v_wallet_bal bigint;
  v_fee_paid bigint := 0;
begin
  if p_user is null then
    raise exception 'Yêu cầu đăng nhập (unauthenticated)'
      using errcode = '42501', detail = 'unauthenticated';
  end if;

  if p_reason is null or p_reason not in (
    'changed_mind', 'driver_too_far', 'wrong_address', 'driver_asked', 'booked_by_mistake', 'other'
  ) then
    raise exception 'Lý do hủy không hợp lệ: % (invalid_reason)', p_reason
      using errcode = '22023', detail = 'invalid_reason';
  end if;

  -- Khóa dòng chuyến bằng for update để chống hủy đồng thời
  select * into v_b
  from public.bookings
  where id = p_booking
  for update;

  if not found then
    raise exception 'Không tìm thấy chuyến đi' using errcode = 'P0002';
  end if;

  if v_b.user_id <> p_user then
    raise exception 'Không có quyền hủy chuyến này'
      using errcode = '42501', detail = 'permission_denied';
  end if;

  if v_b.status = 'cancelled' then
    raise exception 'Chuyến đi đã bị hủy trước đó (already_cancelled)'
      using errcode = 'P0001', detail = 'already_cancelled';
  end if;

  if v_b.status in ('in_progress', 'completed') then
    raise exception 'Không thể hủy chuyến ở trạng thái % (cannot_cancel_%)', v_b.status, v_b.status
      using errcode = 'P0001', detail = 'cannot_cancel_' || v_b.status;
  end if;

  if v_b.status not in ('pending', 'accepted', 'arrived') then
    raise exception 'Trạng thái chuyến không hợp lệ để hủy: %', v_b.status
      using errcode = 'P0001', detail = 'invalid_booking_status';
  end if;

  -- Tính phí hủy theo hàm dùng chung
  select * into v_calc from public._calc_booking_cancel_fee(p_booking);

  -- Thu phí: trừ ví khách TỐI ĐA bằng số dư hiện có (không làm âm ví, không phụ thuộc payment_method)
  if v_calc.fee > 0 then
    insert into public.wallets (user_id, balance)
    values (v_b.user_id, 0)
    on conflict (user_id) do nothing;

    select balance into v_wallet_bal
    from public.wallets
    where user_id = v_b.user_id
    for update;

    v_wallet_bal := coalesce(v_wallet_bal, 0);
    v_fee_paid := least(v_wallet_bal, v_calc.fee);

    -- Đảm bảo idempotent theo (ref_type = 'cancel_fee', ref_id = p_booking)
    if not exists (
      select 1 from public.wallet_transactions
      where ref_type = 'cancel_fee' and ref_id = p_booking
    ) then
      if v_fee_paid > 0 then
        update public.wallets
        set balance = balance - v_fee_paid
        where user_id = v_b.user_id;

        insert into public.wallet_transactions (
          user_id,
          type,
          amount,
          balance_after,
          ref_type,
          ref_id,
          note
        ) values (
          v_b.user_id,
          'payment',
          -v_fee_paid,
          v_wallet_bal - v_fee_paid,
          'cancel_fee',
          p_booking,
          'Phí hủy chuyến #' || substr(p_booking::text, 1, 8)
        );
      end if;
    else
      select coalesce(abs(amount), 0) into v_fee_paid
      from public.wallet_transactions
      where ref_type = 'cancel_fee' and ref_id = p_booking;
    end if;
  end if;

  -- Cập nhật trạng thái chuyến sang 'cancelled'
  update public.bookings
  set status = 'cancelled'
  where id = p_booking;

  -- Các booking_offers còn 'offered' của chuyến chuyển sang 'cancelled'
  update public.booking_offers
  set status = 'cancelled',
      responded_at = coalesce(responded_at, now())
  where booking_id = p_booking and status = 'offered';

  -- Ghi một dòng vào bảng booking_cancellations
  insert into public.booking_cancellations (
    booking_id,
    cancelled_by,
    actor_id,
    from_status,
    reason,
    note,
    fee,
    fee_paid
  ) values (
    p_booking,
    'customer',
    p_user,
    v_b.status,
    p_reason,
    p_note,
    v_calc.fee,
    v_fee_paid
  );

  return jsonb_build_object(
    'ok', true,
    'status', 'cancelled',
    'fee', v_calc.fee,
    'fee_paid', v_fee_paid
  );
end;
$$;

create or replace function public.cancel_booking_by_customer(
  p_booking uuid,
  p_reason text,
  p_note text default null
)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select public.cancel_booking_by_customer_for_user(p_booking, auth.uid(), p_reason, p_note);
$$;

revoke execute on function public.cancel_booking_by_customer_for_user(uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function public.cancel_booking_by_customer(uuid, text, text) from public, anon;
grant execute on function public.cancel_booking_by_customer(uuid, text, text) to authenticated;


-- ============================================================================
-- 8. HÀM TÀI XẾ HỦY CHUYẾN (cancel_trip_by_driver)
-- ============================================================================
create or replace function public.cancel_trip_by_driver_for_driver(
  p_booking uuid,
  p_driver uuid,
  p_reason text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_b record;
begin
  if p_driver is null then
    raise exception 'Yêu cầu đăng nhập tài xế (unauthenticated)'
      using errcode = '42501', detail = 'unauthenticated';
  end if;

  if p_reason is null or p_reason not in (
    'vehicle_issue', 'customer_no_show', 'customer_unreachable', 'emergency', 'other'
  ) then
    raise exception 'Lý do hủy của tài xế không hợp lệ: % (invalid_reason)', p_reason
      using errcode = '22023', detail = 'invalid_reason';
  end if;

  -- Khóa dòng chuyến bằng for update
  select * into v_b
  from public.bookings
  where id = p_booking
  for update;

  if not found then
    raise exception 'Không tìm thấy chuyến đi' using errcode = 'P0002';
  end if;

  if v_b.driver_id is distinct from p_driver then
    raise exception 'Bạn không phải là tài xế phụ trách chuyến này'
      using errcode = '42501', detail = 'permission_denied';
  end if;

  if v_b.status = 'in_progress' then
    raise exception 'Không thể hủy chuyến đang chở khách (cannot_cancel_in_progress)'
      using errcode = 'P0001', detail = 'cannot_cancel_in_progress';
  end if;

  if v_b.status not in ('accepted', 'arrived') then
    raise exception 'Tài xế chỉ có thể hủy chuyến khi ở trạng thái accepted hoặc arrived (trạng thái: %)', v_b.status
      using errcode = 'P0001', detail = 'invalid_booking_status';
  end if;

  -- Hiệu ứng: bookings.status về 'pending', driver_id về null, arrived_at về null, requeued_at = now()
  update public.bookings
  set status = 'pending',
      driver_id = null,
      arrived_at = null,
      requeued_at = now()
  where id = p_booking;

  -- Lời mời đã accepted của tài xế đó chuyển sang 'cancelled'
  update public.booking_offers
  set status = 'cancelled'
  where booking_id = p_booking and driver_id = p_driver and status = 'accepted';

  -- Ghi nhật ký booking_cancellations (cancelled_by = 'driver', fee = 0, fee_paid = 0). Không tính phí khách
  insert into public.booking_cancellations (
    booking_id,
    cancelled_by,
    actor_id,
    from_status,
    reason,
    note,
    fee,
    fee_paid
  ) values (
    p_booking,
    'driver',
    p_driver,
    v_b.status,
    p_reason,
    p_note,
    0,
    0
  );

  return jsonb_build_object(
    'ok', true,
    'requeued', true
  );
end;
$$;

create or replace function public.cancel_trip_by_driver(
  p_booking uuid,
  p_reason text,
  p_note text default null
)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select public.cancel_trip_by_driver_for_driver(p_booking, auth.uid(), p_reason, p_note);
$$;

revoke execute on function public.cancel_trip_by_driver_for_driver(uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function public.cancel_trip_by_driver(uuid, text, text) from public, anon;
grant execute on function public.cancel_trip_by_driver(uuid, text, text) to authenticated;

