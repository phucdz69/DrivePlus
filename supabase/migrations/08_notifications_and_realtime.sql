-- ============================================================================
-- 08_notifications_and_realtime.sql
-- Bảng notifications dùng chung cho User & Driver, Triggers thông báo tự động
-- (báo giá bảo dưỡng, đánh giá sao), và Kích hoạt Supabase Realtime Publication.
-- Hợp nhất từ: 010(realtime), 014(realtime), 035(notifications & realtime).
-- Idempotent: An toàn khi chạy trên DB mới hoặc chạy lại nhiều lần.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. BẢNG NOTIFICATIONS (THÔNG BÁO USER & DRIVER)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 2. TRIGGERS THÔNG BÁO TỰ ĐỘNG
-- ----------------------------------------------------------------------------
create or replace function public.notify_maintenance_events()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total bigint;
begin
  if new.status = 'quoted' and (
    old.status is distinct from 'quoted'
    or new.repair_quote is distinct from old.repair_quote
    or new.transport_fee is distinct from old.transport_fee
  ) then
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

-- ----------------------------------------------------------------------------
-- 3. KÍCH HOẠT SUPABASE REALTIME PUBLICATION
-- ----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['booking_offers', 'bookings', 'maintenance_appointments', 'notifications'] loop
      if not exists (
        select 1 from pg_publication_tables
         where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;

commit;
