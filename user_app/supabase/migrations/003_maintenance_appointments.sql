-- 1. Tạo bảng lịch bảo dưỡng
create table public.maintenance_appointments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  service_type text not null default 'periodic'
    check (service_type in ('periodic', 'inspection')),
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled')),
  package_id text,
  package_name text,
  center_id text,
  center_name text,
  center_address text,
  customer_name text not null,
  customer_phone text not null,
  car_model text not null,
  scheduled_at timestamptz not null,
  note text,
  base_price numeric(12,0),
  vat_amount numeric(12,0),
  total_price numeric(12,0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Bật RLS
alter table public.maintenance_appointments enable row level security;

-- 3. Người dùng chỉ xem lịch của chính mình
create policy "maintenance_select_own" on public.maintenance_appointments
  for select to authenticated
  using (auth.uid() = user_id);

-- 4. Người dùng chỉ tạo lịch cho chính mình, luôn bắt đầu ở trạng thái pending
create policy "maintenance_insert_own" on public.maintenance_appointments
  for insert to authenticated
  with check (auth.uid() = user_id and status = 'pending');