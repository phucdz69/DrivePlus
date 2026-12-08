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
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useNavigation, useRoute } from '@react-navigation/native';
import NavigationName from '../constants/NavigationName';
import { useAuth } from '../context/AuthContext';
import { INSPECTION_SESSION_SLOTS } from '../data/maintenanceData';
import { styles } from './MaintenanceTimeScreen.styles';

const formatDate = (value) => {
  const today = new Date();
  if (
    value.getDate() === today.getDate() &&
    value.getMonth() === today.getMonth() &&
    value.getFullYear() === today.getFullYear()
  ) {
    return 'Hôm nay';
  }
  return `${value.getDate()}/${value.getMonth() + 1}/${value.getFullYear()}`;
};

const formatTime = (value) =>
  `${value.getHours().toString().padStart(2, '0')}:${value
    .getMinutes()
    .toString()
    .padStart(2, '0')}`;

const getDefaultInspectionDate = () => {
  const d = new Date();
  // Nếu hiện tại đã quá giờ làm việc hành chính trạm đăng kiểm, mặc định gợi ý 08:00 sáng mai
  if (d.getHours() >= 16 || d.getHours() < 7) {
    d.setDate(d.getDate() + (d.getHours() >= 16 ? 1 : 0));
    d.setHours(8, 0, 0, 0);
  }
  return d;
};

