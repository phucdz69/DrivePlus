import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { styles } from './RegisterScreen.styles';
import { useNavigation } from '@react-navigation/native';
import NavigationName from '../constants/NavigationName';
import { signUpWithEmail } from '../services/authService';
import { showAlert } from '../utils/notify';

const isEmail = (v) => /^\S+@\S+\.\S+$/.test(v.trim());
const isVnPhone = (v) => /^0\d{9}$/.test(v.trim());

const RegisterScreen = () => {
  const navigation = useNavigation();
  const [agree, setAgree] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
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
    else if (!isVnPhone(form.phone)) errors.phone = 'Số điện thoại phải gồm 10 số và bắt đầu bằng 0 (VD: 0912345678).';
    if (!form.email.trim()) errors.email = 'Vui lòng nhập email.';
    else if (!isEmail(form.email)) errors.email = 'Email không đúng định dạng.';
    if (!form.password) errors.password = 'Vui lòng tạo mật khẩu.';
    else if (form.password.length < 6) errors.password = 'Mật khẩu phải có ít nhất 6 ký tự.';
    if (!form.confirmPassword) errors.confirmPassword = 'Vui lòng xác nhận mật khẩu.';
    else if (form.password !== form.confirmPassword) errors.confirmPassword = 'Mật khẩu xác nhận không khớp.';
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
    const { data, error } = await signUpWithEmail(form);
    setIsLoading(false);

    if (error) {
      const msg = String(error.message || '').toLowerCase();
      let detail = error.message || 'Không thể đăng ký. Vui lòng thử lại.';
      if (msg.includes('already')) {
        setFieldErrors({ email: 'Email này đã được đăng ký. Vui lòng đăng nhập hoặc dùng email khác.' });
        return;
      }
      if (msg.includes('password')) {
        setFieldErrors({ password: 'Mật khẩu chưa đạt yêu cầu bảo mật (tối thiểu 6 ký tự).' });
        return;
      }
      if (msg.includes('rate limit') || msg.includes('too many')) {
        detail = 'Thao tác quá nhanh. Vui lòng đợi vài phút rồi thử lại.';
      }
      setErrorMessage(detail);
      return;
    }

    if (!data?.session) {
      showAlert(
        'Đăng ký thành công',
        'Vui lòng kiểm tra hộp thư để xác nhận email trước khi đăng nhập.',
        () => navigation.navigate(NavigationName.Login)
      );
    }
  };

  const fields = [
    { key: 'fullName', label: 'Họ và tên', keyboardType: 'default', secure: false },
    { key: 'phone', label: 'Số điện thoại', keyboardType: 'phone-pad', secure: false },
    { key: 'email', label: 'Email', keyboardType: 'email-address', secure: false },
    { key: 'password', label: 'Tạo mật khẩu', keyboardType: 'default', secure: true },
    { key: 'confirmPassword', label: 'Xác nhận mật khẩu', keyboardType: 'default', secure: true },
  ];

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContainer} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={22} color="#1F2937" />
          </TouchableOpacity>

          <Text style={styles.title}>Tạo tài khoản mới</Text>
          <Text style={styles.subtitle}>Tham gia cùng DrivePlus để trải nghiệm dịch vụ di chuyển thông minh</Text>

          {fields.map((f) => {
            const isPwd = f.key === 'password';
            const isConfirm = f.key === 'confirmPassword';
            const visible = isPwd ? showPassword : isConfirm ? showConfirmPassword : false;
            const err = fieldErrors[f.key];
            return (
              <View key={f.key}>
                <Text style={styles.label}>{f.label}</Text>
                <View style={[styles.inputContainer, err && styles.inputContainerError]}>
                  <TextInput
                    style={styles.input}
                    placeholder={f.label}
                    placeholderTextColor="#9CA3AF"
                    value={form[f.key]}
                    onChangeText={setField(f.key)}
                    secureTextEntry={f.secure && !visible}
                    keyboardType={f.keyboardType}
                    autoCapitalize={f.key === 'fullName' ? 'words' : 'none'}
                    editable={!isLoading}
                  />
                  {f.secure ? (
                    <TouchableOpacity
                      onPress={() =>
                        isPwd ? setShowPassword((v) => !v) : setShowConfirmPassword((v) => !v)
                      }
                    >
                      <Ionicons
                        name={visible ? 'eye-outline' : 'eye-off-outline'}
                        size={20}
                        color="#9CA3AF"
                      />
                    </TouchableOpacity>
                  ) : null}
                </View>
                {err ? <Text style={styles.fieldError}>{err}</Text> : null}
              </View>
            );
          })}

          <TouchableOpacity
            style={[styles.checkboxContainer, fieldErrors.agree && { marginBottom: 4 }]}
            onPress={() => {
              setAgree(!agree);
              if (fieldErrors.agree) setFieldErrors((prev) => ({ ...prev, agree: '' }));
              if (errorMessage) setErrorMessage('');
            }}
          >
            <View style={[styles.checkbox, agree && styles.checkboxChecked]}>
              {agree && <Ionicons name="checkmark" size={16} color="#FFF" />}
            </View>
            <Text style={styles.termsText}>Tôi đồng ý với Điều khoản & Chính sách bảo mật</Text>
          </TouchableOpacity>
          {fieldErrors.agree ? <Text style={styles.fieldError}>{fieldErrors.agree}</Text> : null}

          {errorMessage ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={18} color="#DC2626" />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          <TouchableOpacity style={styles.primaryButton} onPress={handleRegister} disabled={isLoading}>
            {isLoading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryButtonText}>Đăng ký</Text>
            )}
          </TouchableOpacity>

          <View style={styles.dividerContainer}>
            <View style={styles.line} /><Text style={styles.dividerText}>Hoặc đăng ký bằng</Text><View style={styles.line} />
          </View>

          <TouchableOpacity
            style={styles.socialButton}
            onPress={() => showAlert('Thông báo', 'Đăng ký Google đang được phát triển. Vui lòng dùng Email.')}
          >
            <MaterialCommunityIcons name="google" size={18} color="#EA4335" /> <Text> Google</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.socialButton}
            onPress={() => showAlert('Thông báo', 'Đăng ký Facebook đang được phát triển. Vui lòng dùng Email.')}
          >
            <MaterialCommunityIcons name="facebook" size={18} color="#1877F2" /> <Text> Facebook</Text>
          </TouchableOpacity>

          <View style={styles.footerRow}>
            <Text>Đã có tài khoản? </Text>
            <TouchableOpacity onPress={() => navigation.navigate(NavigationName.Login)}>
              <Text style={styles.linkText}>Đăng nhập ngay</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

export default RegisterScreen;