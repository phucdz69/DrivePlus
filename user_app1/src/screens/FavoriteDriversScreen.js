import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  SafeAreaView,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import NavigationName from '../constants/NavigationName';
import {
  addFavoriteDriver,
  getFavoriteErrorMessage,
  listFavoriteDrivers,
  lookupDriverByCode,
  removeFavoriteDriver,
} from '../services/favoriteDriverService';
import { styles } from './FavoriteDriversScreen.styles';

const VEHICLE_LABEL = { motorbike: 'Xe máy', car_4: 'Ô tô 4 chỗ', car_7: 'Ô tô 7 chỗ' };

// Dịch vụ có thể đặt riêng cho một tài xế yêu thích
const SERVICES = [
  { label: 'Đặt xe', hint: 'Di chuyển trong thành phố', icon: 'car-sport', screen: NavigationName.BookingCar },
  { label: 'Thuê tài xế', hint: 'Đi dài ngày hoặc lái xe của bạn', icon: 'person', screen: NavigationName.HireDriver },
  { label: 'Xe sân bay', hint: 'Đón, tiễn sân bay', icon: 'airplane', screen: NavigationName.AirportRide },
];

function DriverCard({ card, children }) {
  const hasRating = card.avg_rating != null;
  return (
    <View style={styles.driverCard}>
      <View style={styles.driverTop}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{(card.full_name ?? '?').trim().charAt(0).toUpperCase()}</Text>
        </View>
        <View style={styles.driverInfo}>
          <Text style={styles.driverName} numberOfLines={1}>
            {card.full_name ?? 'Tài xế DrivePlus'}
          </Text>
          <Text style={styles.driverCode}>Mã {card.driver_code}</Text>
        </View>
        <View style={[styles.statusDot, card.is_online ? styles.dotOnline : styles.dotOffline]} />
        <Text style={styles.statusText}>{card.is_online ? 'Đang trực tuyến' : 'Ngoại tuyến'}</Text>
      </View>

      <View style={styles.metaRow}>
        <Text style={styles.meta}>
          {[
            VEHICLE_LABEL[card.vehicle_type],
            card.vehicle_plate,
            [card.vehicle_make, card.vehicle_model].filter(Boolean).join(' '),
          ]
            .filter(Boolean)
            .join(' • ') || 'Chưa cập nhật phương tiện'}
        </Text>
      </View>
      <View style={styles.metaRow}>
        <Ionicons name="star" size={14} color="#F59E0B" />
        <Text style={styles.meta}>
          {hasRating ? `${card.avg_rating} (${card.rated_count} đánh giá)` : 'Chưa có đánh giá'} • {card.completed_trips} chuyến
        </Text>
      </View>

      {children}
    </View>
  );
}

