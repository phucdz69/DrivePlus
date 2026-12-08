import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons, FontAwesome } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import NavigationName from '../constants/NavigationName';
import {
  addFavoriteDriverByCode,
  listFavoriteDrivers,
  removeFavoriteDriver,
} from '../services/favoriteDriverService';

const FavoriteDriverForm = () => {
  const navigation = useNavigation();
  const [driverCode, setDriverCode] = useState('');
  const [favorites, setFavorites] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const loadFavorites = useCallback(async () => {
    setLoading(true);
    const { data } = await listFavoriteDrivers();
    setFavorites(data || []);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadFavorites();
    }, [loadFavorites])
  );

  const handleAddCode = async () => {
    const clean = driverCode.trim().toUpperCase();
    if (!clean) {
      setFeedback({ type: 'error', text: 'Vui lòng nhập mã tài xế (VD: DP...).' });
      return;
    }

    setSubmitting(true);
    setFeedback({ type: '', text: '' });
    const { error } = await addFavoriteDriverByCode(clean);
    setSubmitting(false);

    if (error) {
      setFeedback({ type: 'error', text: error.message });
      return;
    }

    setDriverCode('');
    setFeedback({ type: 'success', text: `Đã lưu tài xế mã ${clean} vào danh sách yêu thích.` });
    loadFavorites();
  };

  const handleRemove = async (driverId) => {
    await removeFavoriteDriver(driverId);
    loadFavorites();
  };

  const handleBookFavorite = (driverId) => {
    navigation.navigate(NavigationName.HireDriver, { preselectedDriverId: driverId });
  };

  return (
    <View style={styles.cardContainer}>
      <View style={styles.headerRow}>
        <View style={styles.iconBox}>
          <Ionicons name="heart" size={16} color="#EF4444" />
        </View>
        <Text style={styles.title}>Tài xế yêu thích</Text>
      </View>

      <Text style={styles.description}>
        Nhập mã tài xế quen (VD: DP...) để lưu và đặt thuê riêng nhanh chóng.
      </Text>

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          placeholder="Nhập mã (VD: DP7K3M)"
          placeholderTextColor="#9CA3AF"
          autoCapitalize="characters"
          value={driverCode}
          onChangeText={(t) => {
            setDriverCode(t.toUpperCase());
            if (feedback.text) setFeedback({ type: '', text: '' });
          }}
        />
        <TouchableOpacity
          style={[styles.button, submitting && { opacity: 0.65 }]}
          onPress={handleAddCode}
          disabled={submitting}
          activeOpacity={0.8}
        >
          <Text style={styles.buttonText}>{submitting ? 'Đang lưu...' : 'Thêm mã'}</Text>
        </TouchableOpacity>
      </View>

      {feedback.text ? (
        <Text
          style={[
            styles.feedbackText,
            { color: feedback.type === 'error' ? '#DC2626' : '#16A34A' },
          ]}
        >
          {feedback.text}
        </Text>
      ) : null}

      {loading && favorites.length === 0 ? (
        <ActivityIndicator size="small" color="#2563EB" style={{ marginTop: 12 }} />
      ) : favorites.length > 0 ? (
        <View style={styles.list}>
          {favorites.map((drv) => (
            <View key={drv.driver_id} style={styles.driverRow}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.driverName} numberOfLines={1}>
                    {drv.full_name || 'Tài xế đối tác'}
                  </Text>
                  <Text style={styles.codeBadge}>{drv.driver_code}</Text>
                </View>
                <View style={styles.metaRow}>
                  <FontAwesome name="star" size={11} color="#F59E0B" />
                  <Text style={styles.metaText}>
                    {drv.avg_rating != null ? Number(drv.avg_rating).toFixed(1) : '4.8'}
                  </Text>
                  <Text style={styles.metaText}>• {drv.completed_trips ?? 0} chuyến</Text>
                  <Text style={[styles.metaText, { color: drv.is_online ? '#16A34A' : '#94A3B8', fontWeight: '600' }]}>
                    • {drv.is_online ? 'Trực tuyến' : 'Ngoại tuyến'}
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.bookNowBtn}
                onPress={() => handleBookFavorite(drv.driver_id)}
              >
                <Text style={styles.bookNowText}>Thuê ngay</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.removeBtn}
                onPress={() => handleRemove(drv.driver_id)}
                accessibilityLabel="Xóa khỏi yêu thích"
              >
                <Ionicons name="close" size={16} color="#64748B" />
              </TouchableOpacity>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  cardContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  iconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#1F2937',
  },
  description: {
    fontSize: 13,
    color: '#6B7280',
    marginBottom: 12,
    lineHeight: 18,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    height: 42,
    backgroundColor: '#F3F4F6',
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#1F2937',
    marginRight: 8,
  },
  button: {
    backgroundColor: '#2563EB',
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  feedbackText: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 8,
  },
  list: {
    marginTop: 12,
    gap: 8,
  },
  driverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  driverName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  codeBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1D4ED8',
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  metaText: {
    fontSize: 11,
    color: '#64748B',
  },
  bookNowBtn: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  bookNowText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  removeBtn: {
    padding: 4,
  },
});

export default FavoriteDriverForm;
