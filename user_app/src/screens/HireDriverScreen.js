import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Switch,
  Modal,
  Platform,
  StyleSheet,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons, FontAwesome, MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { styles } from './HireDriverScreen.styles';
import NavigationName from '../constants/NavigationName';
import GoongMap from '../components/GoongMap';
import PaymentMethodPicker from '../components/PaymentMethodPicker';
import { createBooking, getHireQuote, formatErrorMessage } from '../services/bookingService';
import { getDirections } from '../services/goongService';
import {
  addFavoriteDriverByCode,
  listFavoriteDrivers,
  removeFavoriteDriver,
} from '../services/favoriteDriverService';
import { useCurrentPickup } from '../hooks/useCurrentPickup';
import { getDistanceKm, watchUserLocation } from '../services/locationService';
import { formatPrice } from '../utils/pricing';

const showAlert = (title, message) => {
  if (Platform.OS === 'web') {
    window.alert(message ? `${title}\n\n${message}` : title);
    return;
  }
  Alert.alert(title, message);
};

const calcClientHireFallback = (hours, distanceKm, hireMode = 'hourly') => {
  if (hireMode === 'trip') {
    const validKm = typeof distanceKm === 'number' && !isNaN(distanceKm) && distanceKm > 0 ? distanceKm : 0;
    let base = 90000;
    if (validKm > 2) {
      base += (Math.min(validKm, 15) - 2) * 15000 + Math.max(0, validKm - 15) * 12000;
    }
    return Math.round(base / 1000) * 1000;
  }
  const timeFare = Math.round(hours * 120000);
  if (typeof distanceKm === 'number' && !isNaN(distanceKm) && distanceKm > 0) {
    const distFloor = Math.round(60000 + Math.max(0, distanceKm - 2) * 12000);
    return Math.max(timeFare, distFloor);
  }
  return timeFare;
};

const VEHICLE_LABEL = {
  motorbike: 'Xe máy',
  car_4: 'Bằng B2 • 4 chỗ',
  car_7: 'Bằng C/B2 • 7 chỗ',
  car_16: 'Bằng D • 16 chỗ',
};

