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
  } = useAuth();
  const [emailOrPhone, setEmailOrPhone] = useState('');
  const [password, setPassword] = useState('');
  const [rememberBiometrics, setRememberBiometrics] = useState(false);
  const [passwordFallback, setPasswordFallback] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const biometricPrompted = useRef(false);
  const showPasswordForm = !biometricRequired || passwordFallback;

  const showAuthenticationError = useCallback((error) => {
    let message = error?.message || 'Đăng nhập thất bại. Vui lòng thử lại.';
    const lower = String(message).toLowerCase();
    if (lower.includes('invalid login credentials') || error?.name === 'AuthApiError') {
      message = 'Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại.';
    } else if (lower.includes('email not confirmed')) {
      message = 'Email chưa được xác thực. Vui lòng kiểm tra hộp thư của bạn.';
    } else if (lower.includes('too many requests') || lower.includes('rate limit')) {
      message = 'Đã thử đăng nhập sai quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.';
    } else if (error?.code) {
      message = getErrorMessage(error, message);
    }
    setErrorMessage(message);
    if (error?.code === 'DRIVER_PENDING_APPROVAL' || error?.code === 'NOT_DRIVER') {
      notify('Không thể đăng nhập', message);
    }
  }, []);

  const handleLogin = async () => {
    setErrorMessage('');
    if (!/^\S+@\S+\.\S+$/.test(emailOrPhone.trim()) || !password) {
      setErrorMessage('Vui lòng nhập email hợp lệ và mật khẩu.');
      return;
    }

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
                <View style={styles.inputContainer}>
                  <Ionicons name="person-outline" size={19} color={DriverColors.muted} />
                  <TextInput
                    style={styles.input}
                    value={emailOrPhone}
                    onChangeText={setEmailOrPhone}
                    placeholder="Email đã đăng ký"
                    placeholderTextColor={DriverColors.muted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!busy}
                  />
                </View>

                <Text style={styles.label}>Mật khẩu</Text>
                <View style={styles.inputContainer}>
                  <Ionicons name="lock-closed-outline" size={19} color={DriverColors.muted} />
                  <TextInput
                    style={styles.input}
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Nhập mật khẩu"
                    placeholderTextColor={DriverColors.muted}
                    secureTextEntry
                    editable={!busy}
                  />
                </View>

                <TouchableOpacity
                  style={styles.biometricOptIn}
                  onPress={() => setRememberBiometrics((enabled) => !enabled)}
                  disabled={busy}
                >
                  <View style={[styles.checkbox, rememberBiometrics && styles.checkboxSelected]}>
                    {rememberBiometrics && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
                  </View>
                  <Text style={styles.optInText}>
                    Ghi nhớ đăng nhập bằng Vân tay / FaceID
                  </Text>
                </TouchableOpacity>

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
