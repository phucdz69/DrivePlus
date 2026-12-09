import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Image,
  Modal,
  Platform,
  StyleSheet,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { styles } from './BookingCarScreen.styles';
import NavigationName from '../constants/NavigationName';
import { createBooking, getQuote, formatErrorMessage, buildRoutePayload } from '../services/bookingService';
import { getCurrentPlace, getDistanceKm, watchUserLocation } from '../services/locationService';
import GoongMap from '../components/GoongMap';
import PaymentMethodPicker from '../components/PaymentMethodPicker';
import WebDateTimePicker from '../components/WebDateTimePicker';
import { MAX_PICKUPS, MAX_DESTINATIONS } from '../constants/booking';

const CAR_TYPES = [
  {
    id: 'motorbike',
    name: 'Xe máy',
    time: '3 phút',
    category: 'Tiết kiệm • 1 khách',
    price: '12.000đ',
    image: 'https://images.unsplash.com/photo-1558981806-ec527fa84c39?w=150&auto=format&fit=crop&q=60',
  },
  {
    id: '4seats',
    name: 'Xe 4 chỗ',
    time: '5 phút',
    category: 'Phổ thông',
    price: '45.000đ',
    image: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?w=150&auto=format&fit=crop&q=60',
  },
  {
    id: '7seats',
    name: 'Xe 7 chỗ',
    time: '8 phút',
    category: 'Gia đình',
    price: '62.000đ',
    image: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=150&auto=format&fit=crop&q=60',
  },
];

const formatVND = (n) =>
  n == null ? '' : `${Number(n).toLocaleString('vi-VN')}đ`;

