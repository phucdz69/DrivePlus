-- 013: Tự duyệt tài xế (giai đoạn dev/demo, chưa cần duyệt thủ công).
-- Chạy SAU 009. Chạy lại nhiều lần vẫn an toàn.
--
-- Muốn quay lại duyệt thủ công:  select public.set_driver_auto_approve(false);

-- 1. Từ giờ tài xế đăng ký xong được duyệt ngay (register_driver đọc cấu hình này).
alter table public.driver_settings alter column auto_approve set default true;
update public.driver_settings set auto_approve = true where id;

-- 2. Duyệt luôn các tài xế đang chờ duyệt (tài khoản bị tạm khóa giữ nguyên).
update public.drivers set status = 'approved' where status = 'pending';

-- Tài khoản tài xế đã duyệt cần role = 'driver' (không đụng tới tài khoản admin).
update public.profiles p
   set role = 'driver'
  from public.drivers d
 where d.id = p.id
   and d.status = 'approved'
   and p.role = 'user';
