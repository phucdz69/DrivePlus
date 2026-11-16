-- 1. Tạo bảng bookings
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  driver_id uuid references auth.users(id),
  service_type text not null
    check (service_type in ('car', 'hire_driver', 'airport')),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'in_progress', 'completed', 'cancelled')),
  pickup_address text not null,
  pickup_lat double precision,
  pickup_lng double precision,
  dropoff_address text,
  dropoff_lat double precision,
  dropoff_lng double precision,
  scheduled_at timestamptz,
  passenger_count int check (passenger_count > 0),
  car_type text,
  note text,
  payment_method text,
  promo_code text,
  distance_km numeric(8,2),
  estimated_price numeric(12,0),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Bật RLS
alter table public.bookings enable row level security;

-- 3. Người dùng chỉ xem chuyến của chính mình
create policy "bookings_select_own" on public.bookings
  for select to authenticated
  using (auth.uid() = user_id);

-- 4. Người dùng chỉ tạo chuyến cho chính mình, và luôn bắt đầu ở trạng thái pending
create policy "bookings_insert_own" on public.bookings
  for insert to authenticated
  with check (auth.uid() = user_id and status = 'pending' and driver_id is null);