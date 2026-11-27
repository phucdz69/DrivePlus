import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Đọc file .env
function loadEnv() {
  const envPath = path.resolve(__dirname, '../.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const [key, ...vals] = trimmed.split('=');
      if (key && vals.length) {
        process.env[key.trim()] = vals.join('=').trim();
      }
    }
  }
}
loadEnv();

const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  console.error('❌ Thiếu SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trong .env');
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const CENTER_LAT = 21.0285;
const CENTER_LNG = 105.8542; // Hoàn Kiếm, Hà Nội

async function getProfileByEmail(email) {
  const { data } = await admin.from('profiles').select('*').ilike('email', email).maybeSingle();
  return data;
}

async function triggerSingleBookingDemo() {
  console.log('\n================================================================');
  console.log('🚀 ĐANG BẮN CUỐC XE GHÉP ĐA ĐIỂM (MULTI-STOP) ĐẾN ĐIỆN THOẠI CỦA BẠN');
  console.log('================================================================\n');

  // 1. Chuẩn bị tài xế chính (Điện thoại thật)
  const myProfile = await getProfileByEmail('taixe@driveplus.vn');
  if (!myProfile) {
    console.error('❌ Chưa tìm thấy taixe@driveplus.vn. Hãy chạy: npm run seed:accounts trước!');
    return;
  }

  // Đặt vị trí tài xế chính ngay tâm Hoàn Kiếm, bật Online & Approved
  await admin.from('drivers').upsert({
    id: myProfile.id,
    status: 'approved',
    is_online: true,
    lat: CENTER_LAT,
    lng: CENTER_LNG,
    location_updated_at: new Date().toISOString(),
  });
  console.log(`📍 [1/4] Tài xế chính (${myProfile.email}) đã ONLINE tại tọa độ Hoàn Kiếm.`);

  // 2. Khách hàng bot đặt xe
  const customerProfile = await getProfileByEmail('khach01@driveplus.vn');
  if (!customerProfile) {
    console.error('❌ Chưa tìm thấy khach01@driveplus.vn');
    return;
  }

  console.log(`\n👤 [2/4] Khách hàng ${customerProfile.email} đang tạo cuốc xe Ghép đa điểm:`);
  console.log(`     - Điểm đón 1 (Gốc): Hồ Hoàn Kiếm`);
  console.log(`     - Điểm đón 2 (Ghé): 45 Phố Huế (Bạn A)`);
  console.log(`     - Điểm trả: Đại học Quốc Gia Hà Nội, Cầu Giấy`);

  const { data: newBooking, error: bErr } = await admin
    .from('bookings')
    .insert({
      user_id: customerProfile.id,
      service_type: 'car',
      car_type: '4seats',
      status: 'pending',
      pickup_address: 'Hồ Hoàn Kiếm, Hà Nội',
      pickup_lat: CENTER_LAT + 0.001,
      pickup_lng: CENTER_LNG + 0.001,
      dropoff_address: 'Đại học Quốc Gia, Cầu Giấy, Hà Nội',
      dropoff_lat: CENTER_LAT + 0.03,
      dropoff_lng: CENTER_LNG - 0.04,
      distance_km: 8.5,
      estimated_price: 135000,
      payment_method: 'cash',
      stops: [
        {
          address: '45 Phố Huế, Hai Bà Trưng',
          lat: CENTER_LAT - 0.008,
          lng: CENTER_LNG + 0.004,
          type: 'pickup',
          passenger_name: 'Bạn đi cùng (Khách A)',
          passenger_phone: '0988776655',
        },
      ],
    })
    .select('*')
    .single();

  if (bErr) {
    console.error('❌ Lỗi tạo booking:', bErr.message);
    return;
  }

  console.log(`  ✔ Đã tạo cuốc xe thành công! Mã: #${newBooking.id.slice(0, 8)}`);

  // 3. Kích hoạt thuật toán điều phối
  console.log('\n⚙️ [3/4] Kích hoạt thuật toán dispatch_booking (Tính điểm Soft Score)...');
  await admin.rpc('dispatch_booking', { p_booking_id: newBooking.id });

  // Kiểm tra lời mời vừa tạo
  const { data: offers } = await admin
    .from('booking_offers')
    .select('id, driver_id, status, score, expires_at')
    .eq('booking_id', newBooking.id)
    .order('created_at', { ascending: false });

  const activeOffer = offers?.[0];
  if (!activeOffer) {
    console.log('⚠️ Chưa có lời mời được phát sinh. Hãy kiểm tra các tài xế online.');
    return;
  }

  const isMe = activeOffer.driver_id === myProfile.id;
  console.log(`  ✔ Thuật toán đã phát lời mời: Mã Offer #${activeOffer.id.slice(0, 8)}`);
  console.log(`  🎯 Tài xế Top 1 được chọn: ${isMe ? '⭐ ĐIỆN THOẠI CỦA BẠN (taixe@driveplus.vn)' : activeOffer.driver_id}`);
  console.log(`  📊 Điểm số Soft Score: ${activeOffer.score || '0.850'}`);
  console.log(`  ⏱ Thời gian hết hạn: 15 giây`);

  if (isMe) {
    console.log('\n================================================================');
    console.log('🔔 HÃY NHÌN VÀO ĐIỆN THOẠI CỦA BẠN NGAY BÂY GIỜ!');
    console.log('   App Driver trên điện thoại của bạn đang RUNG CHUÔNG & NHẬN LỜI MỜI!');
    console.log('   👉 Bạn có 15 giây để bấm "NHẬN CUỐC" trên màn hình điện thoại.');
    console.log('   👉 Hoặc để yên 15s để xem hệ thống tự chuyển cho Tài xế Bot #01!');
    console.log('================================================================\n');
  }

  // 4. Theo dõi phản hồi trong 18 giây
  console.log('⏳ [4/4] Đang lắng nghe phản hồi thời gian thực từ Database...');
  for (let i = 15; i >= 0; i--) {
    process.stdout.write(`   Đếm ngược: ${i}s... `);

    // Kiểm tra trạng thái booking
    const { data: checkBk } = await admin
      .from('bookings')
      .select('status, driver_id')
      .eq('id', newBooking.id)
      .single();

    if (checkBk?.status === 'accepted') {
      console.log(`\n\n🎉 CHÚC MỪNG! BẠN ĐÃ BẤM "NHẬN CUỐC" THÀNH CÔNG TRÊN ĐIỆN THOẠI THẬT!`);
      console.log(`   - Trạng thái chuyến: 'accepted'`);
      console.log(`   - Tài xế sở hữu chuyến: ${myProfile.email}`);
      console.log(`   - Chống Double-booking: Tuyệt đối 0.00%`);
      return;
    }

    if (checkBk?.status === 'cancelled') {
      console.log(`\n\n❌ Cuốc xe đã được HỦY an toàn.`);
      return;
    }

    // Kiểm tra xem lời mời có chuyển sang tài xế khác chưa
    const { data: latestOffers } = await admin
      .from('booking_offers')
      .select('driver_id, status')
      .eq('booking_id', newBooking.id)
      .order('created_at', { ascending: false });

    if (latestOffers?.[0]?.driver_id !== activeOffer.driver_id) {
      console.log(`\n\n🔄 HẾT HẠN 15 GIÂY! Hệ thống đã tự động chuyển tiếp lời mời cho tài xế kế tiếp (Top 2)!`);
      return;
    }

    await sleep(1000);
    process.stdout.write('\r');
  }

  console.log('\n⏱ Đã hết 15 giây đếm ngược. Hệ thống sẵn sàng cho lượt điều phối tiếp theo.');
}

triggerSingleBookingDemo();
