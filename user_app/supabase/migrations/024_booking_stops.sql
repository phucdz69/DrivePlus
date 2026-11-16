-- 024: Thêm hỗ trợ điểm dừng (stops) cho đặt xe (user_app2 dùng). Chạy SAU 023.
-- An toàn, không phá vỡ bất kỳ hàm RPC hay bảng nào của user_app cũ hoặc driver_app.
-- Chạy lại nhiều lần vẫn an toàn.

begin;

-- 1. Thêm cột stops vào bảng bookings
alter table public.bookings
  add column if not exists stops jsonb not null default '[]'::jsonb;

-- Ràng buộc: stops phải là mảng JSON với tối đa 2 điểm dừng
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.bookings'::regclass
      and conname = 'bookings_stops_check'
  ) then
    alter table public.bookings
      add constraint bookings_stops_check
      check (
        jsonb_typeof(stops) = 'array'
        and jsonb_array_length(stops) <= 2
      );
  end if;
end;
$$;

-- 2. Thêm cột stop_fee (phụ phí điểm dừng) vào pricing_rules
alter table public.pricing_rules
  add column if not exists stop_fee bigint not null default 5000 check (stop_fee >= 0);

commit;
