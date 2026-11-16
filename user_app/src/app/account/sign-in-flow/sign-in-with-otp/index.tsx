import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, SafeAreaView, Alert, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { OtpInput } from 'react-native-otp-entry';
import NavigationName from '../../../../constants/NavigationName';

const SignInWithOtp = () => {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  
  const [isDisabled, setIsDisabled] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [otp, setOtp] = useState<string>('');
  const [remainingTime, setRemainingTime] = useState<number>(300); // 5 phút đếm ngược[cite: 6]
  
  const refInputOTP = useRef<any>(null);

  // Xử lý bộ đếm thời gian hết hạn OTP[cite: 6]
  useEffect(() => {
    refInputOTP?.current?.focus();
    const intervalId = setInterval(() => {
      setRemainingTime((prevTime) => {
        if (prevTime > 0) {
          return prevTime - 1;
        } else {
          clearInterval(intervalId);
          return 0;
        }
      });
    }, 1000);

    return () => clearInterval(intervalId);
  }, []);

  // Kiểm tra điều kiện nhập OTP (đủ 6 số mới mở nút xác nhận)[cite: 6]
  const handleOtpChange = (value: string) => {
    setOtp(value);
    if (!value || value.length !== 6) {
      setIsDisabled(true);
      return;
    }
    setIsDisabled(false);
  };

  // Quay lại màn hình đăng nhập
  const onPressBack = () => {
    navigation.replace(NavigationName.Login); // Hoặc đường dẫn màn hình sign-in tương ứng
  };

  // Xác thực OTP
  const handleLoginOtp = async () => {
    setIsLoading(true);
    try {
      setTimeout(() => {
        setIsLoading(false);
        Alert.alert("Thành công", "Xác thực OTP thành công!");
        // Dispatch Redux chuyển vào màn hình chính tại đây
      }, 1500);
    } catch (error) {
      setIsLoading(false);
      Alert.alert("Lỗi", "Mã OTP không chính xác hoặc đã hết hạn.");
    }
  };

  // Định dạng hiển thị phút:giây[cite: 6]
  const handleShowMinute = (totalSeconds: number) => {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff', padding: 20, justifyContent: 'center' }}>
      <Text style={{ fontSize: 24, fontWeight: 'bold', textAlign: 'center', marginBottom: 10 }}>
        Xác thực OTP
      </Text>
      <Text style={{ textAlign: 'center', color: '#666', marginBottom: 30 }}>
        Vui lòng nhập mã xác thực gồm 6 chữ số đã được gửi tới email hoặc số điện thoại của bạn.
      </Text>

      {/* Component nhập OTP chuyên nghiệp */}
      <View style={{ marginBottom: 20 }}>
        <OtpInput
          numberOfDigits={6}
          autoFocus={true}
          type="numeric"
          onTextChange={(value) => handleOtpChange(value)}
        />
      </View>

      {/* Phần hiển thị thời gian đếm ngược và gửi lại OTP[cite: 6] */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 30 }}>
        <TouchableOpacity onPress={() => Alert.alert("Thông báo", "Đã gửi lại mã OTP mới!")}>
          <Text style={{ color: '#2563EB', fontWeight: '500' }}>Không nhận được mã?</Text>
        </TouchableOpacity>
        <Text style={{ color: '#666', fontWeight: '500' }}>
          Mã hết hạn sau: {handleShowMinute(remainingTime)}
        </Text>
      </View>

      {/* Nút xác nhận */}
      <TouchableOpacity 
        style={{ 
          backgroundColor: isDisabled ? '#9CA3AF' : '#2563EB', 
          padding: 14, 
          borderRadius: 8, 
          alignItems: 'center',
          marginBottom: 16 
        }}
        disabled={isDisabled || isLoading}
        onPress={handleLoginOtp}
      >
        {isLoading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 16 }}>Xác nhận</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity onPress={onPressBack} style={{ alignItems: 'center' }}>
        <Text style={{ color: '#666' }}>Quay lại đăng nhập</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
};

export default SignInWithOtp;