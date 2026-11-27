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

async function inspect() {
  const { data: drivers, error } = await client
    .from('drivers')
    .select('id, vehicle_plate, vehicle_model, is_online, lat, lng');

  if (error) {
    console.error('Error fetching drivers:', error);
    return;
  }

  console.log(`Tổng số tài xế trong bảng drivers: ${drivers.length}`);
  const onlineDrivers = drivers.filter(d => d.is_online);
  console.log(`Số tài xế đang online (is_online: true): ${onlineDrivers.length}`);

  // Thống kê theo biển số
  const platePrefixes = {};
  for (const d of drivers) {
    const prefix = d.vehicle_plate ? d.vehicle_plate.substring(0, 3) : 'NONE';
    platePrefixes[prefix] = (platePrefixes[prefix] || 0) + 1;
  }
  console.log('Phân bố tiền tố biển số:', platePrefixes);

  // Lấy danh sách email tương ứng từ profiles
  const ids = drivers.map(d => d.id);
  const { data: profiles } = await client
    .from('profiles')
    .select('id, email, full_name')
    .in('id', ids.slice(0, 30));

  console.log('\nMẫu 10 tài xế đầu tiên:');
  for (const d of drivers.slice(0, 10)) {
    const prof = profiles?.find(p => p.id === d.id);
    console.log(`- ID: ${d.id} | Email: ${prof?.email || 'N/A'} | Plate: ${d.vehicle_plate} | Online: ${d.is_online}`);
  }
}

inspect();
