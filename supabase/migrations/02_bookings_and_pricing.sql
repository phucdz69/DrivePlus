-- ============================================================================
-- 02_bookings_and_pricing.sql
-- Bảng bookings (đủ cột: đa điểm dừng, đặt riêng, hủy, requeued_at),
-- Đánh giá chuyến (booking_ratings), Biểu phí & phụ phí (pricing_rules,
-- pricing_surges, hire_pricing_rules), và RPC tra cứu tài xế yêu thích.
-- Hợp nhất từ: 002, 004(bookings_set_updated_at), 008, 010(bookings cols),
--              011(driver select policy), 015(preferred driver & cards),
--              017(cancel cols & lock direct update), 019(payment_method),
--              020, 021(cancel_fee cols), 022(driver_recent_rating),
--              024(stops & stop_fee), 027(requeued_at), 030(motorbike seed),
--              031(hire_pricing_rules floor).
-- Idempotent: An toàn khi chạy trên DB mới hoặc chạy lại nhiều lần.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. BẢNG BOOKINGS (CHUYẾN ĐI)
-- ----------------------------------------------------------------------------
create table if not exists public.bookings (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  driver_id           uuid references auth.users(id),
  service_type        text not null
    check (service_type in ('car', 'hire_driver', 'airport')),
  status              text not null default 'pending',
  pickup_address      text not null,
  pickup_lat          double precision,
  pickup_lng          double precision,
  dropoff_address     text,
  dropoff_lat         double precision,
  dropoff_lng         double precision,
  scheduled_at        timestamptz,
  passenger_count     int check (passenger_count > 0),
  car_type            text,
  note                text,
  payment_method      text not null default 'cash',
  promo_code          text,
  distance_km         numeric(8,2),
  estimated_price     numeric(12,0),
  details             jsonb not null default '{}'::jsonb,
  stops               jsonb not null default '[]'::jsonb,
  preferred_driver_id uuid references auth.users (id),
  preferred_state     text,
  accepted_at         timestamptz,
  arrived_at          timestamptz,
  started_at          timestamptz,
  completed_at        timestamptz,
  requeued_at         timestamptz,
  cancel_reason       text,
  cancel_note         text,
  cancelled_by        text,
  cancelled_at        timestamptz,
  cancel_fee          bigint,
  cancel_fee_paid     bigint,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

-- Bổ sung cột nếu bảng đã tồn tại từ bản cũ
alter table public.bookings
  add column if not exists stops               jsonb not null default '[]'::jsonb,
  add column if not exists preferred_driver_id uuid references auth.users (id),
  add column if not exists preferred_state     text,
  add column if not exists accepted_at         timestamptz,
  add column if not exists arrived_at          timestamptz,
  add column if not exists started_at          timestamptz,
  add column if not exists completed_at        timestamptz,
  add column if not exists requeued_at         timestamptz,
  add column if not exists cancel_reason       text,
  add column if not exists cancel_note         text,
  add column if not exists cancelled_by        text,
  add column if not exists cancelled_at        timestamptz,
  add column if not exists cancel_fee          bigint,
  add column if not exists cancel_fee_paid     bigint;

-- Chuẩn hóa payment_method trên dữ liệu cũ (nếu có) trước khi đặt NOT NULL / CHECK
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
       and t.relname = 'bookings'
       and c.contype = 'c'
       and pg_get_constraintdef(c.oid) ilike '%payment_method%'
  ) loop
    execute format('alter table public.bookings drop constraint %I', r.conname);
  end loop;
end;
$$;

update public.bookings
   set payment_method = 'cash'
 where payment_method is null or payment_method not in ('cash', 'wallet');

alter table public.bookings
  alter column payment_method set default 'cash',
  alter column payment_method set not null;

alter table public.bookings drop constraint if exists bookings_payment_method_check;
alter table public.bookings
  add constraint bookings_payment_method_check
  check (payment_method in ('cash', 'wallet'));

alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings
  add constraint bookings_status_check
  check (status in ('pending', 'accepted', 'arrived', 'in_progress', 'completed', 'cancelled'));

alter table public.bookings drop constraint if exists bookings_preferred_state_check;
alter table public.bookings
  add constraint bookings_preferred_state_check
  check (preferred_state is null or preferred_state in ('waiting', 'declined', 'expired', 'accepted'));

