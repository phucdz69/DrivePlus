-- ============================================================================
-- SCRIPT KIỂM TRA MIGRATION 014 (READ-ONLY, CHỈ DÙNG SELECT, KHÔNG GHI DỮ LIỆU)
-- Dùng để chạy trên Supabase SQL Editor sau khi đã áp dụng migration 014
-- ============================================================================

-- 1. KIỂM TRA 3 BẢNG MỚI ĐÃ TỒN TẠI VÀ BẬT ROW LEVEL SECURITY (RLS)
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('wallets', 'wallet_transactions', 'payments')
order by c.relname;

-- 2. KIỂM TRA CỘT, KIỂU DỮ LIỆU VÀ CỘT TÁCH TIỀN (wallet_amount, cash_amount)
select
  table_name,
  column_name,
  data_type,
  column_default,
  is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name in ('wallets', 'wallet_transactions', 'payments')
order by table_name, ordinal_position;

-- 3. KIỂM TRA CỘT payment_method TRÊN bookings VÀ maintenance_appointments
select
  table_name,
  column_name,
  data_type,
  column_default,
  is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name in ('bookings', 'maintenance_appointments')
  and column_name = 'payment_method';

-- 4. KIỂM TRA CÁC RÀNG BUỘC CHECK (payment_method, split_amount, balance >= 0, v.v.)
select
  t.relname as table_name,
  c.conname as constraint_name,
  pg_get_constraintdef(c.oid) as constraint_definition
from pg_constraint c
join pg_class t on c.conrelid = t.oid
join pg_namespace n on t.relnamespace = n.oid
where n.nspname = 'public'
  and t.relname in ('bookings', 'maintenance_appointments', 'payments', 'wallets', 'wallet_transactions')
  and c.contype = 'c'
order by t.relname, c.conname;

-- 5. KIỂM TRA CÁC TRIGGER ĐÃ GẮN
select
  event_object_table as table_name,
  trigger_name,
  event_manipulation as event,
  action_timing as timing
from information_schema.triggers
where trigger_schema = 'public'
  and trigger_name in (
    'wallets_set_updated_at',
    'on_profile_created_create_wallet',
    'trg_check_booking_wallet_balance',
    'trg_booking_process_payment_on_complete',
    'trg_maintenance_process_payment_on_complete'
  )
order by event_object_table, trigger_name;

-- 6. KIỂM TRA CÁC HÀM ĐÃ TẠO VÀ CỜ SECURITY DEFINER
select
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as arguments,
  p.prosecdef as is_security_definer
from pg_proc p
join pg_namespace n on p.pronamespace = n.oid
where n.nspname = 'public'
  and p.proname in (
    'wallet_topup_demo',
    'my_wallet',
    'my_wallet_transactions',
    'handle_new_profile_wallet',
    'check_booking_wallet_balance',
    'process_booking_payment_on_complete',
    'process_maintenance_payment_on_complete'
  )
order by p.proname;

-- 7. KIỂM TRA QUYỀN THỰC THI (EXECUTE PRIVILEGES):
--    - Ba hàm người dùng gọi phải có TRUE ở authenticated, FALSE ở anon/public
--    - Bốn hàm trigger nội bộ phải có FALSE ở cả authenticated, anon, public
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
    'wallet_topup_demo',
    'my_wallet',
    'my_wallet_transactions',
    'handle_new_profile_wallet',
    'check_booking_wallet_balance',
    'process_booking_payment_on_complete',
    'process_maintenance_payment_on_complete'
  )
order by p.proname;

-- 8. KIỂM TRA QUYỀN TRÊN BẢNG CHO ROLE authenticated:
--    - authenticated CHỈ ĐƯỢC SELECT (true), KHÔNG ĐƯỢC INSERT/UPDATE/DELETE (false)
select
  c.relname as table_name,
  has_table_privilege('authenticated', c.oid, 'select') as can_select,
  has_table_privilege('authenticated', c.oid, 'insert') as can_insert,
  has_table_privilege('authenticated', c.oid, 'update') as can_update,
  has_table_privilege('authenticated', c.oid, 'delete') as can_delete
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('wallets', 'wallet_transactions', 'payments')
order by c.relname;

