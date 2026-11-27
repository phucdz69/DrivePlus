import fs from 'node:fs';
import { loadConfig } from './config.js';
import { makeAdminClient } from './supabase.js';
import { makeGoong } from './services/goong.js';
import { startDispatchWorker } from './services/dispatch.js';
import { createApp } from './app.js';

// Nạp .env cục bộ nếu tồn tại (trên Render/production biến môi trường được cấp qua Dashboard)
if (fs.existsSync('.env')) {
  for (const line of fs.readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (key && !(key in process.env)) process.env[key] = val;
  }
}

const cfg = loadConfig();
const admin = makeAdminClient(cfg);
const app = createApp({ cfg, admin, goong: makeGoong(cfg.goongKey) });

app.listen(cfg.port, (err) => {
  if (err) {
    console.error('Không mở được cổng', cfg.port, '-', err.message);
    process.exit(1);
  }
  console.log(`DrivePlus backend chạy ở cổng ${cfg.port}`);
});
if (cfg.dispatchWorker) startDispatchWorker(admin);