alter table public.bookings drop constraint if exists bookings_cancel_reason_check;
alter table public.bookings
  add constraint bookings_cancel_reason_check
  check (cancel_reason is null or cancel_reason in (
    'changed_mind', 'wrong_address', 'driver_too_far', 'driver_asked_cancel',
    'booked_by_mistake', 'other', 'unmatched_timeout'
  ));

alter table public.bookings drop constraint if exists bookings_cancelled_by_check;
alter table public.bookings
  add constraint bookings_cancelled_by_check
  check (cancelled_by is null or cancelled_by in ('customer', 'driver', 'admin', 'system'));

alter table public.bookings drop constraint if exists bookings_stops_check;
alter table public.bookings
  add constraint bookings_stops_check
  check (jsonb_typeof(stops) = 'array' and jsonb_array_length(stops) <= 2);

-- Mỗi tài xế chỉ có tối đa một chuyến đang chạy
create unique index if not exists bookings_one_active_per_driver
  on public.bookings (driver_id)
  where status in ('accepted', 'arrived', 'in_progress');

-- Trigger updated_at
drop trigger if exists bookings_set_updated_at on public.bookings;
create trigger bookings_set_updated_at
  before update on public.bookings
  for each row execute function public.set_updated_at();

-- Trigger kiểm tra tài xế đặt riêng phải nằm trong favorite_drivers
create or replace function public.bookings_before_insert_preferred()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.preferred_driver_id is not null then
    if not exists (
      select 1 from public.favorite_drivers f
       where f.user_id = new.user_id and f.driver_id = new.preferred_driver_id
    ) then
      raise exception 'PREFERRED_DRIVER_NOT_FAVORITE';
    end if;
    new.preferred_state := 'waiting';
  else
    new.preferred_state := null;
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_preferred_before_insert on public.bookings;
create trigger bookings_preferred_before_insert
  before insert on public.bookings
  for each row execute function public.bookings_before_insert_preferred();

-- Trigger chống spam: mỗi khách chỉ được có tối đa 1 chuyến đi đang chờ hoặc đang chạy tại cùng thời điểm
create or replace function public.enforce_single_active_booking_per_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status in ('pending', 'accepted', 'arrived', 'in_progress') then
    perform pg_advisory_xact_lock(hashtext('booking_user_' || new.user_id::text));
    if exists (
      select 1 from public.bookings b
       where b.user_id = new.user_id
         and b.status in ('pending', 'accepted', 'arrived', 'in_progress')
    ) then
      raise exception 'ACTIVE_BOOKING_EXISTS: Bạn đang có một chuyến đi chưa hoàn thành.'
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_single_active_per_user on public.bookings;
create trigger bookings_single_active_per_user
  before insert on public.bookings
  for each row execute function public.enforce_single_active_booking_per_user();

-- RLS & phân quyền trên bookings (khách không tự update trực tiếp, phải qua RPC hủy)
alter table public.bookings enable row level security;

drop policy if exists "bookings_select_own" on public.bookings;
create policy "bookings_select_own" on public.bookings
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists bookings_select_assigned_driver on public.bookings;
create policy bookings_select_assigned_driver on public.bookings
  for select to authenticated
  using (driver_id = auth.uid());

drop policy if exists "bookings_insert_own" on public.bookings;
create policy "bookings_insert_own" on public.bookings
  for insert to authenticated
  with check (auth.uid() = user_id and status = 'pending' and driver_id is null);

drop policy if exists "bookings_cancel_own" on public.bookings;
revoke update on public.bookings from authenticated;

-- ----------------------------------------------------------------------------
-- 2. BẢNG ĐÁNH GIÁ CHUYẾN ĐI (BOOKING_RATINGS)
-- ----------------------------------------------------------------------------
create table if not exists public.booking_ratings (
  booking_id uuid primary key
    references public.bookings(id) on delete cascade,
  user_id    uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  driver_id  uuid not null
    references auth.users(id) on delete cascade,
  rating     integer not null
    check (rating between 1 and 5),
  comment    text,
  created_at timestamptz not null default now()
);

alter table public.booking_ratings enable row level security;

revoke all on table public.booking_ratings from public, anon, authenticated;
grant select on table public.booking_ratings to authenticated;
grant insert (booking_id, driver_id, rating, comment)
  on table public.booking_ratings to authenticated;

