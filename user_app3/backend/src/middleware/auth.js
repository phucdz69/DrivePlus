import { makeUserClient } from '../supabase.js';

// Đọc "Authorization: Bearer <access_token>" mà app gửi, nhờ Supabase xác thực,
// rồi gắn req.user, req.db (client theo quyền người đó), req.role.
export function requireAuth(cfg, admin) {
  return async (req, res, next) => {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    if (!token) return res.status(401).json({ error: 'Thiếu token' });

    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user) return res.status(401).json({ error: 'Token không hợp lệ' });

    const { data: profile } = await admin.from('profiles').select('role').eq('id', data.user.id).single();
    req.user = data.user;
    req.role = profile?.role ?? 'user';
    req.db = makeUserClient(cfg, token);
    next();
  };
}

export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.role) ? next() : res.status(403).json({ error: 'Không đủ quyền' });
