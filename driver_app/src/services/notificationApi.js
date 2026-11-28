import { supabase } from './supabaseClient';

const isMissingTable = (error) => {
  const msg = error?.message?.toLowerCase() ?? '';
  return error?.code === '42P01' || msg.includes('schema cache') || msg.includes('could not find');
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
  return { data: data ?? [], error: null, missingTable: false };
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
  if (!supabase || !userId) return () => {};
  try {
    const channel = supabase
      .channel(`driver_notifications_${userId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        (payload) => onInsert?.(payload.new),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  } catch (err) {
    console.warn('subscribeToNotifications failed:', err);
    return () => {};
  }
};
