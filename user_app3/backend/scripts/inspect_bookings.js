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

async function inspectBookings() {
  const { data: bookings } = await client
    .from('bookings')
    .select('id, user_id, driver_id, status, created_at')
    .order('created_at', { ascending: false })
    .limit(20);

  console.log(`20 bookings gần nhất:`);
  for (const b of bookings) {
    console.log(`- ID: ${b.id.substring(0, 8)}... | Status: ${b.status} | Driver: ${b.driver_id ? b.driver_id.substring(0, 8) + '...' : 'NULL'} | Created: ${b.created_at}`);
  }

  const { count: totalBookings } = await client
    .from('bookings')
    .select('id', { count: 'exact', head: true });
  console.log(`\nTổng số bookings trong database: ${totalBookings}`);
}

inspectBookings();
