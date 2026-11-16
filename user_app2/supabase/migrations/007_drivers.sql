-- 0. Siết insert của maintenance: khách không được tự điền phí/báo giá
drop policy if exists "maintenance_insert_own" on public.maintenance_appointments;
create policy "maintenance_insert_own" on public.maintenance_appointments
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and status = 'pending'
    and transport_fee is null
    and repair_quote is null
    and customer_approved_at is null
  );

-- 1. Bảng hồ sơ tài xế (id = id của profiles, profiles.role phải là 'driver')
create table public.drivers (
  id uuid primary key references public.profiles(id) on delete cascade,
  license_number text not null,
  license_class text not null,
  vehicle_plate text,
  vehicle_make text,
  vehicle_model text,
  vehicle_seats int check (vehicle_seats in (4, 7, 16)),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'suspended')),
  is_online boolean not null default false,
  lat double precision,
  lng double precision,
  location_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Bật RLS
alter table public.drivers enable row level security;

-- 3. Tài xế chỉ xem hồ sơ của chính mình
create policy "drivers_select_own" on public.drivers
  for select to authenticated
  using (auth.uid() = id);

-- 4. Tài xế chỉ sửa hồ sơ của mình, và chỉ khi đã được duyệt
create policy "drivers_update_own" on public.drivers
  for update to authenticated
  using (auth.uid() = id and status = 'approved')
  with check (auth.uid() = id);

-- 5. Chỉ cho sửa 3 cột: bật/tắt online và vị trí
revoke update on public.drivers from authenticated;
grant update (is_online, lat, lng) on public.drivers to authenticated;

-- 6. Tự cập nhật updated_at
create trigger drivers_set_updated_at
  before update on public.drivers
  for each row execute function public.set_updated_at();

-- 7. Giờ cập nhật vị trí do server ghi, tài xế không tự khai được
create or replace function public.touch_driver_location()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.lat is distinct from old.lat or new.lng is distinct from old.lng then
    new.location_updated_at = now();
  end if;
  return new;
end;
$$;

create trigger drivers_touch_location
  before update on public.drivers
  for each row execute function public.touch_driver_location();