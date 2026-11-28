import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { getCompletedEarnings } from '../services/statsApi';
import { getErrorMessage } from '../utils/errors';
import { notify } from '../utils/notify';
import { formatPrice } from '../utils/pricing';
import { SERVICE_ICON, SERVICE_LABEL } from '../constants/bookingStatus';
import { colors } from '../theme';
import { styles } from './WalletScreen.styles';

const completedTime = (entry) => new Date(entry.completed_at);
const price = (entry) => Number(entry.amount || 0);

function summarize(entries, now = new Date()) {
  const todayKey = now.toDateString();
  const totals = { today: 0, todayTrips: 0, month: 0, monthTrips: 0 };
  entries.forEach((entry) => {
    const at = completedTime(entry);
    if (at.toDateString() === todayKey) {
      totals.today += price(entry);
      totals.todayTrips += 1;
    }
    if (at.getMonth() === now.getMonth() && at.getFullYear() === now.getFullYear()) {
      totals.month += price(entry);
      totals.monthTrips += 1;
    }
  });
  return totals;
}

function lastSevenDays(entries) {
  return Array.from({ length: 7 }, (_unused, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    const key = date.toDateString();
    return {
      key,
      label: new Intl.DateTimeFormat('vi-VN', { weekday: 'short' }).format(date),
      amount: entries.filter((b) => completedTime(b).toDateString() === key).reduce((sum, b) => sum + price(b), 0),
    };
  });
}

// Thu nhập tính từ cả chuyến xe (bookings) và đơn bảo dưỡng / đăng kiểm đã trả xe.
export default function WalletScreen() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    const { data, error } = await getCompletedEarnings();
    if (error) notify('Không tải được thu nhập', getErrorMessage(error, 'Vui lòng thử lại.'));
    else setBookings(data ?? []);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const chart = useMemo(() => lastSevenDays(bookings), [bookings]);
  const totals = useMemo(() => summarize(bookings), [bookings]);
  const chartMax = Math.max(1, ...chart.map((day) => day.amount));

  const renderTrip = ({ item }) => (
    <View style={styles.tripRow}>
      <View style={styles.tripIcon}>
        <Ionicons name={`${SERVICE_ICON[item.service_type] ?? 'car'}-outline`} size={20} color={colors.blue600} />
      </View>
      <View style={styles.tripCopy}>
        <Text style={styles.tripTitle}>{item.title || SERVICE_LABEL[item.service_type] || item.service_type}</Text>
        <Text style={styles.tripTime} numberOfLines={1}>
          {new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(
            completedTime(item),
          )}
          {item.subtitle ? ` • ${item.subtitle}` : ''}
        </Text>
      </View>
      <Text style={styles.tripAmount}>+{formatPrice(price(item)) || '0đ'}</Text>
    </View>
  );

  const header = (
    <View>
      <Text style={styles.pageTitle}>Thu nhập</Text>

      <View style={styles.balanceCard}>
        <Text style={styles.balanceLabel}>Thu nhập hôm nay</Text>
        <Text style={styles.balanceValue}>{formatPrice(totals.today) || '0đ'}</Text>
        <Text style={styles.balanceSub}>
          {totals.todayTrips} chuyến • Tháng này: {formatPrice(totals.month) || '0đ'} ({totals.monthTrips} chuyến)
        </Text>
      </View>

      <View style={styles.chartCard}>
        <Text style={styles.sectionTitle}>7 ngày gần nhất</Text>
        <View style={styles.chartRow}>
          {chart.map((day) => (
            <View key={day.key} style={styles.chartCol} accessibilityLabel={`${day.label}: ${formatPrice(day.amount) || '0đ'}`}>
              <View style={styles.barTrack}>
                <View style={[styles.bar, { height: `${Math.max((day.amount / chartMax) * 100, day.amount ? 6 : 0)}%` }]} />
              </View>
              <Text style={styles.chartLabel}>{day.label}</Text>
            </View>
          ))}
        </View>
      </View>

      <Text style={styles.sectionTitle}>Lịch sử chuyến</Text>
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
        data={bookings}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderTrip}
        ListHeaderComponent={header}
        ListEmptyComponent={<Text style={styles.empty}>Chưa có chuyến hoàn thành.</Text>}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}
      />
    </SafeAreaView>
  );
}
