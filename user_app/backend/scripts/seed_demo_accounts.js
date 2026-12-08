import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Đọc .env nếu chưa có biến môi trường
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
  console.error('❌ Thiếu SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trong file .env');
  process.exit(1);
}

const adminClient = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const DEFAULT_PASSWORD = 'Password123!'; // Mật khẩu chuẩn Supabase (dễ nhớ, qua mọi validation)
const SIMPLE_PASSWORD = '12345678';      // Mật khẩu số

// Tọa độ trung tâm Hà Nội (Bờ Hồ Hoàn Kiếm)
const CENTER_LAT = 21.0285;
const CENTER_LNG = 105.8542;

async function findOrCreateUser(email, password, fullName, role) {
  // 1. Kiểm tra xem user đã tồn tại trong auth chưa
  const { data: listData } = await adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const existing = listData?.users?.find((u) => u.email?.toLowerCase() === email.toLowerCase());

  let userId = null;
  if (existing) {
    userId = existing.id;
    // Cập nhật lại mật khẩu và metadata cho chắc chắn
    await adminClient.auth.admin.updateUserById(userId, {
      password: password,
      user_metadata: { full_name: fullName, role: role },
      email_confirm: true,
    });
    console.log(`  ✔ Đã cập nhật tài khoản: ${email}`);
  } else {
    // Thử tạo với password
    let res = await adminClient.auth.admin.createUser({
      email,
      password: password,
      email_confirm: true,
      user_metadata: { full_name: fullName, role: role },
    });

    if (res.error) {
      // Nếu chính sách mật khẩu Supabase yêu cầu chữ hoa/đặc biệt
      res = await adminClient.auth.admin.createUser({
        email,
        password: DEFAULT_PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: fullName, role: role },
      });
      if (res.error) throw new Error(`Lỗi tạo user ${email}: ${res.error.message}`);
    }
    userId = res.data.user.id;
    console.log(`  ✔ Đã tạo mới tài khoản: ${email}`);
  }

  // 2. Đảm bảo bản ghi trong public.profiles
  await adminClient.from('profiles').upsert({
    id: userId,
    email: email,
    full_name: fullName,
    role: role,
    phone: '09' + Math.floor(10000000 + Math.random() * 90000000),
    updated_at: new Date().toISOString(),
  });

  return userId;
}

async function setupDriver(userId, plate, model, seats, lat, lng) {
  await adminClient.from('drivers').upsert({
    id: userId,
    status: 'approved',
    is_online: true,
    vehicle_type: seats === 7 ? 'car_7' : 'car_4',
    vehicle_seats: seats,
    vehicle_plate: plate,
    vehicle_make: 'Toyota',
    vehicle_model: model,
    active_services: ['car', 'hire_driver'],
    lat: lat,
    lng: lng,
    location_updated_at: new Date().toISOString(),
  });
}

