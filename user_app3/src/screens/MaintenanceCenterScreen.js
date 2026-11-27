import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import NavigationName from '../constants/NavigationName';
import { CENTERS } from '../data/maintenanceData';
import { getMaintenanceCenters } from '../services/maintenanceService';
import { getCurrentCoordinates, getDistanceKm, reverseGeocodeCoordinates } from '../services/locationService';
import { styles } from './MaintenanceCenterScreen.styles';

export default function MaintenanceCenterScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const isInspection = route.params?.serviceType === 'inspection';

  const [centers, setCenters] = useState(CENTERS);
  const [searchText, setSearchText] = useState('');
  const [coordinates, setCoordinates] = useState(null);
  const [pickupAddress, setPickupAddress] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [locationError, setLocationError] = useState('');
  const [addressWarning, setAddressWarning] = useState('');
  const manualAddressSelected = useRef(false);

  // Tải danh sách cơ sở đối tác từ Supabase (fallback CENTERS)
  useEffect(() => {
    let cancelled = false;
    getMaintenanceCenters().then(({ data }) => {
      if (!cancelled && Array.isArray(data) && data.length > 0) {
        setCenters(data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Nhận địa chỉ thủ công từ màn AddressSearchScreen khi khách tự chọn vị trí
  const picked = route.params?.pickedPlace;
  useEffect(() => {
    if (!picked || picked.lat == null || picked.lng == null) return;
    manualAddressSelected.current = true;
    setCoordinates({ latitude: picked.lat, longitude: picked.lng });
    setPickupAddress(picked.address || '');
    setLocationError('');
    setAddressWarning('');
    setIsLoading(false);
  }, [picked]);

  const loadLocation = useCallback(async () => {
    setIsLoading(true);
    setLocationError('');
    setAddressWarning('');

    try {
      const currentCoordinates = await getCurrentCoordinates();
      if (manualAddressSelected.current) return;
      setCoordinates(currentCoordinates);

      try {
        const address = await reverseGeocodeCoordinates(currentCoordinates);
        if (!manualAddressSelected.current) {
          setPickupAddress(address);
          if (!address) {
            setAddressWarning('Đã lấy tọa độ GPS. Bạn có thể chỉnh địa chỉ nhận xe ở bước tiếp theo.');
          }
        }
      } catch {
        if (!manualAddressSelected.current) {
          setPickupAddress('');
          setAddressWarning('Đã lấy tọa độ GPS. Bạn có thể nhập địa chỉ nhận xe ở bước tiếp theo.');
        }
      }
    } catch (error) {
      if (!manualAddressSelected.current) {
        setLocationError(error.message || 'Không lấy được vị trí GPS hiện tại.');
        setCoordinates(null);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!manualAddressSelected.current) {
      loadLocation();
    }
  }, [loadLocation]);

  const openAddressSearch = () => {
    navigation.navigate(NavigationName.AddressSearch, {
      field: 'pickup',
      returnTo: NavigationName.MaintenanceCenter,
    });
  };

  const nearbyCenters = useMemo(() => {
    const query = searchText.trim().toLocaleLowerCase('vi');
    const targetScope = isInspection ? 'inspection' : 'periodic';

    const list = centers
      .map((center) => {
        const scopes = Array.isArray(center.service_scope) ? center.service_scope : ['periodic', 'inspection'];
        const supportsRequested = scopes.includes(targetScope);
        return {
          ...center,
          supportsRequested,
          distanceKm: coordinates ? getDistanceKm(coordinates, center) : null,
        };
      })
      .filter((center) => {
        if (!query) return true;
        return `${center.name} ${center.address} ${center.city || ''}`
          .toLocaleLowerCase('vi')
          .includes(query);
      });

    return list.sort((a, b) => {
      if (a.distanceKm != null && b.distanceKm != null) {
        // Nếu cả 2 có khoảng cách: ưu tiên cơ sở đúng dịch vụ hơn trừ khi cơ sở đúng dịch vụ xa hơn > 25km
        if (a.supportsRequested !== b.supportsRequested && Math.abs(a.distanceKm - b.distanceKm) < 25) {
          return a.supportsRequested ? -1 : 1;
        }
        return a.distanceKm - b.distanceKm;
      }
      if (a.supportsRequested !== b.supportsRequested) {
        return a.supportsRequested ? -1 : 1;
      }
      return 0;
    });
  }, [centers, coordinates, isInspection, searchText]);

  const selectCenter = (center) => {
    navigation.navigate(NavigationName.MaintenanceTime, {
      ...route.params,
      centerId: center.id,
      centerName: center.name,
      centerAddress: center.address,
      centerLatitude: center.latitude,
      centerLongitude: center.longitude,
      pickupAddress,
      pickupLatitude: coordinates?.latitude ?? null,
      pickupLongitude: coordinates?.longitude ?? null,
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#1E293B" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          {isInspection ? 'Trung tâm đăng kiểm & đối tác' : 'Cơ sở đối tác gần bạn'}
        </Text>
        <View style={styles.backButton} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>
          {isInspection ? 'Chọn nơi đăng kiểm' : 'Chọn nơi bảo dưỡng'}
        </Text>
        <Text style={styles.description}>
          Danh sách được sắp xếp theo khoảng cách từ vị trí của bạn. Nếu GPS bị tắt, bạn vẫn có thể chọn địa chỉ thủ công hoặc chọn trực tiếp cơ sở bên dưới.
        </Text>

        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color="#64748B" />
          <TextInput
            style={styles.searchInput}
            placeholder="Tìm tên, quận, thành phố (Hà Nội, TP.HCM, Đà Nẵng...)"
            placeholderTextColor="#94A3B8"
            value={searchText}
            onChangeText={setSearchText}
          />
        </View>

        {isLoading ? (
          <ActivityIndicator style={styles.loader} color="#1D4ED8" />
        ) : null}

        {/* Thanh vị trí hiện tại hoặc chọn thủ công khi GPS lỗi */}
        {!isLoading && locationError ? (
          <View style={[styles.locationError, { marginBottom: 12 }]}>
            <Ionicons name="location-outline" size={24} color="#DC2626" />
            <Text style={styles.locationErrorText}>{locationError}</Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
              <TouchableOpacity style={[styles.retryButton, { marginTop: 0 }]} onPress={() => {
                manualAddressSelected.current = false;
                loadLocation();
              }}>
                <Text style={styles.retryText}>Thử lấy GPS lại</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.retryButton, { marginTop: 0, backgroundColor: '#0F172A' }]}
                onPress={openAddressSearch}
              >
                <Text style={styles.retryText}>Chọn địa chỉ thủ công</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : !isLoading ? (
          <>
            <View style={styles.locationRow}>
              <Ionicons name="navigate-outline" size={18} color="#1D4ED8" />
              <TouchableOpacity style={{ flex: 1 }} onPress={openAddressSearch}>
                <Text style={styles.locationText} numberOfLines={2}>
                  {pickupAddress || 'Đã xác định tọa độ • Nhấn để đổi địa chỉ nhận xe'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  manualAddressSelected.current = false;
                  loadLocation();
                }}
                accessibilityLabel="Cập nhật vị trí GPS"
              >
                <Ionicons name="refresh-outline" size={19} color="#1D4ED8" />
              </TouchableOpacity>
            </View>
            {addressWarning ? (
              <Text style={styles.addressWarning}>{addressWarning}</Text>
            ) : null}
          </>
        ) : null}

        {/* Luôn hiển thị danh sách cơ sở ngay cả khi GPS bị chặn/lỗi */}
        {!isLoading && nearbyCenters.map((center, index) => (
          <View key={center.id} style={styles.centerCard}>
            <View style={styles.centerTitleRow}>
              <View style={styles.centerIcon}>
                <Ionicons
                  name={isInspection ? 'document-text-outline' : 'construct-outline'}
                  size={20}
                  color="#1D4ED8"
                />
              </View>
              <View style={styles.centerTitleGroup}>
                <Text style={styles.centerName}>{center.name}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 3, flexWrap: 'wrap' }}>
                  {index === 0 && center.distanceKm != null ? (
                    <Text style={[styles.nearestBadge, { marginTop: 0 }]}>Gần bạn nhất</Text>
                  ) : null}
                  {Array.isArray(center.service_scope) && center.service_scope.includes('inspection') ? (
                    <Text style={{ fontSize: 11, fontWeight: '600', color: '#2563EB' }}>
                      Hỗ trợ đăng kiểm
                    </Text>
                  ) : null}
                </View>
              </View>
            </View>
            <Text style={styles.centerAddress}>{center.address}</Text>
            <View style={styles.centerFooter}>
              <Text style={styles.distanceText}>
                {center.distanceKm == null
                  ? `${center.city || 'Đối tác DrivePlus'} • Chọn để tiếp tục`
                  : `Cách bạn ~${center.distanceKm.toFixed(1)} km`}
              </Text>
              <TouchableOpacity
                style={styles.selectButton}
                onPress={() => selectCenter(center)}
              >
                <Text style={styles.selectText}>Chọn cơ sở</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

        {!isLoading && nearbyCenters.length === 0 ? (
          <Text style={styles.empty}>Không tìm thấy cơ sở phù hợp.</Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
