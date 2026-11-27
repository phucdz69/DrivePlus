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
import { styles } from './MaintenanceServiceScreen.styles';

const CURRENT_YEAR = new Date().getFullYear();

const showAlert = (title, message) => {
  if (Platform.OS === 'web') {
    window.alert(message ? `${title}: ${message}` : title);
    return;
  }
  Alert.alert(title, message);
};

export default function MaintenanceServiceScreen() {
  const navigation = useNavigation();
  const { params = {} } = useRoute();
  const serviceType = params.serviceType === 'inspection' ? 'inspection' : 'periodic';
  const [vehicleMake, setVehicleMake] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [vehicleName, setVehicleName] = useState('');
  const [licensePlate, setLicensePlate] = useState('');
  const [registrationYear, setRegistrationYear] = useState('');
  const [lastMaintenance, setLastMaintenance] = useState('');
  const [serviceRequest, setServiceRequest] = useState('');

  const handleContinue = () => {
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
          {serviceType === 'inspection' ? 'Yêu cầu đăng kiểm' : 'Yêu cầu bảo dưỡng'}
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
              {serviceType === 'inspection' ? 'Yêu cầu đăng kiểm hộ' : 'Thông tin xe của bạn'}
            </Text>
            <Text style={styles.description}>
              DrivePlus kết nối bạn với cơ sở đối tác gần nhất. Cơ sở sẽ kiểm tra xe và gửi
              báo giá trước khi tiến hành dịch vụ.
            </Text>
          </View>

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
              label: serviceType === 'inspection' ? 'Yêu cầu đăng kiểm' : 'Yêu cầu bảo dưỡng',
              value: serviceRequest,
              onChangeText: setServiceRequest,
              placeholder:
                serviceType === 'inspection'
                  ? 'Ghi chú về lịch đăng kiểm hoặc yêu cầu dành cho xe...'
                  : 'Mô tả hạng mục cần kiểm tra hoặc dấu hiệu bất thường...',
              multiline: true,
              textAlignVertical: 'top',
            })}
          </View>

          <View style={styles.notice}>
            <Ionicons name="information-circle-outline" size={20} color="#1D4ED8" />
            <Text style={styles.noticeText}>
              Chi phí dịch vụ do cơ sở báo sau khi kiểm tra và bạn thanh toán trực tiếp cho cơ
              sở. Phí nhận xe và giao trả sẽ được DrivePlus xác nhận riêng.
            </Text>
          </View>

          <TouchableOpacity
            style={styles.continueButton}
            onPress={handleContinue}
            activeOpacity={0.85}
          >
            <Text style={styles.continueText}>Tìm cơ sở gần bạn</Text>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
