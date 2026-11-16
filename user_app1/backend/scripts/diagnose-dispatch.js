// Chẩn đoán vì sao chuyến vừa đặt không tới driver_app. CHỈ ĐỌC, không ghi gì vào database.
// Chạy: node --env-file=.env scripts/diagnose-dispatch.js [booking_id]
// Không in key, email, SĐT hay CCCD; id chỉ in 8 ký tự đầu.
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Thiếu SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trong .env');
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

const short = (id) => (id ? String(id).slice(0, 8) : '-');
const ageSec = (iso) => (iso ? Math.round((Date.now() - new Date(iso).getTime()) / 1000) : null);

function km(lat1, lng1, lat2, lng2) {
  const r = (d) => (d * Math.PI) / 180;
  const a =
    Math.sin(r(lat2 - lat1) / 2) ** 2 +
    Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

// Khớp với dispatch_booking (user_app/supabase/migrations/018)
const VEHICLE_FOR_CAR = { '4seats': 'car_4', luxury: 'car_4', '7seats': 'car_7', '16seats': 'car_16' };

const must = async (label, q) => {
  const { data, error } = await q;
  if (error) {
    console.log(`  ! Lỗi đọc ${label}: ${error.message}`);
    return [];
  }
  return data ?? [];
};

const argId = process.argv[2];

console.log('== 1. Các chuyến gần nhất ==');
const bookings = await must(
  'bookings',
  db
    .from('bookings')
    .select(
      'id, service_type, car_type, status, driver_id, preferred_driver_id, preferred_state, pickup_lat, pickup_lng, scheduled_at, payment_method, created_at, cancelled_by'
    )
    .order('created_at', { ascending: false })
    .limit(5)
);
if (!bookings.length) console.log('  Không có chuyến nào trong bảng bookings => chuyến chưa được tạo (xem log backend, lỗi 400/500).');
for (const b of bookings) {
  console.log(
    `  ${short(b.id)} | ${b.service_type}/${b.car_type ?? '-'} | ${b.status}${b.cancelled_by ? ` (hủy bởi ${b.cancelled_by})` : ''} | ` +
      `đón ${b.pickup_lat ?? 'null'},${b.pickup_lng ?? 'null'} | ${Math.round(ageSec(b.created_at) / 60)} phút trước | ` +
      `đặt riêng: ${b.preferred_driver_id ? short(b.preferred_driver_id) + '/' + b.preferred_state : 'không'}`
  );
}
const target = (argId && bookings.find((b) => b.id.startsWith(argId))) || bookings[0];

console.log('\n== 2. Lời mời (booking_offers) của các chuyến trên ==');
if (bookings.length) {
  const offers = await must(
    'booking_offers',
    db
      .from('booking_offers')
      .select('booking_id, driver_id, status, is_private, created_at, expires_at')
      .in('booking_id', bookings.map((b) => b.id))
      .order('created_at', { ascending: false })
  );
  if (!offers.length) console.log('  Chưa có lời mời nào cho các chuyến này.');
  for (const o of offers) {
    console.log(`  chuyến ${short(o.booking_id)} -> tài xế ${short(o.driver_id)} | ${o.status}${o.is_private ? ' (riêng)' : ''} | tạo ${ageSec(o.created_at)}s trước`);
  }
}

console.log('\n== 3. Tài xế ==');
const drivers = await must(
  'drivers',
  db
    .from('drivers')
    .select('id, status, is_online, lat, lng, location_updated_at, vehicle_type, active_services')
);
if (!drivers.length) console.log('  Không có tài xế nào trong bảng drivers.');

if (target) {
  console.log(`\n== 4. Từng tài xế có đủ điều kiện nhận chuyến ${short(target.id)} (${target.service_type}/${target.car_type ?? '-'}) không? ==`);
  if (target.status !== 'pending') {
    console.log(`  Chuyến đang ở trạng thái "${target.status}", không còn chờ điều phối (đã có người nhận, hoặc đã hủy).`);
  }
  if (target.pickup_lat == null || target.pickup_lng == null) {
    console.log('  Chuyến KHÔNG có tọa độ điểm đón => dispatch_booking bỏ qua (cần pickup_lat/pickup_lng).');
  }
  const need = target.service_type === 'hire_driver' ? null : VEHICLE_FOR_CAR[target.car_type] ?? 'car_4';
  const busy = new Set(
    (await must('bookings đang chạy', db.from('bookings').select('driver_id').in('status', ['accepted', 'arrived', 'in_progress']).not('driver_id', 'is', null))).map((r) => r.driver_id)
  );
  for (const d of drivers) {
    const fails = [];
    if (d.status !== 'approved') fails.push(`status=${d.status} (cần approved)`);
    if (!d.is_online) fails.push('đang offline');
    const age = ageSec(d.location_updated_at);
    if (d.lat == null || d.lng == null) fails.push('chưa có vị trí');
    else if (age == null || age > 120) fails.push(`vị trí cũ ${age == null ? '?' : age + 's'} (cần < 120s)`);
    if (!(d.active_services ?? []).includes(target.service_type)) fails.push(`không bật dịch vụ ${target.service_type}`);
    if (need && d.vehicle_type !== need) fails.push(`loại xe ${d.vehicle_type} (cần ${need})`);
    if (busy.has(d.id)) fails.push('đang bận chuyến khác');
    let dist = null;
    if (d.lat != null && target.pickup_lat != null) {
      dist = km(d.lat, d.lng, target.pickup_lat, target.pickup_lng);
      if (dist > 5) fails.push(`cách điểm đón ${dist.toFixed(1)} km (tối đa 5 km)`);
    }
    console.log(`  tài xế ${short(d.id)}: ${fails.length ? 'KHÔNG ĐỦ ĐIỀU KIỆN -> ' + fails.join('; ') : 'đủ điều kiện' + (dist != null ? ` (cách ${dist.toFixed(1)} km)` : '')}`);
  }
}
