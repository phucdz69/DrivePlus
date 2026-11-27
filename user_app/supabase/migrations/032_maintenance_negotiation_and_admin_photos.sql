-- 032_maintenance_negotiation_and_admin_photos.sql
-- 1. Gia cố quyền Admin xem & tạo signed URL ảnh bàn giao xe (Bảo dưỡng & Đăng kiểm)
-- 2. Luồng báo giá thương lượng bảo dưỡng/đăng kiểm của Driver + Khách duyệt & chọn Tiền mặt/Ví + Tự động trừ tiền khi nhận xe

begin;

-- ============================================================================
-- 1. Cột ghi chú thương lượng cho maintenance_appointments
-- ============================================================================
alter table public.maintenance_appointments
  add column if not exists negotiated_note text;

-- ============================================================================
-- 2. Gia cố quyền Admin đọc bảng bàn giao & ảnh trên Storage (booking-proofs)
-- ============================================================================
do $$
declare
  t text;
begin
  if exists (
    select 1 from pg_proc p join pg_namespace n on p.pronamespace = n.oid
    where n.nspname = 'public' and p.proname = 'is_admin'
  ) then
    foreach t in array array['booking_handovers', 'maintenance_handovers', 'maintenance_appointments', 'payments'] loop
      execute format('drop policy if exists admin_select_all on public.%I', t);
      execute format(
        'create policy admin_select_all on public.%I for select to authenticated using (public.is_admin())',
        t
      );
    end loop;

    drop policy if exists booking_proofs_admin_select on storage.objects;
    create policy booking_proofs_admin_select on storage.objects
      for select to authenticated using (
        bucket_id = 'booking-proofs' and public.is_admin()
      );
  end if;
end;
$$;

-- ============================================================================
-- 3. Driver gửi giá tiền thương lượng cho đơn Bảo dưỡng / Đăng kiểm
-- ============================================================================
create or replace function public.driver_quote_maintenance(
  p_id uuid,
  p_transport_fee numeric,
  p_repair_quote numeric,
  p_note text default null
)
returns public.maintenance_appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.maintenance_appointments;
  v_transport numeric;
  v_repair numeric;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_row
    from public.maintenance_appointments
   where id = p_id and driver_id = auth.uid()
   for update;

  if v_row.id is null then
    raise exception 'BOOKING_NOT_ASSIGNED';
  end if;
  if v_row.status = 'cancelled' then
    raise exception 'MAINTENANCE_CANCELLED';
  end if;
  if v_row.status = 'completed' or v_row.driver_stage = 'delivered' then
    raise exception 'STATE_CONFLICT';
  end if;

  v_transport := greatest(0, round(coalesce(p_transport_fee, 0)));
  v_repair := greatest(0, round(coalesce(p_repair_quote, 0)));

  if (v_transport + v_repair) <= 0 then
    raise exception 'Tổng chi phí thương lượng phải lớn hơn 0đ';
  end if;

  update public.maintenance_appointments
     set transport_fee = v_transport,
         repair_quote = v_repair,
         negotiated_note = coalesce(nullif(btrim(p_note), ''), negotiated_note),
         customer_approved_at = null,
         status = 'quoted',
         updated_at = now()
   where id = p_id
   returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function public.driver_quote_maintenance(uuid, numeric, numeric, text) from public, anon;
grant execute on function public.driver_quote_maintenance(uuid, numeric, numeric, text) to authenticated;

-- ============================================================================
-- 4. User đồng ý giá thương lượng & chọn phương thức thanh toán (Tiền mặt / Ví)
--    Nếu xe đã giao xong (driver_stage = 'delivered'), chuyển completed và tự trừ ví ngay.
-- ============================================================================
create or replace function public.customer_approve_maintenance_quote(
  p_id uuid,
  p_payment_method text default 'cash'
)
returns public.maintenance_appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.maintenance_appointments;
  v_method text;
  v_total bigint;
  v_balance bigint;
  v_next_status text;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  v_method := lower(btrim(coalesce(p_payment_method, 'cash')));
  if v_method not in ('cash', 'wallet') then
    raise exception 'Phương thức thanh toán không hợp lệ (chỉ hỗ trợ cash hoặc wallet)';
  end if;

  select * into v_row
    from public.maintenance_appointments
   where id = p_id and user_id = auth.uid()
   for update;

  if v_row.id is null then
    raise exception 'Không tìm thấy yêu cầu bảo dưỡng/đăng kiểm của bạn';
  end if;
  if v_row.status <> 'quoted' then
    raise exception 'STATE_CONFLICT: Đơn hiện không ở trạng thái chờ duyệt báo giá';
  end if;

  v_total := round(coalesce(v_row.repair_quote, 0) + coalesce(v_row.transport_fee, 0))::bigint;

  if v_method = 'wallet' and v_total > 0 then
    select coalesce(w.balance, 0) into v_balance
      from public.wallets w
     where w.user_id = auth.uid();

    if coalesce(v_balance, 0) < v_total then
      raise exception 'INSUFFICIENT_WALLET_BALANCE: Số dư ví (%đ) chưa đủ thanh toán (%đ). Vui lòng nạp thêm ví hoặc chọn Tiền mặt.',
        coalesce(v_balance, 0), v_total using errcode = 'P0001';
    end if;
  end if;

  v_next_status := case
    when v_row.driver_stage = 'delivered' then 'completed'
    when v_row.driver_stage in ('picked_up', 'at_center', 'returning') then 'in_progress'
    else 'confirmed'
  end;

  update public.maintenance_appointments
     set payment_method = v_method,
         customer_approved_at = now(),
         status = v_next_status,
         updated_at = now()
   where id = p_id
   returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function public.customer_approve_maintenance_quote(uuid, text) from public, anon;
grant execute on function public.customer_approve_maintenance_quote(uuid, text) to authenticated;

-- ============================================================================
-- 5. Cập nhật advance_maintenance: giữ status='quoted' nếu khách chưa duyệt lúc giao xe
--    Khi khách đã duyệt (confirmed/in_progress) và tài xế giao xe ('delivered'),
--    status -> 'completed' và trigger trg_maintenance_process_payment_on_complete tự trừ ví.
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
                      when p_next = 'delivered' and m.status <> 'quoted' then 'completed'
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

commit;