// Tài xế quen: nhập mã tài xế, lưu vào danh sách yêu thích và đặt xe riêng cho đúng tài xế đó.
export default function FavoriteDriversScreen() {
  const navigation = useNavigation();
  const { params = {} } = useRoute();

  const [code, setCode] = useState(params.code ?? '');
  const [found, setFound] = useState(null);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState('');
  const [favorites, setFavorites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [chooseFor, setChooseFor] = useState(null); // thẻ tài xế đang chọn dịch vụ
  const [busy, setBusy] = useState(false);

  const loadFavorites = useCallback(async () => {
    const { data, error } = await listFavoriteDrivers();
    if (error) setMessage(getFavoriteErrorMessage(error));
    else setFavorites(data);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadFavorites();
    }, [loadFavorites])
  );

  const search = useCallback(async (value) => {
    const trimmed = value.trim();
    if (trimmed.length < 4) {
      setMessage('Nhập đủ mã tài xế (ví dụ DP7K3F9A).');
      return;
    }
    setSearching(true);
    setMessage('');
    setFound(null);
    const { data, error } = await lookupDriverByCode(trimmed);
    setSearching(false);
    if (error) setMessage(getFavoriteErrorMessage(error));
    else if (!data) setMessage('Không tìm thấy tài xế với mã này. Hãy kiểm tra lại mã.');
    else setFound(data);
  }, []);

  // Mã được truyền từ ô "Tài xế quen" ở trang chủ thì tìm luôn.
  useEffect(() => {
    if (params.code) search(params.code);
    // chỉ chạy một lần khi mở màn hình
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveFound = async () => {
    if (!found) return;
    setBusy(true);
    const { error } = await addFavoriteDriver(found.driver_code);
    setBusy(false);
    if (error) {
      Alert.alert('Chưa lưu được', getFavoriteErrorMessage(error));
      return;
    }
    setFound({ ...found, is_favorite: true });
    loadFavorites();
  };

  const remove = (card) => {
    Alert.alert('Xóa tài xế quen', `Xóa ${card.full_name ?? 'tài xế này'} khỏi danh sách yêu thích?`, [
      { text: 'Không', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          const { error } = await removeFavoriteDriver(card.driver_id);
          if (error) Alert.alert('Chưa xóa được', getFavoriteErrorMessage(error));
          loadFavorites();
        },
      },
    ]);
  };

  // Phải lưu vào yêu thích trước khi đặt riêng (server chỉ cho đặt riêng tài xế đã lưu)
  const startPrivateBooking = async (card) => {
    if (!card.is_favorite) {
      setBusy(true);
      const { error } = await addFavoriteDriver(card.driver_code);
      setBusy(false);
      if (error) {
        Alert.alert('Chưa đặt riêng được', getFavoriteErrorMessage(error));
        return;
      }
      loadFavorites();
    }
    setChooseFor({ ...card, is_favorite: true });
  };

  const goBook = (screen) => {
    const driver = chooseFor;
    setChooseFor(null);
    navigation.navigate(screen, { preferredDriver: driver });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color="#1E293B" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Tài xế quen</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.searchCard}>
          <Text style={styles.cardTitle}>Nhập mã tài xế</Text>
          <Text style={styles.cardHint}>
            Tài xế gửi mã của họ (hiện ở trang Cá nhân trong ứng dụng tài xế). Đặt xe riêng sẽ chỉ gửi yêu cầu cho đúng tài xế đó.
          </Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              placeholder="Ví dụ: DP7K3F9A"
              placeholderTextColor="#9CA3AF"
              value={code}
              onChangeText={setCode}
              autoCapitalize="characters"
              autoCorrect={false}
              onSubmitEditing={() => search(code)}
              accessibilityLabel="Mã tài xế"
            />
            <TouchableOpacity style={styles.searchBtn} onPress={() => search(code)} disabled={searching} activeOpacity={0.85}>
              {searching ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.searchBtnText}>Tìm</Text>}
            </TouchableOpacity>
          </View>
          {message ? <Text style={styles.message}>{message}</Text> : null}

          {found ? (
            <DriverCard card={found}>
              <View style={styles.actionRow}>
                {found.is_favorite ? (
                  <View style={styles.savedChip}>
                    <Ionicons name="heart" size={14} color="#DC2626" />
                    <Text style={styles.savedText}>Đã lưu</Text>
                  </View>
                ) : (
                  <TouchableOpacity style={styles.secondaryBtn} onPress={saveFound} disabled={busy} activeOpacity={0.85}>
                    <Ionicons name="heart-outline" size={16} color="#2563EB" />
                    <Text style={styles.secondaryText}>Lưu vào yêu thích</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.primaryBtn} onPress={() => startPrivateBooking(found)} disabled={busy} activeOpacity={0.85}>
                  <Text style={styles.primaryText}>Đặt xe riêng</Text>
                </TouchableOpacity>
              </View>
            </DriverCard>
          ) : null}
        </View>

        <Text style={styles.sectionTitle}>Tài xế của tôi</Text>
        {loading ? (
          <ActivityIndicator color="#2563EB" style={{ marginTop: 20 }} />
        ) : favorites.length === 0 ? (
          <Text style={styles.empty}>Bạn chưa lưu tài xế nào. Nhập mã tài xế ở trên để thêm.</Text>
        ) : (
          favorites.map((card) => (
            <DriverCard key={card.driver_id} card={card}>
              <View style={styles.actionRow}>
                <TouchableOpacity style={styles.removeBtn} onPress={() => remove(card)} activeOpacity={0.85}>
                  <Ionicons name="trash-outline" size={16} color="#DC2626" />
                  <Text style={styles.removeText}>Xóa</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.primaryBtn} onPress={() => startPrivateBooking(card)} disabled={busy} activeOpacity={0.85}>
                  <Text style={styles.primaryText}>Đặt xe riêng</Text>
                </TouchableOpacity>
              </View>
            </DriverCard>
          ))
        )}
      </ScrollView>

      <Modal transparent animationType="slide" visible={Boolean(chooseFor)} onRequestClose={() => setChooseFor(null)}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Đặt riêng cho {chooseFor?.full_name ?? 'tài xế'}</Text>
            <Text style={styles.sheetHint}>Chọn dịch vụ. Yêu cầu chỉ gửi cho tài xế này, họ có 3 phút để trả lời.</Text>
            {SERVICES.map((service) => (
              <TouchableOpacity key={service.screen} style={styles.serviceRow} onPress={() => goBook(service.screen)} activeOpacity={0.8}>
                <View style={styles.serviceIcon}>
                  <Ionicons name={service.icon} size={20} color="#2563EB" />
                </View>
                <View style={styles.serviceCopy}>
                  <Text style={styles.serviceLabel}>{service.label}</Text>
                  <Text style={styles.serviceHint}>{service.hint}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
              </TouchableOpacity>
            ))}
            <TouchableOpacity style={styles.sheetClose} onPress={() => setChooseFor(null)}>
              <Text style={styles.sheetCloseText}>Đóng</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
