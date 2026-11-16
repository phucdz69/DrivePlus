-- 021: Phí hủy chuyến của khách và tự hủy chuyến không tìm được tài xế. Chạy SAU 017, 019.
-- Port ý tưởng từ user_app1/supabase/migrations/019_cancellation.sql nhưng viết lại trên schema đang chạy:
--   - lời mời đang mở là booking_offers.status = 'pending' (không phải 'offered'),
--   - mốc tài xế nhận chuyến là bookings.accepted_at (010),
--   - lý do/người hủy ghi vào các cột cancel_* của 017 (bảng booking_cancellations của 012 là của tài xế, giữ nguyên).
-- Giữ nguyên customer_cancel_booking (017) để user_app cũ vẫn chạy. user_app1 gọi cancel_fee_preview và cancel_booking_by_customer.
-- Hủy xong, trigger bookings_close_offers_on_cancel (010) đóng lời mời và driver_app nhận qua Realtime như cũ.
-- Chạy lại nhiều lần vẫn an toàn.

-- 1. Cấu hình phí hủy (một dòng 'default', sửa trong Table Editor) -------------------------------------------------------
create table if not exists public.cancellation_rules (
  id text primary key default 'default',
  free_grace_seconds int not null default 120,    -- Miễn phí nếu khách hủy trong 120 giây sau khi tài xế nhận
  fee_flat bigint not null default 10000,          -- Phí cố định khi hủy sau thời gian miễn phí, tài xế CHƯA đến
  fee_arrived_percent numeric not null default 30, -- Phí khi tài xế ĐÃ đến (% giá chuyến)
  fee_arrived_min bigint not null default 10000,   -- Phí tối thiểu khi tài xế ĐÃ đến
  rounding int not null default 500,               -- Làm tròn phí đến 500đ
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists cancellation_rules_set_updated_at on public.cancellation_rules;
create trigger cancellation_rules_set_updated_at
  before update on public.cancellation_rules
  for each row execute function public.set_updated_at();

alter table public.cancellation_rules enable row level security;

drop policy if exists "cancellation_rules_select_all" on public.cancellation_rules;
create policy "cancellation_rules_select_all" on public.cancellation_rules
  for select to authenticated
  using (true);

revoke all on public.cancellation_rules from public, anon, authenticated;
grant select on public.cancellation_rules to authenticated;

insert into public.cancellation_rules (id, free_grace_seconds, fee_flat, fee_arrived_percent, fee_arrived_min, rounding, is_active)
values ('default', 120, 10000, 30, 10000, 500, true)
on conflict (id) do nothing;

-- 2. Cột phí trên bookings, 'system' cho người hủy, 'cancel_fee' cho giao dịch ví ------------------------------------------
alter table public.bookings
  add column if not exists cancel_fee bigint,
  add column if not exists cancel_fee_paid bigint;

alter table public.bookings drop constraint if exists bookings_cancelled_by_check;
alter table public.bookings add constraint bookings_cancelled_by_check
  check (cancelled_by is null or cancelled_by in ('customer', 'driver', 'admin', 'system'));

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

-- Mỗi chuyến chỉ bị trừ phí hủy một lần
create unique index if not exists idx_wallet_tx_cancel_fee_uniq
  on public.wallet_transactions (ref_id)
  where ref_type = 'cancel_fee';

-- 3. Tính phí hủy (dùng chung cho xem trước và hủy thật) -----------------------------------------------------------------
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
  v_accepted_at timestamptz;
  v_rule record;
  v_grace int := 120;
  v_flat bigint := 10000;
  v_percent numeric := 30;
  v_min bigint := 10000;
  v_rounding int := 500;
  v_raw numeric;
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

-- 4. Xem trước phí hủy: { fee, free, reason_code, free_until? } ----------------------------------------------------------
create or replace function public.cancel_fee_preview(p_booking uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_calc record;
  v_res jsonb;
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
grant execute on function public.cancel_fee_preview(uuid) to authenticated;

-- 5. Khách hủy có phí: { ok, status, fee, fee_paid } ---------------------------------------------------------------------
-- Phí trừ vào ví tối đa bằng số dư hiện có (ví không bao giờ âm), không phụ thuộc payment_method.
create or replace function public.cancel_booking_by_customer(p_booking uuid, p_reason text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_reason text := p_reason;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_b public.bookings;
  v_calc record;
  v_balance bigint;
  v_fee_paid bigint := 0;
begin
  if v_uid is null then
    raise exception 'Yêu cầu đăng nhập (unauthenticated)' using errcode = '42501', detail = 'unauthenticated';
  end if;

  -- user_app1 cũ gửi 'driver_asked'; cột cancel_reason (017) dùng 'driver_asked_cancel'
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

  -- Báo lỗi trạng thái (in_progress, completed, cancelled) và tính phí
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
grant execute on function public.cancel_booking_by_customer(uuid, text, text) to authenticated;

-- 6. Tự hủy chuyến không tìm được tài xế (backend Node gọi mỗi 5 giây bằng service role) --------------------------------
-- Hủy chuyến pending khi đã quá p_after kể từ mốc mới nhất trong:
--   lúc tạo, lần cập nhật cuối (ví dụ tài xế hủy làm chuyến quay về pending), lời mời cuối, và (scheduled_at - 1 giờ).
-- Không đụng chuyến đặt riêng (preferred_driver_id): khách tự chọn Gửi lại hoặc Tìm tài xế khác.
-- Không đụng chuyến hẹn xa hơn 1 giờ.
create or replace function public.cancel_unmatched_bookings(p_after interval default interval '3 minutes')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  with targets as (
    select b.id
      from public.bookings b
     where b.status = 'pending'
       and b.driver_id is null
       and b.preferred_driver_id is null
       and (b.scheduled_at is null or b.scheduled_at <= now() + interval '1 hour')
       and not exists (
         select 1 from public.booking_offers o
          where o.booking_id = b.id and o.status = 'pending' and o.expires_at > now()
       )
       and greatest(
             b.created_at,
             b.updated_at,
             coalesce(b.scheduled_at - interval '1 hour', b.created_at),
             coalesce((select max(o.created_at) from public.booking_offers o where o.booking_id = b.id), b.created_at)
           ) <= now() - p_after
     for update of b skip locked
  ), updated as (
    update public.bookings b
       set status = 'cancelled',
           cancelled_by = 'system',
           cancelled_at = now(),
           cancel_note = 'Không tìm thấy tài xế phù hợp'
      from targets t
     where b.id = t.id
    returning b.id
  )
  select count(*) into v_count from updated;

  return v_count;
end;
$$;

revoke execute on function public.cancel_unmatched_bookings(interval) from public, anon, authenticated;
