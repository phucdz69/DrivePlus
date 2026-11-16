import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

// Hiện ở màn đặt xe khi khách đặt riêng cho một tài xế yêu thích; bấm ✕ để quay lại điều phối thường.
const PreferredDriverBanner = ({ driver, onClear }) => {
  if (!driver) return null;
  return (
    <View style={styles.banner} accessibilityRole="summary">
      <View style={styles.iconBox}>
        <Ionicons name="heart" size={16} color="#DC2626" />
      </View>
      <View style={styles.copy}>
        <Text style={styles.title} numberOfLines={1}>
          Đặt riêng cho {driver.full_name ?? 'tài xế yêu thích'}
        </Text>
        <Text style={styles.hint} numberOfLines={2}>
          Mã {driver.driver_code}. Yêu cầu chỉ gửi cho tài xế này, họ có 3 phút để trả lời.
        </Text>
      </View>
      {onClear ? (
        <TouchableOpacity onPress={onClear} style={styles.clear} accessibilityRole="button" accessibilityLabel="Bỏ đặt riêng">
          <Ionicons name="close" size={18} color="#64748B" />
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  copy: { flex: 1 },
  title: { fontSize: 14, fontWeight: '700', color: '#7F1D1D' },
  hint: { fontSize: 12, color: '#991B1B', marginTop: 2, lineHeight: 16 },
  clear: { padding: 6 },
});

export default PreferredDriverBanner;
