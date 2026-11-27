import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, RefreshControl, ScrollView, SectionList, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { getDriverHistory } from '../services/historyApi';
import { filterHistory, formatClock, formatDate, groupByDay, mergeHistory, summarizeHistory } from '../state/historyStats';
import { getErrorMessage } from '../utils/errors';
import { formatPrice } from '../utils/pricing';
import { STATUS_UI } from '../constants/bookingStatus';
import Card from '../components/ui/Card';
import StatusBadge from '../components/ui/StatusBadge';
import PrimaryButton from '../components/ui/PrimaryButton';
import { colors } from '../theme';
import { styles } from './HistoryScreen.styles';

const FILTERS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'completed', label: 'Hoàn thành' },
  { key: 'cancelled', label: 'Đã hủy' },
];

const SERVICE_ICONS = { 'Đặt xe': 'car-sport', 'Thuê tài xế': 'person', 'Xe sân bay': 'airplane', 'Bảo dưỡng xe': 'construct', 'Đăng kiểm hộ': 'document-text' };

const TIMELINE = [
  { key: 'accepted_at', label: 'Nhận chuyến' },
  { key: 'arrived_at', label: 'Đã đến điểm đón' },
  { key: 'started_at', label: 'Bắt đầu chuyến' },
  { key: 'completed_at', label: 'Hoàn thành' },
];

const dateTime = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return `${formatClock(d)} ${formatDate(d)}`;
};

function Stars({ value }) {
  return (
    <View style={styles.stars} accessibilityLabel={`${value} sao`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Ionicons key={n} name={n <= value ? 'star' : 'star-outline'} size={16} color={colors.amber} />
      ))}
    </View>
  );
}

function DetailRow({ label, value }) {
  if (value == null || value === '') return null;
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

function DetailModal({ item, rating, onClose }) {
  const raw = item?.raw;
  return (
    <Modal transparent animationType="slide" visible={Boolean(item)} onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          {item ? (
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.sheetHeader}>
                <Text style={styles.sheetTitle}>{item.title}</Text>
                <StatusBadge status={item.status} />
              </View>
              <Text style={styles.sheetAmount}>{formatPrice(item.amount) || (item.kind === 'maintenance' ? 'Chưa có phí' : '0đ')}</Text>

              <DetailRow label="Điểm đón" value={item.from} />
              <DetailRow label={item.kind === 'maintenance' ? 'Cơ sở' : 'Điểm đến'} value={item.to} />
              {item.kind === 'trip' ? (
                <>
                  <DetailRow label="Quãng đường" value={raw.distance_km != null ? `${raw.distance_km} km` : null} />
                  <DetailRow label="Thanh toán" value={raw.payment_method} />
                  <Text style={styles.sectionLabel}>TIẾN TRÌNH</Text>
                  {TIMELINE.filter((step) => raw[step.key]).map((step) => (
                    <View key={step.key} style={styles.timelineRow}>
                      <View style={styles.timelineDot} />
                      <Text style={styles.timelineLabel}>{step.label}</Text>
                      <Text style={styles.timelineTime}>{dateTime(raw[step.key])}</Text>
                    </View>
                  ))}
                  <Text style={styles.sectionLabel}>ĐÁNH GIÁ CỦA KHÁCH</Text>
                  {rating ? (
                    <View>
                      <Stars value={rating.rating} />
                      {rating.comment ? <Text style={styles.comment}>“{rating.comment}”</Text> : null}
                    </View>
                  ) : (
                    <Text style={styles.muted}>{item.status === 'completed' ? 'Khách chưa đánh giá.' : 'Không có đánh giá.'}</Text>
                  )}
                </>
              ) : (
                <>
                  <DetailRow label="Xe" value={[raw.vehicle_make, raw.vehicle_name].filter(Boolean).join(' ') || raw.car_model} />
                  <DetailRow label="Biển số" value={raw.license_plate} />
                  <DetailRow label="Phí nhận & giao xe" value={raw.transport_fee != null ? formatPrice(raw.transport_fee) : null} />
                  <DetailRow label="Chi phí dịch vụ/cơ sở" value={raw.repair_quote != null ? formatPrice(raw.repair_quote) : null} />
                  <DetailRow label="Thanh toán" value={raw.payment_method === 'wallet' ? 'Ví DrivePlus' : raw.payment_method ? 'Tiền mặt' : null} />
                  <DetailRow label="Ghi chú thương lượng" value={raw.negotiated_note} />
                  <DetailRow label="Hẹn lúc" value={dateTime(raw.scheduled_at)} />
                  <DetailRow label="Cập nhật" value={dateTime(raw.updated_at)} />
                </>
              )}
            </ScrollView>
          ) : null}
          <PrimaryButton title="Đóng" variant="outline" onPress={onClose} style={styles.closeButton} />
        </View>
      </View>
    </Modal>
  );
}

