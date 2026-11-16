import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';

export function adminRouter(admin) {
  const r = Router();
  r.use(requireRole('admin'));

  r.get('/drivers/pending', async (_req, res) => {
    const { data, error } = await admin.from('drivers').select('*').eq('status', 'pending');
    if (error) return res.status(500).json({ error: error.message });
    res.json(data);
  });

  r.post('/drivers/:id/approve', async (req, res) => {
    const { error } = await admin.from('drivers').update({ status: 'approved' }).eq('id', req.params.id);
    if (error) return res.status(500).json({ error: error.message });
    res.json({ ok: true });
  });

  // TODO: cấu hình giá (rush hour, thời tiết, ngày/đêm), thống kê.
  return r;
}
