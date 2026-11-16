-- 021: khách không còn tự cập nhật bookings. Mọi thay đổi trạng thái đi qua hàm (RPC).
begin;

drop policy if exists bookings_cancel_own on public.bookings;
revoke update on public.bookings from authenticated;

commit;