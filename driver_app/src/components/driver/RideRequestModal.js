import React, { useEffect, useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import PrimaryButton from '../ui/PrimaryButton';
import DriverMap from './DriverMap';
import { SERVICE_ICON, SERVICE_LABEL } from '../../constants/bookingStatus';
import { formatPrice } from '../../utils/pricing';
import { getDistanceKm } from '../../services/locationService';
import { CAR_TYPE_LABEL, estimateMinutes, formatCountdown, pricePerKm } from '../../utils/offerMetrics';
import { playOfferAlert, showOfferNotification, stopOfferAlert } from '../../utils/offerAlert';
import { colors } from '../../theme';
import { styles } from './RideRequestModal.styles';

const secondsUntil = (deadlineAt) => Math.max(0, Math.ceil((deadlineAt - Date.now()) / 1000));
const ALERT_REPEAT_MS = 5000;
const ALERT_MAX_REPEATS = 6; // yêu cầu riêng chờ tới 3 phút nên không réo mãi

const formatClock = (iso) => {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())} ${p(d.getDate())}/${p(d.getMonth() + 1)}`;
};

function Metric({ icon, label, value, hint }) {
  return (
    <View style={styles.metric}>
      <Ionicons name={icon} size={16} color={colors.blue600} />
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
      {hint ? <Text style={styles.metricHint}>{hint}</Text> : null}
    </View>
  );
}

// Nội dung lời mời. Được mount lại theo `offer.id` (key) nên mỗi lời mời có đồng hồ và âm báo riêng.
function OfferSheet({ offer, accepting, driverLocation, onAccept, onDecline }) {
  const progress = useSharedValue(1);
  const [secondsLeft, setSecondsLeft] = useState(() => secondsUntil(offer.deadlineAt));
  const { deadlineAt, durationMs } = offer;

  // Thanh đếm ngược chạy trên UI thread; số giây chỉ cập nhật mỗi giây.
  useEffect(() => {
    const remaining = Math.max(deadlineAt - Date.now(), 0);
    progress.value = durationMs ? Math.min(remaining / durationMs, 1) : 1;
    progress.value = withTiming(0, { duration: remaining, easing: Easing.linear });
    const timer = setInterval(() => setSecondsLeft(secondsUntil(deadlineAt)), 1000);
    return () => clearInterval(timer);
  }, [deadlineAt, durationMs, progress]);

  // Báo ngay khi có lời mời và nhắc lại mỗi 5 giây cho tới khi trả lời.
  useEffect(() => {
    playOfferAlert();
    showOfferNotification(
      offer.is_private ? 'Khách đặt riêng bạn!' : 'Có cuốc mới!',
      `${SERVICE_LABEL[offer.service_type] ?? 'Chuyến mới'} • ${offer.pickup_address}`,
    );
    let repeats = 0;
    const repeat = setInterval(() => {
      repeats += 1;
      if (repeats > ALERT_MAX_REPEATS) {
        clearInterval(repeat);
        return;
      }
      playOfferAlert();
    }, ALERT_REPEAT_MS);
    return () => {
      clearInterval(repeat);
      stopOfferAlert();
    };
  }, [offer.service_type, offer.pickup_address, offer.is_private]);

  const barStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  const pickupDistanceKm =
    driverLocation && offer.pickup_lat != null
      ? getDistanceKm(driverLocation, { latitude: offer.pickup_lat, longitude: offer.pickup_lng })
      : null;
  const pickupMinutes = estimateMinutes(pickupDistanceKm);
  const perKm = pricePerKm(offer.estimated_price, offer.distance_km);
  // Chuyến đặt lịch (hẹn xa hơn 15 phút) tính một lần lúc lời mời xuất hiện.
  const [isScheduled] = useState(
    () => Boolean(offer.scheduled_at) && new Date(offer.scheduled_at).getTime() - Date.now() > 15 * 60 * 1000,
  );
  const urgent = secondsLeft <= 5;

  const pickup = offer.pickup_lat != null ? { lat: offer.pickup_lat, lng: offer.pickup_lng } : null;
  const dropoff = offer.dropoff_lat != null ? { lat: offer.dropoff_lat, lng: offer.dropoff_lng } : null;

  return (
    <View style={styles.sheet}>
      <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
        <View style={styles.topRow}>
          <View style={styles.tags}>
            <View style={styles.serviceTag}>
              <Ionicons name={SERVICE_ICON[offer.service_type] ?? 'car'} size={14} color={colors.blue600} />
              <Text style={styles.serviceText}>{SERVICE_LABEL[offer.service_type] ?? 'Chuyến mới'}</Text>
            </View>
            {offer.is_private ? (
              <View style={styles.privateTag}>
                <Ionicons name="heart" size={13} color={colors.danger} />
                <Text style={styles.privateText}>Khách đặt riêng bạn</Text>
              </View>
            ) : null}
            {offer.car_type && CAR_TYPE_LABEL[offer.car_type] ? (
              <View style={styles.neutralTag}>
                <Text style={styles.neutralText}>{CAR_TYPE_LABEL[offer.car_type]}</Text>
              </View>
            ) : null}
          </View>
          <View style={[styles.timer, urgent && styles.timerUrgent]} accessibilityLabel={`Còn ${secondsLeft} giây`}>
            <Text style={[styles.timerText, urgent && styles.timerTextUrgent]}>{formatCountdown(secondsLeft)}</Text>
          </View>
        </View>

        <View style={styles.track}>
          <Animated.View style={[styles.bar, urgent && styles.barUrgent, barStyle]} />
        </View>

        <DriverMap
          style={styles.map}
          driver={
            driverLocation
              ? { lat: driverLocation.latitude, lng: driverLocation.longitude, heading: driverLocation.heading, speed: driverLocation.speed }
              : null
          }
          pickup={pickup}
          destination={dropoff}
        />

        <View style={styles.priceRow}>
          <Text style={styles.price}>{formatPrice(offer.estimated_price) || 'Chờ báo giá'}</Text>
          {perKm ? <Text style={styles.perKm}>{formatPrice(perKm)}/km</Text> : null}
        </View>

        {isScheduled ? (
          <View style={styles.scheduled}>
            <Ionicons name="calendar" size={14} color={colors.warning} />
            <Text style={styles.scheduledText}>Đặt lịch lúc {formatClock(offer.scheduled_at)}</Text>
          </View>
        ) : null}

        <View style={styles.metrics}>
          <Metric
            icon="walk"
            label="Tới điểm đón"
            value={pickupDistanceKm != null ? `${pickupDistanceKm.toFixed(1)} km` : '—'}
            hint={pickupMinutes != null ? `~${pickupMinutes} phút` : null}
          />
          <Metric icon="navigate" label="Quãng đường" value={offer.distance_km != null ? `${offer.distance_km} km` : '—'} />
          <Metric icon="cash" label="Thu nhập/km" value={perKm ? formatPrice(perKm) : '—'} />
        </View>

        <View style={styles.route}>
          <View style={styles.routeMarkers}>
            <View style={styles.pickupDot} />
            <View style={styles.routeLine} />
            <View style={styles.dropoffDot} />
          </View>
          <View style={styles.addresses}>
            <Text style={styles.addressLabel}>ĐIỂM ĐÓN</Text>
            <Text style={styles.address} numberOfLines={2}>
              {offer.pickup_address}
            </Text>
            <Text style={[styles.addressLabel, styles.dropoffLabel]}>ĐIỂM ĐẾN</Text>
            <Text style={styles.address} numberOfLines={2}>
              {offer.dropoff_address ?? 'Theo yêu cầu của khách'}
            </Text>
          </View>
        </View>
      </ScrollView>

      <View style={styles.actions}>
        <PrimaryButton
          title={offer.is_private ? 'Từ chối' : 'Bỏ qua'}
          variant="outline"
          onPress={onDecline}
          disabled={accepting}
          style={styles.declineButton}
        />
        <PrimaryButton
          title="Nhận cuốc"
          variant="success"
          onPress={onAccept}
          loading={accepting}
          style={styles.acceptButton}
        />
      </View>
    </View>
  );
}

// Modal lời mời. Chỉ đóng khi state rời OFFERED/ACCEPTING (không đóng trước khi RPC xong).
export default function RideRequestModal({ offer, accepting, driverLocation, onAccept, onDecline }) {
  return (
    <Modal transparent animationType="slide" visible={Boolean(offer)} onRequestClose={onDecline}>
      <View style={styles.overlay}>
        {offer ? (
          <OfferSheet
            key={offer.id}
            offer={offer}
            accepting={accepting}
            driverLocation={driverLocation}
            onAccept={onAccept}
            onDecline={onDecline}
          />
        ) : null}
      </View>
    </Modal>
  );
}
