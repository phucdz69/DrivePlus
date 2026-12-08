import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import NavigationName from '../constants/NavigationName';
import { createMaintenanceAppointment } from '../services/maintenanceService';
import PaymentMethodPicker from '../components/PaymentMethodPicker';
import goHome from '../navigation/goHome';
import { styles } from './MaintenanceConfirmScreen.styles';

const formatDateTime = (iso) => {
  const date = new Date(iso);
  const pad = (value) => value.toString().padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())} - ${pad(date.getDate())}/${pad(
    date.getMonth() + 1
  )}/${date.getFullYear()}`;
};

const SummaryRow = ({ icon, title, value }) => (
  <View style={styles.summaryRow}>
    <View style={styles.summaryIcon}>
      <Ionicons name={icon} size={18} color="#1D4ED8" />
    </View>
    <View style={styles.summaryText}>
      <Text style={styles.summaryLabel}>{title}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  </View>
);

export default function MaintenanceConfirmScreen() {
  const navigation = useNavigation();
  const { params = {} } = useRoute();
  const isInspection = params.serviceType === 'inspection';
  const insp = params.inspectionDetails || null;
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [isLoading, setIsLoading] = useState(false);

  const requiredParams = [
    params.vehicleMake,
    params.vehicleName,
    params.licensePlate,
    params.centerId,
    params.fullName,
    params.phone,
    params.pickupAddress,
    params.scheduledAt,
    ...(isInspection ? [] : [params.vehicleType]),
  ];
  const hasRequiredParams = requiredParams.every(Boolean);

  const showAlert = (title, message, onOk) => {
    if (Platform.OS === 'web') {
      window.alert(message ? `${title}\n\n${message}` : title);
      onOk?.();
      return;
    }
    Alert.alert(title, message, onOk ? [{ text: 'OK', onPress: onOk }] : undefined);
  };

  const handleConfirm = async () => {
    if (!hasRequiredParams) {
      showAlert(
        'Thiếu thông tin',
        isInspection
          ? 'Vui lòng quay lại kiểm tra thông tin hồ sơ đăng kiểm.'
          : 'Vui lòng quay lại kiểm tra thông tin yêu cầu bảo dưỡng.'
      );
      return;
    }

    setIsLoading(true);
    try {
      const { error } = await createMaintenanceAppointment({
        service_type: isInspection ? 'inspection' : 'periodic',
        status: 'pending',
        center_id: params.centerId,
        center_name: params.centerName,
        center_address: params.centerAddress,
        center_latitude: params.centerLatitude ?? null,
        center_longitude: params.centerLongitude ?? null,
        customer_name: params.fullName,
        customer_phone: params.phone,
        car_model: `${params.vehicleMake} ${params.vehicleName}`,
        scheduled_at: params.scheduledAt,
        note: params.serviceRequest,
        package_id: null,
        package_name: null,
        base_price: null,
        vat_amount: null,
        total_price: null,
        vehicle_make: params.vehicleMake,
        vehicle_type: params.vehicleType,
        vehicle_name: params.vehicleName,
        license_plate: params.licensePlate,
        registration_year: params.registrationYear,
        last_maintenance: isInspection ? null : params.lastMaintenance,
        inspection_details: isInspection
          ? {
              ...(insp || {}),
              center_lat: params.centerLatitude ?? insp?.center_lat ?? null,
              center_lng: params.centerLongitude ?? insp?.center_lng ?? null,
            }
          : null,
        pickup_address: params.pickupAddress,
        pickup_latitude: params.pickupLatitude,
        pickup_longitude: params.pickupLongitude,
        transport_fee: null,
        repair_quote: null,
        payment_method: paymentMethod,
      });

      if (error) {
        const isInsufficient =
          error.code === 'P0001' ||
          error.message?.includes('INSUFFICIENT_WALLET_BALANCE') ||
          error.details?.includes('INSUFFICIENT_WALLET_BALANCE');

        showAlert(
          isInsufficient ? 'Số dư ví không đủ' : 'Gửi yêu cầu thất bại',
          error.message ||
            (isInspection
              ? 'Có lỗi xảy ra khi gửi yêu cầu đăng kiểm.'
              : 'Có lỗi xảy ra khi gửi yêu cầu bảo dưỡng.')
        );
        return;
      }

      showAlert(
        'Đã gửi yêu cầu',
        isInspection
          ? 'Yêu cầu đăng kiểm hộ đã được gửi. Tài xế sẽ liên hệ nhận xe và báo chi tiết lệ phí trạm + phí đưa đón.'
          : 'DrivePlus sẽ xác nhận phí nhận và giao xe với bạn.',
        () => goHome(navigation)
      );
    } catch (error) {
      showAlert('Không thể gửi yêu cầu', error.message || 'Vui lòng thử lại sau.');
    } finally {
      setIsLoading(false);
    }
  };

  if (!hasRequiredParams) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color="#1E293B" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Xác nhận yêu cầu</Text>
          <View style={styles.backButton} />
        </View>
        <Text style={styles.missingText}>
          Thiếu thông tin yêu cầu. Vui lòng quay lại và nhập đầy đủ dữ liệu.
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#1E293B" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Xác nhận yêu cầu</Text>
        <View style={styles.backButton} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {isInspection ? 'Hồ sơ xe & đăng kiểm' : 'Thông tin xe và bảo dưỡng'}
          </Text>
          <SummaryRow
            icon="car-outline"
            title="XE"
            value={`${params.vehicleMake} ${params.vehicleName} (${params.vehicleType})`}
          />
          <SummaryRow
            icon="card-outline"
            title={isInspection ? 'BIỂN SỐ • LOẠI BIỂN • ĐỜI XE' : 'BIỂN SỐ • NĂM ĐĂNG KÝ'}
            value={
              isInspection
                ? `${params.licensePlate} • ${insp?.plate_color_label || 'Biển trắng'} • ${params.registrationYear}`
                : `${params.licensePlate} • ${params.registrationYear}`
            }
          />
          {isInspection ? (
            <>
              <SummaryRow
                icon="calendar-number-outline"
                title="TÌNH TRẠNG & HẠN TEM"
                value={`${insp?.expiry_status_label || 'Đăng kiểm định kỳ'}${insp?.expiry_date ? ` (${insp.expiry_date})` : ''}`}
              />
              {Array.isArray(insp?.document_labels) && insp.document_labels.length > 0 ? (
                <SummaryRow
                  icon="folder-open-outline"
                  title="GIẤY TỜ SẴN CÓ"
                  value={insp.document_labels.join(', ')}
                />
              ) : null}
              {Array.isArray(insp?.addon_labels) && insp.addon_labels.length > 0 ? (
                <SummaryRow
                  icon="add-circle-outline"
                  title="HỖ TRỢ THÊM"
                  value={insp.addon_labels.join(', ')}
                />
              ) : null}
              {insp?.customer_note ? (
                <SummaryRow
                  icon="chatbox-ellipses-outline"
                  title="GHI CHÚ KHÁCH HÀNG"
                  value={insp.customer_note}
                />
              ) : null}
            </>
          ) : (
            <>
              <SummaryRow
                icon="build-outline"
                title="BẢO DƯỠNG GẦN NHẤT"
                value={params.lastMaintenance}
              />
              <SummaryRow
                icon="chatbox-ellipses-outline"
                title="YÊU CẦU"
                value={params.serviceRequest}
              />
            </>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {isInspection ? 'Trung tâm đăng kiểm & nhận xe' : 'Cơ sở và nhận xe'}
          </Text>
          <SummaryRow
            icon="business-outline"
            title={params.centerName}
            value={params.centerAddress}
          />
          <SummaryRow
            icon="location-outline"
            title="ĐỊA CHỈ NHẬN XE"
            value={params.pickupAddress}
          />
          <SummaryRow
            icon="calendar-outline"
            title="THỜI GIAN NHẬN XE"
            value={formatDateTime(params.scheduledAt)}
          />
          <SummaryRow
            icon="person-outline"
            title="NGƯỜI LIÊN HỆ"
            value={`${params.fullName} • ${params.phone}`}
          />
        </View>

        <PaymentMethodPicker
          value={paymentMethod}
          onChange={setPaymentMethod}
          amount={null}
        />

        <View style={styles.notice}>
          <Ionicons name="information-circle-outline" size={20} color="#1D4ED8" />
          <Text style={styles.noticeText}>
            {isInspection
              ? 'Tổng chi phí gồm 2 khoản minh bạch: (1) Phí nhận, giao xe & làm thủ tục hộ; (2) Lệ phí kiểm định + phí đường bộ theo biên lai thực tế tại trạm. Tài xế sẽ gửi báo giá để bạn duyệt trước khi hoàn tất thanh toán.'
              : 'Đây là yêu cầu kết nối, chưa phải xác nhận sửa chữa. DrivePlus sẽ xác nhận phí nhận và giao xe. Cơ sở sẽ kiểm tra rồi gửi báo giá; chỉ sửa sau khi bạn đồng ý. Tiền sửa chữa được thanh toán trực tiếp cho cơ sở.'}
          </Text>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.submitButton, isLoading && styles.submitButtonDisabled]}
          onPress={handleConfirm}
          disabled={isLoading}
        >
          {isLoading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.submitText}>Gửi yêu cầu</Text>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}