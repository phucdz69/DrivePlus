import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Switch,
  Modal,
  Platform,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, FontAwesome5 } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { styles } from './AirportRideScreen.styles';
import NavigationName from '../constants/NavigationName';
import GoongMap from '../components/GoongMap';
import PaymentMethodPicker from '../components/PaymentMethodPicker';
import PreferredDriverBanner from '../components/PreferredDriverBanner';
import { calculateFare, formatPrice } from '../utils/pricing';
import { createBooking, getQuote, formatErrorMessage } from '../services/bookingService';
import { getDirections } from '../services/goongService';
import { useCurrentPickup } from '../hooks/useCurrentPickup';
import {
  AIRPORTS,
  DEFAULT_AIRPORT,
  findNearestAirport,
  airportLabel,
} from '../data/airports';

export default function AirportRideScreen() {
  const navigation = useNavigation();
  const route = useRoute(); // nhận địa chỉ từ màn tìm địa chỉ và tài xế quen

  // Đặt riêng cho một tài xế yêu thích (từ màn Tài xế quen); null = điều phối thường
  const [preferredDriver, setPreferredDriver] = useState(route.params?.preferredDriver ?? null);
  const routeDriver = route.params?.preferredDriver;
  useEffect(() => {
    if (routeDriver) setPreferredDriver(routeDriver);
  }, [routeDriver]);

  // Sân bay: mặc định theo GPS (sân bay gần nhất), người dùng đổi được
  const [selectedAirport, setSelectedAirport] = useState(DEFAULT_AIRPORT);
  const [nearest, setNearest] = useState(null); // { airport, distanceKm }
  const airportTouched = useRef(false); // true khi người dùng tự chọn sân bay

  // 'departure' = đi ra sân bay, 'arrival' = đón từ sân bay về
  const [direction, setDirection] = useState('departure');

  // Địa chỉ của khách (đầu còn lại của chuyến, không phải sân bay)
  const [place, setPlace] = useState({ address: '', lat: null, lng: null });
  const placeTouched = useRef(false); // true khi người dùng tự chọn địa chỉ

  const [routeInfo, setRouteInfo] = useState(null); // { distanceKm, durationMin, polyline }

  // Date & Time states
  const [date, setDate] = useState(new Date());
  const [tempDate, setTempDate] = useState(new Date());
  const [pickerMode, setPickerMode] = useState('date');
  const [showPickerModal, setShowPickerModal] = useState(false);

  // Số hiệu chuyến bay & Loại xe
  const [flightNumber, setFlightNumber] = useState('');
  const [carType, setCarType] = useState('4seats');

  // Tùy chọn bổ sung
  const [bulkyLuggage, setBulkyLuggage] = useState(false);
  const [parkingFeeIncluded, setParkingFeeIncluded] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [isLoading, setIsLoading] = useState(false);

  // Modal Sân bay
  const [showAirportModal, setShowAirportModal] = useState(false);
  const [searchAirportText, setSearchAirportText] = useState('');

  const isDeparture = direction === 'departure';

  // GPS: vừa điền địa chỉ của khách, vừa tìm sân bay gần nhất
  useCurrentPickup({
    shouldSkip: () => false,
    onCoords: (coords) => {
      const found = findNearestAirport(coords.lat, coords.lng);
      setNearest(found);
      if (!airportTouched.current) setSelectedAirport(found.airport);
      if (!placeTouched.current) {
        setPlace((p) => ({ ...p, lat: coords.lat, lng: coords.lng }));
      }
    },
    onAddress: (address, coords) => {
      if (!placeTouched.current) {
        setPlace({ address, lat: coords.lat, lng: coords.lng });
      }
    },
  });

  // Nhận địa chỉ được chọn từ màn tìm địa chỉ
  const picked = route.params?.pickedPlace;
  useEffect(() => {
    if (!picked) return;
    placeTouched.current = true;
    setPlace({ address: picked.address, lat: picked.lat, lng: picked.lng });
  }, [picked]);

  // Toạ độ 2 đầu của chuyến (giữ nguyên tham chiếu khi dữ liệu không đổi)
  const placeCoord = useMemo(
    () => (place.lat != null ? { lat: place.lat, lng: place.lng } : null),
    [place.lat, place.lng]
  );
  const airportCoord = useMemo(
    () => ({ lat: selectedAirport.lat, lng: selectedAirport.lng }),
    [selectedAirport]
  );
  const pickupCoord = isDeparture ? placeCoord : airportCoord;
  const destCoord = isDeparture ? airportCoord : placeCoord;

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

  // Báo giá từ server backend (/bookings/quote)
  const [quote, setQuote] = useState(null); // { fare, multiplier, surgeNames, isEstimated }

  useEffect(() => {
    if (!pickupCoord || !destCoord) {
      setQuote(null);
      return;
    }
    let cancelled = false;

    getQuote({
      pickup: pickupCoord,
      dropoff: destCoord,
      carType,
      distanceKm: routeInfo?.distanceKm,
    }).then(({ data, error }) => {
      if (cancelled) return;
      if (data && data.fare != null) {
        setQuote({
          fare: data.fare,
          multiplier: data.multiplier,
          surgeNames: data.surgeNames,
          isEstimated: false,
        });
      } else {
        // Fallback khi backend không trả lời được
        const fallbackFare = routeInfo?.distanceKm
          ? calculateFare(routeInfo.distanceKm, carType)
          : null;
        setQuote({
          fare: fallbackFare,
          multiplier: 1.0,
          surgeNames: [],
          isEstimated: true,
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [pickupCoord, destCoord, carType, routeInfo?.distanceKm]);

  const currentPrice =
    quote?.fare ?? (routeInfo?.distanceKm ? calculateFare(routeInfo.distanceKm, carType) : null);
  const isEstimatedPrice = quote ? quote.isEstimated : true;

  const openPlaceSearch = () =>
    navigation.navigate(NavigationName.AddressSearch, {
      field: isDeparture ? 'pickup' : 'destination',
      returnTo: NavigationName.AirportRide,
    });

  const openAirportModal = () => setShowAirportModal(true);

  // Chữ hiển thị ở 2 ô: một bên là sân bay, một bên là địa chỉ của khách
  const airportText = airportLabel(selectedAirport);
  const pickupText = isDeparture ? place.address : airportText;
  const dropoffText = isDeparture ? airportText : place.address;
  const onPressPickup = isDeparture ? openPlaceSearch : openAirportModal;
  const onPressDropoff = isDeparture ? openAirportModal : openPlaceSearch;

  // Lọc sân bay trong danh sách
  const filteredAirports = useMemo(() => {
    const q = searchAirportText.trim().toLowerCase();
    if (!q) return AIRPORTS.filter((a) => a.code !== nearest?.airport.code);
    return AIRPORTS.filter(
      (a) =>
        a.city.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.code.toLowerCase().includes(q)
    );
  }, [searchAirportText, nearest]);

  // Format Date & Time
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

  const handleSelectAirport = (airport) => {
    airportTouched.current = true;
    setSelectedAirport(airport);
    setShowAirportModal(false);
    setSearchAirportText('');
  };

  const handleBooking = async () => {
    if (isLoading) return;

    if (!place.address.trim()) {
      Alert.alert('Thông báo', isDeparture ? 'Vui lòng nhập điểm đón.' : 'Vui lòng nhập điểm đến.');
      return;
    }
    if (date.getTime() < Date.now() - 5 * 60 * 1000) {
      Alert.alert('Thông báo', 'Thời gian đón không được ở quá khứ.');
      return;
    }

    const localEstimatedPrice = currentPrice;

    setIsLoading(true);
    const { data, error } = await createBooking({
      service_type: 'airport',
      car_type: carType,
      pickup_address: pickupText.trim(),
      dropoff_address: dropoffText.trim(),
      pickup_lat: pickupCoord?.lat ?? null,
      pickup_lng: pickupCoord?.lng ?? null,
      dropoff_lat: destCoord?.lat ?? null,
      dropoff_lng: destCoord?.lng ?? null,
      scheduled_at: date.toISOString(),
      payment_method: paymentMethod,
      preferred_driver_id: preferredDriver?.driver_id ?? null,
      details: {
        airport_code: selectedAirport.code,
        airport_name: selectedAirport.name,
        airport_city: selectedAirport.city,
        direction, // 'departure' = đến sân bay, 'arrival' = đón từ sân bay
        flight_number: flightNumber.trim() || null,
        bulky_luggage: bulkyLuggage,
        parking_fee_included: parkingFeeIncluded,
      },
    });
    setIsLoading(false);

    if (error) {
      const isServer400 =
        error.status === 400 ||
        error.code === 'INSUFFICIENT_WALLET_BALANCE' ||
        error.message?.includes('Số dư ví') ||
        error.message?.includes('không đủ để đặt chuyến');

      let title = 'Đặt xe sân bay thất bại';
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
        `Giá cước chính thức của chuyến sân bay là ${formatVND(serverPrice)} (giá ước tính trước đó: ${formatVND(localEstimatedPrice)}). Bạn đã gửi yêu cầu thành công.`,
        [{ text: 'Đồng ý', onPress: handleSuccessNav }]
      );
    } else {
      Alert.alert('Thành công', `Đã gửi yêu cầu đặt xe sân bay thành công. Giá cước: ${formatVND(serverPrice)}.`, [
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
        <Text style={styles.headerTitle}>Xe sân bay</Text>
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
        {/* Sân bay đã chọn & Nút Thay đổi */}
        <View style={styles.airportCard}>
          <View style={styles.airportLeft}>
            <View style={styles.airportIconBox}>
              <Ionicons name="airplane" size={22} color="#FFFFFF" />
            </View>
            <View style={styles.airportTextGroup}>
              <Text style={styles.airportSubTitle}>
                {nearest && selectedAirport.code === nearest.airport.code
                  ? 'Sân bay gần bạn nhất'
                  : 'Sân bay đã chọn'}
              </Text>
              <Text style={styles.airportName}>
                {selectedAirport.name} ({selectedAirport.code})
              </Text>
            </View>
          </View>
          <TouchableOpacity style={styles.changeAirportBtn} onPress={openAirportModal}>
            <Ionicons name="swap-horizontal" size={18} color="#0047FF" />
            <Text style={styles.changeAirportText}>Thay đổi</Text>
          </TouchableOpacity>
        </View>

        {/* 2 Chiều: Chiều đi / Chiều về */}
        <View style={styles.directionRow}>
          <TouchableOpacity
            style={[
              styles.directionCard,
              direction === 'departure' && styles.directionCardActive,
            ]}
            onPress={() => setDirection('departure')}
            activeOpacity={0.8}
          >
            <View style={styles.directionTop}>
              <Ionicons
                name="airplane-outline"
                size={20}
                color={direction === 'departure' ? '#0047FF' : '#64748B'}
              />
              <View
                style={[
                  styles.directionRadio,
                  direction === 'departure' && styles.directionRadioActive,
                ]}
              >
                {direction === 'departure' && <View style={styles.radioInnerDot} />}
              </View>
            </View>
            <Text style={styles.directionTitle}>Chiều đi</Text>
            <Text style={styles.directionSub}>(Đến sân bay)</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.directionCard,
              direction === 'arrival' && styles.directionCardActive,
            ]}
            onPress={() => setDirection('arrival')}
            activeOpacity={0.8}
          >
            <View style={styles.directionTop}>
              <Ionicons
                name="airplane"
                size={20}
                color={direction === 'arrival' ? '#0047FF' : '#64748B'}
              />
              <View
                style={[
                  styles.directionRadio,
                  direction === 'arrival' && styles.directionRadioActive,
                ]}
              >
                {direction === 'arrival' && <View style={styles.radioInnerDot} />}
              </View>
            </View>
            <Text style={styles.directionTitle}>Chiều về</Text>
            <Text style={styles.directionSub}>(Đón từ sân bay)</Text>
          </TouchableOpacity>
        </View>

        {/* Khối Vị trí Pick-up & Drop-off */}
        <View style={styles.locationCard}>
          <View style={styles.inputSection}>
            <Text style={styles.inputLabel}>Pick-up Location</Text>
            <TouchableOpacity style={styles.inputBox} onPress={onPressPickup} activeOpacity={0.7}>
              <Ionicons name="location" size={18} color="#F59E0B" />
              <Text
                style={[styles.inputField, !pickupText && { color: '#94A3B8' }]}
                numberOfLines={1}
              >
                {pickupText || 'Nhập điểm đón...'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.dashedDivider} />

          <View style={styles.inputSection}>
            <Text style={styles.inputLabel}>Drop-off Location</Text>
            <TouchableOpacity style={styles.inputBox} onPress={onPressDropoff} activeOpacity={0.7}>
              <Ionicons name="navigate-circle" size={18} color="#0047FF" />
              <Text
                style={[styles.inputField, !dropoffText && { color: '#94A3B8' }]}
                numberOfLines={1}
              >
                {dropoffText || 'Nhập điểm đến...'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Date Selector */}
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Date</Text>
          <TouchableOpacity
            style={styles.pickerBtn}
            onPress={() => openPicker('date')}
            activeOpacity={0.7}
          >
            <Ionicons name="calendar-outline" size={18} color="#64748B" />
            <Text style={styles.pickerBtnText}>{formatDateDisplay(date)}</Text>
          </TouchableOpacity>
        </View>

        {/* Time Selector */}
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Time</Text>
          <TouchableOpacity
            style={styles.pickerBtn}
            onPress={() => openPicker('time')}
            activeOpacity={0.7}
          >
            <Ionicons name="time-outline" size={18} color="#64748B" />
            <Text style={styles.pickerBtnText}>{formatTimeDisplay(date)}</Text>
          </TouchableOpacity>
        </View>

        {/* Flight Number */}
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Flight Number (Optional)</Text>
          <View style={styles.flightInputBox}>
            <Ionicons name="airplane-outline" size={18} color="#64748B" />
            <TextInput
              style={styles.inputField}
              value={flightNumber}
              onChangeText={setFlightNumber}
              placeholder="E.G. VN123"
              placeholderTextColor="#94A3B8"
              autoCapitalize="characters"
            />
          </View>
        </View>

        {/* Loại xe */}
        <Text style={styles.fieldLabel}>Loại xe</Text>
        <View style={styles.carTypeRow}>
          <TouchableOpacity
            style={[
              styles.carTypeBtn,
              carType === '4seats' && styles.carTypeBtnActive,
            ]}
            onPress={() => setCarType('4seats')}
            activeOpacity={0.8}
          >
            <View style={styles.carTypeLeft}>
              <FontAwesome5
                name="car"
                size={16}
                color={carType === '4seats' ? '#0047FF' : '#64748B'}
              />
              <Text style={styles.carTypeName}>4 chỗ</Text>
            </View>
            <View
              style={[
                styles.directionRadio,
                carType === '4seats' && styles.directionRadioActive,
              ]}
            >
              {carType === '4seats' && <View style={styles.radioInnerDot} />}
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.carTypeBtn,
              carType === '7seats' && styles.carTypeBtnActive,
            ]}
            onPress={() => setCarType('7seats')}
            activeOpacity={0.8}
          >
            <View style={styles.carTypeLeft}>
              <FontAwesome5
                name="shuttle-van"
                size={16}
                color={carType === '7seats' ? '#0047FF' : '#64748B'}
              />
              <Text style={styles.carTypeName}>7 chỗ</Text>
            </View>
            <View
              style={[
                styles.directionRadio,
                carType === '7seats' && styles.directionRadioActive,
              ]}
            >
              {carType === '7seats' && <View style={styles.radioInnerDot} />}
            </View>
          </TouchableOpacity>
        </View>

        {/* Switches */}
        <View style={styles.toggleList}>
          <View style={styles.toggleCard}>
            <View style={styles.toggleLeft}>
              <View style={[styles.toggleIconBox, { backgroundColor: '#EFF6FF' }]}>
                <Ionicons name="briefcase-outline" size={20} color="#0047FF" />
              </View>
              <View style={styles.toggleTextGroup}>
                <Text style={styles.toggleTitle}>Hành lý cồng kềnh</Text>
                <Text style={styles.toggleSubtitle}>Cần xe có cốp rộng</Text>
              </View>
            </View>
            <Switch
              value={bulkyLuggage}
              onValueChange={setBulkyLuggage}
              trackColor={{ false: '#CBD5E1', true: '#0047FF' }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.toggleCard}>
            <View style={styles.toggleLeft}>
              <View style={[styles.toggleIconBox, { backgroundColor: '#EFF6FF' }]}>
                <FontAwesome5 name="parking" size={18} color="#0047FF" />
              </View>
              <View style={styles.toggleTextGroup}>
                <Text style={styles.toggleTitle}>Airport parking</Text>
                <Text style={styles.toggleSubtitle}>Driver handles parking fees</Text>
              </View>
            </View>
            <Switch
              value={parkingFeeIncluded}
              onValueChange={setParkingFeeIncluded}
              trackColor={{ false: '#CBD5E1', true: '#0047FF' }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>

        {/* Hiển thị cước phí dự kiến */}
        {currentPrice != null && (
          <View
            style={{
              marginHorizontal: 20,
              marginBottom: 16,
              padding: 14,
              backgroundColor: '#F8FAFC',
              borderRadius: 12,
              borderWidth: 1,
              borderColor: '#E2E8F0',
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <View>
              <Text style={{ fontSize: 13, color: '#64748B' }}>
                Cước phí dự kiến ({carType === '7seats' ? '7 chỗ' : '4 chỗ'})
              </Text>
              {isEstimatedPrice ? (
                <Text style={{ fontSize: 11, color: '#F59E0B', fontWeight: '600', marginTop: 2 }}>
                  Giá ước tính
                </Text>
              ) : (
                quote?.multiplier > 1 && (
                  <Text style={{ fontSize: 11, color: '#DC2626', fontWeight: '500', marginTop: 2 }}>
                    Đã gồm phụ phí cao điểm (x{quote.multiplier})
                  </Text>
                )
              )}
            </View>
            <Text style={{ fontSize: 18, fontWeight: '700', color: '#0047FF' }}>
              {formatPrice(currentPrice)}
            </Text>
          </View>
        )}

        {/* Phương thức thanh toán */}
        <View style={{ marginHorizontal: 20 }}>
          <PaymentMethodPicker
            value={paymentMethod}
            onChange={setPaymentMethod}
            amount={currentPrice}
          />
        </View>
      </ScrollView>

      {/* Button Đặt xe ngay */}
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
          <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* MODAL CHỌN SÂN BAY */}
      <Modal
        visible={showAirportModal}
        animationType="slide"
        onRequestClose={() => setShowAirportModal(false)}
      >
        <SafeAreaView style={styles.airportModalContainer}>
          {/* Header Modal */}
          <View style={styles.airportModalHeader}>
            <TouchableOpacity
              style={styles.airportModalBackBtn}
              onPress={() => setShowAirportModal(false)}
            >
              <Ionicons name="arrow-back" size={24} color="#0047FF" />
            </TouchableOpacity>
            <Text style={styles.airportModalTitle}>Chọn sân bay</Text>
          </View>

          {/* Search Bar */}
          <View style={styles.searchBoxContainer}>
            <View style={styles.searchBox}>
              <Ionicons name="search-outline" size={18} color="#94A3B8" />
              <TextInput
                style={styles.searchInput}
                placeholder="Tìm kiếm sân bay..."
                placeholderTextColor="#94A3B8"
                value={searchAirportText}
                onChangeText={setSearchAirportText}
              />
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.modalScrollContent}>
            {/* SÂN BAY GẦN NHẤT (theo GPS) */}
            {nearest && (
              <>
                <Text style={styles.sectionLabel}>SÂN BAY GẦN NHẤT</Text>
                <TouchableOpacity
                  style={styles.nearestCard}
                  onPress={() => handleSelectAirport(nearest.airport)}
                  activeOpacity={0.8}
                >
                  <View style={styles.nearestLeft}>
                    <View style={styles.airportIconCircle}>
                      <Ionicons name="airplane" size={20} color="#0047FF" />
                    </View>
                    <View>
                      <Text style={styles.nearestTitle}>
                        {nearest.airport.name} ({nearest.airport.code})
                      </Text>
                      <Text style={styles.nearestSub}>
                        {nearest.airport.city} • cách bạn khoảng {Math.round(nearest.distanceKm)} km
                      </Text>
                    </View>
                  </View>
                  <View style={styles.locationBadge}>
                    <Ionicons name="navigate-outline" size={12} color="#1D4ED8" />
                    <Text style={styles.locationBadgeText}>Gần bạn</Text>
                  </View>
                </TouchableOpacity>
              </>
            )}

            {/* KHÁC */}
            <Text style={styles.sectionLabel}>KHÁC</Text>
            <View style={styles.otherCardList}>
              {filteredAirports.map((item) => (
                <TouchableOpacity
                  key={item.code}
                  style={styles.otherCard}
                  onPress={() => handleSelectAirport(item)}
                  activeOpacity={0.8}
                >
                  <View style={styles.airportIconCircle}>
                    <Ionicons name="airplane" size={20} color="#0047FF" />
                  </View>
                  <View style={{ marginLeft: 12 }}>
                    <Text style={styles.otherCityName}>{item.city}</Text>
                    <Text style={styles.otherAirportDetail}>
                      {item.name} ({item.code})
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Modal Date / Time Picker iOS */}
      <Modal
        visible={showPickerModal}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowPickerModal(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={{ flex: 1 }}
            activeOpacity={1}
            onPress={() => setShowPickerModal(false)}
          />

          <View style={styles.modalContent}>
            <View style={styles.modalPickerHeader}>
              <TouchableOpacity onPress={() => setShowPickerModal(false)}>
                <Text style={styles.modalCancelText}>Hủy</Text>
              </TouchableOpacity>
              <Text style={styles.modalPickerTitle}>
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
    </SafeAreaView>
  );
}