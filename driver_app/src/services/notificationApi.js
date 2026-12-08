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

export const sortNotifications = (list = []) => {
  const seen = new Set();
  const deduped = [];
  for (const item of list) {
    if (!item) continue;
    if (item.id) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
    }
    deduped.push(item);
  }
  return deduped.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
};

export const getMyNotifications = async (limit = 30) => {
  if (!supabase) return { data: [], error: null, missingTable: false };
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
  const sorted = sortNotifications(data ?? []);
  for (const row of sorted) {
    if (row?.id) seenNotificationIds.add(row.id);
  }
  return { data: sorted, error: null, missingTable: false };
};

export const markNotificationRead = async (id) => {
  if (!supabase || !id) return { error: null };
  const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', id);
  return { error: isMissingTable(error) ? null : error };
};

export const markAllNotificationsRead = async () => {
  if (!supabase) return { error: null };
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
  if (!supabase || !userId || typeof onInsert !== 'function') return () => {};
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
        .channel(`driver_notifications_${userId}`)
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
