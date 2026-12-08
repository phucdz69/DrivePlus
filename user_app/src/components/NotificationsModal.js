import React, { useEffect, useRef } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const formatTime = (iso) => {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
};

export default function NotificationsModal({
  visible,
  onClose,
  notifications = [],
  missingTable = false,
  onMarkRead,
  onMarkAllRead,
  onPressItem,
}) {
  const scrollRef = useRef(null);

  useEffect(() => {
    if (visible) {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [visible]);

  const handlePress = (item) => {
    if (onPressItem) {
      onPressItem(item);
      return;
    }
    onMarkRead?.(item.id);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>Thông báo</Text>
            <View style={styles.headerActions}>
              {notifications.some((n) => !n.is_read) ? (
                <TouchableOpacity onPress={onMarkAllRead} style={styles.readAllBtn}>
                  <Text style={styles.readAllText}>Đọc tất cả</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityRole="button">
                <Ionicons name="close" size={22} color="#475569" />
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView ref={scrollRef} style={styles.list} showsVerticalScrollIndicator={false}>
            {missingTable ? (
              <Text style={styles.empty}>
                Chưa có bảng thông báo trên máy chủ (hãy chạy file 035_driver_profile_notifications_and_sync.sql).
              </Text>
            ) : notifications.length === 0 ? (
              <Text style={styles.empty}>Bạn chưa có thông báo nào.</Text>
            ) : (
              notifications.map((item) => {
                const isPinnedQuote = Boolean(
                  item.needsAction || (item.type === 'maintenance_quote' && !item.is_read),
                );
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[
                      styles.row,
                      !item.is_read && styles.rowUnread,
                      isPinnedQuote && styles.rowPinnedQuote,
                    ]}
                    onPress={() => handlePress(item)}
                    activeOpacity={0.75}
                  >
                    <View style={styles.rowTop}>
                      <Text style={styles.itemTitle}>{item.title}</Text>
                      {isPinnedQuote ? (
                        <View style={styles.priorityPill}>
                          <Text style={styles.priorityPillText}>Cần duyệt báo giá</Text>
                        </View>
                      ) : null}
                      {!item.is_read ? <View style={styles.unreadDot} /> : null}
                    </View>
                    <Text style={styles.itemBody}>{item.body}</Text>
                    <View style={styles.rowFooter}>
                      <Text style={styles.itemTime}>{formatTime(item.created_at)}</Text>
                      {isPinnedQuote ? (
                        <Text style={styles.actionHint}>Nhấn để mở Hoạt động & duyệt báo giá →</Text>
                      ) : null}
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 18, maxHeight: '80%' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  title: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  readAllBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: '#EFF6FF' },
  readAllText: { fontSize: 12, fontWeight: '700', color: '#2563EB' },
  closeBtn: { padding: 4 },
  list: { maxHeight: 420 },
  row: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#F1F5F9', marginBottom: 8 },
  rowUnread: { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' },
  rowPinnedQuote: { backgroundColor: '#F5F3FF', borderColor: '#DDD6FE', borderWidth: 1.5 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  itemTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: '#0F172A' },
  priorityPill: { backgroundColor: '#EDE9FE', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  priorityPillText: { fontSize: 11, fontWeight: '700', color: '#7C3AED' },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#2563EB' },
  itemBody: { fontSize: 13, color: '#334155', marginTop: 4, lineHeight: 18 },
  rowFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 6, flexWrap: 'wrap' },
  itemTime: { fontSize: 11, color: '#94A3B8' },
  actionHint: { fontSize: 11, fontWeight: '700', color: '#7C3AED' },
  empty: { fontSize: 13, color: '#64748B', textAlign: 'center', paddingVertical: 28, lineHeight: 20 },
});
