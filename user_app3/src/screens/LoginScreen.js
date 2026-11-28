import React, { useState } from 'react';
import { 
  View, 
  Text, 
  TextInput, 
  TouchableOpacity, 
  KeyboardAvoidingView, 
  Platform,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { sendPasswordResetEmail, signInWithPassword } from '../services/authService';
import { styles } from './LoginScreen.styles';
import { showAlert } from '../utils/notify';
import NavigationName from '../constants/NavigationName';

const mapAuthError = (error) => {
  const msg = String(error?.message || '').toLowerCase();
  if (msg.includes('invalid login credentials')) {
    return 'Email hoặc mật khẩu không đúng. Vui lòng kiểm tra lại.';
  }
  if (msg.includes('email not confirmed')) {
    return 'Email chưa được xác thực. Vui lòng mở hộp thư để xác nhận tài khoản.';
  }
  if (msg.includes('too many requests') || msg.includes('rate limit')) {
    return 'Bạn đã thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.';
  }
  if (msg.includes('network') || msg.includes('fetch')) {
    return 'Không kết nối được máy chủ. Vui lòng kiểm tra mạng.';
  }
  return error?.message || 'Đăng nhập thất bại. Vui lòng thử lại.';
};

const LoginScreen = () => {
  const navigation = useNavigation();
  const [step, setStep] = useState(1);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({ identifier: '', password: '' });

  const isEmail = (value) => /^\S+@\S+\.\S+$/.test(value.trim());

  const handleContinue = () => {
    setErrorMessage('');
    const trimmed = identifier.trim();
    if (!trimmed) {
      setFieldErrors({ identifier: 'Vui lòng nhập email của bạn.', password: '' });
      return;
    }
    if (!isEmail(trimmed)) {
      setFieldErrors({ identifier: 'Email không đúng định dạng (ví dụ: ten@gmail.com).', password: '' });
      return;
    }
    setFieldErrors({ identifier: '', password: '' });
    setStep(2);
  };

  const handleLogin = async () => {
    setErrorMessage('');
    if (!password.trim()) {
      setFieldErrors((prev) => ({ ...prev, password: 'Vui lòng nhập mật khẩu.' }));
      return;
    }
    if (password.length < 6) {
      setFieldErrors((prev) => ({ ...prev, password: 'Mật khẩu phải có ít nhất 6 ký tự.' }));
      return;
    }
    setFieldErrors((prev) => ({ ...prev, password: '' }));

    setIsLoading(true);
    const { error } = await signInWithPassword(identifier, password);
    setIsLoading(false);

    if (error) {
      setErrorMessage(mapAuthError(error));
    }
  };

  const handleForgotPassword = async () => {
    setErrorMessage('');
    if (!isEmail(identifier)) {
      setFieldErrors((prev) => ({
        ...prev,
        identifier: 'Vui lòng nhập đúng email để nhận liên kết đặt lại mật khẩu.',
      }));
      setStep(1);
      return;
    }
    setIsLoading(true);
    const { error } = await sendPasswordResetEmail(identifier);
    setIsLoading(false);
    if (error) {
      setErrorMessage(error.message || 'Không gửi được email đặt lại mật khẩu. Vui lòng thử lại.');
      return;
    }
    showAlert(
      'Đã gửi email khôi phục',
      `Liên kết đặt lại mật khẩu đã được gửi tới ${identifier.trim()}. Vui lòng kiểm tra hộp thư.`
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'} 
        style={styles.container}
      >
        <ScrollView contentContainerStyle={styles.scrollContainer} showsVerticalScrollIndicator={false}>
          
          <View style={styles.card}>
            
            {step === 2 && (
              <TouchableOpacity style={styles.backButton} onPress={() => setStep(1)}>
                <Ionicons name="arrow-back" size={22} color="#1F2937" />
              </TouchableOpacity>
            )}

            <View style={styles.logoContainer}>
              <View style={styles.iconBox}>
                <Ionicons name="car-sport" size={32} color="#FFFFFF" />
              </View>
              <Text style={styles.appName}>DrivePlus</Text>
            </View>

            {step === 1 ? (
              <>
                <Text style={styles.title}>Chào mừng trở lại!</Text>
                <Text style={styles.subtitle}>Đăng nhập để tiếp tục hành trình của bạn</Text>

                <Text style={styles.label}>Email</Text>
                <View style={[styles.inputContainer, fieldErrors.identifier && styles.inputContainerError]}>
                  <Ionicons name="person-outline" size={20} color="#9CA3AF" style={styles.inputIcon} />
                  <TextInput 
                    style={styles.input}
                    placeholder="Nhập email của bạn"
                    placeholderTextColor="#9CA3AF"
                    value={identifier}
                    onChangeText={(val) => {
                      setIdentifier(val);
                      if (fieldErrors.identifier) setFieldErrors((p) => ({ ...p, identifier: '' }));
                      if (errorMessage) setErrorMessage('');
                    }}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                </View>
                {fieldErrors.identifier ? (
                  <Text style={styles.fieldError}>{fieldErrors.identifier}</Text>
                ) : null}

                <TouchableOpacity 
                  style={styles.primaryButton} 
                  onPress={handleContinue}
                  activeOpacity={0.8}
                >
                  <Text style={styles.primaryButtonText}>Tiếp tục</Text>
                  <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: 8 }} />
                </TouchableOpacity>

                <View style={styles.dividerContainer}>
                  <View style={styles.line} />
                  <Text style={styles.dividerText}>Hoặc đăng nhập bằng</Text>
                  <View style={styles.line} />
                </View>

                <View style={styles.socialRow}>
                  <TouchableOpacity
                    style={styles.socialButton}
                    activeOpacity={0.7}
                    onPress={() => showAlert('Thông báo', 'Đăng nhập Google đang được phát triển. Vui lòng dùng Email.')}
                  >
                    <MaterialCommunityIcons name="google" size={18} color="#EA4335" style={{ marginRight: 6 }} />
                    <Text style={styles.socialText}>Google</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.socialButton}
                    activeOpacity={0.7}
                    onPress={() => showAlert('Thông báo', 'Đăng nhập Facebook đang được phát triển. Vui lòng dùng Email.')}
                  >
                    <MaterialCommunityIcons name="facebook" size={18} color="#1877F2" style={{ marginRight: 6 }} />
                    <Text style={styles.socialText}>Facebook</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.footerRow}>
                  <Text style={styles.footerText}>Bạn chưa có tài khoản? </Text>
                  {/* Link chuyển sang màn hình Đăng ký */}
                  <TouchableOpacity onPress={() => navigation.navigate(NavigationName.Register)}>
                    <Text style={styles.linkText}>Đăng ký ngay</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.title}>Chào mừng trở lại!</Text>
                
                <View style={styles.emailChip}>
                  <Ionicons name="person-circle-outline" size={20} color="#2563EB" style={{ marginRight: 6 }} />
                  <Text style={styles.emailChipText} numberOfLines={1}>{identifier}</Text>
                  <TouchableOpacity onPress={() => setStep(1)}>
                    <Text style={styles.changeText}>Thay đổi</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.label}>Mật khẩu</Text>
                <View style={[styles.inputContainer, (fieldErrors.password || errorMessage) && styles.inputContainerError]}>
                  <Ionicons name="lock-closed-outline" size={20} color="#9CA3AF" style={styles.inputIcon} />
                  <TextInput 
                    style={styles.input}
                    placeholder="Nhập mật khẩu của bạn"
                    placeholderTextColor="#9CA3AF"
                    secureTextEntry={!showPassword}
                    value={password}
                    onChangeText={(val) => {
                      setPassword(val);
                      if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: '' }));
                      if (errorMessage) setErrorMessage('');
                    }}
                    autoCapitalize="none"
                  />
                  <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
                    <Ionicons name={showPassword ? "eye-outline" : "eye-off-outline"} size={20} color="#9CA3AF" />
                  </TouchableOpacity>
                </View>
                {fieldErrors.password ? (
                  <Text style={styles.fieldError}>{fieldErrors.password}</Text>
                ) : null}
                {errorMessage ? (
                  <Text style={styles.fieldError}>{errorMessage}</Text>
                ) : null}

                <TouchableOpacity style={styles.forgotPassword} onPress={handleForgotPassword} disabled={isLoading}>
                  <Text style={styles.linkText}>Quên mật khẩu?</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.primaryButton}
                  onPress={handleLogin}
                  disabled={isLoading}
                  activeOpacity={0.8}
                >
                  {isLoading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <>
                      <Text style={styles.primaryButtonText}>Đăng nhập</Text>
                      <Ionicons
                        name="arrow-forward"
                        size={18}
                        color="#FFFFFF"
                        style={{ marginLeft: 8 }}
                      />
                    </>
                  )}
                </TouchableOpacity>

                <View style={styles.dividerContainer}>
                  <View style={styles.line} />
                  <Text style={styles.dividerText}>HOẶC</Text>
                  <View style={styles.line} />
                </View>

                <TouchableOpacity
                  style={styles.otpButton}
                  activeOpacity={0.7}
                  onPress={() => showAlert('Thông báo', 'Đăng nhập bằng SMS OTP đang được phát triển. Vui lòng dùng mật khẩu.')}
                >
                  <Ionicons name="chatbox-ellipses-outline" size={18} color="#2563EB" style={{ marginRight: 8 }} />
                  <Text style={styles.otpButtonText}>Đăng nhập bằng mã OTP</Text>
                </TouchableOpacity>

                <View style={styles.supportRow}>
                  <Text style={styles.footerText}>Gặp sự cố? </Text>
                  <TouchableOpacity onPress={() => showAlert('Hỗ trợ DrivePlus', 'Liên hệ tổng đài 1900 1234 hoặc email hotro@driveplus.vn.')}>
                    <Text style={styles.linkText}>Liên hệ hỗ trợ</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            <Text style={styles.termsText}>Điều khoản & Chính sách bảo mật</Text>

          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export default LoginScreen;