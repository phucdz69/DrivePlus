import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, SafeAreaView, ScrollView, Alert } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { styles } from './RegisterScreen.styles';
import { useNavigation } from '@react-navigation/native';
import NavigationName from '../constants/NavigationName';
import { signUpWithEmail } from '../services/authService';
import { useAuth } from '../context/AuthContext';

const isEmail = (v) => /^\S+@\S+\.\S+$/.test(v.trim());
const isVnPhone = (v) => /^0\d{9}$/.test(v.trim());

const RegisterScreen = () => {
  const navigation = useNavigation();
  const { login } = useAuth();
  const [agree, setAgree] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    password: '',
    confirmPassword: '',
  });

  const setField = (key) => (value) => setForm((prev) => ({ ...prev, [key]: value }));

  const validate = () => {
    if (!form.fullName.trim()) return 'Vui lòng nhập họ và tên.';
    if (!isVnPhone(form.phone)) return 'Số điện thoại phải gồm 10 số và bắt đầu bằng 0.';
    if (!isEmail(form.email)) return 'Email không hợp lệ.';
    if (form.password.length < 6) return 'Mật khẩu phải có ít nhất 6 ký tự.';
    if (form.password !== form.confirmPassword) return 'Mật khẩu xác nhận không khớp.';
    if (!agree) return 'Bạn cần đồng ý với Điều khoản & Chính sách bảo mật.';
    return null;
  };

  const handleRegister = async () => {
    const message = validate();
    if (message) {
      Alert.alert('Thông báo', message);
      return;
    }

    setIsLoading(true);
    const { data, error } = await signUpWithEmail(form);
    setIsLoading(false);

    if (error) {
      const exists = error.message?.toLowerCase().includes('already');
      Alert.alert('Đăng ký thất bại', exists ? 'Email này đã được đăng ký.' : error.message);
      return;
    }

    if (!data?.session) {
      Alert.alert(
        'Chưa thể đăng nhập ngay',
        'Tài khoản đã được tạo nhưng Supabase chưa cấp phiên đăng nhập. Hãy tắt Confirm email trong Supabase Dashboard tại Authentication > Providers > Email, sau đó đăng nhập lại.',
        [
          {
            text: 'Đến đăng nhập',
            onPress: () => navigation.navigate(NavigationName.Login),
          },
        ]
      );
      return;
    }

    const profile = data?.profile || {
      id: data?.user?.id || `local-${Date.now()}`,
      full_name: form.fullName.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      role: 'user',
    };

    login('user', profile);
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

          {fields.map((f) => (
            <View key={f.key}>
              <Text style={styles.label}>{f.label}</Text>
              <View style={styles.inputContainer}>
                <TextInput
                  style={styles.input}
                  placeholder={f.label}
                  value={form[f.key]}
                  onChangeText={setField(f.key)}
                  secureTextEntry={f.secure}
                  keyboardType={f.keyboardType}
                  autoCapitalize={f.key === 'fullName' ? 'words' : 'none'}
                />
              </View>
            </View>
          ))}

          <TouchableOpacity style={styles.checkboxContainer} onPress={() => setAgree(!agree)}>
            <View style={[styles.checkbox, agree && styles.checkboxChecked]}>
              {agree && <Ionicons name="checkmark" size={16} color="#FFF" />}
            </View>
            <Text style={styles.termsText}>Tôi đồng ý với Điều khoản & Chính sách bảo mật</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.primaryButton} onPress={handleRegister} disabled={isLoading}>
            <Text style={styles.primaryButtonText}>{isLoading ? 'Đang xử lý...' : 'Đăng ký'}</Text>
          </TouchableOpacity>

          <View style={styles.dividerContainer}>
            <View style={styles.line} /><Text style={styles.dividerText}>Hoặc đăng ký bằng</Text><View style={styles.line} />
          </View>

          <TouchableOpacity style={styles.socialButton} activeOpacity={0.8}>
            <MaterialCommunityIcons name="google" size={18} color="#EA4335" />
            <Text style={styles.socialText}>Google</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.socialButton} activeOpacity={0.8}>
            <MaterialCommunityIcons name="facebook" size={18} color="#1877F2" />
            <Text style={styles.socialText}>Facebook</Text>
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