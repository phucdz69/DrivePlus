import React, { useEffect, useState } from 'react';
import { Linking, Modal, ScrollView, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useMaintenanceJob } from '../context/MaintenanceContext';
import { useDriverLocation } from '../hooks/useDriverLocation';
import { submitMaintenanceHandover } from '../services/maintenanceApi';
import { getDirections } from '../services/goongService';
import { getLastLocation } from '../services/locationTracking';
import {
  STAGE_LABEL,
  canDriverCancel,
  deriveMaintenanceAction,
  getRouteLeg,
  getStageTarget,
} from '../state/maintenanceFlow';
import { getErrorMessage } from '../utils/errors';
import { confirmAction, notify } from '../utils/notify';
import { formatPrice } from '../utils/pricing';
import NavigationName from '../constants/NavigationName';
import DriverMap from '../components/driver/DriverMap';
import SwipeActionButton from '../components/driver/SwipeActionButton';
import HandoverModal from '../components/driver/HandoverModal';
import ScreenHeader from '../components/ui/ScreenHeader';
import FooterBar from '../components/ui/FooterBar';
import PrimaryButton from '../components/ui/PrimaryButton';
import Card from '../components/ui/Card';
import { colors } from '../theme';
import { styles } from './MaintenanceJobScreen.styles';

const formatTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => n.toString().padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())} ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};

