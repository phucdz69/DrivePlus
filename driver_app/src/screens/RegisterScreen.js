import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import NavigationName from '../constants/NavigationName';
import { DRIVER_VEHICLE_TYPES, signUpDriver } from '../services/authService';
import { getErrorMessage } from '../utils/errors';
import { notify } from '../utils/notify';
import { colors } from '../theme';
import { styles } from './RegisterScreen.styles';

const isEmail = (v) => /^\S+@\S+\.\S+$/.test(v.trim());
const isVnPhone = (v) => /^0\d{9}$/.test(v.trim());
const isNationalId = (v) => /^(\d{9}|\d{12})$/.test(v.trim());

const FIELDS = [
  { key: 'fullName', label: 'Họ và tên', keyboardType: 'default', secure: false },
  { key: 'phone', label: 'Số điện thoại', keyboardType: 'phone-pad', secure: false },
  { key: 'email', label: 'Email', keyboardType: 'email-address', secure: false },
  { key: 'nationalId', label: 'Số CCCD', keyboardType: 'number-pad', secure: false },
];
const PASSWORD_FIELDS = [
  { key: 'password', label: 'Tạo mật khẩu', keyboardType: 'default', secure: true },
  { key: 'confirmPassword', label: 'Xác nhận mật khẩu', keyboardType: 'default', secure: true },
];

