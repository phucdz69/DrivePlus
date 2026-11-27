import { createClient } from '@supabase/supabase-js';

const opts = { auth: { persistSession: false, autoRefreshToken: false } };

// Quyền tối cao, bỏ qua RLS. Chỉ dùng cho việc hệ thống (điều phối, admin).
export const makeAdminClient = (cfg) => createClient(cfg.supabaseUrl, cfg.serviceKey, opts);

// Hành động THAY MẶT người dùng: dùng JWT của họ nên RLS vẫn áp dụng.
export const makeUserClient = (cfg, token) => {
  if (cfg?.makeUserClient) return cfg.makeUserClient(cfg, token);
  return createClient(cfg.supabaseUrl, cfg.anonKey, {
    ...opts,
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
};