export default function MaintenanceTimeScreen() {
  const navigation = useNavigation();
  const { params = {} } = useRoute();
  const isInspection = params.serviceType === 'inspection';
  const { profile } = useAuth();
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [pickupAddress, setPickupAddress] = useState(params.pickupAddress ?? '');
  const [scheduledAt, setScheduledAt] = useState(() =>
    isInspection ? getDefaultInspectionDate() : new Date()
  );
  const [pickerDate, setPickerDate] = useState(() =>
    isInspection ? getDefaultInspectionDate() : new Date()
  );
  const [pickerMode, setPickerMode] = useState('date');
  const [showPicker, setShowPicker] = useState(false);

  const applySessionSlot = (slot) => {
    const next = new Date(scheduledAt);
    next.setHours(slot.hour, slot.minute, 0, 0);
    // Nếu chọn ca hôm nay mà giờ đó đã qua thì chuyển sang ngày mai
    if (next.getTime() < Date.now() - 5 * 60 * 1000) {
      next.setDate(next.getDate() + 1);
    }
    setScheduledAt(next);
  };

  const outsideWorkingHours =
    isInspection &&
    (scheduledAt.getDay() === 0 ||
      scheduledAt.getHours() < 7 ||
      (scheduledAt.getHours() === 7 && scheduledAt.getMinutes() < 30) ||
      scheduledAt.getHours() >= 17);

  const showAlert = (title, message) => {
    if (Platform.OS === 'web') {
      window.alert(message ? `${title}\n\n${message}` : title);
      return;
    }
    Alert.alert(title, message);
  };

  const openPicker = (mode) => {
    setPickerMode(mode);
    setPickerDate(scheduledAt);
    setShowPicker(true);
  };

  const handlePickerChange = (event, selectedDate) => {
    if (Platform.OS === 'android') {
      setShowPicker(false);
      if (selectedDate) setScheduledAt(selectedDate);
      return;
    }
    if (selectedDate) setPickerDate(selectedDate);
  };

  const confirmPicker = () => {
    setScheduledAt(pickerDate);
    setShowPicker(false);
  };

  const handleContinue = () => {
    if (!params.centerId || !params.vehicleName) {
      showAlert('Thiếu thông tin', 'Vui lòng quay lại chọn xe và cơ sở bảo dưỡng.');
      return;
    }
    if (!fullName.trim()) {
      showAlert('Thiếu thông tin', 'Vui lòng nhập họ và tên người liên hệ.');
      return;
    }
    if (!/^0\d{9}$/.test(phone.trim())) {
      showAlert('Số điện thoại không hợp lệ', 'Số điện thoại phải gồm 10 số và bắt đầu bằng 0.');
      return;
    }
    if (!pickupAddress.trim()) {
      showAlert('Thiếu địa chỉ', 'Vui lòng nhập địa chỉ để DrivePlus nhận xe.');
      return;
    }
    if (scheduledAt.getTime() < Date.now() - 5 * 60 * 1000) {
      showAlert('Thời gian không hợp lệ', 'Thời gian nhận xe không được ở quá khứ.');
      return;
    }

    navigation.navigate(NavigationName.MaintenanceConfirm, {
      ...params,
      fullName: fullName.trim(),
      phone: phone.trim(),
      pickupAddress: pickupAddress.trim(),
      pickupLatitude:
        pickupAddress.trim() === (params.pickupAddress ?? '').trim()
          ? params.pickupLatitude
          : null,
      pickupLongitude:
        pickupAddress.trim() === (params.pickupAddress ?? '').trim()
          ? params.pickupLongitude
          : null,
      scheduledAt: scheduledAt.toISOString(),
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#1E293B" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Thông tin nhận xe</Text>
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
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              {isInspection ? 'Trung tâm đăng kiểm đã chọn' : 'Cơ sở đã chọn'}
            </Text>
            <Text style={styles.centerName}>{params.centerName || 'Chưa chọn cơ sở'}</Text>
            <Text style={styles.centerAddress}>{params.centerAddress || ''}</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              {params.serviceType === 'inspection' ? 'Xe cần đăng kiểm' : 'Xe cần bảo dưỡng'}
            </Text>
            <Text style={styles.vehicleText}>
              {[params.vehicleMake, params.vehicleName, params.registrationYear]
                .filter(Boolean)
                .join(' ')}
            </Text>
            <Text style={styles.vehicleText}>
              {params.vehicleType} • {params.licensePlate}
            </Text>
            <Text style={styles.requestText}>{params.serviceRequest}</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Người liên hệ</Text>
            <Text style={styles.label}>Họ và tên</Text>
            <TextInput
              style={styles.input}
              value={fullName}
              onChangeText={setFullName}
              placeholder="Nhập họ và tên"
              placeholderTextColor="#94A3B8"
            />
            <Text style={styles.label}>Số điện thoại</Text>
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              placeholder="Nhập số điện thoại"
              placeholderTextColor="#94A3B8"
              keyboardType="phone-pad"
            />
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Địa chỉ và thời gian nhận xe</Text>
            <Text style={styles.label}>Địa chỉ nhận xe</Text>
            <TextInput
              style={[styles.input, styles.addressInput]}
              value={pickupAddress}
              onChangeText={setPickupAddress}
              placeholder="Nhập địa chỉ DrivePlus đến nhận xe"
              placeholderTextColor="#94A3B8"
              multiline
            />
            <Text style={styles.addressHint}>
              Khoảng cách cơ sở dựa trên GPS hiện tại. Nếu sửa địa chỉ nhận xe, tọa độ GPS ban
              đầu sẽ không được lưu cùng địa chỉ mới.
            </Text>
            <Text style={styles.label}>Thời gian mong muốn</Text>
            <View style={styles.dateTimeRow}>
              <TouchableOpacity style={styles.dateTimeButton} onPress={() => openPicker('date')}>
                <Ionicons name="calendar-outline" size={18} color="#1D4ED8" />
                <Text style={styles.dateTimeText}>{formatDate(scheduledAt)}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.dateTimeButton} onPress={() => openPicker('time')}>
                <Ionicons name="time-outline" size={18} color="#1D4ED8" />
                <Text style={styles.dateTimeText}>{formatTime(scheduledAt)}</Text>
              </TouchableOpacity>
            </View>
            {isInspection ? (
              <>
                <View style={styles.slotRow}>
                  {INSPECTION_SESSION_SLOTS.map((slot) => {
                    const active =
                      scheduledAt.getHours() === slot.hour &&
                      scheduledAt.getMinutes() === slot.minute;
                    return (
                      <TouchableOpacity
                        key={slot.id}
                        style={[styles.slotChip, active && styles.slotChipActive]}
                        onPress={() => applySessionSlot(slot)}
                      >
                        <Text style={[styles.slotLabel, active && styles.slotLabelActive]}>
                          {slot.label}
                        </Text>
                        <Text style={styles.slotDesc}>{slot.desc}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Text
                  style={[
                    styles.addressHint,
                    outsideWorkingHours && { color: '#D97706', fontWeight: '600' },
                  ]}
                >
                  {outsideWorkingHours
                    ? 'Lưu ý: Các trạm đăng kiểm thường nghỉ Chủ nhật và ngoài giờ hành chính (07:30 – 17:00).'
                    : 'Gợi ý: Nên đặt lịch vào Ca sáng hoặc Đầu chiều (T2 – sáng T7) để làm thủ tục nhanh trong ngày.'}
                </Text>
              </>
            ) : null}
          </View>

          <View style={styles.notice}>
            <Ionicons name="information-circle-outline" size={20} color="#1D4ED8" />
            <Text style={styles.noticeText}>
              {isInspection
                ? 'Tài xế sẽ gửi báo giá tổng (phí nhận/giao làm thủ tục hộ + lệ phí theo biên lai trạm) để bạn duyệt và thanh toán.'
                : 'Phí nhận xe và giao trả chưa được tính ở bước này. DrivePlus sẽ xác nhận phí với bạn trước khi điều phối.'}
            </Text>
          </View>

          <TouchableOpacity style={styles.continueButton} onPress={handleContinue}>
            <Text style={styles.continueText}>Xem lại yêu cầu</Text>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={showPicker}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPicker(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={() => setShowPicker(false)}
          />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setShowPicker(false)}>
                <Text style={styles.modalAction}>Hủy</Text>
              </TouchableOpacity>
              <Text style={styles.modalTitle}>
                {pickerMode === 'date' ? 'Chọn ngày nhận xe' : 'Chọn giờ nhận xe'}
              </Text>
              <TouchableOpacity onPress={confirmPicker}>
                <Text style={styles.modalAction}>Xong</Text>
              </TouchableOpacity>
            </View>
            {Platform.OS === 'web' ? (
              <View style={{ padding: 16 }}>
                <input
                  type={pickerMode === 'date' ? 'date' : 'time'}
                  value={
                    pickerMode === 'date'
                      ? `${pickerDate.getFullYear()}-${String(pickerDate.getMonth() + 1).padStart(2, '0')}-${String(pickerDate.getDate()).padStart(2, '0')}`
                      : `${String(pickerDate.getHours()).padStart(2, '0')}:${String(pickerDate.getMinutes()).padStart(2, '0')}`
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    const next = new Date(pickerDate);
                    if (pickerMode === 'date') {
                      const [y, m, d] = val.split('-').map(Number);
                      if (y && m && d) next.setFullYear(y, m - 1, d);
                    } else {
                      const [hh, mm] = val.split(':').map(Number);
                      if (!isNaN(hh) && !isNaN(mm)) next.setHours(hh, mm, 0, 0);
                    }
                    setPickerDate(next);
                  }}
                  style={{ width: '100%', padding: 12, fontSize: 16, borderRadius: 8, border: '1px solid #CBD5E1' }}
                />
              </View>
            ) : (
              <DateTimePicker
                value={pickerDate}
                mode={pickerMode}
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                onChange={handlePickerChange}
                locale="vi-VN"
                textColor="#000000"
                themeVariant="light"
              />
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
