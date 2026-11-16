import React, { useState, useEffect, useRef } from 'react';import {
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
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { styles } from './BookingCarScreen.styles';
import NavigationName from '../constants/NavigationName';
import { createBooking, getQuote, formatErrorMessage } from '../services/bookingService';
import { getDirections } from '../services/goongService';
import { calculateFare, formatPrice } from '../utils/pricing';
import { getCurrentPlace } from '../services/locationService';
import GoongMap from '../components/GoongMap';
import PaymentMethodPicker from '../components/PaymentMethodPicker';
import PreferredDriverBanner from '../components/PreferredDriverBanner';

const CAR_TYPES = [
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
  {
    id: '16seats',
    name: 'Xe 16 chỗ',
    time: '15 phút',
    category: 'Nhóm đông',
    price: '120.000đ',
    image: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?w=150&auto=format&fit=crop&q=60',
  },
  {
    id: 'luxury',
    name: 'Xe Cao cấp',
    time: '10 phút',
    category: 'Luxury',
    price: '85.000đ',
    image: 'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?w=150&auto=format&fit=crop&q=60',
  },
];

export default function BookingCarScreen() {
  const navigation = useNavigation();
  const route = useRoute(); // nhận địa chỉ từ màn tìm địa chỉ và tài xế quen

  // Đặt riêng cho một tài xế yêu thích (từ màn Tài xế quen); null = điều phối thường
  const [preferredDriver, setPreferredDriver] = useState(route.params?.preferredDriver ?? null);
  const routeDriver = route.params?.preferredDriver;
  useEffect(() => {
    if (routeDriver) setPreferredDriver(routeDriver);
  }, [routeDriver]);

  const [pickup, setPickup] = useState('Vị trí của bạn');
  const [destination, setDestination] = useState('');
  const [selectedCar, setSelectedCar] = useState('4seats');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [isLoading, setIsLoading] = useState(false);
  const [pickupCoord, setPickupCoord] = useState(null);
  const [destCoord, setDestCoord] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null); // { distanceKm, durationMin }
  const [quotesByCar, setQuotesByCar] = useState({}); // { [carId]: { fare, multiplier, surgeNames, isEstimated } }
  const pickupTouched = useRef(false); // true khi người dùng tự chọn điểm đón

  // Date & Time states
  const [date, setDate] = useState(new Date());
  const [tempDate, setTempDate] = useState(new Date());
  const [pickerMode, setPickerMode] = useState('date');
  const [showPickerModal, setShowPickerModal] = useState(false);

  // Khi đã chọn đủ 2 điểm thì tính quãng đường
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

  // Lấy báo giá từ backend (/bookings/quote) cho các loại xe khi có đủ điểm đón/đến
  useEffect(() => {
    if (!pickupCoord || !destCoord) {
      setQuotesByCar({});
      return;
    }
    let cancelled = false;

    CAR_TYPES.forEach((car) => {
      getQuote({
        pickup: pickupCoord,
        dropoff: destCoord,
        carType: car.id,
        distanceKm: routeInfo?.distanceKm,
      }).then(({ data, error }) => {
        if (cancelled) return;
        if (data && data.fare != null) {
          setQuotesByCar((prev) => ({
            ...prev,
            [car.id]: {
              fare: data.fare,
              multiplier: data.multiplier,
              surgeNames: data.surgeNames,
              isEstimated: false,
            },
          }));
        } else {
          // Dự phòng khi backend không trả lời được: tính giá ước tính tại app
          const fallbackFare = routeInfo?.distanceKm
            ? calculateFare(routeInfo.distanceKm, car.id)
            : Number(car.price.replace(/\D/g, '') || 0);
          setQuotesByCar((prev) => ({
            ...prev,
            [car.id]: {
              fare: fallbackFare,
              multiplier: 1.0,
              surgeNames: [],
              isEstimated: true,
            },
          }));
        }
      });
    });

    return () => {
      cancelled = true;
    };
  }, [pickupCoord?.lat, pickupCoord?.lng, destCoord?.lat, destCoord?.lng, routeInfo?.distanceKm]);

  // Trả về thông tin giá của xe: ưu tiên quote từ server, fallback về calculateFare
  const getCarPriceInfo = (carId) => {
    const quoteInfo = quotesByCar[carId];
    if (quoteInfo) {
      return {
        price: quoteInfo.fare,
        isEstimated: quoteInfo.isEstimated,
        multiplier: quoteInfo.multiplier,
        surgeNames: quoteInfo.surgeNames,
      };
    }
    if (routeInfo?.distanceKm) {
      return {
        price: calculateFare(routeInfo.distanceKm, carId),
        isEstimated: true,
        multiplier: 1.0,
        surgeNames: [],
      };
    }
    const defaultPrice = Number(CAR_TYPES.find((c) => c.id === carId)?.price.replace(/\D/g, '') || 0);
    return {
      price: defaultPrice,
      isEstimated: true,
      multiplier: 1.0,
      surgeNames: [],
    };
  };

    // Lấy vị trí hiện tại làm điểm đón mặc định
  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Có toạ độ là hiện ghim ngay, chưa cần chờ địa chỉ chữ
      const { data } = await getCurrentPlace((coords) => {
        if (cancelled || pickupTouched.current) return;
        setPickupCoord(coords);
      });
      if (cancelled || !data || pickupTouched.current) return;
      setPickup(data.address);
      setPickupCoord({ lat: data.lat, lng: data.lng });
    })();
    
    return () => {
      cancelled = true;
    };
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

  const openSearch = (field) =>
    navigation.navigate(NavigationName.AddressSearch, {
      field,
      returnTo: NavigationName.BookingCar,
    });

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

    const selectedPriceInfo = getCarPriceInfo(selectedCar);
    const localEstimatedPrice = selectedPriceInfo.price;

    setIsLoading(true);
    const { data, error } = await createBooking({
      service_type: 'car',
      car_type: selectedCar,
      pickup_address: pickup.trim(),
      dropoff_address: destination.trim(),
      pickup_lat: pickupCoord?.lat ?? null,
      pickup_lng: pickupCoord?.lng ?? null,
      dropoff_lat: destCoord?.lat ?? null,
      dropoff_lng: destCoord?.lng ?? null,
      scheduled_at: date.toISOString(),
      payment_method: paymentMethod,
      note: note.trim() || null,
      preferred_driver_id: preferredDriver?.driver_id ?? null,
    });
    setIsLoading(false);

    if (error) {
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
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >

        <PreferredDriverBanner driver={preferredDriver} onClear={() => setPreferredDriver(null)} />

        {/* Location Box */}
        <View style={styles.locationCard}>
          <View style={styles.indicatorCol}>
            <View style={styles.blueDot} />
            <View style={styles.dashedLine} />
            <View style={styles.orangeDot} />
          </View>
          <View style={styles.inputCol}>
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Điểm đón</Text>
              <TouchableOpacity onPress={() => openSearch('pickup')} activeOpacity={0.7}>
                <Text style={styles.textInput} numberOfLines={1}>
                  {pickup || 'Nhập điểm đón'}
                </Text>
              </TouchableOpacity>
            </View>
            <View style={styles.divider} />
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Điểm đến</Text>
              <TouchableOpacity onPress={() => openSearch('destination')} activeOpacity={0.7}>
                <Text
                  style={[styles.textInput, !destination && { color: '#94A3B8' }]}
                  numberOfLines={1}
                >
                  {destination || 'Nhập điểm đến'}
                </Text>
              </TouchableOpacity>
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
                    {item.id === 'luxury' ? (
                      <Ionicons name="diamond-outline" size={12} color="#64748B" />
                    ) : item.id === '16seats' ? (
                      <Ionicons name="people-outline" size={12} color="#64748B" />
                    ) : (
                      <Ionicons name="person-outline" size={12} color="#64748B" />
                    )}
                    <Text style={styles.metaText}>{item.category}</Text>
                  </View>
                </View>

                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.carPrice}>
                    {routeInfo || quotesByCar[item.id]
                      ? formatPrice(getCarPriceInfo(item.id).price)
                      : item.price}
                  </Text>
                  {(routeInfo || quotesByCar[item.id]) && getCarPriceInfo(item.id).isEstimated && (
                    <Text style={{ fontSize: 10, color: '#F59E0B', fontWeight: '500', marginTop: 2 }}>
                      Giá ước tính
                    </Text>
                  )}
                  {(routeInfo || quotesByCar[item.id]) && !getCarPriceInfo(item.id).isEstimated && getCarPriceInfo(item.id).multiplier > 1 && (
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
        <View style={{ marginHorizontal: 16 }}>
          <PaymentMethodPicker
            value={paymentMethod}
            onChange={setPaymentMethod}
            amount={getCarPriceInfo(selectedCar).price}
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
    </SafeAreaView>
  );
}