-- ============================================================================
-- 04_cancellations_and_penalties.sql
-- Quy tắc phí hủy (cancellation_rules), Nhật ký tài xế hủy (booking_cancellations),
-- Điểm phạt hủy của tài xế (driver_cancel_penalty), Hủy phía khách hàng & tài xế
-- (customer_cancel_booking, cancel_fee_preview, cancel_booking_by_customer,
--  driver_cancel_booking).
-- Hợp nhất từ: 012, 017, 018(driver_cancel_penalty), 021(trừ cancel_unmatched_bookings).
-- Lưu ý: driver_cancel_booking & cancel_booking_by_customer là PL/pgSQL nên
--        chạy an toàn trước 05 (nơi định nghĩa dispatch_booking & wallets).
-- Idempotent: An toàn khi chạy trên DB mới hoặc chạy lại nhiều lần.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. CẤU HÌNH PHÍ HỦY CHUYẾN (CANCELLATION_RULES)
-- ----------------------------------------------------------------------------
create table if not exists public.cancellation_rules (
  id                  text primary key default 'default',
  free_grace_seconds  int not null default 120,    -- Miễn phí nếu khách hủy trong 120s sau khi tài xế nhận
  fee_flat            bigint not null default 10000,
  fee_arrived_percent numeric not null default 30,
  fee_arrived_min     bigint not null default 10000,
  rounding            int not null default 500,
  is_active           boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

drop trigger if exists cancellation_rules_set_updated_at on public.cancellation_rules;
create trigger cancellation_rules_set_updated_at
  before update on public.cancellation_rules
  for each row execute function public.set_updated_at();

alter table public.cancellation_rules enable row level security;

drop policy if exists "cancellation_rules_select_all" on public.cancellation_rules;
create policy "cancellation_rules_select_all" on public.cancellation_rules
  for select to authenticated using (true);

revoke all on public.cancellation_rules from public, anon, authenticated;
grant select on public.cancellation_rules to authenticated;

insert into public.cancellation_rules (
  id, free_grace_seconds, fee_flat, fee_arrived_percent, fee_arrived_min, rounding, is_active
) values ('default', 120, 10000, 30, 10000, 500, true)
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 2. NHẬT KÝ HỦY CHUYẾN CỦA TÀI XẾ & ĐIỂM PHẠT (012 + 018)
-- ----------------------------------------------------------------------------
create table if not exists public.booking_cancellations (
  id         uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  driver_id  uuid not null references auth.users (id),
  reason     text not null check (reason in ('customer_no_show', 'vehicle_issue', 'safety', 'other')),
  is_excused boolean not null,
  created_at timestamptz not null default now()
);

alter table public.booking_cancellations enable row level security;

drop policy if exists booking_cancellations_select_own on public.booking_cancellations;
create policy booking_cancellations_select_own on public.booking_cancellations
  for select to authenticated using (driver_id = auth.uid());

revoke all on public.booking_cancellations from anon, authenticated;
grant select on public.booking_cancellations to authenticated;

-- Điểm phạt hủy (0.1/lần trong 30 ngày, tối đa 0.5) dùng trong dispatch_booking
create or replace function public.driver_cancel_penalty(p_driver_id uuid)
returns numeric
language sql stable security definer set search_path = public as $$
  select least(0.5, 0.1 * count(*))
    from public.booking_cancellations
   where driver_id = p_driver_id and created_at > now() - interval '30 days';
$$;
revoke execute on function public.driver_cancel_penalty(uuid) from public, anon, authenticated;

-- Tài xế hủy chuyến: trả chuyến về pending & tự điều phối lại
create or replace function public.driver_cancel_booking(p_booking_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_booking public.bookings;
  v_excused boolean;
begin
  if p_reason not in ('customer_no_show', 'vehicle_issue', 'safety', 'other') then
    raise exception 'INVALID_REASON';
  end if;

  select * into v_booking from public.bookings
   where id = p_booking_id and driver_id = auth.uid() and status in ('accepted', 'arrived') for update;
  if v_booking.id is null then
    raise exception 'STATE_CONFLICT';
  end if;

  v_excused :=
       v_booking.accepted_at >= now() - interval '2 minutes'
    or (p_reason = 'customer_no_show' and v_booking.arrived_at is not null
        and v_booking.arrived_at <= now() - interval '5 minutes')
    or p_reason in ('vehicle_issue', 'safety');

  insert into public.booking_cancellations (booking_id, driver_id, reason, is_excused)
  values (p_booking_id, auth.uid(), p_reason, v_excused);

  update public.bookings
     set status = 'pending', driver_id = null,
         accepted_at = null, arrived_at = null, started_at = null
   where id = p_booking_id;

  perform public.dispatch_booking(p_booking_id);
end;
$$;
revoke execute on function public.driver_cancel_booking(uuid, text) from public, anon;
grant  execute on function public.driver_cancel_booking(uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. KHÁCH HÀNG HỦY CHUYẾN & PHÍ HỦY (017 + 021)
-- ----------------------------------------------------------------------------

-- Bản đơn giản (tương thích user_app cũ)
create or replace function public.customer_cancel_booking(p_booking_id uuid, p_reason text, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_updated int;
begin
  if p_reason is null or p_reason not in (
    'changed_mind', 'wrong_address', 'driver_too_far', 'driver_asked_cancel', 'booked_by_mistake', 'other'
  ) then
    raise exception 'INVALID_REASON';
  end if;
  if p_reason = 'other' and v_note is null then
    raise exception 'NOTE_REQUIRED';
  end if;

  update public.bookings
     set status = 'cancelled',
         cancel_reason = p_reason,
         cancel_note = left(v_note, 300),
         cancelled_by = 'customer',
         cancelled_at = now()
   where id = p_booking_id
     and user_id = auth.uid()
     and status in ('pending', 'accepted', 'arrived');

  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    raise exception 'STATE_CONFLICT';
  end if;
end;
$$;
revoke execute on function public.customer_cancel_booking(uuid, text, text) from public, anon;
grant  execute on function public.customer_cancel_booking(uuid, text, text) to authenticated;

-- Tính phí hủy dùng chung cho xem trước và hủy thật
create or replace function public._calc_booking_cancel_fee(
  p_booking       uuid,
  out fee         bigint,
  out is_free     boolean,
  out reason_code text,
  out free_until  timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status      text;
  v_price       numeric;
  v_accepted_at timestamptz;
  v_rule        record;
  v_grace       int := 120;
  v_flat        bigint := 10000;
  v_percent     numeric := 30;
  v_min         bigint := 10000;
  v_rounding    int := 500;
  v_raw         numeric;
begin
  select b.status, coalesce(b.estimated_price, 0), b.accepted_at
    into v_status, v_price, v_accepted_at
    from public.bookings b
   where b.id = p_booking;

  if not found then
    raise exception 'Không tìm thấy chuyến đi' using errcode = 'P0002';
  end if;

  select * into v_rule from public.cancellation_rules where id = 'default' and is_active limit 1;
  if found then
    v_grace := coalesce(v_rule.free_grace_seconds, v_grace);
    v_flat := coalesce(v_rule.fee_flat, v_flat);
    v_percent := coalesce(v_rule.fee_arrived_percent, v_percent);
    v_min := coalesce(v_rule.fee_arrived_min, v_min);
    v_rounding := coalesce(v_rule.rounding, v_rounding);
  end if;

  if v_status = 'pending' then
    fee := 0; is_free := true; reason_code := 'pending_free'; free_until := null;

  elsif v_status = 'accepted' then
    free_until := coalesce(v_accepted_at, now()) + make_interval(secs => v_grace);
    if now() <= free_until then
      fee := 0; is_free := true; reason_code := 'grace_period_free';
    else
      fee := v_flat; is_free := false; reason_code := 'accepted_flat_fee'; free_until := null;
    end if;

  elsif v_status = 'arrived' then
    v_raw := v_price * v_percent / 100.0;
    if v_rounding > 0 then
      v_raw := round(v_raw / v_rounding) * v_rounding;
    end if;
    fee := greatest(v_min, round(v_raw)::bigint);
    is_free := false; reason_code := 'arrived_fee'; free_until := null;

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
    raise exception 'Trạng thái chuyến đi không hợp lệ: %', v_status
      using errcode = 'P0001', detail = 'invalid_booking_status';
  end if;
end;
$$;
revoke execute on function public._calc_booking_cancel_fee(uuid) from public, anon, authenticated;

-- Xem trước phí hủy: { fee, free, reason_code, free_until? }
create or replace function public.cancel_fee_preview(p_booking uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_calc  record;
  v_res   jsonb;
begin
  if auth.uid() is null then
    raise exception 'Yêu cầu đăng nhập (unauthenticated)' using errcode = '42501', detail = 'unauthenticated';
  end if;

  select user_id into v_owner from public.bookings where id = p_booking;
  if not found then
    raise exception 'Không tìm thấy chuyến đi' using errcode = 'P0002';
  end if;
  if v_owner <> auth.uid() then
    raise exception 'Không có quyền xem thông tin chuyến này' using errcode = '42501', detail = 'permission_denied';
  end if;

  select * into v_calc from public._calc_booking_cancel_fee(p_booking);
  v_res := jsonb_build_object('fee', v_calc.fee, 'free', v_calc.is_free, 'reason_code', v_calc.reason_code);
  if v_calc.free_until is not null then
    v_res := v_res || jsonb_build_object('free_until', v_calc.free_until);
  end if;
  return v_res;
end;
$$;
revoke execute on function public.cancel_fee_preview(uuid) from public, anon;
grant  execute on function public.cancel_fee_preview(uuid) to authenticated;

-- Khách hủy có phí (tương thích partner): { ok, status, fee, fee_paid }
create or replace function public.cancel_booking_by_customer(p_booking uuid, p_reason text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_reason   text := p_reason;
  v_note     text := nullif(btrim(coalesce(p_note, '')), '');
  v_b        public.bookings;
  v_calc     record;
  v_balance  bigint;
  v_fee_paid bigint := 0;
begin
  if v_uid is null then
    raise exception 'Yêu cầu đăng nhập (unauthenticated)' using errcode = '42501', detail = 'unauthenticated';
  end if;

  if v_reason = 'driver_asked' then
    v_reason := 'driver_asked_cancel';
  end if;
  if v_reason is null or v_reason not in (
    'changed_mind', 'wrong_address', 'driver_too_far', 'driver_asked_cancel', 'booked_by_mistake', 'other'
  ) then
    raise exception 'Lý do hủy không hợp lệ: % (invalid_reason)', p_reason using errcode = '22023', detail = 'invalid_reason';
  end if;

  select * into v_b from public.bookings where id = p_booking for update;
  if v_b.id is null then
    raise exception 'Không tìm thấy chuyến đi' using errcode = 'P0002';
  end if;
  if v_b.user_id <> v_uid then
    raise exception 'Không có quyền hủy chuyến này' using errcode = '42501', detail = 'permission_denied';
  end if;

  select * into v_calc from public._calc_booking_cancel_fee(p_booking);

  if v_calc.fee > 0 then
    if exists (select 1 from public.wallet_transactions where ref_type = 'cancel_fee' and ref_id = p_booking) then
      select coalesce(abs(amount), 0) into v_fee_paid
        from public.wallet_transactions where ref_type = 'cancel_fee' and ref_id = p_booking;
    else
      insert into public.wallets (user_id, balance) values (v_uid, 0) on conflict (user_id) do nothing;
      select balance into v_balance from public.wallets where user_id = v_uid for update;
      v_fee_paid := least(coalesce(v_balance, 0), v_calc.fee);

      if v_fee_paid > 0 then
        update public.wallets set balance = balance - v_fee_paid where user_id = v_uid;
        insert into public.wallet_transactions (user_id, type, amount, balance_after, ref_type, ref_id, note)
        values (v_uid, 'payment', -v_fee_paid, v_balance - v_fee_paid, 'cancel_fee', p_booking,
                'Phí hủy chuyến #' || substr(p_booking::text, 1, 8));
      end if;
    end if;
  end if;

  update public.bookings
     set status = 'cancelled',
         cancel_reason = v_reason,
         cancel_note = left(v_note, 300),
         cancelled_by = 'customer',
         cancelled_at = now(),
         cancel_fee = v_calc.fee,
         cancel_fee_paid = v_fee_paid
   where id = p_booking;

  return jsonb_build_object('ok', true, 'status', 'cancelled', 'fee', v_calc.fee, 'fee_paid', v_fee_paid);
end;
$$;
revoke execute on function public.cancel_booking_by_customer(uuid, text, text) from public, anon;
grant  execute on function public.cancel_booking_by_customer(uuid, text, text) to authenticated;

commit;
