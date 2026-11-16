import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Switch,
  Modal,
  Platform,
  StyleSheet,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons, FontAwesome, MaterialIcons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { styles } from './HireDriverScreen.styles';
import NavigationName from '../constants/NavigationName';
import GoongMap from '../components/GoongMap';
import PaymentMethodPicker from '../components/PaymentMethodPicker';
import { createBooking, getHireQuote, formatErrorMessage } from '../services/bookingService';
import { getDirections } from '../services/goongService';
import { useCurrentPickup } from '../hooks/useCurrentPickup';
import { formatPrice } from '../utils/pricing';
import PreferredDriverBanner from '../components/PreferredDriverBanner';
import { listFavoriteDrivers } from '../services/favoriteDriverService';

export default function HireDriverScreen() {
  const navigation = useNavigation();
  const route = useRoute(); // nhận địa chỉ từ màn tìm địa chỉ và tài xế quen

  // Đặt riêng cho một tài xế yêu thích (từ màn Tài xế quen hoặc tab bên dưới); null = điều phối thường
  const [preferredDriver, setPreferredDriver] = useState(route.params?.preferredDriver ?? null);
  const routeDriver = route.params?.preferredDriver;
  useEffect(() => {
    if (routeDriver) setPreferredDriver(routeDriver);
  }, [routeDriver]);
  const [favorites, setFavorites] = useState([]);
  useEffect(() => {
    let cancelled = false;
    listFavoriteDrivers().then(({ data }) => {
      if (!cancelled && data) setFavorites(data);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const [pickup, setPickup] = useState('Vị trí hiện tại của bạn');
  const [destination, setDestination] = useState('');
  const [pickupCoord, setPickupCoord] = useState(null);
  const [destCoord, setDestCoord] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null); // { distanceKm, durationMin, polyline }
  const pickupTouched = useRef(false); // true khi người dùng tự chọn điểm đón

  // Date & Time states
  const [date, setDate] = useState(new Date());
  const [tempDate, setTempDate] = useState(new Date());
  const [pickerMode, setPickerMode] = useState('date'); // 'date' | 'time'
  const [showPickerModal, setShowPickerModal] = useState(false);

  const [activeTab, setActiveTab] = useState(route.params?.preferredDriver ? 'favorite' : 'nearest');

  // Toggle states
  const [hasAlcohol, setHasAlcohol] = useState(false);
  const [hasChildren, setHasChildren] = useState(false);
  const [hasPregnant, setHasPregnant] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [isLoading, setIsLoading] = useState(false);

  // Số giờ thuê (bước 0.5 giờ, tối thiểu 30 phút)
  const [hours, setHours] = useState(0.5);
  const [hireQuote, setHireQuote] = useState(null); // { hours, baseFare, multiplier, surgeNames, fare, isEstimated }

  // Định dạng thời gian thuê hiển thị thân thiện: "30 phút", "1 giờ", "1,5 giờ"...
  const formatDuration = (h) => {
    if (h === 0.5) return '30 phút';
    if (Number.isInteger(h)) return `${h} giờ`;
    return `${String(h).replace('.', ',')} giờ`;
  };

  // Lấy báo giá từ backend (/bookings/quote-hire)
  useEffect(() => {
    let cancelled = false;

    getHireQuote({
      hours,
      startAt: date.toISOString(),
    }).then(({ data, error }) => {
      if (cancelled) return;
      if (data && data.fare != null) {
        setHireQuote({
          hours: data.hours,
          baseFare: data.baseFare,
          multiplier: data.multiplier,
          surgeNames: data.surgeNames,
          fare: data.fare,
          isEstimated: false,
        });
      } else {
        // Fallback khi backend lỗi / không phản hồi
        const fallbackFare = Math.round(hours * 120000);
        setHireQuote({
          hours,
          baseFare: fallbackFare,
          multiplier: 1.0,
          surgeNames: [],
          fare: fallbackFare,
          isEstimated: true,
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [hours, date]);

  const currentPrice = hireQuote?.fare ?? Math.round(hours * 120000);
  const isEstimatedPrice = hireQuote ? hireQuote.isEstimated : true;

  // GPS làm điểm đón mặc định
  useCurrentPickup({
    shouldSkip: () => pickupTouched.current,
    onCoords: setPickupCoord,
    onAddress: (address, coords) => {
      setPickup(address);
      setPickupCoord(coords);
    },
  });

  // Nhận địa chỉ được chọn từ màn tìm địa chỉ
  const picked = route.params?.pickedPlace;
  useEffect(() => {
    if (!picked) return;
    if (picked.field === 'pickup') {
      pickupTouched.current = true;
      setPickup(picked.address);
      setPickupCoord({ lat: picked.lat, lng: picked.lng });
    } else {
      setDestination(picked.address);
      setDestCoord({ lat: picked.lat, lng: picked.lng });
    }
  }, [picked]);

  // Khi đã có đủ 2 điểm thì tính quãng đường và tuyến
  useEffect(() => {
    if (!pickupCoord || !destCoord) {
      setRouteInfo(null);
      return;
    }
    let cancelled = false;
    getDirections(pickupCoord, destCoord).then(({ data }) => {
      if (!cancelled) setRouteInfo(data);
    });
    return () => {
      cancelled = true;
    };
  }, [pickupCoord, destCoord]);

  const openSearch = (field) =>
    navigation.navigate(NavigationName.AddressSearch, {
      field,
      returnTo: NavigationName.HireDriver,
    });

  // Format hiển thị ngày & giờ
  const formatDateDisplay = (d) => {
    const today = new Date();
    const isToday =
      d.getDate() === today.getDate() &&
      d.getMonth() === today.getMonth() &&
      d.getFullYear() === today.getFullYear();

    if (isToday) return 'Hôm nay';
    return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
  };

  const formatTimeDisplay = (d) => {
    const hours = d.getHours().toString().padStart(2, '0');
    const minutes = d.getMinutes().toString().padStart(2, '0');
    return `${hours}:${minutes}`;
  };

  const openPicker = (mode) => {
    setPickerMode(mode);
    setTempDate(date);
    setShowPickerModal(true);
  };

  const handlePickerChange = (event, selected) => {
    if (Platform.OS === 'android') {
      setShowPickerModal(false);
      if (selected) setDate(selected);
    } else {
      if (selected) setTempDate(selected);
    }
  };

  const confirmIOSPicker = () => {
    setDate(tempDate);
    setShowPickerModal(false);
  };

  const handleConfirmBooking = async () => {
    if (isLoading) return;

    if (!pickup.trim()) {
      Alert.alert('Thông báo', 'Vui lòng nhập điểm đón.');
      return;
    }
    if (!destination.trim()) {
      Alert.alert('Thông báo', 'Vui lòng nhập điểm đến.');
      return;
    }
    if (date.getTime() < Date.now() - 5 * 60 * 1000) {
      Alert.alert('Thông báo', 'Thời gian đón không được ở quá khứ.');
      return;
    }

    const localEstimatedPrice = currentPrice;

    setIsLoading(true);
    const { data, error } = await createBooking({
      service_type: 'hire',
      pickup_address: pickup.trim(),
      dropoff_address: destination.trim(),
      pickup_lat: pickupCoord?.lat ?? null,
      pickup_lng: pickupCoord?.lng ?? null,
      dropoff_lat: destCoord?.lat ?? null,
      dropoff_lng: destCoord?.lng ?? null,
      scheduled_at: date.toISOString(),
      startAt: date.toISOString(),
      hours,
      payment_method: paymentMethod,
      preferred_driver_id: preferredDriver?.driver_id ?? null,
      details: {
        hours,
        support: {
          alcohol: hasAlcohol,
          children: hasChildren,
          pregnant: hasPregnant,
        },
      },
    });
    setIsLoading(false);

    if (error) {
      const isServer400 =
        error.status === 400 ||
        error.code === 'INSUFFICIENT_WALLET_BALANCE' ||
        error.message?.includes('Số dư ví') ||
        error.message?.includes('không đủ để đặt chuyến');

      let title = 'Thuê tài xế thất bại';
      let message = 'Không đặt được chuyến, vui lòng thử lại';

      if (isServer400 && error.message) {
        if (
          error.code === 'INSUFFICIENT_WALLET_BALANCE' ||
          error.message.includes('Số dư ví')
        ) {
          title = 'Số dư ví không đủ';
        }
        message = formatErrorMessage(error.message);
      }

      Alert.alert(title, message);
      return;
    }

    const serverPrice = data?.estimated_price != null ? Number(data.estimated_price) : localEstimatedPrice;
    const formatVND = (n) => Number(n).toLocaleString('vi-VN') + 'đ';

    const handleSuccessNav = () => {
      if (data?.id) {
        navigation.replace(NavigationName.TripTracking, { bookingId: data.id });
      } else {
        navigation.goBack();
      }
    };

    if (localEstimatedPrice && serverPrice !== localEstimatedPrice) {
      Alert.alert(
        'Giá cước đã cập nhật',
        `Chi phí thuê tài xế chính thức là ${formatVND(serverPrice)} (giá ước tính trước đó: ${formatVND(localEstimatedPrice)}). Bạn đã gửi yêu cầu thuê thành công.`,
        [{ text: 'Đồng ý', onPress: handleSuccessNav }]
      );
    } else {
      Alert.alert('Thành công', `Đã gửi yêu cầu thuê tài xế thành công. Chi phí: ${formatVND(serverPrice)}.`, [
        { text: 'OK', onPress: handleSuccessNav },
      ]);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="arrow-back" size={24} color="#0047FF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Thuê tài xế</Text>
        <View style={styles.headerRightPlaceholder} />
      </View>

      {/* Bản đồ Goong (cố định, không cuộn) */}
      <View style={styles.mapContainer}>
        <GoongMap
          pickup={pickupCoord}
          destination={destCoord}
          routeLine={routeInfo?.polyline}
          style={styles.map}
        />
        {routeInfo && (
          <View style={styles.routeChip}>
            <Text style={styles.routeChipText}>
              {routeInfo.durationMin} phút • {String(routeInfo.distanceKm).replace('.', ',')} km
            </Text>
          </View>
        )}
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <PreferredDriverBanner driver={preferredDriver} onClear={() => setPreferredDriver(null)} />
        {/* Card Điểm đón / Điểm đến */}
        <View style={styles.locationCard}>
          <View style={styles.indicatorCol}>
            <Ionicons name="navigate-circle-outline" size={20} color="#0047FF" />
            <View style={styles.dashedLine} />
            <Ionicons name="location-sharp" size={18} color="#F97316" />
          </View>
          <View style={styles.inputCol}>
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: '#0047FF' }]}>ĐIỂM ĐÓN</Text>
              <TouchableOpacity onPress={() => openSearch('pickup')} activeOpacity={0.7}>
                <Text style={styles.textInput} numberOfLines={1}>
                  {pickup || 'Nhập điểm đón...'}
                </Text>
              </TouchableOpacity>
            </View>
            <View style={styles.divider} />
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: '#F97316' }]}>ĐIỂM ĐẾN</Text>
              <TouchableOpacity onPress={() => openSearch('destination')} activeOpacity={0.7}>
                <Text
                  style={[styles.textInput, !destination && { color: '#94A3B8' }]}
                  numberOfLines={1}
                >
                  {destination || 'Nhập điểm đến...'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Khối Hẹn ngày giờ */}
        <View style={styles.scheduleSection}>
          <View style={styles.scheduleHeader}>
            <Ionicons name="calendar-outline" size={22} color="#0047FF" />
            <Text style={styles.scheduleHeaderTitle}>Hẹn ngày giờ</Text>
          </View>
          <View style={styles.scheduleControlsRow}>
            {/* Nút Chọn Ngày */}
            <TouchableOpacity
              style={styles.schedulePickerBtn}
              onPress={() => openPicker('date')}
              activeOpacity={0.7}
            >
              <Text style={styles.schedulePickerText}>{formatDateDisplay(date)}</Text>
              <Ionicons name="chevron-down" size={18} color="#64748B" />
            </TouchableOpacity>

            {/* Nút Chọn Giờ */}
            <TouchableOpacity
              style={styles.schedulePickerBtn}
              onPress={() => openPicker('time')}
              activeOpacity={0.7}
            >
              <Text style={styles.schedulePickerText}>{formatTimeDisplay(date)}</Text>
              <Ionicons name="time-outline" size={18} color="#64748B" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Khối Chọn thời gian thuê (số giờ) */}
        <View style={styles.hoursSection}>
          <View style={styles.hoursHeader}>
            <View style={styles.hoursHeaderLeft}>
              <Ionicons name="time-outline" size={20} color="#0047FF" />
              <Text style={styles.hoursHeaderTitle}>Thời gian thuê</Text>
            </View>
            <Text style={styles.hoursMinNote}>Tối thiểu 30 phút</Text>
          </View>

          <View style={styles.hoursRow}>
            {/* Bộ tăng/giảm giờ bước 0.5h */}
            <View style={styles.stepperContainer}>
              <TouchableOpacity
                style={[styles.stepBtn, hours <= 0.5 && styles.stepBtnDisabled]}
                onPress={() => setHours((h) => Math.max(0.5, Math.round((h - 0.5) * 10) / 10))}
                disabled={hours <= 0.5}
                activeOpacity={0.7}
              >
                <Ionicons name="remove" size={18} color={hours <= 0.5 ? '#94A3B8' : '#0047FF'} />
              </TouchableOpacity>
              <Text style={styles.hoursValueText}>{formatDuration(hours)}</Text>
              <TouchableOpacity
                style={styles.stepBtn}
                onPress={() => setHours((h) => Math.round((h + 0.5) * 10) / 10)}
                activeOpacity={0.7}
              >
                <Ionicons name="add" size={18} color="#0047FF" />
              </TouchableOpacity>
            </View>

            {/* Các nút chọn nhanh */}
            <View style={styles.quickChipsRow}>
              {[0.5, 1, 2, 4].map((chipHours) => (
                <TouchableOpacity
                  key={chipHours}
                  style={[styles.hourChip, hours === chipHours && styles.hourChipActive]}
                  onPress={() => setHours(chipHours)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.hourChipText, hours === chipHours && styles.hourChipTextActive]}>
                    {chipHours}h
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>

        {/* Tab switch */}
        <View style={styles.tabContainer}>
          <TouchableOpacity
            style={[styles.tabButton, activeTab === 'nearest' && styles.tabButtonActive]}
            onPress={() => {
              setActiveTab('nearest');
              setPreferredDriver(null);
            }}
          >
            <Text style={[styles.tabText, activeTab === 'nearest' && styles.tabTextActive]}>
              Tài xế gần nhất
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabButton, activeTab === 'favorite' && styles.tabButtonActive]}
            onPress={() => {
              setActiveTab('favorite');
              if (routeDriver) setPreferredDriver(routeDriver);
            }}
          >
            <Text style={[styles.tabText, activeTab === 'favorite' && styles.tabTextActive]}>
              Tài xế yêu thích
            </Text>
          </TouchableOpacity>
        </View>

        {/* Danh sách tài xế */}
        <View style={styles.driverList}>
          {activeTab === 'nearest' && (
            <View style={[styles.driverCard, styles.driverCardSelected]}>
              <View style={styles.driverInfo}>
                <Text style={styles.driverName}>Hệ thống tự tìm tài xế</Text>
                <Text style={styles.licenseText}>
                  Gửi lời mời cho tài xế phù hợp nhất trong bán kính 5 km (ưu tiên gần và đánh giá cao)
                </Text>
              </View>
            </View>
          )}

          {activeTab === 'favorite' &&
            (favorites.length === 0 ? (
              <TouchableOpacity
                style={styles.driverCard}
                onPress={() => navigation.navigate(NavigationName.FavoriteDrivers)}
                activeOpacity={0.8}
              >
                <View style={styles.driverInfo}>
                  <Text style={styles.driverName}>Chưa có tài xế yêu thích</Text>
                  <Text style={styles.licenseText}>Bấm để nhập mã tài xế và thêm vào danh sách</Text>
                </View>
              </TouchableOpacity>
            ) : (
              favorites.map((card) => {
                const isSelected = preferredDriver?.driver_id === card.driver_id;
                return (
                  <TouchableOpacity
                    key={card.driver_id}
                    style={[styles.driverCard, isSelected && styles.driverCardSelected]}
                    onPress={() => setPreferredDriver(isSelected ? null : card)}
                    activeOpacity={0.8}
                  >
                    <View style={styles.driverInfo}>
                      <Text style={styles.driverName}>{card.full_name ?? 'Tài xế DrivePlus'}</Text>
                      <View style={styles.metaRow}>
                        <FontAwesome name="star" size={13} color="#F59E0B" />
                        <Text style={styles.ratingText}>{card.avg_rating ?? '--'}</Text>
                        <Text style={styles.metaDot}>•</Text>
                        <Text style={styles.licenseText}>Mã {card.driver_code}</Text>
                      </View>
                    </View>
                    <View style={styles.distanceCol}>
                      <Text style={styles.distanceText}>{card.is_online ? 'Đang trực tuyến' : 'Ngoại tuyến'}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })
            ))}
        </View>

        {/* Nhóm tùy chọn hỗ trợ */}
        <Text style={styles.sectionTitle}>Tùy chọn hỗ trợ</Text>
        <View style={styles.toggleList}>
          <View style={styles.toggleCard}>
            <View style={styles.toggleLeft}>
              <View style={[styles.toggleIconBox, { backgroundColor: '#EEF2FF' }]}>
                <MaterialCommunityIcons name="glass-wine" size={20} color="#4F46E5" />
              </View>
              <View style={styles.toggleTextGroup}>
                <Text style={styles.toggleTitle}>Tôi đã uống rượu bia</Text>
                <Text style={styles.toggleSubtitle}>Ưu tiên tài xế kinh nghiệm & an toàn</Text>
              </View>
            </View>
            <Switch
              value={hasAlcohol}
              onValueChange={setHasAlcohol}
              trackColor={{ false: '#CBD5E1', true: '#0047FF' }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.toggleCard}>
            <View style={styles.toggleLeft}>
              <View style={[styles.toggleIconBox, { backgroundColor: '#FEF3C7' }]}>
                <MaterialIcons name="child-care" size={20} color="#D97706" />
              </View>
              <View style={styles.toggleTextGroup}>
                <Text style={styles.toggleTitle}>Xe có trẻ nhỏ</Text>
                <Text style={styles.toggleSubtitle}>Tài xế lái êm, không hút thuốc</Text>
              </View>
            </View>
            <Switch
              value={hasChildren}
              onValueChange={setHasChildren}
              trackColor={{ false: '#CBD5E1', true: '#0047FF' }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.toggleCard}>
            <View style={styles.toggleLeft}>
              <View style={[styles.toggleIconBox, { backgroundColor: '#FCE7F3' }]}>
                <MaterialCommunityIcons name="human-pregnant" size={20} color="#DB2777" />
              </View>
              <View style={styles.toggleTextGroup}>
                <Text style={styles.toggleTitle}>Phụ nữ mang thai</Text>
                <Text style={styles.toggleSubtitle}>Hỗ trợ lên xuống xe & giữ tốc độ ổn định</Text>
              </View>
            </View>
            <Switch
              value={hasPregnant}
              onValueChange={setHasPregnant}
              trackColor={{ false: '#CBD5E1', true: '#0047FF' }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>

        {/* Phương thức thanh toán */}
        <View style={{ marginHorizontal: 20 }}>
          <PaymentMethodPicker
            value={paymentMethod}
            onChange={setPaymentMethod}
            amount={currentPrice}
          />
        </View>
      </ScrollView>

      {/* Modal Picker cuộn bánh xe kiểu iOS */}
      <Modal
        visible={showPickerModal}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowPickerModal(false)}
      >
        <View style={styles.modalOverlay}>
          {/* Lớp nền mờ - bấm ra ngoài để tự tắt */}
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setShowPickerModal(false)}
          />

          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setShowPickerModal(false)}>
                <Text style={styles.modalCancelText}>Hủy</Text>
              </TouchableOpacity>
              <Text style={styles.modalTitle}>
                {pickerMode === 'date' ? 'Chọn ngày đón' : 'Chọn giờ đón'}
              </Text>
              <TouchableOpacity onPress={confirmIOSPicker}>
                <Text style={styles.modalDoneText}>Xong</Text>
              </TouchableOpacity>
            </View>

            <DateTimePicker
              value={tempDate}
              mode={pickerMode}
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              onChange={handlePickerChange}
              locale="vi-VN"
              textColor="#000000"
              themeVariant="light"
              style={{ height: 215, width: '100%', backgroundColor: '#FFFFFF' }}
            />
          </View>
        </View>
      </Modal>

      {/* Footer Bottom Bar */}
      <View style={styles.footer}>
        <View style={styles.priceRow}>
          <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={styles.priceLabel}>Tổng chi phí ({formatDuration(hours)})</Text>
              {isEstimatedPrice && (
                <Text style={{ fontSize: 11, color: '#F59E0B', fontWeight: '600' }}>
                  Giá ước tính
                </Text>
              )}
            </View>
            <Text style={styles.priceValue}>{formatPrice(currentPrice)}</Text>
            {!isEstimatedPrice && hireQuote?.multiplier > 1 && (
              <Text style={{ fontSize: 11, color: '#DC2626', fontWeight: '500', marginTop: 2 }}>
                Đã gồm phụ phí cao điểm (x{hireQuote.multiplier})
              </Text>
            )}
          </View>
          <View style={styles.paymentBadge}>
            <MaterialCommunityIcons
              name={paymentMethod === 'wallet' ? 'wallet-outline' : 'cash'}
              size={16}
              color="#0047FF"
            />
            <Text style={styles.paymentText}>
              {paymentMethod === 'wallet' ? 'Ví DrivePlus' : 'Tiền mặt'}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.submitButton}
          onPress={handleConfirmBooking}
          disabled={isLoading}
          activeOpacity={0.85}
        >
          <Text style={styles.submitButtonText}>
            {isLoading ? 'Đang gửi...' : 'Xác nhận thuê tài xế'}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}