drop policy if exists "booking_ratings_insert_completed_own" on public.booking_ratings;
create policy "booking_ratings_insert_completed_own"
  on public.booking_ratings
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.bookings b
      where b.id = booking_ratings.booking_id
        and b.user_id = auth.uid()
        and b.status = 'completed'
        and b.driver_id is not null
        and b.driver_id = booking_ratings.driver_id
    )
  );

drop policy if exists "booking_ratings_select_customer_or_driver" on public.booking_ratings;
create policy "booking_ratings_select_customer_or_driver"
  on public.booking_ratings
  for select to authenticated
  using (auth.uid() = user_id or auth.uid() = driver_id);

-- Điểm đánh giá trung bình 10 chuyến gần nhất (mặc định 4.5 khi chưa có)
create or replace function public.driver_recent_rating(p_driver uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select round(coalesce((
    select avg(r.rating) from (
      select rating from public.booking_ratings
       where driver_id = p_driver
       order by created_at desc
       limit 10
    ) r
  ), 4.5), 2);
$$;
revoke execute on function public.driver_recent_rating(uuid) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. BIỂU PHÍ & PHỤ PHÍ (PRICING_RULES, PRICING_SURGES, HIRE_PRICING_RULES)
-- ----------------------------------------------------------------------------
create table if not exists public.pricing_rules (
  car_type         text primary key,
  base_price       int not null check (base_price >= 0),
  base_km          numeric not null check (base_km >= 0),
  tiers            jsonb not null default '[]'::jsonb,
  min_fare         int not null check (min_fare >= 0),
  waiting_per_hour int not null default 0 check (waiting_per_hour >= 0),
  rounding         int not null default 1000 check (rounding > 0),
  stop_fee         bigint not null default 5000 check (stop_fee >= 0),
  is_active        bool not null default true,
  updated_at       timestamptz not null default now()
);

alter table public.pricing_rules
  add column if not exists stop_fee bigint not null default 5000 check (stop_fee >= 0);

drop trigger if exists pricing_rules_set_updated_at on public.pricing_rules;
create trigger pricing_rules_set_updated_at
  before update on public.pricing_rules
  for each row execute function public.set_updated_at();

create table if not exists public.pricing_surges (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  multiplier numeric(4,2) not null check (multiplier >= 1.00 and multiplier <= 3.00),
  start_time time null,
  end_time   time null,
  days       int[] null,
  is_manual  bool not null default false,
  is_active  bool not null default true
);

alter table public.pricing_rules enable row level security;
alter table public.pricing_surges enable row level security;

drop policy if exists "pricing_rules_select_authenticated" on public.pricing_rules;
create policy "pricing_rules_select_authenticated" on public.pricing_rules
  for select to authenticated using (true);

drop policy if exists "pricing_surges_select_authenticated" on public.pricing_surges;
create policy "pricing_surges_select_authenticated" on public.pricing_surges
  for select to authenticated using (true);

revoke all on public.pricing_rules from public, anon, authenticated;
grant select on public.pricing_rules to authenticated;

revoke all on public.pricing_surges from public, anon, authenticated;
grant select on public.pricing_surges to authenticated;

-- Seed bảng giá xe (4 chỗ, 7 chỗ, luxury, 16 chỗ, motorbike)
insert into public.pricing_rules (
  car_type, base_price, base_km, tiers, min_fare, waiting_per_hour, rounding, is_active
) values (
  '4seats',
  30500,
  2,
  '[
    {"from_km": 3, "to_km": 12, "per_km": 15500},
    {"from_km": 13, "to_km": 25, "per_km": 14500},
    {"from_km": 26, "to_km": null, "per_km": 12500}
  ]'::jsonb,
  30500,
  60000,
  1000,
  true
), (
  '7seats',
  38000,
  2,
  '[
    {"from_km": 3, "to_km": 12, "per_km": 19500},
    {"from_km": 13, "to_km": 25, "per_km": 18000},
    {"from_km": 26, "to_km": null, "per_km": 15500}
  ]'::jsonb,
  38000,
  60000,
  1000,
  true
)
on conflict (car_type) do update set
  base_price = excluded.base_price,
  base_km = excluded.base_km,
  tiers = excluded.tiers,
  min_fare = excluded.min_fare,
  waiting_per_hour = excluded.waiting_per_hour,
  rounding = excluded.rounding,
  is_active = excluded.is_active;

