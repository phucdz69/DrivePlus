import { supabase } from './supabaseClient';

const SIGNATURE_TTL_MS = 8000;
const seenNotificationIds = new Set();
const recentSignatures = new Map();
const listeners = new Set();
let activeUserId = null;
let activeChannel = null;

const isMissingTable = (error) => {
  const msg = error?.message?.toLowerCase() ?? '';
  return error?.code === '42P01' || msg.includes('schema cache') || msg.includes('could not find');
};

export const sortAndMergeUserNotifications = (notifications = [], pendingQuotes = []) => {
  const quotedMap = new Map(
    (pendingQuotes ?? []).filter((q) => q?.id).map((q) => [q.id, q]),
  );

  const seenIds = new Set();
  const realItems = [];
  const coveredQuoteIds = new Set();

  for (const item of notifications ?? []) {
    if (!item || item.isSynthetic) continue;
    if (item.id) {
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
    }
    const matchesPendingQuote =
      item.type === 'maintenance_quote' && item.ref_id && quotedMap.has(item.ref_id);
    if (matchesPendingQuote) {
      coveredQuoteIds.add(item.ref_id);
    }
    realItems.push({
      ...item,
      needsAction: Boolean(matchesPendingQuote || (item.needsAction && !item.ref_id)),
    });
  }

  const syntheticItems = [];
  for (const q of quotedMap.values()) {
    if (coveredQuoteIds.has(q.id)) continue;
    const total = Math.round(Number(q.repair_quote || 0) + Number(q.transport_fee || 0));
    const serviceLabel = q.service_type === 'inspection' ? 'Đăng kiểm hộ' : 'Bảo dưỡng xe';
    syntheticItems.push({
      id: `pending_quote_${q.id}`,
      title: 'Có báo giá mới',
      body: `Tài xế đã gửi báo giá ${total.toLocaleString('vi-VN')}đ cho đơn ${serviceLabel}. Nhấn để mở Hoạt động và duyệt.`,
      type: 'maintenance_quote',
      ref_id: q.id,
      is_read: false,
      created_at: q.created_at,
      needsAction: true,
      isSynthetic: true,
    });
  }

  const isTopPriority = (item) =>
    Boolean(item.needsAction) || (item.type === 'maintenance_quote' && !item.is_read);

  return [...realItems, ...syntheticItems].sort((a, b) => {
    const aPri = isTopPriority(a) ? 1 : 0;
    const bPri = isTopPriority(b) ? 1 : 0;
    if (aPri !== bPri) return bPri - aPri;
    return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
  });
};

export const getPendingQuotedMaintenance = async () => {
  const { data: userData } = await supabase.auth.getUser();
  const uid = userData?.user?.id;
  if (!uid) return { data: [], error: null };

  const { data, error } = await supabase
    .from('maintenance_appointments')
    .select('id, service_type, repair_quote, transport_fee, negotiated_note, created_at')
    .eq('user_id', uid)
    .eq('status', 'quoted')
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingTable(error)) return { data: [], error: null };
    return { data: [], error };
  }
  return { data: data ?? [], error: null };
};

export const getMyNotifications = async (limit = 30) => {
  const { data: userData } = await supabase.auth.getUser();
  const uid = userData?.user?.id;
  if (!uid) return { data: [], error: null, missingTable: false };

  const { data, error } = await supabase
    .from('notifications')
    .select('id, title, body, type, ref_id, is_read, created_at')
    .eq('user_id', uid)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    if (isMissingTable(error)) return { data: [], error: null, missingTable: true };
    return { data: [], error, missingTable: false };
  }
  const rows = data ?? [];
  for (const row of rows) {
    if (row?.id) seenNotificationIds.add(row.id);
  }
  return { data: rows, error: null, missingTable: false };
};

export const markNotificationRead = async (id) => {
  if (!id || String(id).startsWith('pending_quote_')) return { error: null };
  const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', id);
  return { error: isMissingTable(error) ? null : error };
};

export const markAllNotificationsRead = async () => {
  const { data: userData } = await supabase.auth.getUser();
  const uid = userData?.user?.id;
  if (!uid) return { error: null };
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', uid)
    .eq('is_read', false);
  return { error: isMissingTable(error) ? null : error };
};

export const subscribeToNotifications = (userId, onInsert) => {
  if (!userId || typeof onInsert !== 'function') return () => {};
  try {
    if (activeUserId && activeUserId !== userId && activeChannel) {
      supabase.removeChannel(activeChannel);
      activeChannel = null;
      activeUserId = null;
      listeners.clear();
    }

    listeners.add(onInsert);

    if (!activeChannel) {
      activeUserId = userId;
      activeChannel = supabase
        .channel(`user_notifications_${userId}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
          (payload) => {
            const row = payload?.new;
            if (!row?.id || seenNotificationIds.has(row.id)) return;

            const now = Date.now();
            for (const [k, ts] of recentSignatures.entries()) {
              if (now - ts > SIGNATURE_TTL_MS) recentSignatures.delete(k);
            }
            const sig = `${row.type || ''}:${row.ref_id || ''}:${row.title || ''}:${row.body || ''}`;
            const prevAt = recentSignatures.get(sig);
            if (prevAt != null && now - prevAt < SIGNATURE_TTL_MS) return;

            seenNotificationIds.add(row.id);
            recentSignatures.set(sig, now);

            listeners.forEach((cb) => {
              try {
                cb(row);
              } catch (err) {
                console.warn('notification listener failed:', err);
              }
            });
          },
        )
        .subscribe();
    }

    return () => {
      listeners.delete(onInsert);
      if (listeners.size === 0 && activeUserId === userId && activeChannel) {
        const ch = activeChannel;
        activeChannel = null;
        activeUserId = null;
        supabase.removeChannel(ch);
      }
    };
  } catch (err) {
    console.warn('subscribeToNotifications failed:', err);
    return () => {};
  }
};