// Đăng ký tài xế: giống đăng ký khách, thêm số CCCD và loại phương tiện.
export default function RegisterScreen() {
  const navigation = useNavigation();
  const [agree, setAgree] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  // null: đang nhập; ngược lại là trạng thái sau đăng ký ('pending' | 'approved' | 'unconfirmed').
  const [done, setDone] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    nationalId: '',
    vehicleType: '',
    password: '',
    confirmPassword: '',
  });

  const setField = (key) => (value) => setForm((prev) => ({ ...prev, [key]: value }));

  const validate = () => {
    if (!form.fullName.trim()) return 'Vui lòng nhập họ và tên.';
    if (!isVnPhone(form.phone)) return 'Số điện thoại phải gồm 10 số và bắt đầu bằng 0.';
    if (!isEmail(form.email)) return 'Email không hợp lệ.';
    if (!isNationalId(form.nationalId)) return 'Số CCCD gồm 9 hoặc 12 chữ số.';
    if (!form.vehicleType) return 'Vui lòng chọn loại phương tiện.';
    if (form.password.length < 6) return 'Mật khẩu phải có ít nhất 6 ký tự.';
    if (form.password !== form.confirmPassword) return 'Mật khẩu xác nhận không khớp.';
    if (!agree) return 'Bạn cần đồng ý với Điều khoản & Chính sách bảo mật.';
    return null;
  };

  // Lỗi hiện cả trong form (errorMessage) lẫn hộp thoại, vì hộp thoại có thể không hiện trên một số nền tảng.
  const fail = (title, detail) => {
    setErrorMessage(detail);
    notify(title, detail);
  };

  const handleRegister = async () => {
    setErrorMessage('');
    const message = validate();
    if (message) {
      fail('Thông báo', message);
      return;
    }

    setIsLoading(true);
    let result;
    try {
      result = await signUpDriver(form);
    } catch (thrown) {
      result = { data: null, error: thrown };
    }
    setIsLoading(false);

    const { data, error } = result;
    if (error) {
      const text = error.message?.toLowerCase() ?? '';
      let detail = getErrorMessage(error, error.message || 'Không đăng ký được. Vui lòng thử lại.');
      if (text.includes('already')) {
        detail = 'Email này đã được đăng ký. Nếu bạn đã đăng ký tài xế trước đó, hãy đăng nhập: hồ sơ tài xế sẽ được tạo lại tự động.';
      }
      else if (text.includes('register_driver') && (text.includes('schema cache') || text.includes('could not find'))) {
        detail = 'Máy chủ chưa có hàm đăng ký tài xế. Hãy chạy file 009_driver_registration.sql trong Supabase.';
      } else if (text.includes('database error')) {
        detail = 'Máy chủ không tạo được tài khoản (trigger đăng ký bị lỗi). Hãy chạy lại 009_driver_registration.sql.';
      } else if (text.includes('network') || text.includes('fetch')) {
        detail = 'Không kết nối được máy chủ. Kiểm tra mạng và file .env.';
      }
      fail('Đăng ký thất bại', detail);
      return;
    }
    setDone(data?.status ?? 'pending');
  };

  if (done) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.successWrap}>
          <Ionicons name="checkmark-circle" size={64} color={colors.success} />
          <Text style={styles.title}>Đăng ký thành công</Text>
          <Text style={styles.subtitle}>
            {done === 'approved'
              ? 'Hồ sơ của bạn đã được duyệt. Bạn có thể đăng nhập và bắt đầu nhận chuyến.'
              : done === 'unconfirmed'
                ? 'Hãy xác nhận email trong hộp thư rồi đăng nhập. Hồ sơ tài xế sẽ được tạo ở lần đăng nhập đầu tiên và chờ DrivePlus duyệt.'
                : 'Hồ sơ của bạn đang chờ DrivePlus duyệt. Sau khi được duyệt, bạn có thể đăng nhập và bắt đầu nhận chuyến.'}
          </Text>
          <TouchableOpacity
            style={styles.primaryButton}
            onPress={() => navigation.navigate(NavigationName.Login)}
            accessibilityRole="button"
          >
            <Text style={styles.primaryButtonText}>Về đăng nhập</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const renderField = (f) => (
    <View key={f.key}>
      <Text style={styles.label}>{f.label}</Text>
      <View style={styles.inputContainer}>
        <TextInput
          style={styles.input}
          placeholder={f.label}
          placeholderTextColor={colors.gray400}
          value={form[f.key]}
          onChangeText={setField(f.key)}
          secureTextEntry={f.secure}
          keyboardType={f.keyboardType}
          autoCapitalize={f.key === 'fullName' ? 'words' : 'none'}
          maxLength={f.key === 'nationalId' ? 12 : undefined}
          editable={!isLoading}
        />
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContainer} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Quay lại"
          >
            <Ionicons name="arrow-back" size={22} color={colors.gray800} />
          </TouchableOpacity>

          <Text style={styles.title}>Đăng ký tài xế</Text>
          <Text style={styles.subtitle}>Tham gia DrivePlus để nhận chuyến và tăng thu nhập</Text>

          {FIELDS.map(renderField)}

          <Text style={styles.label}>Phương tiện của bạn</Text>
          <View style={styles.vehicleRow}>
            {DRIVER_VEHICLE_TYPES.map((type) => {
              const selected = form.vehicleType === type.value;
              return (
                <TouchableOpacity
                  key={type.value}
                  style={[styles.vehicleOption, selected && styles.vehicleOptionSelected]}
                  onPress={() => setField('vehicleType')(type.value)}
                  disabled={isLoading}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={type.label}
                >
                  <Ionicons name={type.icon} size={22} color={selected ? colors.velocityBlue : colors.slate500} />
                  <Text style={[styles.vehicleText, selected && styles.vehicleTextSelected]}>{type.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {PASSWORD_FIELDS.map(renderField)}

          <TouchableOpacity
            style={styles.checkboxContainer}
            onPress={() => setAgree(!agree)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agree }}
          >
            <View style={[styles.checkbox, agree && styles.checkboxChecked]}>
              {agree && <Ionicons name="checkmark" size={16} color={colors.white} />}
            </View>
            <Text style={styles.termsText}>Tôi đồng ý với Điều khoản & Chính sách bảo mật</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.primaryButton, isLoading && styles.disabled]}
            onPress={handleRegister}
            disabled={isLoading}
            accessibilityRole="button"
          >
            {isLoading ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text style={styles.primaryButtonText}>Đăng ký</Text>
            )}
          </TouchableOpacity>

          {errorMessage ? (
            <Text style={styles.error} accessibilityRole="alert">
              {errorMessage}
            </Text>
          ) : null}

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>Đã có tài khoản? </Text>
            <TouchableOpacity onPress={() => navigation.navigate(NavigationName.Login)}>
              <Text style={styles.linkText}>Đăng nhập ngay</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