insert into public.pricing_rules (car_type, base_price, base_km, tiers, min_fare, waiting_per_hour, rounding, is_active)
values (
  'luxury', 48800, 2,
  '[
    {"from_km": 3, "to_km": 12, "per_km": 24800},
    {"from_km": 13, "to_km": 25, "per_km": 23200},
    {"from_km": 26, "to_km": null, "per_km": 20000}
  ]'::jsonb,
  48800, 90000, 1000, true
), (
  '16seats', 54900, 2,
  '[
    {"from_km": 3, "to_km": 12, "per_km": 27900},
    {"from_km": 13, "to_km": 25, "per_km": 26100},
    {"from_km": 26, "to_km": null, "per_km": 22500}
  ]'::jsonb,
  54900, 100000, 1000, true
)
on conflict (car_type) do nothing;

insert into public.pricing_rules (
  car_type, base_price, base_km, tiers, min_fare, waiting_per_hour, rounding, stop_fee, is_active
) values (
  'motorbike',
  12000,
  2,
  '[
    {"from_km": 3, "to_km": 12, "per_km": 5000},
    {"from_km": 13, "to_km": 25, "per_km": 4500},
    {"from_km": 26, "to_km": null, "per_km": 4000}
  ]'::jsonb,
  12000,
  30000,
  1000,
  3000,
  true
)
on conflict (car_type) do update set
  base_price = excluded.base_price,
  base_km = excluded.base_km,
  tiers = excluded.tiers,
  min_fare = excluded.min_fare,
  waiting_per_hour = excluded.waiting_per_hour,
  rounding = excluded.rounding,
  stop_fee = excluded.stop_fee,
  is_active = excluded.is_active;

-- Seed phụ phí cao điểm / thời tiết
insert into public.pricing_surges (name, multiplier, start_time, end_time, days, is_manual, is_active)
select 'Giờ cao điểm sáng', 1.20, '06:30'::time, '09:00'::time, null, false, true
where not exists (select 1 from public.pricing_surges where name = 'Giờ cao điểm sáng');

insert into public.pricing_surges (name, multiplier, start_time, end_time, days, is_manual, is_active)
select 'Giờ cao điểm chiều', 1.20, '16:30'::time, '19:30'::time, null, false, true
where not exists (select 1 from public.pricing_surges where name = 'Giờ cao điểm chiều');

insert into public.pricing_surges (name, multiplier, start_time, end_time, days, is_manual, is_active)
select 'Ban đêm', 1.15, '22:00'::time, '05:00'::time, null, false, true
where not exists (select 1 from public.pricing_surges where name = 'Ban đêm');

insert into public.pricing_surges (name, multiplier, start_time, end_time, days, is_manual, is_active)
select 'Thời tiết xấu', 1.10, null, null, null, true, false
where not exists (select 1 from public.pricing_surges where name = 'Thời tiết xấu');

-- Bảng giá thuê tài xế theo giờ + sàn giá theo quãng đường (020 + 031)
create table if not exists public.hire_pricing_rules (
  id                  text primary key default 'default',
  per_hour            int not null check (per_hour >= 0),
  min_hours           numeric not null check (min_hours >= 0),
  extra_step_minutes  int not null default 30 check (extra_step_minutes > 0),
  rounding            int not null default 1000 check (rounding > 0),
  base_km             numeric not null default 2 check (base_km >= 0),
  base_distance_price int not null default 60000 check (base_distance_price >= 0),
  per_km              int not null default 12000 check (per_km >= 0),
  is_active           bool not null default true,
  updated_at          timestamptz not null default now()
);

alter table public.hire_pricing_rules
  add column if not exists base_km             numeric not null default 2 check (base_km >= 0),
  add column if not exists base_distance_price int not null default 60000 check (base_distance_price >= 0),
  add column if not exists per_km              int not null default 12000 check (per_km >= 0);

drop trigger if exists hire_pricing_rules_set_updated_at on public.hire_pricing_rules;
create trigger hire_pricing_rules_set_updated_at
  before update on public.hire_pricing_rules
  for each row execute function public.set_updated_at();

alter table public.hire_pricing_rules enable row level security;