export default function HireDriverScreen() {
  const navigation = useNavigation();
  const route = useRoute(); // chỉ dùng để nhận dữ liệu từ màn tìm địa chỉ

  const [pickup, setPickup] = useState('Vị trí hiện tại của bạn');
  const [destination, setDestination] = useState('');
  const [pickupCoord, setPickupCoord] = useState(null);
  const [destCoord, setDestCoord] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null); // { distanceKm, durationMin, polyline }
  const [liveUserCoord, setLiveUserCoord] = useState(null);
  const pickupTouched = useRef(false); // true khi người dùng tự chọn điểm đón

  // Date & Time states
  const [date, setDate] = useState(new Date());
  const [tempDate, setTempDate] = useState(new Date());
  const [pickerMode, setPickerMode] = useState('date'); // 'date' | 'time'
  const [showPickerModal, setShowPickerModal] = useState(false);

  const preselectedDriverId = route.params?.preselectedDriverId ?? null;
  const [selectedDriver, setSelectedDriver] = useState(preselectedDriverId || 'auto'); // 'auto' hoặc driver_id yêu thích
  const [favoriteDrivers, setFavoriteDrivers] = useState([]);
  const [loadingDrivers, setLoadingDrivers] = useState(false);
  const [driverCodeInput, setDriverCodeInput] = useState('');
  const [addingCode, setAddingCode] = useState(false);
  const [codeFeedback, setCodeFeedback] = useState({ type: '', text: '' });

  // Toggle states
  const [hasAlcohol, setHasAlcohol] = useState(false);
  const [hasChildren, setHasChildren] = useState(false);
  const [hasPregnant, setHasPregnant] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [isLoading, setIsLoading] = useState(false);

  const { height: windowHeight } = useWindowDimensions();
  const [isMapExpanded, setIsMapExpanded] = useState(false);
  const mapHeight = isMapExpanded
    ? Math.max(240, Math.min(360, Math.round(windowHeight * 0.42)))
    : Math.max(165, Math.min(220, Math.round(windowHeight * 0.24)));

  // Gói thuê: 'hourly' (Plan 1 Hybrid) | 'trip' (Plan 2 - Đi 1 chuyến A->B)
  const [hireMode, setHireMode] = useState('hourly');
  const [hours, setHours] = useState(0.5);
  const [hireQuote, setHireQuote] = useState(null);

  useEffect(() => {
    if (preselectedDriverId) {
      setSelectedDriver(preselectedDriverId);
    }
  }, [preselectedDriverId]);

  const formatDuration = (h) => {
    if (h === 0.5) return '30 phút';
    if (Number.isInteger(h)) return `${h} giờ`;
    return `${String(h).replace('.', ',')} giờ`;
  };

  const loadFavorites = useCallback(async () => {
    setLoadingDrivers(true);
    const { data } = await listFavoriteDrivers();
    setFavoriteDrivers(data || []);
    setLoadingDrivers(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadFavorites();
    }, [loadFavorites])
  );

  const handleAddFavoriteCode = async () => {
    const clean = driverCodeInput.trim().toUpperCase();
    if (!clean) {
      setCodeFeedback({ type: 'error', text: 'Vui lòng nhập mã tài xế (VD: DP...).' });
      return;
    }
    setAddingCode(true);
    setCodeFeedback({ type: '', text: '' });
    const { data: addedId, error } = await addFavoriteDriverByCode(clean);
    setAddingCode(false);
    if (error) {
      setCodeFeedback({ type: 'error', text: error.message });
      return;
    }
    setDriverCodeInput('');
    setCodeFeedback({ type: 'success', text: `Đã thêm tài xế ${clean} vào danh sách yêu thích.` });
    await loadFavorites();
    if (addedId) setSelectedDriver(addedId);
  };

  const handleRemoveFavorite = async (driverId) => {
    await removeFavoriteDriver(driverId);
    if (selectedDriver === driverId) setSelectedDriver('auto');
    loadFavorites();
  };

  // Lấy báo giá từ backend (/bookings/quote-hire) theo gói 'hourly' (Plan 1) hoặc 'trip' (Plan 2)
  useEffect(() => {
    let cancelled = false;

    getHireQuote({
      hours: hireMode === 'trip' ? 0.5 : hours,
      startAt: date.toISOString(),
      pickup: pickupCoord,
      dropoff: destCoord,
      distanceKm: routeInfo?.distanceKm,
      hireMode,
    }).then(({ data }) => {
      if (cancelled) return;
      if (data && data.fare != null) {
        setHireQuote({
          hireMode: data.hireMode || hireMode,
          hours: data.hours,
          distanceKm: data.distanceKm,
          baseFare: data.baseFare,
          multiplier: data.multiplier,
          surgeNames: data.surgeNames,
          fare: data.fare,
          isEstimated: false,
        });
      } else {
        const fallbackFare = calcClientHireFallback(hours, routeInfo?.distanceKm, hireMode);
        setHireQuote({
          hireMode,
          hours: hireMode === 'trip' ? 0.5 : hours,
          distanceKm: routeInfo?.distanceKm ?? null,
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
  }, [hours, hireMode, date, pickupCoord, destCoord, routeInfo?.distanceKm]);

  const currentPrice = hireQuote?.fare ?? calcClientHireFallback(hours, routeInfo?.distanceKm, hireMode);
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

  // Cập nhật vị trí GPS liên tục trên bản đồ (chấm xanh di chuyển theo user)
  useEffect(() => {
    return watchUserLocation((coords) => {
      if (coords?.lat == null || coords?.lng == null) return;
      setLiveUserCoord({ lat: coords.lat, lng: coords.lng, heading: coords.heading ?? null });
      if (!pickupTouched.current) {
        setPickupCoord((prev) => {
          if (prev?.lat != null && prev?.lng != null) {
            const movedKm = getDistanceKm(
              { latitude: prev.lat, longitude: prev.lng },
              { latitude: coords.lat, longitude: coords.lng }
            );
            if (movedKm < 0.03) return prev;
          }
          return { lat: coords.lat, lng: coords.lng };
        });
      }
    });
  }, []);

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

    if (!pickup.trim() || !pickupCoord) {
      showAlert('Thông báo', 'Vui lòng chọn điểm đón hợp lệ.');
      return;
    }
    if (!destination.trim() || !destCoord) {
      showAlert('Thông báo', 'Vui lòng chọn điểm đến hợp lệ.');
      return;
    }
    if (date.getTime() < Date.now() - 5 * 60 * 1000) {
      showAlert('Thông báo', 'Thời gian đón không được ở quá khứ.');
      return;
    }

    const driver = selectedDriver !== 'auto'
      ? favoriteDrivers.find((d) => d.driver_id === selectedDriver)
      : null;
    const localEstimatedPrice = currentPrice;
    const effectiveHours = hireMode === 'trip' ? 0.5 : hours;

    setIsLoading(true);
    const { data, error } = await createBooking({
      service_type: 'hire',
      hire_mode: hireMode,
      pickup_address: pickup.trim(),
      dropoff_address: destination.trim(),
      pickup_lat: pickupCoord?.lat ?? null,
      pickup_lng: pickupCoord?.lng ?? null,
      dropoff_lat: destCoord?.lat ?? null,
      dropoff_lng: destCoord?.lng ?? null,
      scheduled_at: date.toISOString(),
      startAt: date.toISOString(),
      hours: effectiveHours,
      payment_method: paymentMethod,
      ...(driver ? { preferred_driver_id: driver.driver_id } : {}),
      details: {
        hours: effectiveHours,
        hire_mode: hireMode,
        driver_name: driver?.full_name ?? null,
        driver_license: driver ? (VEHICLE_LABEL[driver.vehicle_type] ?? 'Tài xế đối tác') : null,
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

      showAlert(title, message);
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

    if (Platform.OS === 'web') {
      handleSuccessNav();
      return;
    }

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

      {/* Bản đồ Goong (cố định, có nút mở rộng/thu gọn để không che nội dung trên màn hình nhỏ) */}
      <View style={[styles.mapContainer, { height: mapHeight }]}>
        <GoongMap
          pickup={pickupCoord}
          destination={destCoord}
          userLocation={liveUserCoord}
          followUser={!pickupTouched.current}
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
        <TouchableOpacity
          style={styles.mapToggleBtn}
          onPress={() => setIsMapExpanded((v) => !v)}
          activeOpacity={0.8}
        >
          <Ionicons
            name={isMapExpanded ? 'contract-outline' : 'expand-outline'}
            size={14}
            color="#0047FF"
          />
          <Text style={styles.mapToggleText}>{isMapExpanded ? 'Thu gọn' : 'Mở rộng'}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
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

        {/* Khối Gói thuê tài xế (Plan 1 Hybrid theo giờ + Plan 2 Đi 1 chuyến A -> B) */}
        <View style={styles.hoursSection}>
          <View style={styles.hoursHeader}>
            <View style={styles.hoursHeaderLeft}>
              <Ionicons name="options-outline" size={20} color="#0047FF" />
              <Text style={styles.hoursHeaderTitle}>Hình thức thuê</Text>
            </View>
            <Text style={styles.hoursMinNote}>
              {hireMode === 'trip' ? 'Không cần chọn giờ' : 'Tối thiểu 30 phút'}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
            {[
              { key: 'hourly', title: 'Thuê theo giờ / ngày', sub: '120k/h + sàn km' },
              { key: 'trip', title: 'Đi 1 chuyến (A → B)', sub: 'Tính theo km lộ trình' },
            ].map((opt) => {
              const active = hireMode === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={() => setHireMode(opt.key)}
                  activeOpacity={0.8}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    paddingVertical: 10,
                    paddingHorizontal: 10,
                    borderRadius: 12,
                    borderWidth: 1.5,
                    borderColor: active ? '#0047FF' : '#E2E8F0',
                    backgroundColor: active ? '#EFF6FF' : '#FFFFFF',
                  }}
                >
                  <Text
                    numberOfLines={2}
                    style={{ fontSize: 13, fontWeight: '700', color: active ? '#0047FF' : '#1E293B' }}
                  >
                    {opt.title}
                  </Text>
                  <Text numberOfLines={2} style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                    {opt.sub}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {hireMode === 'hourly' ? (
            <View style={styles.hoursControlsStack}>
              <View style={styles.stepperContainer}>
                <TouchableOpacity
                  style={[styles.stepBtn, hours <= 0.5 && styles.stepBtnDisabled]}
                  onPress={() => setHours((h) => Math.max(0.5, Math.round((h - 0.5) * 10) / 10))}
                  disabled={hours <= 0.5}
                  activeOpacity={0.7}
                >
                  <Ionicons name="remove" size={18} color={hours <= 0.5 ? '#94A3B8' : '#0047FF'} />
                </TouchableOpacity>
                <View style={styles.hoursCenterBox}>
                  <Text style={styles.hoursValueText}>{formatDuration(hours)}</Text>
                  <Text style={styles.hoursSubText}>Bước ±30 phút (tối đa 24 giờ)</Text>
                </View>
                <TouchableOpacity
                  style={[styles.stepBtn, hours >= 24 && styles.stepBtnDisabled]}
                  onPress={() => setHours((h) => Math.min(24, Math.round((h + 0.5) * 10) / 10))}
                  disabled={hours >= 24}
                  activeOpacity={0.7}
                >
                  <Ionicons name="add" size={18} color={hours >= 24 ? '#94A3B8' : '#0047FF'} />
                </TouchableOpacity>
              </View>

              <View style={styles.quickChipsRow}>
                {[
                  { value: 0.5, label: '30p' },
                  { value: 1, label: '1h' },
                  { value: 2, label: '2h' },
                  { value: 4, label: '4h' },
                  { value: 8, label: '8h' },
                ].map((chip) => (
                  <TouchableOpacity
                    key={chip.value}
                    style={[styles.hourChip, hours === chip.value && styles.hourChipActive]}
                    onPress={() => setHours(chip.value)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.hourChipText, hours === chip.value && styles.hourChipTextActive]}>
                      {chip.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : (
            <Text style={{ fontSize: 12, color: '#475569', lineHeight: 17 }}>
              Mở cửa 90.000đ (2 km đầu), km 3–15 tính 15.000đ/km, từ km 16 tính 12.000đ/km. Phù hợp đi tiệc về thẳng nhà.
            </Text>
          )}
        </View>

        {/* Tài xế: Điều phối tự động hoặc Tài xế yêu thích (nhập mã DP...) */}
        <Text style={styles.sectionTitle}>Chọn tài xế</Text>
        <View style={styles.driverList}>
          <TouchableOpacity
            style={[styles.driverCard, selectedDriver === 'auto' && styles.driverCardSelected]}
            onPress={() => setSelectedDriver('auto')}
            activeOpacity={0.8}
          >
            <View style={styles.badgePropose}>
              <Text style={styles.badgeText}>Đề xuất</Text>
            </View>
            <View style={[styles.avatar, { backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center' }]}>
              <Ionicons name="flash" size={20} color="#0047FF" />
            </View>
            <View style={styles.driverInfo}>
              <Text style={styles.driverName}>Điều phối tự động gần bạn</Text>
              <Text style={styles.licenseText}>
                Hệ thống tự kết nối tài xế DrivePlus phù hợp nhất quanh điểm đón
              </Text>
            </View>
          </TouchableOpacity>

          {/* Khối nhập mã tài xế yêu thích */}
          <View
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 14,
              padding: 12,
              borderWidth: 1,
              borderColor: '#E2E8F0',
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
              <Ionicons name="heart" size={16} color="#EF4444" />
              <Text style={{ fontSize: 13, fontWeight: '700', color: '#0F172A' }}>
                Tài xế yêu thích (Đặt riêng theo mã)
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TextInput
                value={driverCodeInput}
                onChangeText={(t) => {
                  setDriverCodeInput(t.toUpperCase());
                  if (codeFeedback.text) setCodeFeedback({ type: '', text: '' });
                }}
                placeholder="Nhập mã tài xế (VD: DP7K3M)"
                placeholderTextColor="#94A3B8"
                autoCapitalize="characters"
                style={{
                  flex: 1,
                  height: 40,
                  backgroundColor: '#F8FAFC',
                  borderWidth: 1,
                  borderColor: '#CBD5E1',
                  borderRadius: 10,
                  paddingHorizontal: 12,
                  fontSize: 13,
                  color: '#0F172A',
                }}
              />
              <TouchableOpacity
                onPress={handleAddFavoriteCode}
                disabled={addingCode}
                style={{
                  height: 40,
                  paddingHorizontal: 14,
                  backgroundColor: '#0047FF',
                  borderRadius: 10,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: addingCode ? 0.6 : 1,
                }}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>
                  {addingCode ? 'Đang lưu...' : 'Thêm mã'}
                </Text>
              </TouchableOpacity>
            </View>
            {codeFeedback.text ? (
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '600',
                  marginTop: 6,
                  color: codeFeedback.type === 'error' ? '#DC2626' : '#16A34A',
                }}
              >
                {codeFeedback.text}
              </Text>
            ) : null}
          </View>

          {loadingDrivers ? (
            <Text style={{ textAlign: 'center', color: '#64748B', paddingVertical: 10, fontSize: 13 }}>
              Đang tải tài xế yêu thích...
            </Text>
          ) : favoriteDrivers.length === 0 ? (
            <Text style={{ textAlign: 'center', color: '#64748B', paddingVertical: 8, fontSize: 12 }}>
              Chưa có tài xế yêu thích. Hãy nhập mã tài xế ở trên hoặc ngoài Trang chủ để đặt riêng.
            </Text>
          ) : (
            favoriteDrivers.map((item) => {
              const isSelected = selectedDriver === item.driver_id;
              return (
                <TouchableOpacity
                  key={item.driver_id}
                  style={[styles.driverCard, isSelected && styles.driverCardSelected]}
                  onPress={() => setSelectedDriver(item.driver_id)}
                  activeOpacity={0.8}
                >
                  <View style={styles.badgePropose}>
                    <Text style={styles.badgeText}>Yêu thích</Text>
                  </View>

                  <View style={[styles.avatar, { backgroundColor: '#FEF2F2', alignItems: 'center', justifyContent: 'center' }]}>
                    <Ionicons name="person" size={20} color="#EF4444" />
                  </View>

                  <View style={styles.driverInfo}>
                    <Text style={styles.driverName}>
                      {item.full_name || 'Tài xế DrivePlus'} ({item.driver_code})
                    </Text>
                    <View style={styles.metaRow}>
                      <FontAwesome name="star" size={13} color="#F59E0B" />
                      <Text style={styles.ratingText}>
                        {item.avg_rating != null ? Number(item.avg_rating).toFixed(1) : '4.8'}
                      </Text>
                      <Text style={styles.metaDot}>•</Text>
                      <Text style={styles.licenseText}>
                        {item.completed_trips != null ? `${item.completed_trips} chuyến` : 'Đối tác'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.distanceCol}>
                    <Text
                      style={[
                        styles.distanceText,
                        { color: item.is_online ? '#16A34A' : '#94A3B8', fontWeight: '700' },
                      ]}
                    >
                      {item.is_online ? 'Trực tuyến' : 'Ngoại tuyến'}
                    </Text>
                    <TouchableOpacity
                      onPress={() => handleRemoveFavorite(item.driver_id)}
                      style={{ marginTop: 4 }}
                    >
                      <Text style={{ fontSize: 11, color: '#DC2626', fontWeight: '600' }}>Xóa</Text>
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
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

            {Platform.OS === 'web' ? (
              <View style={{ padding: 16 }}>
                <input
                  type={pickerMode === 'date' ? 'date' : 'time'}
                  value={
                    pickerMode === 'date'
                      ? `${tempDate.getFullYear()}-${String(tempDate.getMonth() + 1).padStart(2, '0')}-${String(tempDate.getDate()).padStart(2, '0')}`
                      : `${String(tempDate.getHours()).padStart(2, '0')}:${String(tempDate.getMinutes()).padStart(2, '0')}`
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    const next = new Date(tempDate);
                    if (pickerMode === 'date') {
                      const [y, m, d] = val.split('-').map(Number);
                      if (y && m && d) next.setFullYear(y, m - 1, d);
                    } else {
                      const [hh, mm] = val.split(':').map(Number);
                      if (!isNaN(hh) && !isNaN(mm)) next.setHours(hh, mm, 0, 0);
                    }
                    setTempDate(next);
                  }}
                  style={{ width: '100%', padding: 12, fontSize: 16, borderRadius: 8, border: '1px solid #CBD5E1' }}
                />
              </View>
            ) : (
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
            )}
          </View>
        </View>
      </Modal>

      {/* Footer Bottom Bar */}
      <View style={styles.footer}>
        <View style={styles.priceRow}>
          <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={styles.priceLabel}>
                {hireMode === 'trip'
                  ? `Tổng chi phí (Theo chuyến${routeInfo?.distanceKm ? ` • ${routeInfo.distanceKm} km` : ''})`
                  : `Tổng chi phí (${formatDuration(hours)})`}
              </Text>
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