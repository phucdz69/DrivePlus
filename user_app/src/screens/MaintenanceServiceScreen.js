import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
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
import {
  DRIVEPLUS_ESCORT_FEE_EST,
  INSPECTION_ADDONS,
  INSPECTION_DOCUMENTS,
  INSPECTION_EXPIRY_STATUSES,
  INSPECTION_PLATE_TYPES,
  INSPECTION_VEHICLE_GROUPS,
} from '../data/maintenanceData';
import { styles } from './MaintenanceServiceScreen.styles';

const CURRENT_YEAR = new Date().getFullYear();

const showAlert = (title, message) => {
  if (Platform.OS === 'web') {
    window.alert(message ? `${title}: ${message}` : title);
    return;
  }
  Alert.alert(title, message);
};

const toggleListValue = (list, value) =>
  list.includes(value) ? list.filter((item) => item !== value) : [...list, value];

export default function MaintenanceServiceScreen() {
  const navigation = useNavigation();
  const { params = {} } = useRoute();
  const serviceType = params.serviceType === 'inspection' ? 'inspection' : 'periodic';
  const isInspection = serviceType === 'inspection';

  const [vehicleMake, setVehicleMake] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [vehicleName, setVehicleName] = useState('');
  const [licensePlate, setLicensePlate] = useState('');
  const [registrationYear, setRegistrationYear] = useState('');
  const [lastMaintenance, setLastMaintenance] = useState('');
  const [serviceRequest, setServiceRequest] = useState('');

  // State riêng cho mẫu Đăng kiểm hộ (Plan 2)
  const [vehicleGroup, setVehicleGroup] = useState(INSPECTION_VEHICLE_GROUPS[0].id);
  const [plateColor, setPlateColor] = useState('white');
  const [expiryStatus, setExpiryStatus] = useState('soon');
  const [expiryDate, setExpiryDate] = useState('');
  const [selectedDocs, setSelectedDocs] = useState(['car_reg', 'insurance_tnds', 'old_cert']);
  const [selectedAddons, setSelectedAddons] = useState([]);

  const selectedVehicleGroupObj =
    INSPECTION_VEHICLE_GROUPS.find((g) => g.id === vehicleGroup) || INSPECTION_VEHICLE_GROUPS[0];

  const handleContinue = () => {
    if (isInspection) {
      if (!vehicleMake.trim() || !vehicleName.trim() || !licensePlate.trim() || !registrationYear.trim()) {
        showAlert('Thiếu thông tin', 'Vui lòng nhập hãng xe, tên xe, biển số và năm đăng ký.');
        return;
      }

      const year = Number(registrationYear);
      if (!/^\d{4}$/.test(registrationYear) || year < 1900 || year > CURRENT_YEAR) {
        showAlert('Năm đăng ký không hợp lệ', `Vui lòng nhập năm từ 1900 đến ${CURRENT_YEAR}.`);
        return;
      }

      if (selectedDocs.length === 0) {
        showAlert(
          'Chưa chọn giấy tờ',
          'Vui lòng xác nhận ít nhất 1 loại giấy tờ hiện có (Cà vẹt / BH TNDS / Sổ cũ) để tài xế chuẩn bị hồ sơ.'
        );
        return;
      }

      const plateColorObj = INSPECTION_PLATE_TYPES.find((p) => p.id === plateColor);
      const expiryObj = INSPECTION_EXPIRY_STATUSES.find((e) => e.id === expiryStatus);
      const docLabels = INSPECTION_DOCUMENTS.filter((d) => selectedDocs.includes(d.id)).map((d) => d.label);
      const addonLabels = INSPECTION_ADDONS.filter((a) => selectedAddons.includes(a.id)).map((a) => a.label);

      const inspectionDetails = {
        vehicle_group: selectedVehicleGroupObj.id,
        vehicle_group_label: selectedVehicleGroupObj.label,
        plate_color: plateColor,
        plate_color_label: plateColorObj?.label || 'Biển trắng',
        expiry_status: expiryStatus,
        expiry_status_label: expiryObj?.label || 'Sắp hết hạn',
        expiry_date: expiryStatus === 'first_time' ? null : expiryDate.trim() || null,
        documents: selectedDocs,
        document_labels: docLabels,
        addons: selectedAddons,
        addon_labels: addonLabels,
        customer_note: serviceRequest.trim() || null,
      };

      const summaryParts = [
        `Nhóm xe: ${selectedVehicleGroupObj.label}`,
        `Biển: ${plateColorObj?.label || 'Biển trắng'}`,
        `Tình trạng: ${expiryObj?.label || ''}${inspectionDetails.expiry_date ? ` (Hạn ${inspectionDetails.expiry_date})` : ''}`,
        `Giấy tờ sẵn có: ${docLabels.join(', ')}`,
      ];
      if (addonLabels.length > 0) {
        summaryParts.push(`Dịch vụ thêm: ${addonLabels.join(', ')}`);
      }
      if (serviceRequest.trim()) {
        summaryParts.push(`Ghi chú: ${serviceRequest.trim()}`);
      }

      navigation.navigate(NavigationName.MaintenanceCenter, {
        serviceType,
        vehicleMake: vehicleMake.trim(),
        vehicleType: selectedVehicleGroupObj.label,
        vehicleName: vehicleName.trim(),
        licensePlate: licensePlate.trim().toUpperCase(),
        registrationYear: year,
        lastMaintenance: null,
        serviceRequest: summaryParts.join(' • '),
        inspectionDetails,
      });
      return;
    }

    const requiredValues = [
      vehicleMake,
      vehicleType,
      vehicleName,
      licensePlate,
      registrationYear,
      lastMaintenance,
      serviceRequest,
    ];

    if (requiredValues.some((value) => !value.trim())) {
      showAlert('Thiếu thông tin', 'Vui lòng điền đầy đủ thông tin xe và yêu cầu dịch vụ.');
      return;
    }

    const year = Number(registrationYear);
    if (!/^\d{4}$/.test(registrationYear) || year < 1900 || year > CURRENT_YEAR) {
      showAlert('Năm đăng ký không hợp lệ', `Vui lòng nhập năm từ 1900 đến ${CURRENT_YEAR}.`);
      return;
    }

    navigation.navigate(NavigationName.MaintenanceCenter, {
      serviceType,
      vehicleMake: vehicleMake.trim(),
      vehicleType: vehicleType.trim(),
      vehicleName: vehicleName.trim(),
      licensePlate: licensePlate.trim().toUpperCase(),
      registrationYear: year,
      lastMaintenance: lastMaintenance.trim(),
      serviceRequest: serviceRequest.trim(),
    });
  };

  const renderField = ({
    label,
    value,
    onChangeText,
    placeholder,
    ...inputProps
  }) => (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={[styles.input, inputProps.multiline && styles.requestInput]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#94A3B8"
        {...inputProps}
      />
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#1E293B" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          {isInspection ? 'Yêu cầu đăng kiểm hộ' : 'Yêu cầu bảo dưỡng'}
        </Text>
        <View style={styles.backButton} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.intro}>
            <Text style={styles.title}>
              {isInspection ? 'Hồ sơ đăng kiểm hộ' : 'Thông tin xe của bạn'}
            </Text>
            <Text style={styles.description}>
              {isInspection
                ? 'DrivePlus cử tài xế nhận xe, làm thủ tục tại trung tâm đăng kiểm và giao trả xe tận nơi.'
                : 'DrivePlus kết nối bạn với cơ sở đối tác gần nhất. Cơ sở sẽ kiểm tra xe và gửi báo giá trước khi tiến hành dịch vụ.'}
            </Text>
          </View>

          {isInspection ? (
            <>
              {/* Thông tin xe */}
              <View style={styles.card}>
                <Text style={styles.sectionHeaderTitle}>1. Thông tin phương tiện</Text>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Nhóm xe đăng kiểm</Text>
                  <View style={styles.chipRow}>
                    {INSPECTION_VEHICLE_GROUPS.map((group) => {
                      const active = vehicleGroup === group.id;
                      return (
                        <TouchableOpacity
                          key={group.id}
                          style={[styles.chip, active && styles.chipActive]}
                          onPress={() => setVehicleGroup(group.id)}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {group.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
                {renderField({
                  label: 'Hãng xe',
                  value: vehicleMake,
                  onChangeText: setVehicleMake,
                  placeholder: 'Ví dụ: Toyota',
                  autoCapitalize: 'words',
                })}
                {renderField({
                  label: 'Tên xe / mẫu xe',
                  value: vehicleName,
                  onChangeText: setVehicleName,
                  placeholder: 'Ví dụ: Vios G',
                  autoCapitalize: 'words',
                })}
                {renderField({
                  label: 'Biển số xe',
                  value: licensePlate,
                  onChangeText: setLicensePlate,
                  placeholder: 'Ví dụ: 51A-123.45',
                  autoCapitalize: 'characters',
                })}
                {renderField({
                  label: 'Năm sản xuất / đăng ký',
                  value: registrationYear,
                  onChangeText: setRegistrationYear,
                  placeholder: `${CURRENT_YEAR}`,
                  keyboardType: 'number-pad',
                  maxLength: 4,
                })}
              </View>

              {/* Hồ sơ & tình trạng đăng kiểm */}
              <View style={styles.sectionCard}>
                <Text style={styles.sectionHeaderTitle}>2. Tình trạng đăng kiểm & giấy tờ</Text>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Màu biển số</Text>
                  <View style={styles.chipRow}>
                    {INSPECTION_PLATE_TYPES.map((item) => {
                      const active = plateColor === item.id;
                      return (
                        <TouchableOpacity
                          key={item.id}
                          style={[styles.chip, active && styles.chipActive]}
                          onPress={() => setPlateColor(item.id)}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {item.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Tình trạng hiện tại</Text>
                  <View style={styles.chipRow}>
                    {INSPECTION_EXPIRY_STATUSES.map((item) => {
                      const active = expiryStatus === item.id;
                      return (
                        <TouchableOpacity
                          key={item.id}
                          style={[styles.chip, active && styles.chipActive]}
                          onPress={() => setExpiryStatus(item.id)}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {item.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {expiryStatus !== 'first_time'
                  ? renderField({
                      label: 'Hạn tem đăng kiểm hiện tại (không bắt buộc)',
                      value: expiryDate,
                      onChangeText: setExpiryDate,
                      placeholder: 'Ví dụ: 12/2026',
                    })
                  : null}

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Giấy tờ xe bạn đã chuẩn bị sẵn</Text>
                  {INSPECTION_DOCUMENTS.map((doc) => {
                    const checked = selectedDocs.includes(doc.id);
                    return (
                      <TouchableOpacity
                        key={doc.id}
                        style={[styles.checkRow, checked && styles.checkRowActive]}
                        onPress={() => setSelectedDocs((prev) => toggleListValue(prev, doc.id))}
                      >
                        <Ionicons
                          name={checked ? 'checkbox' : 'square-outline'}
                          size={20}
                          color={checked ? '#2563EB' : '#94A3B8'}
                        />
                        <Text style={[styles.checkTitle, { flex: 1 }]}>{doc.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Dịch vụ hỗ trợ thêm */}
              <View style={styles.sectionCard}>
                <Text style={styles.sectionHeaderTitle}>3. Hỗ trợ thêm & ghi chú</Text>
                {INSPECTION_ADDONS.map((addon) => {
                  const checked = selectedAddons.includes(addon.id);
                  return (
                    <TouchableOpacity
                      key={addon.id}
                      style={[styles.checkRow, checked && styles.checkRowActive]}
                      onPress={() => setSelectedAddons((prev) => toggleListValue(prev, addon.id))}
                    >
                      <Ionicons
                        name={checked ? 'checkbox' : 'square-outline'}
                        size={20}
                        color={checked ? '#2563EB' : '#94A3B8'}
                      />
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                          <Text style={styles.checkTitle}>{addon.label}</Text>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: '#2563EB' }}>
                            {addon.estLabel}
                          </Text>
                        </View>
                        <Text style={styles.checkDesc}>{addon.desc}</Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
                {renderField({
                  label: 'Ghi chú cho tài xế (không bắt buộc)',
                  value: serviceRequest,
                  onChangeText: setServiceRequest,
                  placeholder: 'Ví dụ: Xe đang có giấy biên nhận ngân hàng, liên hệ trước 15 phút...',
                  multiline: true,
                  textAlignVertical: 'top',
                })}
              </View>

              {/* Bảng dự kiến 2 khoản phí minh bạch */}
              <View style={styles.feeCard}>
                <Text style={[styles.sectionHeaderTitle, { color: '#1E3A8A', marginBottom: 8 }]}>
                  Chi phí dự kiến (tách 2 khoản minh bạch)
                </Text>
                <View style={styles.feeRow}>
                  <Text style={styles.feeLabel}>1. Phí đưa đón & làm thủ tục hộ</Text>
                  <Text style={styles.feeValue}>{DRIVEPLUS_ESCORT_FEE_EST}</Text>
                </View>
                <View style={styles.feeDivider} />
                <View style={styles.feeRow}>
                  <Text style={styles.feeLabel}>
                    2. Lệ phí trạm ({selectedVehicleGroupObj.label})
                  </Text>
                  <Text style={styles.feeValue}>
                    {selectedVehicleGroupObj.feeLabel}
                    {'\n'}
                    {selectedVehicleGroupObj.roadFeeLabel}
                  </Text>
                </View>
              </View>
            </>
          ) : (
            <View style={styles.card}>
              {renderField({
                label: 'Hãng xe',
                value: vehicleMake,
                onChangeText: setVehicleMake,
                placeholder: 'Ví dụ: Toyota',
                autoCapitalize: 'words',
              })}
              {renderField({
                label: 'Loại xe',
                value: vehicleType,
                onChangeText: setVehicleType,
                placeholder: 'Ví dụ: Sedan, SUV, bán tải',
                autoCapitalize: 'words',
              })}
              {renderField({
                label: 'Tên xe / mẫu xe',
                value: vehicleName,
                onChangeText: setVehicleName,
                placeholder: 'Ví dụ: Vios G',
                autoCapitalize: 'words',
              })}
              {renderField({
                label: 'Biển số xe',
                value: licensePlate,
                onChangeText: setLicensePlate,
                placeholder: 'Ví dụ: 51A-123.45',
                autoCapitalize: 'characters',
              })}
              {renderField({
                label: 'Năm đăng ký',
                value: registrationYear,
                onChangeText: setRegistrationYear,
                placeholder: `${CURRENT_YEAR}`,
                keyboardType: 'number-pad',
                maxLength: 4,
              })}
              {renderField({
                label: 'Lần bảo dưỡng gần nhất',
                value: lastMaintenance,
                onChangeText: setLastMaintenance,
                placeholder: 'Ví dụ: 06/2025 hoặc Chưa từng bảo dưỡng',
              })}
              {renderField({
                label: 'Yêu cầu bảo dưỡng',
                value: serviceRequest,
                onChangeText: setServiceRequest,
                placeholder: 'Mô tả hạng mục cần kiểm tra hoặc dấu hiệu bất thường...',
                multiline: true,
                textAlignVertical: 'top',
              })}
            </View>
          )}

          <View style={styles.notice}>
            <Ionicons name="information-circle-outline" size={20} color="#1D4ED8" />
            <Text style={styles.noticeText}>
              {isInspection
                ? 'Tài xế sẽ gửi tổng báo giá gồm phí nhận/giao xe và lệ phí theo biên lai thực tế tại trạm để bạn duyệt trước khi thanh toán (Tiền mặt hoặc Ví DrivePlus).'
                : 'Chi phí dịch vụ do cơ sở báo sau khi kiểm tra và bạn thanh toán trực tiếp cho cơ sở. Phí nhận xe và giao trả sẽ được DrivePlus xác nhận riêng.'}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.continueButton}
            onPress={handleContinue}
            activeOpacity={0.85}
          >
            <Text style={styles.continueText}>
              {isInspection ? 'Chọn trung tâm đăng kiểm' : 'Tìm cơ sở gần bạn'}
            </Text>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
