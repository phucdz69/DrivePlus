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
import { searchServiceCenters } from '../services/goongService';
import { getCurrentCoordinates, getDistanceKm, reverseGeocodeCoordinates } from '../services/locationService';
import { styles } from './MaintenanceCenterScreen.styles';

export default function MaintenanceCenterScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const isInspection = route.params?.serviceType === 'inspection';

  const [centers, setCenters] = useState(CENTERS);
  const [goongCenters, setGoongCenters] = useState([]);
  const [searchingGoong, setSearchingGoong] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [coordinates, setCoordinates] = useState(null);
  const [pickupAddress, setPickupAddress] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [locationError, setLocationError] = useState('');
  const [addressWarning, setAddressWarning] = useState('');
  const manualAddressSelected = useRef(false);

  // Tải danh sách cơ sở đối tác từ Supabase và gộp thêm các tỉnh thành từ CENTERS
  useEffect(() => {
    let cancelled = false;
    getMaintenanceCenters().then(({ data }) => {
      if (!cancelled && Array.isArray(data) && data.length > 0) {
        const merged = [...data];
        const existingIds = new Set(data.map((c) => c.id));
        for (const fallback of CENTERS) {
          if (!existingIds.has(fallback.id)) merged.push(fallback);
        }
        setCenters(merged);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const areaHint = useMemo(() => {
    if (!pickupAddress) return '';
    const parts = pickupAddress
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && !/^vi[ệe]t\s*nam$/i.test(s));
    return parts.slice(-2).join(', ');
  }, [pickupAddress]);

  // Tự động gợi ý trung tâm đăng kiểm hoặc gara bảo dưỡng gần tọa độ hiện tại trên toàn quốc qua Goong Places
  useEffect(() => {
    const q = searchText.trim();
    if (!coordinates && q.length < 2) return undefined;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingGoong(true);
      try {
        const { data } = await searchServiceCenters(
          isInspection ? 'inspection' : 'periodic',
          q,
          coordinates,
          areaHint
        );
        if (!cancelled && Array.isArray(data)) {
          setGoongCenters(data);
        }
      } finally {
        if (!cancelled) setSearchingGoong(false);
      }
    }, q.length >= 2 ? 400 : 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isInspection, coordinates, searchText, areaHint]);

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

    // Gộp cơ sở từ DB/hệ thống và điểm thực tế toàn quốc từ Goong (chống trùng theo tên)
    const combined = [...centers];
    if (goongCenters.length > 0) {
      const seenNames = new Set(
        combined.map((c) => String(c.name || '').trim().toLocaleLowerCase('vi'))
      );
      for (const gc of goongCenters) {
        const normName = String(gc.name || '').trim().toLocaleLowerCase('vi');
        if (!seenNames.has(normName)) {
          seenNames.add(normName);
          combined.push(gc);
        }
      }
    }

    const list = combined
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
        if (!center.supportsRequested) return false;
        if (!query) return true;
        if (center.fromGoong) return true;
        return `${center.name} ${center.address} ${center.city || ''}`
          .toLocaleLowerCase('vi')
          .includes(query);
      });

    list.sort((a, b) => {
      if (a.distanceKm != null && b.distanceKm != null) {
        return a.distanceKm - b.distanceKm;
      }
      return 0;
    });

    // Khi không tìm kiếm theo tỉnh xa và đã có GPS: ưu tiên giữ các cơ sở thực sự gần (<= 50 km).
    if (!query && coordinates) {
      const within50 = list.filter((c) => c.distanceKm != null && c.distanceKm <= 50);
      if (within50.length > 0) return within50;
      return list.slice(0, 6);
    }

    return list;
  }, [centers, goongCenters, coordinates, isInspection, searchText]);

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
          {isInspection
            ? 'Gợi ý trung tâm đăng kiểm trên toàn quốc dựa theo GPS hoặc theo tên tỉnh/thành phố bạn nhập.'
            : 'Gợi ý gara & trung tâm bảo dưỡng ô tô trên toàn quốc dựa theo GPS hoặc theo tên tỉnh/thành phố bạn nhập.'}
        </Text>

        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color="#64748B" />
          <TextInput
            style={styles.searchInput}
            placeholder={
              isInspection
                ? 'Tìm theo tỉnh/thành phố hoặc tên trạm (VD: Hưng Yên, Hải Phòng, Cần Thơ...)'
                : 'Tìm theo tỉnh/thành phố hoặc tên gara (VD: Hải Phòng, Bình Dương, Cần Thơ...)'
            }
            placeholderTextColor="#94A3B8"
            value={searchText}
            onChangeText={setSearchText}
          />
          {searchingGoong ? <ActivityIndicator size="small" color="#1D4ED8" /> : null}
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
                  {center.fromGoong ? (
                    <Text style={{ fontSize: 11, fontWeight: '600', color: '#059669' }}>
                      {isInspection ? 'Gợi ý trạm thực tế gần bạn' : 'Gợi ý gara thực tế gần bạn'}
                    </Text>
                  ) : Array.isArray(center.service_scope) && center.service_scope.includes('inspection') ? (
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
                <Text style={styles.selectText}>
                  {isInspection ? 'Chọn trạm này' : 'Chọn cơ sở'}
                </Text>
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