async function main() {
  console.log('================================================================');
  console.log('🚀 BẮT ĐẦU KHỞI TẠO BỘ TÀI KHOẢN TEST THẬT DRIVEPLUS');
  console.log('================================================================\n');

  try {
    // -------------------------------------------------------------------------
    // 1. TÀI KHOẢN CHÍNH CHO BẠN (CẦM ĐIỆN THOẠI TEST THẬT)
    // -------------------------------------------------------------------------
    console.log('📱 [1/4] Tạo tài khoản Tài xế chính (dùng đăng nhập App điện thoại):');
    const myDriverId = await findOrCreateUser(
      'taixe@driveplus.vn',
      SIMPLE_PASSWORD,
      'Nguyễn Văn Tài Xế (Điện Thoại Thật)',
      'driver'
    );
    await setupDriver(myDriverId, '29A-888.88', 'Vios', 4, CENTER_LAT, CENTER_LNG);
    console.log('     👉 Email: taixe@driveplus.vn | Pass: 12345678 (hoặc Password123!)');

    // -------------------------------------------------------------------------
    // 2. TÀI KHOẢN KHÁCH HÀNG CHÍNH (ĐƯA GIẢNG VIÊN TEST THỬ HOẶC TEST TAY)
    // -------------------------------------------------------------------------
    console.log('\n👤 [2/4] Tạo tài khoản Khách hàng chính:');
    await findOrCreateUser(
      'khach@driveplus.vn',
      SIMPLE_PASSWORD,
      'Khách Hàng Demo (Chính)',
      'user'
    );
    console.log('     👉 Email: khach@driveplus.vn | Pass: 12345678 (hoặc Password123!)');

    // -------------------------------------------------------------------------
    // 3. 10 TÀI XẾ BOT TRỰC TUYẾN QUANH HÀ NỘI (ĐÓNG VAI ỨNG VIÊN TOP 2, TOP 3)
    // -------------------------------------------------------------------------
    console.log('\n🚗 [3/4] Tạo 10 Tài xế Bot trực tuyến quanh Hà Nội:');
    const driverLocations = [
      { name: 'Hoàn Kiếm', dLat: 0.005, dLng: 0.005 },
      { name: 'Cầu Giấy', dLat: 0.025, dLng: -0.045 },
      { name: 'Đống Đa', dLat: -0.015, dLng: -0.025 },
      { name: 'Hai Bà Trưng', dLat: -0.020, dLng: 0.010 },
      { name: 'Ba Đình', dLat: 0.020, dLng: -0.015 },
      { name: 'Tây Hồ', dLat: 0.045, dLng: -0.010 },
      { name: 'Thanh Xuân', dLat: -0.035, dLng: -0.040 },
      { name: 'Mỹ Đình', dLat: 0.015, dLng: -0.070 },
      { name: 'Hoàng Mai', dLat: -0.050, dLng: 0.020 },
      { name: 'Long Biên', dLat: 0.030, dLng: 0.050 },
    ];

    for (let i = 1; i <= 10; i++) {
      const idxStr = String(i).padStart(2, '0');
      const email = `taixe${idxStr}@driveplus.vn`;
      const loc = driverLocations[i - 1];
      const dId = await findOrCreateUser(
        email,
        SIMPLE_PASSWORD,
        `Tài Xế Bot #${idxStr} (${loc.name})`,
        'driver'
      );
      await setupDriver(
        dId,
        `29B-${20000 + i}`,
        i % 2 === 0 ? 'Innova' : 'Vios',
        i % 2 === 0 ? 7 : 4,
        CENTER_LAT + loc.dLat,
        CENTER_LNG + loc.dLng
      );
      console.log(`     - ${email} (${loc.name})`);
    }

    // -------------------------------------------------------------------------
    // 4. 10 KHÁCH HÀNG BOT ĐẶT XE (TỰ ĐỘNG SINH CUỐC XE GHÉP)
    // -------------------------------------------------------------------------
    console.log('\n👥 [4/4] Tạo 10 Khách hàng Bot:');
    for (let i = 1; i <= 10; i++) {
      const idxStr = String(i).padStart(2, '0');
      const email = `khach${idxStr}@driveplus.vn`;
      await findOrCreateUser(
        email,
        SIMPLE_PASSWORD,
        `Khách Hàng Bot #${idxStr}`,
        'user'
      );
      console.log(`     - ${email}`);
    }

    console.log('\n================================================================');
    console.log('🎉 ĐÃ KHỞI TẠO XONG TOÀN BỘ DANH SÁCH TÀI KHOẢN THẬT TRÊN SUPABASE!');
    console.log('🔑 MẬT KHẨU CHUNG CHO TẤT CẢ TÀI KHOẢN: 12345678 (hoặc Password123!)');
    console.log('================================================================\n');

  } catch (err) {
    console.error('❌ Lỗi khởi tạo:', err);
  }
}

main();