// Đơn bảo dưỡng / đăng kiểm hộ đang làm: đến nhận xe, đưa tới cơ sở, lấy xe về và trả khách.
export default function MaintenanceJobScreen() {
  const navigation = useNavigation();
  const { user } = useAuth();
  const { height } = useWindowDimensions();
  const location = useDriverLocation();
  const { job, busy, error, advance, cancel, sendQuote, finish, clearError } = useMaintenanceJob();

  const [summary, setSummary] = useState(null);
  const [routeLine, setRouteLine] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null);
  const [handoverVisible, setHandoverVisible] = useState(false);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [transportInput, setTransportInput] = useState('');
  const [repairInput, setRepairInput] = useState('');
  const [quoteNoteInput, setQuoteNoteInput] = useState('');

  useEffect(() => {
    if (!job) return;
    setTransportInput(job.transport_fee != null ? String(job.transport_fee) : '');
    setRepairInput(job.repair_quote != null ? String(job.repair_quote) : '');
    setQuoteNoteInput(job.negotiated_note ?? '');
  }, [job?.id, job?.transport_fee, job?.repair_quote, job?.negotiated_note]);

  const jobId = job?.id ?? null;
  const leg = getRouteLeg(job);
  const hasLocation = Boolean(location);
  const target = getStageTarget(job);
  const targetLat = target?.lat ?? null;
  const targetLng = target?.lng ?? null;

  // Không còn đơn (đã trả xe, bỏ đơn, khách hủy) thì về màn chính, trừ khi đang hiện tổng kết.
  useEffect(() => {
    if (job || summary) return;
    if (error === 'MAINTENANCE_CANCELLED') {
      notify('Đơn đã bị hủy', getErrorMessage(error));
      clearError();
    }
    navigation.navigate(NavigationName.DriverTabs);
  }, [job, summary, error, navigation, clearError]);

  // Tuyến đường chỉ tính lại khi đổi chặng (tiết kiệm hạn mức Goong), không tính mỗi lần GPS đổi.
  useEffect(() => {
    if (!jobId || targetLat == null || targetLng == null) return undefined;
    const here = getLastLocation();
    if (!here) return undefined;
    let cancelled = false;
    getDirections({ lat: here.latitude, lng: here.longitude }, { lat: targetLat, lng: targetLng }).then(({ data }) => {
      if (cancelled) return;
      setRouteLine(data?.polyline ?? null);
      setRouteInfo(data ? { distanceKm: data.distanceKm, durationMin: data.durationMin } : null);
    });
    return () => {
      cancelled = true;
    };
    // Chỉ chặng (leg) và việc đã có vị trí quyết định tuyến; tọa độ đích đổi theo chặng.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId, leg, hasLocation]);

  if (!job && !summary) return null;

  const action = deriveMaintenanceAction(job);
  const headerTitle = job ? STAGE_LABEL[job.driver_stage] : 'Hoàn tất đơn';

  const handleAdvance = async (nextStage) => {
    const { error: advanceError, data, skipped } = await advance(nextStage);
    if (skipped) return;
    if (advanceError) {
      notify('Chưa chuyển được bước', getErrorMessage(advanceError, advanceError.message));
      return;
    }
    if (data?.driver_stage === 'delivered') setSummary(data);
  };

  const handleCancel = () => {
    confirmAction({
      title: 'Bỏ đơn',
      message: 'Đơn sẽ quay lại bảng đơn cho tài xế khác nhận. Bạn chỉ bỏ được trước khi nhận xe.',
      confirmText: 'Bỏ đơn',
      destructive: true,
      onConfirm: async () => {
        const { error: cancelError } = await cancel();
        if (cancelError) notify('Chưa bỏ được đơn', getErrorMessage(cancelError, cancelError.message));
      },
    });
  };

  const closeSummary = () => {
    setSummary(null);
    finish();
    navigation.navigate(NavigationName.DriverTabs);
  };

  const handleSendQuote = async () => {
    const tFee = Number(String(transportInput).replace(/[^\d]/g, '') || 0);
    const rFee = Number(String(repairInput).replace(/[^\d]/g, '') || 0);
    if (tFee + rFee <= 0) {
      notify('Thiếu số tiền', 'Vui lòng nhập phí nhận/giao hoặc chi phí dịch vụ lớn hơn 0đ.');
      return;
    }
    const { error: quoteErr, skipped } = await sendQuote({
      transportFee: tFee,
      repairQuote: rFee,
      note: quoteNoteInput,
    });
    if (skipped) return;
    if (quoteErr) {
      notify('Chưa gửi được báo giá', getErrorMessage(quoteErr, quoteErr.message));
      return;
    }
    setQuoteOpen(false);
    notify('Đã gửi báo giá', `Tổng chi phí thương lượng ${formatPrice(tFee + rFee)} đã gửi tới khách hàng để duyệt.`);
  };

  const totalNegotiated = Number(job?.repair_quote || 0) + Number(job?.transport_fee || 0);
  const hasAnyQuote = (job?.repair_quote != null || job?.transport_fee != null) && totalNegotiated > 0;
  const isQuoteApproved =
    Boolean(job?.customer_approved_at) && !['pending', 'quoted'].includes(job?.status);
  const deliveryBlockedByApproval = action?.nextStage === 'delivered' && !isQuoteApproved;

  const call = () => job?.customer_phone && Linking.openURL(`tel:${job.customer_phone}`);
  const message = () => job?.customer_phone && Linking.openURL(`sms:${job.customer_phone}`);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScreenHeader title={headerTitle} onBack={() => navigation.navigate(NavigationName.DriverTabs)} />

      {job ? (
        <>
          <DriverMap
            style={{ height: height * 0.32 }}
            driver={location ? { lat: location.latitude, lng: location.longitude, heading: location.heading, speed: location.speed } : null}
            follow="driver"
            pickup={targetLat != null ? { lat: targetLat, lng: targetLng } : null}
            destination={null}
            routeLine={routeLine}
          />

          <ScrollView style={styles.sheet} contentContainerStyle={styles.sheetContent}>
            <View style={styles.titleRow}>
              <Text style={styles.service}>{job.service_type === 'inspection' ? 'Đăng kiểm hộ' : 'Bảo dưỡng xe'}</Text>
              <Text style={styles.stage}>{STAGE_LABEL[job.driver_stage]}</Text>
            </View>
            {routeInfo ? (
              <Text style={styles.routeChip}>
                {routeInfo.durationMin} phút • {routeInfo.distanceKm} km tới điểm đến
              </Text>
            ) : null}

            <Card style={styles.card}>
              <Text style={styles.label}>{target.title}</Text>
              <Text style={styles.value}>{target.name ? `${target.name}` : ''}</Text>
              <Text style={styles.address}>{target.address ?? 'Theo yêu cầu của khách'}</Text>
              {job.driver_stage === 'at_center' ? (
                <Text style={styles.hint}>
                  Xe đang ở cơ sở. Khi cơ sở xong, lấy xe và bấm “Đã lấy xe từ cơ sở”. Bạn có thể nhận chuyến khác trong lúc chờ.
                </Text>
              ) : null}
            </Card>

            <Card style={styles.card}>
              <Text style={styles.label}>XE CỦA KHÁCH</Text>
              <Text style={styles.value}>
                {[job.vehicle_make, job.vehicle_name].filter(Boolean).join(' ') || job.car_model}
              </Text>
              <Text style={styles.address}>
                {[
                  job.license_plate && `Biển số ${job.license_plate}`,
                  job.vehicle_type,
                  job.registration_year && `Đời ${job.registration_year}`,
                ]
                  .filter(Boolean)
                  .join(' • ')}
              </Text>
              {job.service_type === 'inspection' && job.inspection_details ? (
                <View style={{ marginTop: 6, gap: 3 }}>
                  {job.inspection_details.plate_color_label ? (
                    <Text style={styles.hint}>
                      Loại biển: {job.inspection_details.plate_color_label}
                    </Text>
                  ) : null}
                  {job.inspection_details.expiry_status_label ? (
                    <Text style={styles.hint}>
                      Tình trạng: {job.inspection_details.expiry_status_label}
                      {job.inspection_details.expiry_date
                        ? ` (Hạn ${job.inspection_details.expiry_date})`
                        : ''}
                    </Text>
                  ) : null}
                  {Array.isArray(job.inspection_details.document_labels) &&
                  job.inspection_details.document_labels.length > 0 ? (
                    <Text style={styles.hint}>
                      Giấy tờ sẵn có: {job.inspection_details.document_labels.join(', ')}
                    </Text>
                  ) : null}
                  {Array.isArray(job.inspection_details.addon_labels) &&
                  job.inspection_details.addon_labels.length > 0 ? (
                    <Text style={styles.hint}>
                      Hỗ trợ thêm: {job.inspection_details.addon_labels.join(', ')}
                    </Text>
                  ) : null}
                  {job.inspection_details.customer_note ? (
                    <Text style={styles.hint}>
                      Ghi chú khách: {job.inspection_details.customer_note}
                    </Text>
                  ) : null}
                </View>
              ) : (
                <>
                  {job.service_type !== 'inspection' && job.last_maintenance ? (
                    <Text style={styles.hint}>Lần bảo dưỡng gần nhất: {job.last_maintenance}</Text>
                  ) : null}
                  {job.note ? <Text style={styles.hint}>Yêu cầu: {job.note}</Text> : null}
                </>
              )}
            </Card>

            <Card style={styles.card}>
              <Text style={styles.label}>KHÁCH HÀNG</Text>
              <Text style={styles.value}>{job.customer_name}</Text>
              <Text style={styles.address}>Hẹn lúc {formatTime(job.scheduled_at)}</Text>
              {job.customer_phone ? (
                <View style={styles.contactRow}>
                  <TouchableOpacity style={styles.contactButton} onPress={call} accessibilityRole="button" accessibilityLabel="Gọi khách">
                    <Ionicons name="call" size={18} color={colors.blue600} />
                    <Text style={styles.contactText}>Gọi</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.contactButton} onPress={message} accessibilityRole="button" accessibilityLabel="Nhắn tin cho khách">
                    <Ionicons name="chatbubble" size={18} color={colors.blue600} />
                    <Text style={styles.contactText}>Nhắn tin</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </Card>

            <Card style={styles.card}>
              <Text style={styles.label}>
                {job.service_type === 'inspection' ? 'TRUNG TÂM ĐĂNG KIỂM' : 'CƠ SỞ BẢO DƯỠNG'}
              </Text>
              <Text style={styles.value}>{job.center_name ?? 'Chưa chọn cơ sở'}</Text>
              <Text style={styles.address}>{job.center_address ?? ''}</Text>
            </Card>

            <Card style={styles.card}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={styles.label}>GIÁ THƯƠNG LƯỢNG & THANH TOÁN</Text>
                <TouchableOpacity onPress={() => setQuoteOpen((v) => !v)}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: colors.blue600 }}>
                    {quoteOpen ? 'Thu gọn' : hasAnyQuote ? 'Cập nhật giá' : 'Nhập báo giá'}
                  </Text>
                </TouchableOpacity>
              </View>

              {hasAnyQuote ? (
                <View style={{ marginTop: 6, gap: 4 }}>
                  <Text style={styles.value}>Tổng cộng: {formatPrice(totalNegotiated)}</Text>
                  <Text style={styles.address}>
                    Phí nhận/giao: {formatPrice(Number(job.transport_fee || 0))} • Chi phí {job.service_type === 'inspection' ? 'đăng kiểm' : 'sửa chữa'}: {formatPrice(Number(job.repair_quote || 0))}
                  </Text>
                  <Text style={[styles.hint, { color: job.customer_approved_at ? colors.success : colors.warning, fontWeight: '700' }]}>
                    {job.customer_approved_at
                      ? `✓ Khách đã đồng ý • Trả bằng ${job.payment_method === 'wallet' ? 'Ví DrivePlus' : 'Tiền mặt'}`
                      : job.status === 'quoted'
                        ? '⏳ Đang chờ khách đồng ý báo giá và chọn thanh toán'
                        : `Phương thức dự kiến: ${job.payment_method === 'wallet' ? 'Ví DrivePlus' : 'Tiền mặt'}`}
                  </Text>
                  {job.negotiated_note ? (
                    <Text style={styles.hint}>Ghi chú: {job.negotiated_note}</Text>
                  ) : null}
                </View>
              ) : (
                <Text style={styles.hint}>
                  Chưa có báo giá thương lượng. Hãy nhập chi phí dự kiến để khách đồng ý và chọn Tiền mặt hoặc Ví DrivePlus.
                </Text>
              )}

              {(quoteOpen || !hasAnyQuote) && (
                <View style={{ marginTop: 12, gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.slate100 }}>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: colors.slate700 }}>
                    {job.service_type === 'inspection'
                      ? 'Phí nhận/giao & làm thủ tục hộ (VNĐ)'
                      : 'Phí nhận & giao xe (VNĐ)'}
                  </Text>
                  <TextInput
                    value={transportInput}
                    onChangeText={setTransportInput}
                    keyboardType="numeric"
                    placeholder={job.service_type === 'inspection' ? 'Ví dụ: 350000' : 'Ví dụ: 100000'}
                    placeholderTextColor="#94A3B8"
                    style={{
                      borderWidth: 1,
                      borderColor: colors.slate200,
                      borderRadius: 10,
                      paddingHorizontal: 12,
                      paddingVertical: 9,
                      backgroundColor: colors.white,
                      fontSize: 14,
                      color: colors.slate900,
                    }}
                  />
                  <Text style={{ fontSize: 12, fontWeight: '600', color: colors.slate700 }}>
                    {job.service_type === 'inspection'
                      ? 'Lệ phí trạm & đường bộ theo biên lai (VNĐ)'
                      : 'Chi phí bảo dưỡng / sửa chữa (VNĐ)'}
                  </Text>
                  <TextInput
                    value={repairInput}
                    onChangeText={setRepairInput}
                    keyboardType="numeric"
                    placeholder="Ví dụ: 350000"
                    placeholderTextColor="#94A3B8"
                    style={{
                      borderWidth: 1,
                      borderColor: colors.slate200,
                      borderRadius: 10,
                      paddingHorizontal: 12,
                      paddingVertical: 9,
                      backgroundColor: colors.white,
                      fontSize: 14,
                      color: colors.slate900,
                    }}
                  />
                  <Text style={{ fontSize: 12, fontWeight: '600', color: colors.slate700 }}>
                    Ghi chú thương lượng (không bắt buộc)
                  </Text>
                  <TextInput
                    value={quoteNoteInput}
                    onChangeText={setQuoteNoteInput}
                    placeholder="Ví dụ: Đã bao gồm thay dầu và phí cầu đường"
                    placeholderTextColor="#94A3B8"
                    style={{
                      borderWidth: 1,
                      borderColor: colors.slate200,
                      borderRadius: 10,
                      paddingHorizontal: 12,
                      paddingVertical: 9,
                      backgroundColor: colors.white,
                      fontSize: 13,
                      color: colors.slate900,
                    }}
                  />
                  <PrimaryButton
                    title="Gửi báo giá cho khách"
                    onPress={handleSendQuote}
                    loading={busy}
                  />
                </View>
              )}
            </Card>

            {canDriverCancel(job) ? (
              <TouchableOpacity style={styles.cancelLink} onPress={handleCancel} accessibilityRole="button">
                <Text style={styles.cancelText}>Bỏ đơn</Text>
              </TouchableOpacity>
            ) : null}
          </ScrollView>

          {action ? (
            <FooterBar>
              {deliveryBlockedByApproval ? (
                <View style={{ gap: 6 }}>
                  <View
                    style={{
                      backgroundColor: '#FEF3C7',
                      borderWidth: 1,
                      borderColor: '#F59E0B',
                      borderRadius: 10,
                      paddingHorizontal: 10,
                      paddingVertical: 8,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '600', color: '#92400E', textAlign: 'center' }}>
                      {hasAnyQuote
                        ? '⏳ Khách hàng chưa xác nhận báo giá trên User App. Khi khách đồng ý, bạn mới có thể chụp ảnh trả xe và nhận tiền.'
                        : '⚠️ Bạn chưa gửi báo giá. Hãy nhập và gửi báo giá ở mục trên để khách xác nhận trước khi trả xe.'}
                    </Text>
                  </View>
                  <PrimaryButton
                    title={hasAnyQuote ? 'Đang chờ khách duyệt báo giá...' : 'Chưa thể trả xe (Cần báo giá)'}
                    onPress={() =>
                      notify(
                        'Chưa thể chụp ảnh trả xe',
                        hasAnyQuote
                          ? 'Khách hàng cần bấm Đồng ý báo giá và chọn phương thức thanh toán trên User App trước khi bạn trả xe.'
                          : 'Hãy nhập Phí nhận/giao và Chi phí dịch vụ/đăng kiểm rồi gửi báo giá cho khách trước.'
                      )
                    }
                    disabled
                  />
                </View>
              ) : action.requiresHandover ? (
                <PrimaryButton title={action.label} onPress={() => setHandoverVisible(true)} loading={busy} />
              ) : (
                <SwipeActionButton label={action.label} onComplete={() => handleAdvance(action.nextStage)} loading={busy} />
              )}
            </FooterBar>
          ) : null}

          {action?.requiresHandover ? (
            <HandoverModal
              key={`${jobId}:${action.requiresHandover}`}
              visible={handoverVisible}
              phase={action.requiresHandover}
              booking={{ id: jobId }}
              userId={user?.id}
              submit={submitMaintenanceHandover}
              onClose={() => setHandoverVisible(false)}
              onSubmitted={() => {
                setHandoverVisible(false);
                handleAdvance(action.nextStage);
              }}
            />
          ) : null}
        </>
      ) : null}

      <Modal transparent animationType="slide" visible={Boolean(summary)} onRequestClose={closeSummary}>
        <View style={styles.overlay}>
          <View style={styles.summarySheet}>
            <Ionicons name="checkmark-circle" size={56} color={colors.success} />
            <Text style={styles.summaryTitle}>Hoàn tất đơn</Text>
            <Text style={styles.summaryText}>
              Bạn đã trả xe {[summary?.vehicle_make, summary?.vehicle_name].filter(Boolean).join(' ')} cho khách.
              {summary && (Number(summary.repair_quote || 0) + Number(summary.transport_fee || 0)) > 0
                ? `\nTổng giá thương lượng: ${formatPrice(Number(summary.repair_quote || 0) + Number(summary.transport_fee || 0))} (${summary.payment_method === 'wallet' ? 'Ví DrivePlus' : 'Tiền mặt'})`
                : ''}
            </Text>
            <PrimaryButton title="Về trang chính" onPress={closeSummary} style={styles.summaryButton} />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
