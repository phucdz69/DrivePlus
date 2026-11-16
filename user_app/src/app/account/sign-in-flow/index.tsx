import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, SafeAreaView, Alert, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';

// Định nghĩa các bước đăng nhập
enum StepSignIn {
  stepEmail,
  stepPassword,
}

const SignInScreen = () => {
  const { t } = useTranslation();
  const router = useRouter();

  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [stepSignIn, setStepSignIn] = useState<StepSignIn>(StepSignIn.stepEmail);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Xử lý bước 1: Kiểm tra email/sđt rồi chuyển sang bước nhập mật khẩu
  const handleNextStep = () => {
    if (!email.trim()) {
      Alert.alert("Thông báo", "Vui lòng nhập số điện thoại hoặc email!");
      return;
    }
    setStepSignIn(StepSignIn.stepPassword);
  };

  // Xử lý bước 2: Đăng nhập chính thức (Bypass vào màn hình chính)
  const handleLogin = async () => {
    // Trỏ về trang chính của app (hoặc file index/explore có sẵn trong app)
    // Tạm thời dùng '/' hoặc thay bằng tên file màn hình chính của bạn trong src/app/
    router.replace('/'); 
  };

  const handleSignUp = () => {
    // Chuyển sang màn hình đăng ký
    router.push('/account/sign-up-flow'); 
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff', justifyContent: 'center', padding: 20 }}>
      <Text style={{ fontSize: 24, fontWeight: 'bold', marginBottom: 20, textAlign: 'center' }}>
        DrivePlus Đăng Nhập
      </Text>

      {/* BƯỚC 1: Nhập Email hoặc Số điện thoại */}
      {stepSignIn === StepSignIn.stepEmail && (
        <View>
          <TextInput
            style={{ borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 12, marginBottom: 16 }}
            placeholder="Nhập số điện thoại hoặc email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
          />
          <TouchableOpacity 
            style={{ backgroundColor: '#2563EB', padding: 14, borderRadius: 8, alignItems: 'center' }}
            onPress={handleNextStep}
          >
            <Text style={{ color: '#fff', fontWeight: 'bold' }}>Tiếp tục</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={handleSignUp} style={{ marginTop: 16, alignItems: 'center' }}>
            <Text style={{ color: '#2563EB' }}>Bạn chưa có tài khoản? Đăng ký ngay</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* BƯỚC 2: Nhập Mật khẩu */}
      {stepSignIn === StepSignIn.stepPassword && (
        <View>
          <Text style={{ marginBottom: 8, color: '#666' }}>Tài khoản: {email}</Text>
          <TextInput
            style={{ borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 12, marginBottom: 16 }}
            placeholder="Nhập mật khẩu"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />
          
          <TouchableOpacity 
            style={{ backgroundColor: '#2563EB', padding: 14, borderRadius: 8, alignItems: 'center', marginBottom: 10 }}
            onPress={handleLogin}
            disabled={isLoading}
          >
            {isLoading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ color: '#fff', fontWeight: 'bold' }}>Đăng nhập</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity 
            onPress={() => setStepSignIn(StepSignIn.stepEmail)} 
            style={{ alignItems: 'center', padding: 8 }}
          >
            <Text style={{ color: '#666' }}>Quay lại thay đổi email/SĐT</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
};

export default SignInScreen;