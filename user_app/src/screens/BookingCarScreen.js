import React, { useState, useEffect, useRef } from 'react';import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Image,
  SafeAreaView,
  Modal,
  Platform,
  StyleSheet,
  Alert,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { styles } from './BookingCarScreen.styles';
import NavigationName from '../constants/NavigationName';
import { createBooking } from '../services/bookingService';
import { getDirections } from '../services/goongService';
import { calculateFare, formatPrice } from '../utils/pricing';
import { getCurrentPlace } from '../services/locationService';
import GoongMap from '../components/GoongMap';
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
  const route = useRoute(); // chỉ dùng để nhận dữ liệu từ màn tìm địa chỉ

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
  const [paymentMethod, setPaymentMethod] = useState('Tiền mặt');
  const [isLoading, setIsLoading] = useState(false);
  const [pickupCoord, setPickupCoord] = useState(null);
  const [destCoord, setDestCoord] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null); // { distanceKm, durationMin }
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

    const car = CAR_TYPES.find((c) => c.id === selectedCar);

    setIsLoading(true);
    const { data: createdBooking, error } = await createBooking({
      service_type: 'car',
      pickup_address: pickup.trim(),
      dropoff_address: destination.trim(),
      pickup_lat: pickupCoord?.lat ?? null,
      pickup_lng: pickupCoord?.lng ?? null,
      dropoff_lat: destCoord?.lat ?? null,
      dropoff_lng: destCoord?.lng ?? null,
      scheduled_at: date.toISOString(),
      car_type: selectedCar,
      note: note.trim() || null,
      payment_method: paymentMethod,
      estimated_price: routeInfo
        ? calculateFare(routeInfo.distanceKm, selectedCar)
        : Number(car.price.replace(/\D/g, '')),
      distance_km: routeInfo?.distanceKm ?? null,
      preferred_driver_id: preferredDriver?.driver_id ?? null,
    });
    setIsLoading(false);

    if (error) {
      Alert.alert('Đặt xe thất bại', error.message);
      return;
    }

    Alert.alert('Thành công', 'Đã gửi yêu cầu đặt xe.', [
      { text: 'Để sau', style: 'cancel', onPress: () => navigation.goBack() },
      {
        text: 'Theo dõi chuyến',
        onPress: () =>
          createdBooking?.id
            ? navigation.replace(NavigationName.TripTracking, { bookingId: createdBooking.id })
            : navigation.goBack(),
      },
    ]);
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

                <Text style={styles.carPrice}>
                  {routeInfo
                    ? formatPrice(calculateFare(routeInfo.distanceKm, item.id))
                    : item.price}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Phương thức thanh toán & Khuyến mãi */}
        <View style={styles.bottomRow}>
          <TouchableOpacity style={styles.actionBtn}>
            <MaterialCommunityIcons name="cash" size={20} color="#2563EB" />
            <Text style={styles.actionBtnText}>{paymentMethod}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionBtn}>
            <Ionicons name="pricetag-outline" size={18} color="#EA580C" />
            <Text style={styles.actionBtnText}>Khuyến mãi</Text>
            <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
          </TouchableOpacity>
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