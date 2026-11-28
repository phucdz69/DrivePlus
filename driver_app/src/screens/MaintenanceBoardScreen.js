import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useMaintenanceJob } from '../context/MaintenanceContext';
import { listOpenMaintenance, subscribeToMaintenanceBoard } from '../services/maintenanceApi';
import { getErrorMessage } from '../utils/errors';
import { notify } from '../utils/notify';
import { formatPrice } from '../utils/pricing';
import { STAGE_LABEL } from '../state/maintenanceFlow';
import NavigationName from '../constants/NavigationName';
import Card from '../components/ui/Card';
import PrimaryButton from '../components/ui/PrimaryButton';
import { colors } from '../theme';
import { styles } from './MaintenanceBoardScreen.styles';

const REFRESH_MS = 10000;

const formatTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => n.toString().padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())} ${p(d.getDate())}/${p(d.getMonth() + 1)}`;
};

// Bảng đơn bảo dưỡng / đăng kiểm hộ đang mở quanh tài xế. Tự làm mới mỗi 10 giây khi đang mở tab.
export default function MaintenanceBoardScreen() {
  const navigation = useNavigation();
  const { job, busy, accept } = useMaintenanceJob();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [acceptingId, setAcceptingId] = useState(null);
  const mountedRef = useRef(true);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    const { data, error } = await listOpenMaintenance();
    if (!mountedRef.current) return;
    if (error) {
      const text = error.message?.toLowerCase() ?? '';
      setLoadError(
        text.includes('list_open_maintenance') || text.includes('schema cache')
          ? 'Máy chủ chưa có chức năng nhận đơn bảo dưỡng. Hãy chạy file 014_driver_services_maintenance.sql trong Supabase.'
          : getErrorMessage(error, 'Không tải được danh sách đơn. Vui lòng thử lại.'),
      );
    } else {
      setLoadError('');
      setItems(data ?? []);
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      mountedRef.current = true;
      load();
      const timer = setInterval(load, REFRESH_MS);
      const unsubscribe = subscribeToMaintenanceBoard({
        onInsert: () => load(),
        onUpdate: () => load(),
        onDelete: () => load(),
      });
      return () => {
        mountedRef.current = false;
        clearInterval(timer);
        unsubscribe();
      };
    }, [load]),
  );

  const handleAccept = async (item) => {
    setAcceptingId(item.id);
    const { error, skipped } = await accept(item.id);
    setAcceptingId(null);
    if (skipped) return;
    if (error) {
      notify('Chưa nhận được đơn', getErrorMessage(error, error.message));
      load();
      return;
    }
    navigation.navigate(NavigationName.MaintenanceJob);
  };

  const renderItem = ({ item }) => {
    const isInspection = item.service_type === 'inspection';
    return (
      <Card>
        <View style={styles.cardTop}>
          <View style={[styles.tag, isInspection && { backgroundColor: '#EFF6FF' }]}>
            <Ionicons
              name={isInspection ? 'document-text' : 'construct'}
              size={14}
              color={isInspection ? colors.blue600 : colors.warning}
            />
            <Text style={[styles.tagText, isInspection && { color: colors.blue600 }]}>
              {isInspection ? 'Đăng kiểm hộ' : 'Bảo dưỡng xe'}
            </Text>
          </View>
          <Text style={styles.time}>{formatTime(item.scheduled_at)}</Text>
        </View>

        <Text style={styles.vehicle}>
          {[item.vehicle_make, item.vehicle_name].filter(Boolean).join(' ') || 'Xe của khách'}
        </Text>

        <Text style={styles.label}>NHẬN XE TẠI</Text>
        <Text style={styles.value} numberOfLines={2}>
          {item.pickup_address}
        </Text>
        {item.distance_km != null ? (
          <Text style={styles.meta}>Cách bạn {Number(item.distance_km).toFixed(1)} km</Text>
        ) : null}

        <Text style={styles.label}>ĐƯA TỚI CƠ SỞ</Text>
        <Text style={styles.value} numberOfLines={2}>
          {item.center_name ?? 'Chưa chọn cơ sở'}
        </Text>

        {item.note ? (
          <>
            <Text style={styles.label}>
              {isInspection ? 'HỒ SƠ ĐĂNG KIỂM' : 'YÊU CẦU CỦA KHÁCH'}
            </Text>
            <Text style={styles.value} numberOfLines={3}>
              {item.note}
            </Text>
          </>
        ) : null}

        <View style={styles.footer}>
          <Text style={styles.fee}>
            {(Number(item.repair_quote || 0) + Number(item.transport_fee || 0)) > 0
              ? `Giá thương lượng: ${formatPrice(Number(item.repair_quote || 0) + Number(item.transport_fee || 0))}`
              : 'Giá thương lượng sau khi nhận đơn'}
          </Text>
        </View>

        <PrimaryButton
          title="Nhận đơn"
          variant="success"
          onPress={() => handleAccept(item)}
          loading={acceptingId === item.id}
          disabled={busy || Boolean(job)}
          style={styles.acceptButton}
        />
      </Card>
    );
  };

  const header = (
    <View>
      <Text style={styles.pageTitle}>Đơn bảo dưỡng & đăng kiểm</Text>
      <Text style={styles.pageSubtitle}>Nhận xe của khách, đưa tới cơ sở đối tác và trả xe sau khi xong.</Text>

      {job ? (
        <TouchableOpacity
          style={styles.activeBanner}
          onPress={() => navigation.navigate(NavigationName.MaintenanceJob)}
          accessibilityRole="button"
        >
          <View style={styles.activeCopy}>
            <Text style={styles.activeTitle}>Bạn đang có một đơn</Text>
            <Text style={styles.activeText}>
              {STAGE_LABEL[job.driver_stage]} • {[job.vehicle_make, job.vehicle_name].filter(Boolean).join(' ')}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.blue600} />
        </TouchableOpacity>
      ) : null}

      {loadError ? <Text style={styles.error}>{loadError}</Text> : null}
    </View>
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.center} edges={['top']}>
        <ActivityIndicator size="large" color={colors.blue600} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.page} edges={['top']}>
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={
          loadError ? null : (
            <Text style={styles.empty}>
              Chưa có đơn nào quanh bạn. Đảm bảo bạn đã bật dịch vụ Bảo dưỡng / Đăng kiểm hộ ở trang Điều phối và đã trực
              tuyến một lần để có vị trí.
            </Text>
          )
        }
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}
      />
    </SafeAreaView>
  );
}
