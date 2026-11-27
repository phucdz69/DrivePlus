const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_ANON_KEY;
for (let i = 1; i <= 3; i++) {
  const t = Date.now();
  try {
    const r = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
    console.log(`Lần ${i}: HTTP ${r.status} trong ${Date.now() - t} ms`);
  } catch (e) {
    console.log(`Lần ${i}: LỖI ${e.cause?.code || e.message} sau ${Date.now() - t} ms`);
  }
}