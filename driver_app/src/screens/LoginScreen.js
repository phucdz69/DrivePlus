import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as LocalAuthentication from 'expo-local-authentication';
import NavigationName from '../constants/NavigationName';
import { driverColors as DriverColors } from '../theme';
import { useAuth } from '../context/AuthContext';
import { isSupabaseConfigured } from '../services/supabaseClient';
import { sendPasswordResetEmail } from '../services/authService';
import { notify } from '../utils/notify';
import { getErrorMessage } from '../utils/errors';
import { styles } from './LoginScreen.styles';

export default function LoginScreen({ navigation }) {
  const {
    signInWithPassword,
    authenticateBiometrically,
    enableBiometrics,
    disableBiometrics,
    biometricRequired,
    authError,
    clearAuthError,
  } = useAuth();
  const [emailOrPhone, setEmailOrPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberBiometrics, setRememberBiometrics] = useState(false);
  const [passwordFallback, setPasswordFallback] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({ email: '', password: '' });
  const biometricPrompted = useRef(false);
  const showPasswordForm = !biometricRequired || passwordFallback;

  useEffect(() => {
    if (!authError) return;
    setErrorMessage(authError);
    clearAuthError?.();
  }, [authError, clearAuthError]);

  const showAuthenticationError = useCallback((error) => {
    let message = error?.message || 'Đăng nhập thất bại. Vui lòng thử lại.';
    const lower = String(message).toLowerCase();
    if (lower.includes('invalid login credentials') || error?.name === 'AuthApiError') {
      message = 'Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại.';
    } else if (lower.includes('email not confirmed')) {
      message = 'Email chưa được xác thực. Vui lòng kiểm tra hộp thư của bạn.';
    } else if (lower.includes('too many requests') || lower.includes('rate limit')) {
      message = 'Đã thử đăng nhập sai quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.';
    } else if (lower.includes('network') || lower.includes('fetch')) {
      message = 'Không kết nối được máy chủ. Kiểm tra mạng và file .env.';
    } else if (error?.code) {
      message = getErrorMessage(error, message);
    }
    setErrorMessage(message);
  }, []);

  const handleLogin = async () => {
    setErrorMessage('');
    const trimmedEmail = emailOrPhone.trim();
    const errors = { email: '', password: '' };
    if (!trimmedEmail) {
      errors.email = 'Vui lòng nhập email đã đăng ký.';
    } else if (!/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
      errors.email = 'Email không đúng định dạng (ví dụ: taixe@gmail.com).';
    }
    if (!password) {
      errors.password = 'Vui lòng nhập mật khẩu.';
    } else if (password.length < 6) {
      errors.password = 'Mật khẩu phải có ít nhất 6 ký tự.';
    }
    if (errors.email || errors.password) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({ email: '', password: '' });

    setBusy(true);
    try {
      if (rememberBiometrics) {
        const [hasHardware, isEnrolled] = await Promise.all([
          LocalAuthentication.hasHardwareAsync(),
          LocalAuthentication.isEnrolledAsync(),
        ]);
        if (!hasHardware || !isEnrolled) {
          throw new Error('Thiết bị chưa cài đặt vân tay hoặc Face ID.');
        }
        const result = await LocalAuthentication.authenticateAsync({
          promptMessage: 'Bật bảo vệ đăng nhập DrivePlus',
          cancelLabel: 'Hủy',
        });
        if (!result.success) throw new Error('Không thể bật sinh trắc học.');
      }

      await signInWithPassword({ email: emailOrPhone, password });
      if (rememberBiometrics) await enableBiometrics();
      else if (biometricRequired) await disableBiometrics();
    } catch (error) {
      console.warn('Driver sign-in failed (handled):', error.message || error);
      showAuthenticationError(error);
    } finally {
      setBusy(false);
    }
  };

  const handleBiometricLogin = useCallback(async () => {
    setErrorMessage('');
    setBusy(true);
    try {
      await authenticateBiometrically();
    } catch (error) {
      console.warn('Biometric sign-in failed (handled):', error.message || error);
      showAuthenticationError(error);
    } finally {
      setBusy(false);
    }
  }, [authenticateBiometrically, showAuthenticationError]);

  useEffect(() => {
    if (!biometricRequired || passwordFallback || biometricPrompted.current) return;
    biometricPrompted.current = true;
    handleBiometricLogin();
  }, [biometricRequired, handleBiometricLogin, passwordFallback]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <View style={styles.brandIcon}>
              <Ionicons name="car-sport-outline" size={29} color="#FFFFFF" />
            </View>
            <Text style={styles.brand}>DrivePlus Driver</Text>
            <Text style={styles.title}>
              {biometricRequired && !passwordFallback ? 'Mở khóa tài khoản' : 'Chào mừng tài xế'}
            </Text>
            <Text style={styles.subtitle}>
              {biometricRequired && !passwordFallback
                ? 'Xác thực để tiếp tục phiên làm việc an toàn.'
                : 'Đăng nhập để bắt đầu nhận chuyến.'}
            </Text>

            {showPasswordForm && (
              <>
                <Text style={styles.label}>Email</Text>
                <View style={[styles.inputContainer, fieldErrors.email && styles.inputContainerError]}>
                  <Ionicons name="person-outline" size={19} color={DriverColors.muted} />
                  <TextInput
                    style={styles.input}
                    value={emailOrPhone}
                    onChangeText={(val) => {
                      setEmailOrPhone(val);
                      if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: '' }));
                      if (errorMessage) setErrorMessage('');
                    }}
                    placeholder="Email đã đăng ký"
                    placeholderTextColor={DriverColors.muted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!busy}
                  />
                </View>
                {fieldErrors.email ? <Text style={styles.fieldError}>{fieldErrors.email}</Text> : null}

                <Text style={styles.label}>Mật khẩu</Text>
                <View style={[styles.inputContainer, fieldErrors.password && styles.inputContainerError]}>
                  <Ionicons name="lock-closed-outline" size={19} color={DriverColors.muted} />
                  <TextInput
                    style={styles.input}
                    value={password}
                    onChangeText={(val) => {
                      setPassword(val);
                      if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: '' }));
                      if (errorMessage) setErrorMessage('');
                    }}
                    placeholder="Nhập mật khẩu"
                    placeholderTextColor={DriverColors.muted}
                    secureTextEntry={!showPassword}
                    editable={!busy}
                  />
                  <TouchableOpacity
                    onPress={() => setShowPassword((prev) => !prev)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  >
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={DriverColors.muted}
                    />
                  </TouchableOpacity>
                </View>
                {fieldErrors.password ? <Text style={styles.fieldError}>{fieldErrors.password}</Text> : null}

                <View style={styles.optionRow}>
                  <TouchableOpacity
                    style={styles.biometricOptIn}
                    onPress={() => setRememberBiometrics((enabled) => !enabled)}
                    disabled={busy}
                  >
                    <View style={[styles.checkbox, rememberBiometrics && styles.checkboxSelected]}>
                      {rememberBiometrics && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
                    </View>
                    <Text style={styles.optInText}>
                      Ghi nhớ Vân tay / FaceID
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={async () => {
                      const trimmed = emailOrPhone.trim();
                      if (!trimmed || !/^\S+@\S+\.\S+$/.test(trimmed)) {
                        setFieldErrors((p) => ({
                          ...p,
                          email: 'Hãy nhập email hợp lệ vào ô này trước khi đặt lại mật khẩu.',
                        }));
                        return;
                      }
                      setFieldErrors((p) => ({ ...p, email: '' }));
                      setBusy(true);
                      const { error } = await sendPasswordResetEmail(trimmed);
                      setBusy(false);
                      if (error) {
                        setErrorMessage(getErrorMessage(error, 'Không gửi được email đặt lại mật khẩu.'));
                        return;
                      }
                      setErrorMessage('');
                      notify(
                        'Đã gửi email đặt lại mật khẩu',
                        `Vui lòng kiểm tra hộp thư ${trimmed} để tạo mật khẩu mới.`,
                      );
                    }}
                    disabled={busy}
                  >
                    <Text style={styles.forgotText}>Quên mật khẩu?</Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={[styles.primaryButton, busy && styles.disabled]}
                  onPress={handleLogin}
                  disabled={busy}
                >
                  {busy ? <ActivityIndicator color="#FFFFFF" /> : (
                    <Text style={styles.primaryButtonText}>
                      ĐĂNG NHẬP
                    </Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.registerLink}
                  onPress={() => navigation.navigate(NavigationName.Register)}
                  disabled={busy}
                >
                  <Text style={styles.registerText}>
                    Chưa có tài khoản tài xế? <Text style={styles.link}>Đăng ký ngay</Text>
                  </Text>
                </TouchableOpacity>
              </>
            )}

            {biometricRequired && !passwordFallback && (
              <TouchableOpacity
                style={[styles.primaryButton, busy && styles.disabled]}
                onPress={handleBiometricLogin}
                disabled={busy}
              >
                {busy ? <ActivityIndicator color="#FFFFFF" /> : (
                  <>
                    <Ionicons name="finger-print-outline" size={20} color="#FFFFFF" />
                    <Text style={[styles.primaryButtonText, styles.biometricText]}>Vân tay / Face ID</Text>
                  </>
                )}
              </TouchableOpacity>
            )}

            {biometricRequired && !passwordFallback && (
              <TouchableOpacity
                style={styles.registerLink}
                onPress={() => setPasswordFallback(true)}
                disabled={busy}
              >
                <Text style={styles.registerText}>Dùng mật khẩu thay thế</Text>
              </TouchableOpacity>
            )}

            {!isSupabaseConfigured && (
              <Text style={styles.setupMessage}>
                Chưa cấu hình Supabase. Tạo file .env với EXPO_PUBLIC_SUPABASE_URL và EXPO_PUBLIC_SUPABASE_ANON_KEY, rồi chạy lại.
              </Text>
            )}
            {errorMessage ? <Text style={styles.error}>{errorMessage}</Text> : null}
            <Text style={styles.terms}>DrivePlus · Cổng tài xế</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