// Lịch sử làm việc: chuyến đi + đơn bảo dưỡng/đăng kiểm, lọc theo trạng thái, nhóm theo ngày.
export default function HistoryScreen() {
  const [data, setData] = useState({ trips: [], jobs: [], ratings: {} });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [selected, setSelected] = useState(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    const result = await getDriverHistory();
    if (result.error) setError(getErrorMessage(result.error, 'Không tải được lịch sử. Vui lòng thử lại.'));
    else {
      setError('');
      setData(result.data);
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const items = useMemo(() => mergeHistory(data.trips, data.jobs), [data]);
  const summary = useMemo(() => summarizeHistory(items), [items]);
  const sections = useMemo(
    () => groupByDay(filterHistory(items, filter)).map((group) => ({ title: group.title, data: group.items })),
    [items, filter],
  );

  const renderItem = ({ item }) => (
    <TouchableOpacity activeOpacity={0.8} onPress={() => setSelected(item)} accessibilityRole="button">
      <Card style={styles.card}>
        <View style={styles.cardTop}>
          <View style={styles.iconWrap}>
            <Ionicons name={SERVICE_ICONS[item.title] ?? 'car'} size={18} color={item.kind === 'maintenance' ? colors.warning : colors.blue600} />
          </View>
          <View style={styles.cardCopy}>
            <Text style={styles.cardTitle}>{item.title}</Text>
            <Text style={styles.cardTime}>{formatClock(item.time)}</Text>
          </View>
          <View style={styles.cardRight}>
            <Text style={[styles.amount, item.status !== 'completed' && styles.amountMuted]}>
              {item.status === 'completed' ? `+${formatPrice(item.amount) || '0đ'}` : '—'}
            </Text>
            <Text style={[styles.statusText, { color: STATUS_UI[item.status]?.color }]}>{STATUS_UI[item.status]?.label}</Text>
          </View>
        </View>
        <Text style={styles.route} numberOfLines={1}>
          {item.from}
          {item.to ? `  →  ${item.to}` : ''}
        </Text>
      </Card>
    </TouchableOpacity>
  );

  const header = (
    <View>
      <Text style={styles.pageTitle}>Lịch sử</Text>

      <View style={styles.summary}>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryValue}>{summary.completed}</Text>
          <Text style={styles.summaryLabel}>Hoàn thành</Text>
        </View>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryValue}>{summary.cancelled}</Text>
          <Text style={styles.summaryLabel}>Đã hủy</Text>
        </View>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryValue}>{formatPrice(summary.income) || '0đ'}</Text>
          <Text style={styles.summaryLabel}>Thu nhập</Text>
        </View>
      </View>

      <View style={styles.filters}>
        {FILTERS.map((option) => {
          const active = filter === option.key;
          return (
            <TouchableOpacity
              key={option.key}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setFilter(option.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{option.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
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
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
        renderSectionHeader={({ section }) => <Text style={styles.sectionHeader}>{section.title}</Text>}
        ListHeaderComponent={header}
        ListEmptyComponent={
          error ? null : (
            <View style={styles.emptyWrap}>
              <Ionicons name="time-outline" size={36} color={colors.slate400} />
              <Text style={styles.empty}>Chưa có chuyến nào trong mục này.</Text>
            </View>
          )
        }
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}
      />
      <DetailModal item={selected} rating={selected ? data.ratings[selected.id] : null} onClose={() => setSelected(null)} />
    </SafeAreaView>
  );
}
