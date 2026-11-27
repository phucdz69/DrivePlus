-- 029_partner_dispatch_compat.sql
-- Tương thích RPC điều phối FIFO Queue của user_app3/backend trên schema chuẩn driver_app.
-- Chạy SAU 027_dynamic_dispatch_queue.sql. An toàn khi chạy lại nhiều lần.

begin;

-- Đóng các lời mời quá hạn (status = 'pending' theo chuẩn DB đang chạy) và trả về số lượng dòng đã đóng.
-- Phù hợp với bước 1 trong user_app3/backend/src/services/dispatch.js (trước khi gọi
-- cancel_unmatched_bookings, dispatch_candidate_bookings và offer_booking_to_best_driver).
create or replace function public.expire_stale_offers()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.booking_offers
     set status = 'expired',
         responded_at = coalesce(responded_at, now())
   where status = 'pending'
     and expires_at <= now();

  get diagnostics v_count = row_count;
  return coalesce(v_count, 0);
end;
$$;

revoke execute on function public.expire_stale_offers() from public, anon, authenticated;

commit;
