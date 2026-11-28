-- 035_driver_profile_notifications_and_sync.sql
-- Đồng bộ chặt chẽ user_app3 <-> driver_app <-> Supabase:
--   1. Cho phép tài xế cập nhật hồ sơ cá nhân/xe (biển số, hãng xe, mẫu xe, số chỗ, hạng GPLX) + lưu khi đăng ký
--   2. Cho phép tài xế xem trạng thái thanh toán (payments) của các chuyến/đơn mình phụ trách
--   3. Bảng notifications lưu thông báo cho cả User và Driver (duyệt báo giá, đánh giá sao, hủy đơn, hoàn thành)
-- An toàn khi chạy lại nhiều lần.

begin;

-- ============================================================================
-- 1. Cấp quyền cập nhật thông tin xe/GPLX cho tài xế đã duyệt + RPC cập nhật chi tiết
-- ============================================================================
revoke update on public.drivers from authenticated;
grant update (
  is_online,
  lat,
  lng,
  heading,
  active_services,
  vehicle_plate,
  vehicle_make,
  vehicle_model,
  vehicle_seats,
  license_class
) on public.drivers to authenticated;

create or replace function public.update_my_driver_vehicle(
  p_vehicle_plate text default null,
  p_vehicle_make text default null,
  p_vehicle_model text default null,
  p_vehicle_seats int default null,
  p_license_class text default null
)
returns public.drivers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.drivers;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if p_vehicle_seats is not null and p_vehicle_seats not in (4, 7, 16) then
    raise exception 'INVALID_VEHICLE_SEATS';
  end if;

  update public.drivers
     set vehicle_plate = coalesce(nullif(upper(btrim(p_vehicle_plate)), ''), vehicle_plate),
         vehicle_make  = coalesce(nullif(btrim(p_vehicle_make), ''), vehicle_make),
         vehicle_model = coalesce(nullif(btrim(p_vehicle_model), ''), vehicle_model),
         vehicle_seats = coalesce(p_vehicle_seats, vehicle_seats),
         license_class = coalesce(nullif(upper(btrim(p_license_class)), ''), license_class),
         updated_at = now()
   where id = v_uid
   returning * into v_row;

  if v_row.id is null then
    raise exception 'NOT_DRIVER';
  end if;

  return v_row;
end;
$$;

revoke execute on function public.update_my_driver_vehicle(text, text, text, int, text) from public, anon;
grant execute on function public.update_my_driver_vehicle(text, text, text, int, text) to authenticated;

-- ============================================================================
-- 2. Cho phép tài xế xem bản ghi thanh toán (payments) của chuyến & đơn mình phụ trách
-- ============================================================================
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

-- ============================================================================
-- 3. Bảng notifications dùng chung cho User & Driver
-- ============================================================================
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  title      text not null,
  body       text not null,
  type       text not null default 'general',
  ref_id     uuid,
  is_read    boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_created
  on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;

drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own" on public.notifications
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own" on public.notifications
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

revoke all on public.notifications from public, anon, authenticated;
grant select, update (is_read) on public.notifications to authenticated;

-- Tự tạo thông báo khi khách duyệt báo giá bảo dưỡng/đăng kiểm -> gửi Driver
-- và khi Driver báo giá -> gửi User
create or replace function public.notify_maintenance_events()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total bigint;
begin
  if new.status = 'quoted' and old.status is distinct from 'quoted' then
    v_total := round(coalesce(new.repair_quote, 0) + coalesce(new.transport_fee, 0))::bigint;
    insert into public.notifications (user_id, title, body, type, ref_id)
    values (
      new.user_id,
      'Có báo giá mới',
      'Tài xế đã gửi báo giá ' || to_char(v_total, 'FM999,999,999') || 'đ cho đơn ' ||
        case when new.service_type = 'inspection' then 'Đăng kiểm hộ' else 'Bảo dưỡng xe' end || '. Vui lòng mở Hoạt động để duyệt.',
      'maintenance_quote',
      new.id
    );
  end if;

  if new.customer_approved_at is not null and old.customer_approved_at is null and new.driver_id is not null then
    v_total := round(coalesce(new.repair_quote, 0) + coalesce(new.transport_fee, 0))::bigint;
    insert into public.notifications (user_id, title, body, type, ref_id)
    values (
      new.driver_id,
      'Khách đã duyệt báo giá',
      'Khách đã đồng ý tổng chi phí ' || to_char(v_total, 'FM999,999,999') || 'đ (' ||
        case when new.payment_method = 'wallet' then 'Ví DrivePlus' else 'Tiền mặt' end || '). Bạn có thể trả xe.',
      'maintenance_approved',
      new.id
    );
  end if;

  if new.status = 'completed' and old.status is distinct from 'completed' then
    insert into public.notifications (user_id, title, body, type, ref_id)
    values (
      new.user_id,
      'Hoàn tất đơn dịch vụ',
      'Đơn ' || case when new.service_type = 'inspection' then 'Đăng kiểm hộ' else 'Bảo dưỡng xe' end || ' đã hoàn tất và bàn giao xe thành công.',
      'maintenance_completed',
      new.id
    );
  end if;

  return new;
end;
$$;

drop trigger if exists trg_notify_maintenance_events on public.maintenance_appointments;
create trigger trg_notify_maintenance_events
  after update on public.maintenance_appointments
  for each row execute function public.notify_maintenance_events();

revoke execute on function public.notify_maintenance_events() from public, anon, authenticated;

-- Tự tạo thông báo khi khách đánh giá sao cho tài xế
create or replace function public.notify_driver_rating()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.driver_id is not null then
    insert into public.notifications (user_id, title, body, type, ref_id)
    values (
      new.driver_id,
      'Bạn nhận được đánh giá ' || new.rating || ' sao',
      coalesce(nullif(btrim(new.comment), ''), 'Khách hàng đã đánh giá chuyến đi của bạn.'),
      'rating',
      new.booking_id
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_driver_rating on public.booking_ratings;
create trigger trg_notify_driver_rating
  after insert on public.booking_ratings
  for each row execute function public.notify_driver_rating();

revoke execute on function public.notify_driver_rating() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
    ) then
      alter publication supabase_realtime add table public.notifications;
    end if;
  end if;
end;
$$;

commit;