drop policy if exists "hire_pricing_rules_select_authenticated" on public.hire_pricing_rules;
create policy "hire_pricing_rules_select_authenticated" on public.hire_pricing_rules
  for select to authenticated using (true);

revoke all on public.hire_pricing_rules from public, anon, authenticated;
grant select on public.hire_pricing_rules to authenticated;

insert into public.hire_pricing_rules (
  id, per_hour, min_hours, extra_step_minutes, rounding, is_active
) values (
  'default', 120000, 0.5, 30, 1000, true
)
on conflict (id) do update set
  per_hour = excluded.per_hour,
  min_hours = excluded.min_hours,
  extra_step_minutes = excluded.extra_step_minutes,
  rounding = excluded.rounding,
  is_active = excluded.is_active;

update public.hire_pricing_rules
   set base_km = coalesce(base_km, 2),
       base_distance_price = greatest(coalesce(base_distance_price, 60000), 60000),
       per_km = greatest(coalesce(per_km, 12000), 12000)
 where id = 'default';

-- ----------------------------------------------------------------------------
-- 4. TRA CỨU TÀI XẾ THEO MÃ & DANH SÁCH TÀI XẾ YÊU THÍCH (015)
-- ----------------------------------------------------------------------------
drop function if exists public.lookup_driver_by_code(text);
drop function if exists public.list_favorite_drivers();
drop function if exists public.driver_card_of(uuid);
drop type if exists public.driver_card;

create type public.driver_card as (
  driver_id       uuid,
  driver_code     text,
  full_name       text,
  vehicle_type    text,
  vehicle_plate   text,
  vehicle_make    text,
  vehicle_model   text,
  avg_rating      numeric,
  rated_count     int,
  completed_trips int,
  is_online       boolean,
  is_favorite     boolean
);

create or replace function public.driver_card_of(p_driver uuid)
returns public.driver_card
language sql
stable
security definer
set search_path = public
as $$
  select d.id, d.driver_code, p.full_name, d.vehicle_type, d.vehicle_plate, d.vehicle_make, d.vehicle_model,
         (select round(avg(r.rating)::numeric, 1) from public.booking_ratings r where r.driver_id = d.id),
         (select count(*)::int from public.booking_ratings r where r.driver_id = d.id),
         (select count(*)::int from public.bookings b where b.driver_id = d.id and b.status = 'completed'),
         d.is_online,
         exists (select 1 from public.favorite_drivers f where f.user_id = auth.uid() and f.driver_id = d.id)
    from public.drivers d
    join public.profiles p on p.id = d.id
   where d.id = p_driver and d.status = 'approved';
$$;
revoke execute on function public.driver_card_of(uuid) from public, anon, authenticated;

create or replace function public.lookup_driver_by_code(p_code text)
returns public.driver_card
language sql
stable
security definer
set search_path = public
as $$
  select (public.driver_card_of(d.id)).*
    from public.drivers d
   where auth.uid() is not null
     and d.driver_code = upper(btrim(p_code))
     and d.status = 'approved';
$$;

create or replace function public.list_favorite_drivers()
returns setof public.driver_card
language sql
stable
security definer
set search_path = public
as $$
  select c.*
    from public.favorite_drivers f
   cross join lateral (select (public.driver_card_of(f.driver_id)).*) c
   where f.user_id = auth.uid()
     and c.driver_id is not null
   order by f.created_at desc;
$$;

create or replace function public.add_favorite_driver(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_driver uuid;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select d.id into v_driver
    from public.drivers d
   where d.driver_code = upper(btrim(p_code)) and d.status = 'approved';
  if v_driver is null then
    raise exception 'DRIVER_CODE_NOT_FOUND';
  end if;
  if v_driver = auth.uid() then
    raise exception 'CANNOT_FAVORITE_SELF';
  end if;

  insert into public.favorite_drivers (user_id, driver_id) values (auth.uid(), v_driver)
  on conflict do nothing;
  return v_driver;
end;
$$;

revoke execute on function public.lookup_driver_by_code(text) from public, anon;
revoke execute on function public.list_favorite_drivers()     from public, anon;
revoke execute on function public.add_favorite_driver(text)   from public, anon;
grant  execute on function public.lookup_driver_by_code(text) to authenticated;
grant  execute on function public.list_favorite_drivers()     to authenticated;
grant  execute on function public.add_favorite_driver(text)   to authenticated;

commit;
