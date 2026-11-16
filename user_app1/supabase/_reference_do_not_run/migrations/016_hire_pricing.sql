-- Migration 016: hire_pricing_rules
-- Quản lý quy tắc tính giá dịch vụ thuê tài xế theo giờ

-- ============================================================================
-- 1. BẢNG QUY TẮC GIÁ THUÊ TÀI XẾ (hire_pricing_rules)
-- ============================================================================
create table if not exists public.hire_pricing_rules (
  id text primary key default 'default',
  per_hour int not null check (per_hour >= 0),
  min_hours numeric not null check (min_hours >= 0),
  extra_step_minutes int not null default 30 check (extra_step_minutes > 0),
  rounding int not null default 1000 check (rounding > 0),
  is_active bool not null default true,
  updated_at timestamptz not null default now()
);

-- Tự động cập nhật updated_at
drop trigger if exists hire_pricing_rules_set_updated_at on public.hire_pricing_rules;
create trigger hire_pricing_rules_set_updated_at
  before update on public.hire_pricing_rules
  for each row execute function public.set_updated_at();


-- ============================================================================
-- 2. ROW LEVEL SECURITY (RLS) & PHÂN QUYỀN
-- ============================================================================
alter table public.hire_pricing_rules enable row level security;

-- Policy: người dùng đã đăng nhập chỉ được phép xem (SELECT)
drop policy if exists "hire_pricing_rules_select_authenticated" on public.hire_pricing_rules;
create policy "hire_pricing_rules_select_authenticated" on public.hire_pricing_rules
  for select to authenticated
  using (true);

-- Phân quyền: authenticated chỉ SELECT; cấm INSERT/UPDATE/DELETE cho anon & authenticated.
-- Service role có toàn quyền ghi.
revoke all on public.hire_pricing_rules from public, anon, authenticated;
grant select on public.hire_pricing_rules to authenticated;


-- ============================================================================
-- 3. SEED DỮ LIỆU BAN ĐẦU
-- ============================================================================
insert into public.hire_pricing_rules (
  id,
  per_hour,
  min_hours,
  extra_step_minutes,
  rounding,
  is_active
) values (
  'default',
  120000,
  0.5,
  30,
  1000,
  true
)
on conflict (id) do update set
  per_hour = excluded.per_hour,
  min_hours = excluded.min_hours,
  extra_step_minutes = excluded.extra_step_minutes,
  rounding = excluded.rounding,
  is_active = excluded.is_active;

