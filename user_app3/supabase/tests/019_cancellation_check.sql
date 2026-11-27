-- ============================================================================
-- SCRIPT KIỂM TRA MIGRATION 019 & 020 (READ-ONLY, CHỈ SELECT, KHÔNG GHI DỮ LIỆU)
-- Dùng để chạy trên Supabase SQL Editor sau khi đã áp dụng migration 019 và 020
-- ============================================================================

-- 1. KIỂM TRA 2 BẢNG MỚI ĐÃ TỒN TẠI VÀ BẬT ROW LEVEL SECURITY (RLS)
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('cancellation_rules', 'booking_cancellations')
order by c.relname;

-- 2. KIỂM TRA CỘT TRÊN cancellation_rules, booking_cancellations VÀ requeued_at TRÊN bookings
select
  table_name,
  column_name,
  data_type,
  column_default,
  is_nullable
from information_schema.columns
where table_schema = 'public'
  and (
    table_name in ('cancellation_rules', 'booking_cancellations')
    or (table_name = 'bookings' and column_name = 'requeued_at')
  )
order by table_name, ordinal_position;

-- 3. KIỂM TRA DÒNG CẤU HÌNH MẶC ĐỊNH (SEED) TRONG cancellation_rules
select
  id,
  free_grace_seconds,
  fee_flat,
  fee_arrived_percent,
  fee_arrived_min,
  rounding,
  is_active
from public.cancellation_rules
where id = 'default';

-- 4. KIỂM TRA RÀNG BUỘC ref_type TRÊN wallet_transactions VÀ UNIQUE INDEX PHÍ HỦY
select
  c.conname as constraint_name,
  pg_get_constraintdef(c.oid) as constraint_definition
from pg_constraint c
join pg_class t on c.conrelid = t.oid
join pg_namespace n on t.relnamespace = n.oid
where n.nspname = 'public'
  and t.relname = 'wallet_transactions'
  and c.contype = 'c'
  and pg_get_constraintdef(c.oid) ilike '%ref_type%';

select
  i.relname as index_name,
  pg_get_indexdef(i.oid) as index_definition
from pg_class i
join pg_namespace n on n.oid = i.relnamespace
where n.nspname = 'public'
  and i.relname = 'idx_wallet_tx_cancel_fee_uniq';

-- 5. KIỂM TRA CÁC HÀM ĐÃ TẠO VÀ CỜ SECURITY DEFINER
select
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as arguments,
  p.prosecdef as is_security_definer
from pg_proc p
join pg_namespace n on p.pronamespace = n.oid
where n.nspname = 'public'
  and p.proname in (
    'cancel_unmatched_bookings',
    '_calc_booking_cancel_fee',
    'cancel_fee_preview',
    'cancel_fee_preview_for_user',
    'cancel_booking_by_customer',
    'cancel_booking_by_customer_for_user',
    'cancel_trip_by_driver',
    'cancel_trip_by_driver_for_driver',
    'my_trip_driver',
    'my_trip_driver_for_user'
  )
order by p.proname;

-- 6. KIỂM TRA QUYỀN THỰC THI (EXECUTE PRIVILEGES):
--    - anon KHÔNG ĐƯỢC PHÉP thực thi bất kỳ hàm nào trong danh sách (phải là FALSE)
--    - authenticated ĐƯỢC PHÉP thực thi các hàm public (cancel_fee_preview, cancel_booking_by_customer, cancel_trip_by_driver, my_trip_driver)
--    - authenticated BỊ CẤM thực thi các hàm nội bộ (_for_user, _for_driver, _calc_..., cancel_unmatched_bookings)
select
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as arguments,
  has_function_privilege('authenticated', p.oid, 'execute') as authenticated_can_execute,
  has_function_privilege('anon', p.oid, 'execute') as anon_can_execute,
  has_function_privilege('public', p.oid, 'execute') as public_can_execute
from pg_proc p
join pg_namespace n on p.pronamespace = n.oid
where n.nspname = 'public'
  and p.proname in (
    'cancel_unmatched_bookings',
    '_calc_booking_cancel_fee',
    'cancel_fee_preview',
    'cancel_fee_preview_for_user',
    'cancel_booking_by_customer',
    'cancel_booking_by_customer_for_user',
    'cancel_trip_by_driver',
    'cancel_trip_by_driver_for_driver',
    'my_trip_driver',
    'my_trip_driver_for_user'
  )
order by p.proname;

