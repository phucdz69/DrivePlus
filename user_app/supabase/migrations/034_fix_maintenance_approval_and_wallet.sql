-- 034_fix_maintenance_approval_and_wallet.sql
-- 1. Bắt buộc khách hàng phải duyệt báo giá (customer_approved_at IS NOT NULL) trước khi tài xế trả xe ('delivered')
--    và đảm bảo status chuyển 'completed' để trigger trừ ví / ghi nhận thanh toán chính xác.
-- 2. Mở rộng hạn mức nạp tiền mô phỏng trong wallet_topup_demo (tối đa 1.000.000.000đ/lần).
-- An toàn khi chạy lại nhiều lần.

begin;

-- ============================================================================
-- 1. Cập nhật advance_maintenance: khóa bước 'delivered' nếu khách chưa duyệt giá
-- ============================================================================
create or replace function public.advance_maintenance(p_id uuid, p_next text)
returns public.maintenance_appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev    text;
  v_current public.maintenance_appointments;
  v_updated public.maintenance_appointments;
begin
  v_prev := case p_next
    when 'arrived'   then 'accepted'
    when 'picked_up' then 'arrived'
    when 'at_center' then 'picked_up'
    when 'returning' then 'at_center'
    when 'delivered' then 'returning'
    else null end;
  if v_prev is null then
    raise exception 'INVALID_TRANSITION';
  end if;

  select * into v_current from public.maintenance_appointments m
   where m.id = p_id and m.driver_id = auth.uid();
  if v_current.id is null then
    raise exception 'BOOKING_NOT_ASSIGNED';
  end if;
  if v_current.status = 'cancelled' then
    raise exception 'MAINTENANCE_CANCELLED';
  end if;

  -- Chặn hoàn toàn việc trả xe / chụp ảnh hoàn tất nếu khách chưa xác nhận báo giá
  if p_next = 'delivered' then
    if v_current.customer_approved_at is null
       or v_current.status in ('pending', 'quoted')
       or (coalesce(v_current.repair_quote, 0) + coalesce(v_current.transport_fee, 0)) <= 0 then
      raise exception 'CUSTOMER_APPROVAL_REQUIRED: Khách hàng chưa xác nhận báo giá và phương thức thanh toán. Vui lòng chờ khách duyệt trên ứng dụng trước khi trả xe.';
    end if;
  end if;

  if p_next = 'picked_up' and not exists (
       select 1 from public.maintenance_handovers h where h.appointment_id = p_id and h.phase = 'pickup') then
    raise exception 'HANDOVER_REQUIRED';
  end if;
  if p_next = 'delivered' and not exists (
       select 1 from public.maintenance_handovers h where h.appointment_id = p_id and h.phase = 'return') then
    raise exception 'HANDOVER_REQUIRED';
  end if;
  if p_next = 'returning' and exists (
       select 1 from public.bookings b
        where b.driver_id = auth.uid() and b.status in ('accepted', 'arrived', 'in_progress')) then
    raise exception 'DRIVER_BUSY';
  end if;

  begin
    update public.maintenance_appointments m
       set driver_stage = p_next,
           status = case
                      when p_next = 'picked_up' and m.status in ('pending', 'confirmed') then 'in_progress'
                      when p_next = 'delivered' then 'completed'
                      else m.status
                    end,
           updated_at = now()
     where m.id = p_id and m.driver_id = auth.uid() and m.driver_stage = v_prev
     returning * into v_updated;
  exception when unique_violation then
    raise exception 'DRIVER_BUSY';
  end;

  if v_updated.id is null then
    raise exception 'STATE_CONFLICT';
  end if;
  return v_updated;
end;
$$;

-- ============================================================================
-- 2. Mở rộng hạn mức nạp tiền mô phỏng bất kỳ vào ví (1.000đ - 1.000.000.000đ)
-- ============================================================================
create or replace function public.wallet_topup_demo(p_amount bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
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
    user_id,
    type,
    amount,
    balance_after,
    ref_type,
    ref_id,
    note
  ) values (
    v_user_id,
    'topup',
    p_amount,
    v_new_balance,
    null,
    null,
    'Nạp tiền mô phỏng'
  );

  return v_new_balance;
end;
$$;

revoke execute on function public.wallet_topup_demo(bigint) from public, anon;
grant execute on function public.wallet_topup_demo(bigint) to authenticated;

commit;
