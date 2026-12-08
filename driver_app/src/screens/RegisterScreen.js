import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import NavigationName from '../constants/NavigationName';
import { DRIVER_VEHICLE_TYPES, signUpDriver } from '../services/authService';
import { getErrorMessage } from '../utils/errors';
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
const LICENSE_CLASSES = ['A1', 'B1', 'B2', 'C', 'D'];
const VEHICLE_FIELDS = [
  { key: 'vehiclePlate', label: 'Biển số xe', placeholder: 'VD: 29A-123.45', autoCapitalize: 'characters' },
  { key: 'vehicleMake', label: 'Hãng xe', placeholder: 'VD: Toyota, VinFast, Honda', autoCapitalize: 'words' },
  { key: 'vehicleModel', label: 'Dòng xe', placeholder: 'VD: Vios, VF5, Air Blade', autoCapitalize: 'words' },
];
const PASSWORD_FIELDS = [
  { key: 'password', label: 'Tạo mật khẩu', keyboardType: 'default', secure: true },
  { key: 'confirmPassword', label: 'Xác nhận mật khẩu', keyboardType: 'default', secure: true },
];

// Đăng ký tài xế: giống đăng ký khách, thêm số CCCD, loại phương tiện và thông tin xe tùy chọn.
export default function RegisterScreen() {
  const navigation = useNavigation();
  const [agree, setAgree] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  // null: đang nhập; ngược lại là trạng thái sau đăng ký ('pending' | 'approved' | 'unconfirmed').
  const [done, setDone] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [showSecrets, setShowSecrets] = useState({ password: false, confirmPassword: false });
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    nationalId: '',
    vehicleType: '',
    licenseClass: '',
    vehiclePlate: '',
    vehicleMake: '',
    vehicleModel: '',
    password: '',
    confirmPassword: '',
  });

  const setField = (key) => (value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) setFieldErrors((prev) => ({ ...prev, [key]: '' }));
    if (errorMessage) setErrorMessage('');
  };

  const collectErrors = () => {
    const errors = {};
    if (!form.fullName.trim()) errors.fullName = 'Vui lòng nhập họ và tên.';
    if (!form.phone.trim()) errors.phone = 'Vui lòng nhập số điện thoại.';
    else if (!isVnPhone(form.phone)) errors.phone = 'Số điện thoại phải gồm 10 số và bắt đầu bằng 0.';
    if (!form.email.trim()) errors.email = 'Vui lòng nhập email.';
    else if (!isEmail(form.email)) errors.email = 'Email không đúng định dạng.';
    if (!form.nationalId.trim()) errors.nationalId = 'Vui lòng nhập số CCCD.';
    else if (!isNationalId(form.nationalId)) errors.nationalId = 'Số CCCD phải gồm 9 hoặc 12 chữ số.';
    if (!form.vehicleType) errors.vehicleType = 'Vui lòng chọn loại phương tiện.';
    if (!form.password) errors.password = 'Vui lòng tạo mật khẩu.';
    else if (form.password.length < 6) errors.password = 'Mật khẩu phải có ít nhất 6 ký tự.';
    if (!form.confirmPassword) errors.confirmPassword = 'Vui lòng xác nhận mật khẩu.';
    else if (form.password !== form.confirmPassword) errors.confirmPassword = 'Mật khẩu xác nhận không khớp.';
    if (!form.licenseClass) errors.licenseClass = 'Vui lòng chọn hạng GPLX.';
    if (!form.vehiclePlate.trim()) errors.vehiclePlate = 'Vui lòng nhập biển số xe.';
    if (!form.vehicleMake.trim()) errors.vehicleMake = 'Vui lòng nhập hãng xe.';
    if (!form.vehicleModel.trim()) errors.vehicleModel = 'Vui lòng nhập dòng xe.';
    if (!agree) errors.agree = 'Bạn cần đồng ý với Điều khoản & Chính sách bảo mật.';
    return errors;
  };

  const handleRegister = async () => {
    setErrorMessage('');
    const nextErrors = collectErrors();
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }
    setFieldErrors({});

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
        setFieldErrors({
          email: 'Email này đã được đăng ký. Nếu bạn đã đăng ký tài xế trước đó, hãy đăng nhập: hồ sơ sẽ tự khôi phục.',
        });
        return;
      }
      if (text.includes('register_driver') && (text.includes('schema cache') || text.includes('could not find'))) {
        detail = 'Máy chủ chưa có hàm đăng ký tài xế. Hãy chạy file 009_driver_registration.sql trong Supabase.';
      } else if (text.includes('database error')) {
        detail = 'Máy chủ không tạo được tài khoản (trigger đăng ký bị lỗi). Hãy chạy lại 009_driver_registration.sql.';
      } else if (text.includes('network') || text.includes('fetch')) {
        detail = 'Không kết nối được máy chủ. Kiểm tra mạng và file .env.';
      }
      setErrorMessage(detail);
      return;
    }
    setDone(data?.status ?? 'pending');
  };

  if (done) {
    const isApproved = done === 'approved';
    const isUnconfirmed = done === 'unconfirmed';
    const statusLabel = isApproved
      ? 'Hồ sơ đã được duyệt'
      : isUnconfirmed
        ? 'Chờ xác nhận email'
        : 'Đang chờ DrivePlus duyệt';
    const statusColor = isApproved
      ? colors.success
      : isUnconfirmed
        ? colors.blue600
        : colors.warning;
    const statusBg = isApproved
      ? colors.successBg
      : isUnconfirmed
        ? colors.blue50
        : colors.warningBg;
    const subtitleText = isApproved
      ? 'Chúc mừng bạn đã trở thành đối tác DrivePlus. Bạn có thể đăng nhập và bật trực tuyến để nhận chuyến ngay.'
      : isUnconfirmed
        ? 'Vui lòng kiểm tra hộp thư để xác nhận email, sau đó đăng nhập lại. Hồ sơ tài xế sẽ được tạo và chuyển bộ phận quản trị xét duyệt.'
        : 'Thông tin CCCD, giấy phép lái xe và phương tiện của bạn đã được ghi nhận. Sau khi quản trị viên duyệt, bạn có thể đăng nhập và bắt đầu nhận chuyến.';

    const onboardingSteps = [
      {
        num: '✓',
        done: true,
        title: 'Tiếp nhận hồ sơ',
        desc: 'Thông tin cá nhân, CCCD, GPLX và phương tiện đã được gửi thành công.',
      },
      {
        num: '2',
        done: isApproved,
        title: 'Quản trị viên xét duyệt',
        desc: isApproved
          ? 'Hồ sơ của bạn đã được hệ thống phê duyệt.'
          : 'Đội ngũ DrivePlus sẽ kiểm tra và duyệt hồ sơ của bạn trong thời gian sớm nhất.',
      },
      {
        num: '3',
        done: false,
        title: 'Đăng nhập & bật trực tuyến',
        desc: 'Vào ứng dụng Tài xế, bật Trực tuyến và bắt đầu nhận cuốc ngay.',
      },
    ];

    return (
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.successScroll} showsVerticalScrollIndicator={false}>
          <View style={styles.successCard}>
            <View style={styles.successHalo}>
              <View style={styles.successRing}>
                <View style={styles.successIconCircle}>
                  <Ionicons name="checkmark" size={38} color={colors.white} />
                </View>
              </View>
            </View>

            <View style={[styles.statusPill, { backgroundColor: statusBg }]}>
              <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
              <Text style={[styles.statusPillText, { color: statusColor }]}>{statusLabel}</Text>
            </View>

            <Text style={styles.successTitle}>Đăng ký tài xế thành công!</Text>
            <Text style={styles.successSubtitle}>{subtitleText}</Text>

            <View style={styles.stepsBox}>
              {onboardingSteps.map((step, idx) => (
                <View
                  key={step.title}
                  style={[styles.stepRow, idx === onboardingSteps.length - 1 && { marginBottom: 0 }]}
                >
                  <View style={[styles.stepBadge, step.done && styles.stepBadgeDone]}>
                    <Text style={[styles.stepBadgeText, step.done && styles.stepBadgeTextDone]}>
                      {step.num}
                    </Text>
                  </View>
                  <View style={styles.stepContent}>
                    <Text style={styles.stepTitle}>{step.title}</Text>
                    <Text style={styles.stepDesc}>{step.desc}</Text>
                  </View>
                </View>
              ))}
            </View>

            <TouchableOpacity
              style={styles.successButton}
              onPress={() => navigation.navigate(NavigationName.Login)}
              activeOpacity={0.85}
              accessibilityRole="button"
            >
              <Ionicons name="log-in-outline" size={20} color={colors.white} />
              <Text style={styles.successButtonText}>Về trang đăng nhập</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const renderField = (f) => {
    const isSecret = Boolean(f.secure);
    const revealed = Boolean(showSecrets[f.key]);
    const err = fieldErrors[f.key];
    return (
      <View key={f.key}>
        <Text style={styles.label}>{f.label}</Text>
        <View style={[styles.inputContainer, err && styles.inputContainerError]}>
          <TextInput
            style={styles.input}
            placeholder={f.placeholder || f.label}
            placeholderTextColor={colors.gray400}
            value={form[f.key]}
            onChangeText={setField(f.key)}
            secureTextEntry={isSecret && !revealed}
            keyboardType={f.keyboardType || 'default'}
            autoCapitalize={f.autoCapitalize || (f.key === 'fullName' ? 'words' : 'none')}
            maxLength={f.key === 'nationalId' ? 12 : undefined}
            editable={!isLoading}
          />
          {isSecret && (
            <TouchableOpacity
              onPress={() => setShowSecrets((prev) => ({ ...prev, [f.key]: !prev[f.key] }))}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={revealed ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            >
              <Ionicons
                name={revealed ? 'eye-off-outline' : 'eye-outline'}
                size={20}
                color={colors.slate500}
              />
            </TouchableOpacity>
          )}
        </View>
        {err ? <Text style={styles.fieldError}>{err}</Text> : null}
      </View>
    );
  };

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
          <View style={[styles.vehicleRow, fieldErrors.vehicleType && { marginBottom: 4 }]}>
            {DRIVER_VEHICLE_TYPES.map((type) => {
              const selected = form.vehicleType === type.value;
              return (
                <TouchableOpacity
                  key={type.value}
                  style={[
                    styles.vehicleOption,
                    selected && styles.vehicleOptionSelected,
                    fieldErrors.vehicleType && !selected && { borderColor: colors.danger },
                  ]}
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
          {fieldErrors.vehicleType ? <Text style={styles.fieldError}>{fieldErrors.vehicleType}</Text> : null}

          {PASSWORD_FIELDS.map(renderField)}

          <Text style={styles.label}>Hạng GPLX</Text>
          <View style={[styles.licenseRow, fieldErrors.licenseClass && { marginBottom: 4 }]}>
            {LICENSE_CLASSES.map((cls) => {
              const selected = form.licenseClass === cls;
              return (
                <TouchableOpacity
                  key={cls}
                  style={[
                    styles.licenseChip,
                    selected && styles.licenseChipSelected,
                    fieldErrors.licenseClass && !selected && { borderColor: colors.danger },
                  ]}
                  onPress={() => setField('licenseClass')(selected ? '' : cls)}
                  disabled={isLoading}
                >
                  <Text style={[styles.licenseText, selected && styles.licenseTextSelected]}>{cls}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {fieldErrors.licenseClass ? <Text style={styles.fieldError}>{fieldErrors.licenseClass}</Text> : null}

          {VEHICLE_FIELDS.map(renderField)}

          <TouchableOpacity
            style={[styles.checkboxContainer, fieldErrors.agree && { marginBottom: 4 }]}
            onPress={() => {
              setAgree(!agree);
              if (fieldErrors.agree) setFieldErrors((prev) => ({ ...prev, agree: '' }));
              if (errorMessage) setErrorMessage('');
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agree }}
          >
            <View style={[styles.checkbox, agree && styles.checkboxChecked]}>
              {agree && <Ionicons name="checkmark" size={16} color={colors.white} />}
            </View>
            <Text style={styles.termsText}>Tôi đồng ý với Điều khoản & Chính sách bảo mật</Text>
          </TouchableOpacity>
          {fieldErrors.agree ? <Text style={styles.fieldError}>{fieldErrors.agree}</Text> : null}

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
