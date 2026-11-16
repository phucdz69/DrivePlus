import { loadConfig } from './config.js';
import { makeAdminClient } from './supabase.js';
import { makeGoong } from './services/goong.js';
import { startDispatchWorker } from './services/dispatch.js';
import { createApp } from './app.js';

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