export default function BookingCarScreen() {
  const navigation = useNavigation();
  const route = useRoute(); // chỉ dùng để nhận dữ liệu từ màn tìm địa chỉ

  // Danh sách các điểm đón kiểu Xanh SM: mảng { address: string, lat: number, lng: number }
  // Điểm đầu tiên là điểm đón chính (pickup), các điểm sau là stops (type: 'pickup')
  const [pickups, setPickups] = useState([
    { address: 'Vị trí của bạn', lat: null, lng: null },
  ]);

  // Danh sách các điểm đến kiểu Xanh SM: mảng { address: string, lat: number, lng: number }
  // Điểm cuối cùng là điểm đến chính (dropoff), các điểm trước là stops (type: 'dropoff')
  const [destinations, setDestinations] = useState([
    { address: '', lat: null, lng: null },
  ]);

  const [selectedCar, setSelectedCar] = useState('4seats');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [isLoading, setIsLoading] = useState(false);

  // Thông tin báo giá từ server
  const [quoteSummary, setQuoteSummary] = useState(null); // { distanceKm, durationMin, stopsCount, stopFeeTotal }
  const [quotesByCar, setQuotesByCar] = useState({}); // { [carId]: { fare, multiplier, surgeNames, routePolylines } }
  const [isQuoting, setIsQuoting] = useState(false);
  const [currentPolylines, setCurrentPolylines] = useState([]);
  const [liveUserCoord, setLiveUserCoord] = useState(null);

  const pickupTouched = useRef(false); // true khi người dùng tự chọn điểm đón
  const quoteRequestId = useRef(0); // Chống nhảy giá race-condition khi gọi quote dồn dập
  const quoteTimer = useRef(null);

  // Date & Time states
  const [date, setDate] = useState(new Date());
  const [tempDate, setTempDate] = useState(new Date());
  const [pickerMode, setPickerMode] = useState('date');
  const [showPickerModal, setShowPickerModal] = useState(false);

  // Lấy vị trí hiện tại làm điểm đón mặc định
  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Có toạ độ là hiện ghim ngay, chưa cần chờ địa chỉ chữ
      const { data } = await getCurrentPlace((coords) => {
        if (cancelled || pickupTouched.current) return;
        setPickups((prev) => {
          const next = [...prev];
          next[0] = { ...next[0], lat: coords.lat, lng: coords.lng };
          return next;
        });
      });
      if (cancelled || !data || pickupTouched.current) return;
      setPickups((prev) => {
        const next = [...prev];
        next[0] = { address: data.address, lat: data.lat, lng: data.lng };
        return next;
      });
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Cập nhật vị trí GPS liên tục trên bản đồ (chấm xanh di chuyển theo user)
  useEffect(() => {
    return watchUserLocation((coords) => {
      if (coords?.lat == null || coords?.lng == null) return;
      setLiveUserCoord({ lat: coords.lat, lng: coords.lng, heading: coords.heading ?? null });
      if (!pickupTouched.current) {
        setPickups((prev) => {
          const cur = prev[0];
          if (cur?.lat != null && cur?.lng != null) {
            const movedKm = getDistanceKm(
              { latitude: cur.lat, longitude: cur.lng },
              { latitude: coords.lat, longitude: coords.lng }
            );
            if (movedKm < 0.03) return prev;
          }
          const next = [...prev];
          next[0] = { ...next[0], lat: coords.lat, lng: coords.lng };
          return next;
        });
      }
    });
  }, []);

  // Nhận địa chỉ được chọn từ màn tìm địa chỉ
  // pickedPlace: { field, address, lat, lng }
  // field có thể là 'pickup', 'pick_0', 'pick_1' hoặc 'dest_0', 'dest_1'...
  const picked = route.params?.pickedPlace;
  useEffect(() => {
    if (!picked) return;
    if (picked.field === 'pickup' || picked.field === 'pick_0') {
      pickupTouched.current = true;
      setPickups((prev) => {
        const next = [...prev];
        next[0] = { address: picked.address, lat: picked.lat, lng: picked.lng };
        return next;
      });
    } else if (picked.field === 'pick_1') {
      setPickups((prev) => {
        const next = [...prev];
        if (next.length > 1) {
          next[1] = { address: picked.address, lat: picked.lat, lng: picked.lng };
        } else {
          next.push({ address: picked.address, lat: picked.lat, lng: picked.lng });
        }
        return next;
      });
    } else if (typeof picked.field === 'string' && picked.field.startsWith('dest_')) {
      const idx = parseInt(picked.field.replace('dest_', ''), 10);
      if (!isNaN(idx)) {
        setDestinations((prev) => {
          const next = [...prev];
          if (idx < next.length) {
            next[idx] = { address: picked.address, lat: picked.lat, lng: picked.lng };
          } else {
            next.push({ address: picked.address, lat: picked.lat, lng: picked.lng });
          }
          return next;
        });
      }
    } else if (picked.field === 'destination') {
      // Khớp trường hợp mặc định
      setDestinations((prev) => {
        const next = [...prev];
        next[0] = { address: picked.address, lat: picked.lat, lng: picked.lng };
        return next;
      });
    }
  }, [picked]);

  // Xử lý mở màn hình tìm kiếm địa chỉ
  const openSearch = (field) =>
    navigation.navigate(NavigationName.AddressSearch, {
      field,
      returnTo: NavigationName.BookingCar,
    });

  // Xử lý thêm, sửa, xóa, đổi chỗ điểm đón
  const handleAddPickup = () => {
    if (pickups.length >= MAX_PICKUPS) {
      Alert.alert('Thông báo', `Tối đa ${MAX_PICKUPS} điểm đón.`);
      return;
    }
    openSearch('pick_1');
  };

  const handleRemovePickup = (idx) => {
    if (pickups.length <= 1) return; // Không cho xóa điểm đón chính khi chỉ còn một hàng
    setPickups((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSwapPickup = () => {
    if (pickups.length < 2) return;
    pickupTouched.current = true;
    setPickups((prev) => [prev[1], prev[0]]);
  };

  // Xử lý thêm, sửa, xóa, đổi chỗ điểm đến
  const handleAddDestination = () => {
    if (destinations.length >= MAX_DESTINATIONS) {
      Alert.alert('Thông báo', `Tối đa ${MAX_DESTINATIONS} điểm đến.`);
      return;
    }
    const newIndex = destinations.length;
    openSearch(`dest_${newIndex}`);
  };

  const handleRemoveDestination = (idx) => {
    if (destinations.length <= 1) return;
    setDestinations((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSwapDestination = (idx) => {
    if (destinations.length <= 1) return;
    setDestinations((prev) => {
      const next = [...prev];
      const targetIdx = idx === 0 ? 1 : idx - 1;
      const tmp = next[idx];
      next[idx] = next[targetIdx];
      next[targetIdx] = tmp;
      return next;
    });
  };

  // Kiểm tra danh sách điểm đón và điểm đến đã đầy đủ toạ độ chưa
  const hasValidPickups = pickups.length > 0 && pickups.every((p) => p.lat != null && p.lng != null);
  const hasValidDestinations = destinations.length > 0 && destinations.every((d) => d.lat != null && d.lng != null);

  // Gọi quote có debounce khi danh sách điểm đón hoặc điểm đến thay đổi
  useEffect(() => {
    if (!hasValidPickups || !hasValidDestinations) {
      setQuotesByCar({});
      setQuoteSummary(null);
      setCurrentPolylines([]);
      setIsQuoting(false);
      return;
    }

    if (quoteTimer.current) {
      clearTimeout(quoteTimer.current);
    }

    setIsQuoting(true);

    quoteTimer.current = setTimeout(async () => {
      const myReqId = ++quoteRequestId.current;
      const { pickup: qPickup, stops: qStops, dropoff: qDropoff } = buildRoutePayload(pickups, destinations);

      try {
        const quoteResults = await Promise.all(
          CAR_TYPES.map((car) =>
            getQuote({
              pickup: { lat: qPickup.lat, lng: qPickup.lng },
              dropoff: { lat: qDropoff.lat, lng: qDropoff.lng },
              stops: qStops,
              carType: car.id,
            })
          )
        );

        if (myReqId !== quoteRequestId.current) return;

        const newQuotes = {};
        let summary = null;

        CAR_TYPES.forEach((car, index) => {
          const res = quoteResults[index];
          if (res?.data && res.data.fare != null) {
            newQuotes[car.id] = {
              fare: res.data.fare,
              multiplier: res.data.multiplier,
              surgeNames: res.data.surgeNames,
              routePolylines: res.data.routePolylines,
            };
            if (!summary) {
              summary = {
                distanceKm: res.data.distanceKm,
                durationMin: res.data.durationMin,
                stopsCount: res.data.stopsCount,
                stopFeeTotal: res.data.stopFeeTotal,
                routePolylines: res.data.routePolylines,
              };
            }
          }
        });

        setQuotesByCar(newQuotes);
        setQuoteSummary(summary);

        const activePolys = newQuotes[selectedCar]?.routePolylines ?? summary?.routePolylines;
        if (activePolys) {
          setCurrentPolylines(activePolys);
        }
      } catch (err) {
        if (myReqId === quoteRequestId.current) {
          setQuotesByCar({});
          setQuoteSummary(null);
        }
      } finally {
        if (myReqId === quoteRequestId.current) {
          setIsQuoting(false);
        }
      }
    }, 300);

    return () => {
      if (quoteTimer.current) clearTimeout(quoteTimer.current);
    };
  }, [
    JSON.stringify(pickups),
    JSON.stringify(destinations),
    hasValidPickups,
    hasValidDestinations,
  ]);

  // Cập nhật đường đi khi người dùng chuyển loại xe
  useEffect(() => {
    const carPolys = quotesByCar[selectedCar]?.routePolylines;
    if (carPolys && carPolys.length > 0) {
      setCurrentPolylines(carPolys);
    }
  }, [selectedCar, quotesByCar]);

  // Trả về thông tin giá hiển thị cho từng loại xe
  const getCarPriceInfo = (carId) => {
    const quoteInfo = quotesByCar[carId];
    if (quoteInfo) {
      return {
        price: quoteInfo.fare,
        multiplier: quoteInfo.multiplier,
        surgeNames: quoteInfo.surgeNames,
        isLoaded: true,
      };
    }
    return {
      price: null,
      multiplier: 1.0,
      surgeNames: [],
      isLoaded: false,
    };
  };

  // Format hiển thị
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

  const confirmPicker = () => {
    setDate(tempDate);
    setShowPickerModal(false);
  };

  const handleBooking = async () => {
    if (isLoading) return;

    if (pickups.length === 0 || pickups.some((p) => !p.address.trim() || p.lat == null || p.lng == null)) {
      Alert.alert('Thông báo', 'Vui lòng nhập đầy đủ thông tin các điểm đón.');
      return;
    }

    if (destinations.length === 0 || destinations.some((d) => !d.address.trim() || d.lat == null || d.lng == null)) {
      Alert.alert('Thông báo', 'Vui lòng nhập đầy đủ địa chỉ cho các điểm đến.');
      return;
    }

    if (date.getTime() < Date.now() - 5 * 60 * 1000) {
      Alert.alert('Thông báo', 'Thời gian đón không được ở quá khứ.');
      return;
    }

    const selectedPriceInfo = getCarPriceInfo(selectedCar);
    const localEstimatedPrice = selectedPriceInfo.price;

    const { pickup: finalPickup, stops: finalStops, dropoff: finalDropoff } = buildRoutePayload(pickups, destinations);

    setIsLoading(true);
    const { data, error } = await createBooking({
      service_type: 'car',
      car_type: selectedCar,
      pickup_address: finalPickup.address.trim(),
      dropoff_address: finalDropoff.address.trim(),
      pickup_lat: finalPickup.lat,
      pickup_lng: finalPickup.lng,
      dropoff_lat: finalDropoff.lat,
      dropoff_lng: finalDropoff.lng,
      stops: finalStops,
      scheduled_at: date.toISOString(),
      payment_method: paymentMethod,
      note: note.trim() || null,
    });
    setIsLoading(false);

    if (error) {
      // Xử lý các mã lỗi đặc thù theo quy ước PROMPT 8
      if (error.code === 'INVALID_STOP') {
        Alert.alert('Điểm dừng không hợp lệ', error.message || 'Điểm dừng quá gần điểm liền kề, vui lòng chọn điểm khác');
        return;
      }
      if (error.code === 'STOPS_TOO_MANY') {
        Alert.alert('Quá số lượng điểm dừng', error.message || `Tối đa ${MAX_PICKUPS} điểm đón và ${MAX_DESTINATIONS} điểm đến`);
        return;
      }
      if (
        error.message?.includes('Không tìm thấy tuyến đường hợp lệ giữa các điểm') ||
        error.message?.includes('Không tìm thấy tuyến đường hợp lệ')
      ) {
        Alert.alert(
          'Không tìm thấy tuyến đường',
          'Không tìm được đường đi giữa các điểm, vui lòng đổi địa chỉ'
        );
        return;
      }

      const isServer400 =
        error.status === 400 ||
        error.code === 'INSUFFICIENT_WALLET_BALANCE' ||
        error.message?.includes('Số dư ví') ||
        error.message?.includes('không đủ để đặt chuyến');

      let title = 'Đặt xe thất bại';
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

    const handleSuccessNav = () => {
      if (data?.id) {
        navigation.replace(NavigationName.TripTracking, { bookingId: data.id });
      } else {
        navigation.goBack();
      }
    };

    // Trên nền tảng Web, Alert.alert không kích hoạt callback onPress, nên chuyển màn hình ngay lập tức
    if (Platform.OS === 'web') {
      handleSuccessNav();
      return;
    }

    if (localEstimatedPrice && serverPrice !== localEstimatedPrice) {
      Alert.alert(
        'Giá cước đã cập nhật',
        `Giá cước chính thức của chuyến đi là ${formatVND(serverPrice)} (giá ước tính trước đó: ${formatVND(localEstimatedPrice)}). Bạn đã gửi yêu cầu đặt xe thành công.`,
        [{ text: 'Đồng ý', onPress: handleSuccessNav }]
      );
    } else {
      Alert.alert('Thành công', `Đã gửi yêu cầu đặt xe thành công. Giá cước: ${formatVND(serverPrice)}.`, [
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
          <Ionicons name="arrow-back" size={24} color="#1E293B" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>DrivePlus</Text>
        <View style={styles.headerRightPlaceholder} />
      </View>

      {/* Bản đồ Goong (cố định, không cuộn) */}
      <View style={styles.mapContainer}>
        <GoongMap
          pickups={pickups.filter((p) => p.lat != null && p.lng != null)}
          destinations={destinations.filter((d) => d.lat != null && d.lng != null)}
          userLocation={liveUserCoord}
          followUser={!pickupTouched.current}
          routeLine={currentPolylines}
          style={styles.map}
        />
        {quoteSummary && (
          <View style={styles.routeChip}>
            <Text style={styles.routeChipText}>
              {quoteSummary.durationMin != null ? `${quoteSummary.durationMin} phút • ` : ''}
              {String(quoteSummary.distanceKm).replace('.', ',')} km
            </Text>
          </View>
        )}
      </View>

      <ScrollView
        style={styles.container}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Location Box kiểu Xanh SM */}
        <View style={styles.locationCard}>
          <View style={styles.indicatorCol}>
            <View style={styles.greenDot} />
            <View style={styles.dashedLine} />
            <View style={styles.orangeDot} />
          </View>
          <View style={styles.inputCol}>
            {/* Danh sách điểm đón */}
            <View style={styles.pickListContainer}>
              {pickups.map((pick, idx) => {
                const label = idx === 0 ? 'A' : 'B';
                const isOnlyOne = pickups.length === 1;
                return (
                  <View key={`pick_row_${idx}`} style={styles.pickupRow}>
                    {/* (a) Huy hiệu chữ A, B màu xanh lá */}
                    <View style={styles.pickupBadge}>
                      <Text style={styles.pickupBadgeText}>{label}</Text>
                    </View>

                    {/* (b) Địa chỉ rút gọn một dòng */}
                    <TouchableOpacity
                      style={styles.destTextBtn}
                      onPress={() => openSearch(idx === 0 ? 'pick_0' : 'pick_1')}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[styles.destAddressText, !pick.address && { color: '#94A3B8' }]}
                        numberOfLines={1}
                      >
                        {pick.address || (idx === 0 ? 'Nhập điểm đón chính' : 'Nhập điểm đón thêm')}
                      </Text>
                    </TouchableOpacity>

                    {/* (c) Biểu tượng hoán đổi A và B */}
                    {pickups.length > 1 && (
                      <TouchableOpacity
                        style={styles.destActionBtn}
                        onPress={handleSwapPickup}
                        activeOpacity={0.6}
                      >
                        <Ionicons name="swap-vertical" size={18} color="#16A34A" />
                      </TouchableOpacity>
                    )}

                    {/* (d) Nút bên phải: cộng khi chỉ có 1 dòng, trừ ở dòng 2 */}
                    {isOnlyOne ? (
                      <TouchableOpacity
                        style={styles.destActionBtn}
                        onPress={handleAddPickup}
                        activeOpacity={0.6}
                      >
                        <Ionicons name="add-circle" size={22} color="#16A34A" />
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        style={styles.destActionBtn}
                        onPress={() => handleRemovePickup(idx)}
                        disabled={idx === 0}
                        activeOpacity={0.6}
                      >
                        {idx > 0 && <Ionicons name="remove-circle-outline" size={22} color="#EF4444" />}
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
            </View>

            <View style={styles.divider} />

            {/* Danh sách điểm đến */}
            <View style={styles.destListContainer}>
              {destinations.map((dest, idx) => {
                const isOnlyOne = destinations.length === 1;
                return (
                  <View key={`dest_row_${idx}`} style={styles.destRow}>
                    {/* (a) Huy hiệu số thứ tự 1, 2 */}
                    <View style={styles.destBadge}>
                      <Text style={styles.destBadgeText}>{idx + 1}</Text>
                    </View>

                    {/* (b) Địa chỉ rút gọn một dòng */}
                    <TouchableOpacity
                      style={styles.destTextBtn}
                      onPress={() => openSearch(`dest_${idx}`)}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[styles.destAddressText, !dest.address && { color: '#94A3B8' }]}
                        numberOfLines={1}
                      >
                        {dest.address || `Nhập điểm đến ${idx + 1}`}
                      </Text>
                    </TouchableOpacity>

                    {/* (c) Biểu tượng tay cầm ba gạch để đổi chỗ */}
                    {destinations.length > 1 && (
                      <TouchableOpacity
                        style={styles.destActionBtn}
                        onPress={() => handleSwapDestination(idx)}
                        activeOpacity={0.6}
                      >
                        <Ionicons name="swap-vertical" size={18} color="#64748B" />
                      </TouchableOpacity>
                    )}

                    {/* (d) Nút bên phải: cộng khi chỉ có 1 dòng, trừ ở từng dòng khi có 2 dòng */}
                    {isOnlyOne ? (
                      <TouchableOpacity
                        style={styles.destActionBtn}
                        onPress={handleAddDestination}
                        activeOpacity={0.6}
                      >
                        <Ionicons name="add-circle" size={22} color="#2563EB" />
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        style={styles.destActionBtn}
                        onPress={() => handleRemoveDestination(idx)}
                        activeOpacity={0.6}
                      >
                        <Ionicons name="remove-circle-outline" size={22} color="#EF4444" />
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
            </View>
          </View>
        </View>

        {/* Ngày đón & Giờ đón */}
        <View style={styles.dateTimeRow}>
          <TouchableOpacity
            style={styles.dateTimeBtn}
            onPress={() => openPicker('date')}
            activeOpacity={0.7}
          >
            <View style={styles.dateTimeBtnLeft}>
              <Ionicons name="calendar-outline" size={18} color="#2563EB" />
              <Text style={styles.dateTimeBtnText}>{formatDateDisplay(date)}</Text>
            </View>
            <Ionicons name="chevron-down" size={16} color="#64748B" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.dateTimeBtn}
            onPress={() => openPicker('time')}
            activeOpacity={0.7}
          >
            <View style={styles.dateTimeBtnLeft}>
              <Ionicons name="time-outline" size={18} color="#2563EB" />
              <Text style={styles.dateTimeBtnText}>{formatTimeDisplay(date)}</Text>
            </View>
            <Ionicons name="chevron-down" size={16} color="#64748B" />
          </TouchableOpacity>
        </View>

        {/* Ghi chú */}
        <View style={styles.noteContainer}>
          <TextInput
            style={styles.noteInput}
            value={note}
            onChangeText={setNote}
            placeholder="Ghi chú cho tài xế (ví dụ: đón ở sảnh A)..."
            placeholderTextColor="#94A3B8"
          />
        </View>

        {/* Danh sách chọn xe */}
        <Text style={styles.sectionTitle}>Chọn xe</Text>

        <View style={styles.carList}>
          {CAR_TYPES.map((item) => {
            const isSelected = selectedCar === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                style={[styles.carCard, isSelected && styles.carCardSelected]}
                onPress={() => setSelectedCar(item.id)}
                activeOpacity={0.8}
              >
                <Image
                  source={{ uri: item.image }}
                  style={styles.carImage}
                  resizeMode="contain"
                />

                <View style={styles.carInfo}>
                  <Text style={styles.carName}>{item.name}</Text>
                  <View style={styles.carMeta}>
                    <Ionicons name="time-outline" size={12} color="#64748B" />
                    <Text style={styles.metaText}>{item.time}</Text>
                    <Text style={styles.metaDot}>•</Text>
                    <Ionicons
                      name={item.id === 'motorbike' ? 'bicycle-outline' : item.id === '7seats' ? 'people-outline' : 'person-outline'}
                      size={12}
                      color="#64748B"
                    />
                    <Text style={styles.metaText}>{item.category}</Text>
                  </View>
                </View>

                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.carPrice}>
                    {(() => {
                      if (isQuoting) return 'Đang tính giá...';
                      const info = getCarPriceInfo(item.id);
                      if (info.isLoaded && info.price != null) {
                        return formatVND(info.price);
                      }
                      if (!hasValidDestinations) return 'Đang tính giá';
                      return 'Đang tính giá...';
                    })()}
                  </Text>
                  {!isQuoting && getCarPriceInfo(item.id).multiplier > 1 && (
                    <Text style={{ fontSize: 10, color: '#DC2626', fontWeight: '500', marginTop: 2 }}>
                      x{getCarPriceInfo(item.id).multiplier} cao điểm
                    </Text>
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Phương thức thanh toán */}
        <View style={{ marginHorizontal: 16, marginTop: 12 }}>
          <PaymentMethodPicker
            value={paymentMethod}
            onChange={setPaymentMethod}
            amount={getCarPriceInfo(selectedCar).price || 0}
          />
        </View>
      </ScrollView>

      {/* Button Đặt xe */}
      <View style={styles.footer}>
        <TouchableOpacity
          style={styles.submitButton}
          onPress={handleBooking}
          disabled={isLoading}
          activeOpacity={0.85}
        >
          <Text style={styles.submitButtonText}>
            {isLoading ? 'Đang gửi...' : 'Đặt xe ngay'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Modal Date / Time Picker iOS */}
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
              <TouchableOpacity onPress={confirmPicker}>
                <Text style={styles.modalDoneText}>Xong</Text>
              </TouchableOpacity>
            </View>

            {Platform.OS === 'web' ? (
              <WebDateTimePicker
                value={tempDate}
                mode={pickerMode}
                onChange={(next) => setTempDate(next)}
              />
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
    </SafeAreaView>
  );
}