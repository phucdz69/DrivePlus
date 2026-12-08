const required = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'GOONG_API_KEY'];

export function loadConfig(env = process.env) {
  const missing = required.filter((k) => !env[k]);
  if (missing.length) throw new Error(`Thiếu biến môi trường: ${missing.join(', ')}`);
  return {
    port: Number(env.PORT) || 4000,
    supabaseUrl: env.SUPABASE_URL,
    anonKey: env.SUPABASE_ANON_KEY,
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
    goongKey: env.GOONG_API_KEY,
    dispatchWorker: env.DISPATCH_WORKER !== 'off',
  };
}
