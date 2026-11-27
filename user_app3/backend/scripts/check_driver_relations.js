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
const client = createClient(supabaseUrl, serviceKey);

async function checkRelations() {
  // Lấy tất cả drivers
  const { data: drivers } = await client
    .from('drivers')
    .select('id, vehicle_plate, vehicle_model, is_online');

  // Lấy profiles
  const { data: profiles } = await client
    .from('profiles')
    .select('id, email, full_name, role');

  const profileMap = new Map(profiles.map(p => [p.id, p]));

  const realDrivers = [];
  const mockUiDrivers = []; // 100 drivers: driver_ui_*
  const botDrivers = [];    // 10 drivers: taixe01..10

  for (const d of drivers) {
    const p = profileMap.get(d.id);
    const email = p?.email || '';

    if (email.startsWith('driver_ui_') || d.vehicle_plate?.startsWith('30E-')) {
      mockUiDrivers.push({ driver: d, profile: p });
    } else if (email.match(/^taixe0[1-9]@driveplus\.vn$/) || email === 'taixe10@driveplus.vn' || d.vehicle_plate?.startsWith('29B-200')) {
      botDrivers.push({ driver: d, profile: p });
    } else {
      realDrivers.push({ driver: d, profile: p });
    }
  }

  console.log(`- Tài xế thật / chính: ${realDrivers.length}`);
  realDrivers.forEach(r => console.log(`   + ${r.profile?.email || 'N/A'} (${r.driver.vehicle_plate || 'Không biển số'}) - Online: ${r.driver.is_online}`));

  console.log(`- Tài xế ảo Mock UI (30E-*): ${mockUiDrivers.length}`);
  console.log(`- Tài xế Bot điều phối (29B-200*): ${botDrivers.length}`);

  // Kiểm tra liên kết trong booking_offers và bookings
  const mockIds = [...mockUiDrivers, ...botDrivers].map(m => m.driver.id);
  const { count: offerCount } = await client
    .from('booking_offers')
    .select('id', { count: 'exact', head: true })
    .in('driver_id', mockIds);

  const { count: bookingCount } = await client
    .from('bookings')
    .select('id', { count: 'exact', head: true })
    .in('driver_id', mockIds);

  console.log(`\nLiên kết liên quan đến 110 tài xế ảo:`);
  console.log(`- booking_offers liên quan: ${offerCount}`);
  console.log(`- bookings liên quan: ${bookingCount}`);
}

checkRelations();
