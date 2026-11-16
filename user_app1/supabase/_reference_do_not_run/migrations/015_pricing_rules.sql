-- Migration 015: pricing_rules & pricing_surges
-- Quản lý quy tắc tính giá theo bậc (tiered pricing) và hệ số phụ phí (surge pricing)

-- ============================================================================
-- 1. BẢNG QUY TẮC TÍNH GIÁ (pricing_rules)
-- ============================================================================
create table if not exists public.pricing_rules (
  car_type text primary key,
  base_price int not null check (base_price >= 0),
  base_km numeric not null check (base_km >= 0),
  tiers jsonb not null default '[]'::jsonb,
  min_fare int not null check (min_fare >= 0),
  waiting_per_hour int not null default 0 check (waiting_per_hour >= 0),
  rounding int not null default 1000 check (rounding > 0),
  is_active bool not null default true,
  updated_at timestamptz not null default now()
);

-- Tự động cập nhật updated_at khi có thay đổi
drop trigger if exists pricing_rules_set_updated_at on public.pricing_rules;
create trigger pricing_rules_set_updated_at
  before update on public.pricing_rules
  for each row execute function public.set_updated_at();


-- ============================================================================
-- 2. BẢNG PHỤ PHÍ / GIỜ CAO ĐIỂM (pricing_surges)
-- ============================================================================
create table if not exists public.pricing_surges (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  multiplier numeric(4,2) not null check (multiplier >= 1.00 and multiplier <= 3.00),
  start_time time null,
  end_time time null,
  days int[] null,
  is_manual bool not null default false,
  is_active bool not null default true
);


-- ============================================================================
-- 3. ROW LEVEL SECURITY (RLS) & PHÂN QUYỀN
-- ============================================================================
alter table public.pricing_rules enable row level security;
alter table public.pricing_surges enable row level security;

-- Policy: người dùng đã đăng nhập chỉ được phép xem (SELECT)
drop policy if exists "pricing_rules_select_authenticated" on public.pricing_rules;
create policy "pricing_rules_select_authenticated" on public.pricing_rules
  for select to authenticated
  using (true);

drop policy if exists "pricing_surges_select_authenticated" on public.pricing_surges;
create policy "pricing_surges_select_authenticated" on public.pricing_surges
  for select to authenticated
  using (true);

-- Phân quyền: authenticated chỉ SELECT; cấm INSERT/UPDATE/DELETE cho anon & authenticated.
-- Service role có toàn quyền ghi.
revoke all on public.pricing_rules from public, anon, authenticated;
grant select on public.pricing_rules to authenticated;

revoke all on public.pricing_surges from public, anon, authenticated;
grant select on public.pricing_surges to authenticated;


-- ============================================================================
-- 4. SEED DỮ LIỆU BAN ĐẦU
-- ============================================================================

-- 4a. Bảng giá xe 4 chỗ và 7 chỗ
insert into public.pricing_rules (
  car_type,
  base_price,
  base_km,
  tiers,
  min_fare,
  waiting_per_hour,
  rounding,
  is_active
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

-- 4b. Phụ phí cao điểm / thời tiết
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

