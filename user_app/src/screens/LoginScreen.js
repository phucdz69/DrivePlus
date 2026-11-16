import React, { useState } from 'react';
import { 
  View, 
  Text, 
  TextInput, 
  TouchableOpacity, 
  SafeAreaView, 
  KeyboardAvoidingView, 
  Platform,
  ScrollView,
  Alert 
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { signInWithPassword } from '../services/authService';
import { styles } from './LoginScreen.styles';
import { validateIdentifier } from '../utils/helpers';
import NavigationName from '../constants/NavigationName';
import { useAuth } from '../context/AuthContext';

const LoginScreen = () => {
  const navigation = useNavigation();
  const { login } = useAuth();
  const [step, setStep] = useState(1);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const isEmail = (value) => /^\S+@\S+\.\S+$/.test(value.trim());

  const handleContinue = () => {
    if (!identifier.trim()) {
      Alert.alert('Thông báo', 'Vui lòng nhập email!');
      return;
    }
    if (!isEmail(identifier)) {
      Alert.alert('Thông báo', 'Hiện chỉ hỗ trợ đăng nhập bằng email.');
      return;
    }
    setStep(2);
  };

  const handleLogin = async () => {
    if (!password.trim()) {
      Alert.alert('Thông báo', 'Vui lòng nhập mật khẩu!');
      return;
    }

    setIsLoading(true);
    const { data, error } = await signInWithPassword(identifier, password);
    setIsLoading(false);

    if (error) {
      const emailNotConfirmed =
        error.code === 'email_not_confirmed' ||
        error.message?.toLowerCase().includes('email not confirmed');
      Alert.alert(
        'Đăng nhập thất bại',
        emailNotConfirmed
          ? 'Supabase vẫn đang yêu cầu xác nhận email cho tài khoản này. Hãy tắt Confirm email trong Supabase Dashboard tại Authentication > Providers > Email rồi thử lại.'
          : error.message || 'Email hoặc mật khẩu không đúng.'
      );
      return;
    }

    const profile = data?.profile || {
      id: data?.user?.id || `local-${Date.now()}`,
      full_name: identifier.split('@')[0],
      email: identifier.trim(),
      phone: '',
      role: 'user',
    };

    login('user', profile);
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
                <View style={styles.inputContainer}>
                  <Ionicons name="person-outline" size={20} color="#9CA3AF" style={styles.inputIcon} />
                  <TextInput 
                    style={styles.input}
                    placeholder="Nhập email của bạn"
                    placeholderTextColor="#9CA3AF"
                    value={identifier}
                    onChangeText={setIdentifier}
                    autoCapitalize="none"
                  />
                </View>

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
                  <TouchableOpacity style={styles.socialButton} activeOpacity={0.7}>
                    <MaterialCommunityIcons name="google" size={18} color="#EA4335" style={{ marginRight: 6 }} />
                    <Text style={styles.socialText}>Google</Text>
                  </TouchableOpacity>

                  <TouchableOpacity style={styles.socialButton} activeOpacity={0.7}>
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
                <View style={styles.inputContainer}>
                  <Ionicons name="lock-closed-outline" size={20} color="#9CA3AF" style={styles.inputIcon} />
                  <TextInput 
                    style={styles.input}
                    placeholder="Nhập mật khẩu của bạn"
                    placeholderTextColor="#9CA3AF"
                    secureTextEntry={!showPassword}
                    value={password}
                    onChangeText={setPassword}
                    autoCapitalize="none"
                  />
                  <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
                    <Ionicons name={showPassword ? "eye-outline" : "eye-off-outline"} size={20} color="#9CA3AF" />
                  </TouchableOpacity>
                </View>

                <TouchableOpacity style={styles.forgotPassword}>
                  <Text style={styles.linkText}>Quên mật khẩu?</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.primaryButton}
                  onPress={handleLogin}
                  disabled={isLoading}
                  activeOpacity={0.8}
                >
                  <Text style={styles.primaryButtonText}>Đăng nhập</Text>
                  <Ionicons
                    name="arrow-forward"
                    size={18}
                    color="#FFFFFF"
                    style={{ marginLeft: 8 }}
                  />
                </TouchableOpacity>

                <View style={styles.dividerContainer}>
                  <View style={styles.line} />
                  <Text style={styles.dividerText}>HOẶC</Text>
                  <View style={styles.line} />
                </View>

                <TouchableOpacity style={styles.otpButton} activeOpacity={0.7}>
                  <Ionicons name="chatbox-ellipses-outline" size={18} color="#2563EB" style={{ marginRight: 8 }} />
                  <Text style={styles.otpButtonText}>Đăng nhập bằng mã OTP</Text>
                </TouchableOpacity>

                <View style={styles.supportRow}>
                  <Text style={styles.footerText}>Gặp sự cố? </Text>
                  <TouchableOpacity>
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