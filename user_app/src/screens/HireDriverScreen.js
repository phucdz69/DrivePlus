import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Image,
  SafeAreaView,
  Switch,
  Modal,
  Platform,
  StyleSheet,
  Alert,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons, FontAwesome, MaterialIcons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { styles } from './HireDriverScreen.styles';
import NavigationName from '../constants/NavigationName';
import GoongMap from '../components/GoongMap';
import PreferredDriverBanner from '../components/PreferredDriverBanner';
import { listFavoriteDrivers } from '../services/favoriteDriverService';
import { createBooking } from '../services/bookingService';
import { getDirections } from '../services/goongService';
import { useCurrentPickup } from '../hooks/useCurrentPickup';

const DRIVERS = [
  {
    id: 'driver_1',
    name: 'Trần Văn A',
    rating: 4.9,
    license: 'Hạng B2',
    eta: '3',
    distance: '0.8km',
    isPropose: true,
    avatar: '',
  },
  {
    id: 'driver_2',
    name: 'Nguyễn Tuấn B',
    rating: 4.8,
    license: 'Hạng C',
    eta: '5',
    distance: '1.5km',
    isPropose: false,
    avatar: '',
  },
];

export default function HireDriverScreen() {
  const navigation = useNavigation();
  const route = useRoute(); // chỉ dùng để nhận dữ liệu từ màn tìm địa chỉ

  // Đặt riêng cho một tài xế yêu thích (từ màn Tài xế quen); null = điều phối thường
  const [preferredDriver, setPreferredDriver] = useState(route.params?.preferredDriver ?? null);
  const routeDriver = route.params?.preferredDriver;
  useEffect(() => {
    if (routeDriver) setPreferredDriver(routeDriver);
  }, [routeDriver]);
  const [favorites, setFavorites] = useState([]); // tài xế yêu thích thật (khác danh sách mẫu bên dưới)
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
  const [selectedDriver, setSelectedDriver] = useState('driver_1');

  // Toggle states
  const [hasAlcohol, setHasAlcohol] = useState(false);
  const [hasChildren, setHasChildren] = useState(false);
  const [hasPregnant, setHasPregnant] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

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

    const driver = DRIVERS.find((d) => d.id === selectedDriver);

    setIsLoading(true);
    const { data: createdBooking, error } = await createBooking({
      service_type: 'hire_driver',
      pickup_address: pickup.trim(),
      dropoff_address: destination.trim(),
      pickup_lat: pickupCoord?.lat ?? null,
      pickup_lng: pickupCoord?.lng ?? null,
      dropoff_lat: destCoord?.lat ?? null,
      dropoff_lng: destCoord?.lng ?? null,
      distance_km: routeInfo?.distanceKm ?? null,
      scheduled_at: date.toISOString(),
      preferred_driver_id: preferredDriver?.driver_id ?? null,
      payment_method: 'Tiền mặt',
      estimated_price: 250000,
      details: {
        // Tài xế mẫu, chưa phải tài xế thật trong database
        mock_driver_id: preferredDriver ? null : (driver?.id ?? null),
        driver_name: preferredDriver?.full_name ?? driver?.name ?? null,
        driver_license: preferredDriver ? null : (driver?.license ?? null),
        support: {
          alcohol: hasAlcohol,
          children: hasChildren,
          pregnant: hasPregnant,
        },
      },
    });
    setIsLoading(false);

    if (error) {
      Alert.alert('Thuê tài xế thất bại', error.message);
      return;
    }

    Alert.alert('Thành công', 'Đã gửi yêu cầu thuê tài xế.', [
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
          {activeTab === 'nearest' && DRIVERS.map((item) => {
            const isSelected = selectedDriver === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                style={[styles.driverCard, isSelected && styles.driverCardSelected]}
                onPress={() => setSelectedDriver(item.id)}
                activeOpacity={0.8}
              >
                {item.isPropose && (
                  <View style={styles.badgePropose}>
                    <Text style={styles.badgeText}>Đề xuất</Text>
                  </View>
                )}

                <Image source={{ uri: item.avatar }} style={styles.avatar} />

                <View style={styles.driverInfo}>
                  <Text style={styles.driverName}>{item.name}</Text>
                  <View style={styles.metaRow}>
                    <FontAwesome name="star" size={13} color="#F59E0B" />
                    <Text style={styles.ratingText}>{item.rating}</Text>
                    <Text style={styles.metaDot}>•</Text>
                    <Text style={styles.licenseText}>{item.license}</Text>
                  </View>
                </View>

                <View style={styles.distanceCol}>
                  <View style={styles.etaRow}>
                    <Text style={styles.etaTime}>{item.eta}</Text>
                    <Text style={styles.etaUnit}>phút</Text>
                  </View>
                  <Text style={styles.distanceText}>cách {item.distance}</Text>
                </View>
              </TouchableOpacity>
            );
          })}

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
            <Text style={styles.priceLabel}>Tổng chi phí dự kiến</Text>
            <Text style={styles.priceValue}>250.000đ</Text>
          </View>
          <TouchableOpacity style={styles.paymentBadge}>
            <MaterialCommunityIcons name="cash" size={16} color="#0047FF" />
            <Text style={styles.paymentText}>Tiền mặt</Text>
          </TouchableOpacity>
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