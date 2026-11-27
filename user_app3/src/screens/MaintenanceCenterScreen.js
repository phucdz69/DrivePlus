import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { getCurrentCoordinates, getDistanceKm, reverseGeocodeCoordinates } from '../services/locationService';
import { styles } from './MaintenanceCenterScreen.styles';

export default function MaintenanceCenterScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const [searchText, setSearchText] = useState('');
  const [coordinates, setCoordinates] = useState(null);
  const [pickupAddress, setPickupAddress] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [locationError, setLocationError] = useState('');
  const [addressWarning, setAddressWarning] = useState('');

  const loadLocation = useCallback(async () => {
    setIsLoading(true);
    setLocationError('');
    setAddressWarning('');

    try {
      const currentCoordinates = await getCurrentCoordinates();
      setCoordinates(currentCoordinates);

      try {
        const address = await reverseGeocodeCoordinates(currentCoordinates);
        setPickupAddress(address);
        if (!address) {
          setAddressWarning('Không đọc được địa chỉ GPS. Bạn có thể nhập địa chỉ đón ở bước tiếp theo.');
        }
      } catch {
        setPickupAddress('');
        setAddressWarning('Không đọc được địa chỉ GPS. Bạn có thể nhập địa chỉ đón ở bước tiếp theo.');
      }
    } catch (error) {
      setLocationError(error.message || 'Không lấy được vị trí hiện tại.');
      setCoordinates(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLocation();
  }, [loadLocation]);

  const nearbyCenters = useMemo(() => {
    const query = searchText.trim().toLocaleLowerCase('vi');
    const centers = CENTERS.map((center) => ({
      ...center,
      distanceKm: coordinates ? getDistanceKm(coordinates, center) : null,
    })).filter((center) => {
      if (!query) return true;
      return `${center.name} ${center.address}`.toLocaleLowerCase('vi').includes(query);
    });

    return centers.sort((a, b) => {
      if (a.distanceKm == null || b.distanceKm == null) return 0;
      return a.distanceKm - b.distanceKm;
    });
  }, [coordinates, searchText]);

  const selectCenter = (center) => {
    navigation.navigate(NavigationName.MaintenanceTime, {
      ...route.params,
      centerId: center.id,
      centerName: center.name,
      centerAddress: center.address,
      centerLatitude: center.latitude,
      centerLongitude: center.longitude,
      pickupAddress,
      pickupLatitude: coordinates.latitude,
      pickupLongitude: coordinates.longitude,
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#1E293B" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Cơ sở đối tác gần bạn</Text>
        <View style={styles.backButton} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>Chọn nơi bảo dưỡng</Text>
        <Text style={styles.description}>
          Danh sách được sắp xếp theo khoảng cách GPS. Chọn cơ sở phù hợp để tiếp tục.
        </Text>

        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color="#64748B" />
          <TextInput
            style={styles.searchInput}
            placeholder="Tìm tên hoặc địa chỉ cơ sở"
            placeholderTextColor="#94A3B8"
            value={searchText}
            onChangeText={setSearchText}
          />
        </View>

        <View style={styles.demoNotice}>
          <Ionicons name="information-circle-outline" size={18} color="#92400E" />
          <Text style={styles.demoNoticeText}>
            Danh sách cơ sở hiện là dữ liệu minh họa, chưa phải danh sách đối tác thực tế.
          </Text>
        </View>

        {isLoading ? (
          <ActivityIndicator style={styles.loader} color="#1D4ED8" />
        ) : locationError ? (
          <View style={styles.locationError}>
            <Ionicons name="location-outline" size={24} color="#DC2626" />
            <Text style={styles.locationErrorText}>{locationError}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={loadLocation}>
              <Text style={styles.retryText}>Thử lấy vị trí lại</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={styles.locationRow}>
              <Ionicons name="navigate-outline" size={18} color="#1D4ED8" />
              <Text style={styles.locationText} numberOfLines={2}>
                {pickupAddress || 'Đã lấy GPS; nhập địa chỉ đón ở bước tiếp theo'}
              </Text>
              <TouchableOpacity onPress={loadLocation} accessibilityLabel="Cập nhật vị trí">
                <Ionicons name="refresh-outline" size={19} color="#1D4ED8" />
              </TouchableOpacity>
            </View>

            {addressWarning ? (
              <Text style={styles.addressWarning}>{addressWarning}</Text>
            ) : null}

            {nearbyCenters.map((center, index) => (
              <View key={center.id} style={styles.centerCard}>
                <View style={styles.centerTitleRow}>
                  <View style={styles.centerIcon}>
                    <Ionicons name="construct-outline" size={20} color="#1D4ED8" />
                  </View>
                  <View style={styles.centerTitleGroup}>
                    <Text style={styles.centerName}>{center.name}</Text>
                    {index === 0 ? (
                      <Text style={styles.nearestBadge}>Gần bạn nhất</Text>
                    ) : null}
                  </View>
                </View>
                <Text style={styles.centerAddress}>{center.address}</Text>
                <View style={styles.centerFooter}>
                  <Text style={styles.distanceText}>
                    {center.distanceKm == null
                      ? 'Chưa xác định khoảng cách'
                      : `Khoảng ${center.distanceKm.toFixed(1)} km theo đường thẳng`}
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
            {nearbyCenters.length === 0 ? (
              <Text style={styles.empty}>Không tìm thấy cơ sở phù hợp.</Text>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
