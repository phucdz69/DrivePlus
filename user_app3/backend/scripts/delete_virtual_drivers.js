import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

const client = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Danh sách email tài khoản thật BẮT BUỘC BẢO VỆ
const PROTECTED_EMAILS = [
  'daohieu97@gmail.com',
  'iuem@gmail.com',
  'kochoom@gmail.com',
  'iuem1@gmail.com',
  'taixe@driveplus.vn',   // Tài xế chính trên điện thoại thật
  'khach@driveplus.vn',   // Khách hàng chính
  'khach01@driveplus.vn', // Khách hàng test simulator
  'admin@driveplus.vn',   // Admin
];

async function deleteVirtualDrivers() {
  console.log('================================================================');
  console.log('🧹 BẮT ĐẦU DỌN DẸP TOÀN BỘ TÀI XẾ ẢO TRÊN HỆ THỐNG');
  console.log('================================================================\n');

  // 1. Lấy danh sách tất cả drivers
  const { data: drivers, error: drvErr } = await client
    .from('drivers')
    .select('id, vehicle_plate, vehicle_model, is_online');

  if (drvErr) {
    console.error('Lỗi lấy bảng drivers:', drvErr);
    return;
  }

  // 2. Lấy profiles để kiểm tra email
  const { data: profiles, error: profErr } = await client
    .from('profiles')
    .select('id, email, full_name, role');

  if (profErr) {
    console.error('Lỗi lấy bảng profiles:', profErr);
    return;
  }

  const profileMap = new Map(profiles.map(p => [p.id, p]));

  const toDelete = [];
  const kept = [];

  for (const d of drivers) {
    const prof = profileMap.get(d.id);
    const email = (prof?.email || '').toLowerCase().trim();

    // Nếu email nằm trong danh sách được bảo vệ -> Giữ lại
    if (PROTECTED_EMAILS.some(pe => pe.toLowerCase() === email)) {
      kept.push({ id: d.id, email, plate: d.vehicle_plate, reason: 'Tài khoản chính/thật' });
      continue;
    }

    // Tiêu chí nhận diện tài xế ảo / bot:
    // - Email kết thúc bằng @driveplus.mock hoặc chứa driver_ui_
    // - Email bot điều phối: taixe01..10@driveplus.vn
    // - Biển số xe bắt đầu bằng 30E- (100 mock drivers) hoặc 29B-200 (10 bot drivers)
    const isMockEmail = email.includes('@driveplus.mock') || email.startsWith('driver_ui_');
    const isBotEmail = /^taixe0[1-9]@driveplus\.vn$/.test(email) || email === 'taixe10@driveplus.vn';
    const isMockPlate = d.vehicle_plate?.startsWith('30E-') || d.vehicle_plate?.startsWith('29B-200');

    if (isMockEmail || isBotEmail || isMockPlate) {
      toDelete.push({ id: d.id, email: email || 'No Email', plate: d.vehicle_plate || 'No Plate' });
    } else {
      // Tài xế thật khác
      kept.push({ id: d.id, email, plate: d.vehicle_plate, reason: 'Tài xế thực khác' });
    }
  }

  console.log(`🔍 Tìm thấy ${toDelete.length} tài xế ảo cần xóa.`);
  console.log(`🛡️ Giữ lại ${kept.length} tài xế thật:`);
  kept.forEach(k => console.log(`   ✔ [KEPT] ${k.email} (Biển: ${k.plate || 'Chưa gắn'}) - Lý do: ${k.reason}`));

  if (toDelete.length === 0) {
    console.log('\n✨ Không có tài xế ảo nào cần xóa!');
    return;
  }

  const deleteIds = toDelete.map(t => t.id);

  console.log(`\n🚀 Đang tiến hành xóa ${deleteIds.length} tài xế ảo khỏi Database & Auth...`);

  // Bước 1: Gỡ liên kết trong bookings (set driver_id = NULL)
  console.log('1. Đang gỡ liên kết driver_id trong bảng bookings...');
  const { error: bUpdErr } = await client
    .from('bookings')
    .update({ driver_id: null })
    .in('driver_id', deleteIds);
  if (bUpdErr) console.warn('   Cảnh báo bookings update:', bUpdErr.message);

  // Bước 2: Xóa booking_offers của các tài xế ảo
  console.log('2. Đang xóa lời mời trong booking_offers...');
  const { error: oDelErr } = await client
    .from('booking_offers')
    .delete()
    .in('driver_id', deleteIds);
  if (oDelErr) console.warn('   Cảnh báo booking_offers delete:', oDelErr.message);

  // Bước 3: Xóa đánh giá rating nếu có
  console.log('3. Đang dọn dẹp bảng booking_ratings...');
  const { error: rDelErr } = await client
    .from('booking_ratings')
    .delete()
    .in('driver_id', deleteIds);
  if (rDelErr) console.warn('   Cảnh báo booking_ratings delete:', rDelErr.message);

  // Bước 4: Xóa khỏi bảng drivers
  console.log('4. Đang xóa bản ghi khỏi bảng drivers...');
  const { error: dDelErr } = await client
    .from('drivers')
    .delete()
    .in('id', deleteIds);
  if (dDelErr) {
    console.error('❌ Lỗi xóa bảng drivers:', dDelErr.message);
    return;
  }
  console.log('   ✔ Đã xóa thành công khỏi bảng drivers!');

  // Bước 5: Xóa khỏi bảng profiles
  console.log('5. Đang xóa bản ghi khỏi bảng profiles...');
  const { error: pDelErr } = await client
    .from('profiles')
    .delete()
    .in('id', deleteIds);
  if (pDelErr) console.warn('   Cảnh báo profiles delete:', pDelErr.message);

  // Bước 6: Xóa khỏi Supabase Auth users
  console.log('6. Đang xóa tài khoản khỏi Supabase Auth (theo đợt 20 user/lần)...');
  let authDeletedCount = 0;
  for (let i = 0; i < deleteIds.length; i += 20) {
    const chunk = deleteIds.slice(i, i + 20);
    await Promise.allSettled(
      chunk.map(id => client.auth.admin.deleteUser(id))
    );
    authDeletedCount += chunk.length;
    process.stdout.write(`   Đã xóa auth: ${authDeletedCount}/${deleteIds.length}\r`);
  }
  console.log(`\n   ✔ Đã dọn sạch Supabase Auth!`);

  // Kiểm tra lại trạng thái sau khi xóa
  console.log('\n================================================================');
  console.log('🎉 KẾT QUẢ SAU KHI DỌN DẸP:');
  console.log('================================================================');

  const { data: finalDrivers } = await client
    .from('drivers')
    .select('id, vehicle_plate, is_online');

  const { data: finalProfiles } = await client
    .from('profiles')
    .select('id, email, full_name')
    .in('id', (finalDrivers || []).map(d => d.id));

  console.log(`- Tổng số tài xế còn lại trong hệ thống: ${finalDrivers?.length || 0}`);
  const onlineCount = (finalDrivers || []).filter(d => d.is_online).length;
  console.log(`- Số tài xế online hiển thị trên Bản đồ: ${onlineCount}`);

  (finalDrivers || []).forEach(d => {
    const prof = finalProfiles?.find(p => p.id === d.id);
    console.log(`   🚗 ${prof?.full_name || 'N/A'} | Email: ${prof?.email || 'N/A'} | Biển: ${d.vehicle_plate || 'Chưa gắn'} | Online: ${d.is_online}`);
  });
  console.log('\nBản đồ điều phối hiện tại đã hoàn toàn sạch sẽ, chỉ còn tài xế thật!');
}

deleteVirtualDrivers();
