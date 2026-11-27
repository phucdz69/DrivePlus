-- 033_inspection_details.sql
-- Bổ sung cột JSONB lưu hồ sơ chuyên biệt cho dịch vụ Đăng kiểm hộ (Plan 2):
--   vehicle_group, plate_color, expiry_status, expiry_date, documents, addons, preferred_session
-- An toàn khi chạy lại nhiều lần.

begin;

alter table public.maintenance_appointments
  add column if not exists inspection_details jsonb,
  add column if not exists center_latitude numeric(10, 7),
  add column if not exists center_longitude numeric(10, 7);

comment on column public.maintenance_appointments.inspection_details is
  'Structured inspection request metadata (vehicle_group, plate_color, expiry_status, expiry_date, documents, addons, center_lat, center_lng).';

-- Mở rộng danh sách trung tâm đăng kiểm tiêu biểu trên toàn quốc (ngoài HN, TP.HCM, Đà Nẵng)
insert into public.maintenance_centers (
  id, name, address, city, service_scope, latitude, longitude, rating, is_propose, is_active
) values
  ('center_hp_1', 'Trung tâm Đăng kiểm 15-01V Hải Phòng', 'Đường Phạm Văn Đồng, P. Anh Dũng, Q. Dương Kinh, Hải Phòng', 'Hải Phòng', array['inspection'], 20.8065, 106.6838, 4.8, false, true),
  ('center_qn_1', 'Trung tâm Đăng kiểm 14-01D Quảng Ninh', 'Phường Bãi Cháy, TP. Hạ Long, Quảng Ninh', 'Quảng Ninh', array['inspection'], 20.9599, 107.0428, 4.7, false, true),
  ('center_bn_1', 'Trung tâm Đăng kiểm 99-01S Bắc Ninh', 'Lô 33 KCN Đại Đồng - Hoàn Sơn, Tiên Du, Bắc Ninh', 'Bắc Ninh', array['inspection'], 21.1194, 105.9863, 4.8, false, true),
  ('center_hy_1', 'Trung tâm Đăng kiểm 89-01S Hưng Yên', 'QL39A, P. An Tảo, TP. Hưng Yên, Hưng Yên', 'Hưng Yên', array['inspection'], 20.6657, 106.0681, 4.8, false, true),
  ('center_th_1', 'Trung tâm Đăng kiểm 36-01S Thanh Hóa', 'Đại lộ Lê Lợi, P. Đông Hương, TP. Thanh Hóa, Thanh Hóa', 'Thanh Hóa', array['inspection'], 19.8067, 105.7852, 4.7, false, true),
  ('center_na_1', 'Trung tâm Đăng kiểm 37-01S Nghệ An', 'Số 72 Phan Bội Châu, TP. Vinh, Nghệ An', 'Nghệ An', array['inspection'], 18.6852, 105.6672, 4.8, false, true),
  ('center_hue_1', 'Trung tâm Đăng kiểm 75-01S Thừa Thiên Huế', '332 Điện Biên Phủ, P. Trường An, TP. Huế', 'Huế', array['inspection'], 16.4498, 107.5815, 4.8, false, true),
  ('center_kh_1', 'Trung tâm Đăng kiểm 79-01S Khánh Hòa', 'Số 01 Nguyễn Khuyến, Vĩnh Hải, TP. Nha Trang, Khánh Hòa', 'Khánh Hòa', array['inspection'], 12.2756, 109.1931, 4.8, false, true),
  ('center_ld_1', 'Trung tâm Đăng kiểm 49-01S Lâm Đồng', 'Số 01 Tô Hiến Thành, P. 3, TP. Đà Lạt, Lâm Đồng', 'Lâm Đồng', array['inspection'], 11.9261, 108.4455, 4.7, false, true),
  ('center_bd_1', 'Trung tâm Đăng kiểm 61-01S Bình Dương', 'Đại lộ Bình Dương, P. Phú Hòa, TP. Thủ Dầu Một, Bình Dương', 'Bình Dương', array['inspection'], 10.9735, 106.6661, 4.8, false, true),
  ('center_dng_1', 'Trung tâm Đăng kiểm 60-01S Đồng Nai', 'KCN Biên Hòa 2, P. An Bình, TP. Biên Hòa, Đồng Nai', 'Đồng Nai', array['inspection'], 10.9278, 106.8576, 4.8, false, true),
  ('center_vt_1', 'Trung tâm Đăng kiểm 72-01S Bà Rịa - Vũng Tàu', 'QL51, P. Phước Trung, TP. Bà Rịa, Bà Rịa - Vũng Tàu', 'Bà Rịa - Vũng Tàu', array['inspection'], 10.4992, 107.1674, 4.8, false, true),
  ('center_ct_1', 'Trung tâm Đăng kiểm 65-01V Cần Thơ', 'Đường Cách Mạng Tháng Tám, Q. Bình Thủy, TP. Cần Thơ', 'Cần Thơ', array['inspection'], 10.0681, 105.7586, 4.8, false, true),
  ('center_maint_hp_1', 'DrivePlus Auto Care Lê Hồng Phong', '268 Lê Hồng Phong, Q. Hải An, Hải Phòng', 'Hải Phòng', array['periodic'], 20.8449, 106.7155, 4.8, false, true),
  ('center_maint_qn_1', 'DrivePlus Service Hạ Long', '79 Nguyễn Văn Cừ, P. Hồng Hải, TP. Hạ Long, Quảng Ninh', 'Quảng Ninh', array['periodic'], 20.9554, 107.1181, 4.8, false, true),
  ('center_maint_bn_1', 'DrivePlus Care Bắc Ninh', 'Đường Lý Thái Tổ, P. Võ Cường, TP. Bắc Ninh, Bắc Ninh', 'Bắc Ninh', array['periodic'], 21.1714, 106.0598, 4.8, false, true),
  ('center_maint_hy_1', 'DrivePlus Service Hưng Yên', 'KĐT Ecopark / QL5B, Văn Giang, Hưng Yên', 'Hưng Yên', array['periodic'], 20.9612, 105.9324, 4.8, false, true),
  ('center_maint_th_1', 'DrivePlus Workshop Thanh Hóa', 'Đại lộ Hùng Vương, P. Đông Hải, TP. Thanh Hóa, Thanh Hóa', 'Thanh Hóa', array['periodic'], 19.7985, 105.7988, 4.7, false, true),
  ('center_maint_na_1', 'DrivePlus Service TP. Vinh', 'Đại lộ V.I. Lê Nin, P. Hà Huy Tập, TP. Vinh, Nghệ An', 'Nghệ An', array['periodic'], 18.6932, 105.6894, 4.8, false, true),
  ('center_maint_hue_1', 'DrivePlus Care Huế', '45 An Dương Vương, P. An Đông, TP. Huế', 'Huế', array['periodic'], 16.4534, 107.6067, 4.8, false, true),
  ('center_maint_kh_1', 'DrivePlus Service Nha Trang', 'Đường 23 Tháng 10, Vĩnh Hiệp, TP. Nha Trang, Khánh Hòa', 'Khánh Hòa', array['periodic'], 12.2489, 109.1642, 4.8, false, true),
  ('center_maint_ld_1', 'DrivePlus Care Đà Lạt', '120 Hùng Vương, P. 11, TP. Đà Lạt, Lâm Đồng', 'Lâm Đồng', array['periodic'], 11.9465, 108.4748, 4.7, false, true),
  ('center_maint_bd_1', 'DrivePlus Auto Care Bình Dương', '389 Đại lộ Bình Dương, P. Phú Thọ, TP. Thủ Dầu Một, Bình Dương', 'Bình Dương', array['periodic'], 10.9776, 106.6632, 4.8, false, true),
  ('center_maint_dng_1', 'DrivePlus Workshop Biên Hòa', '102 Xa lộ Hà Nội, P. Tam Hòa, TP. Biên Hòa, Đồng Nai', 'Đồng Nai', array['periodic'], 10.9467, 106.8669, 4.8, false, true),
  ('center_maint_vt_1', 'DrivePlus Service Vũng Tàu', '215 Đường 30 Tháng 4, P. Rạch Dừa, TP. Vũng Tàu', 'Bà Rịa - Vũng Tàu', array['periodic'], 10.3821, 107.1112, 4.8, false, true),
  ('center_maint_ct_1', 'DrivePlus Auto Care Cần Thơ', '188 Nguyễn Văn Cừ, Q. Ninh Kiều, TP. Cần Thơ', 'Cần Thơ', array['periodic'], 10.0365, 105.7623, 4.8, false, true)
on conflict (id) do update set
  name = excluded.name,
  address = excluded.address,
  city = excluded.city,
  service_scope = excluded.service_scope,
  latitude = excluded.latitude,
  longitude = excluded.longitude,
  rating = excluded.rating,
  is_propose = excluded.is_propose,
  is_active = excluded.is_active;

commit;
