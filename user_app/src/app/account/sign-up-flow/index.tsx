import React, { useState } from 'react';
import { View, Text, SafeAreaView, StyleSheet } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import CreateAccount from './components/CreateAccount';
import CreatePassword from './components/CreatePassword';

const SignUpScreen = () => {
  const [step, setStep] = useState(0);
  const [cusType, setCusType] = useState('P');
  const [emailSelect, setEmailSelect] = useState('');

  return (
    <KeyboardAwareScrollView contentContainerStyle={{ flex: 1, backgroundColor: '#fff' }}>
      <SafeAreaView style={{ flex: 1, padding: 20 }}>
        <Text style={styles.headerTitle}>
          {step === 0 && 'Chọn loại tài khoản'}
          {step === 1 && 'Đăng ký tài khoản DrivePlus'}
          {step === 2 && 'Thiết lập mật khẩu'}
        </Text>

        {/* BƯỚC 0 & 1: Form nhập thông tin và xác thực Modal OTP */}
        {step <= 1 && (
          <CreateAccount 
            cusType={cusType} 
            setStep={setStep} 
            emailSelect={setEmailSelect} 
          />
        )}

        {/* BƯỚC 2: Màn hình tạo mật khẩu bảo mật */}
        {step === 2 && (
          <CreatePassword email={emailSelect} />
        )}
      </SafeAreaView>
    </KeyboardAwareScrollView>
  );
};

const styles = StyleSheet.create({
  headerTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    textAlign: 'center',
    marginVertical: 20,
    color: '#00204D',
  },
});

export default SignUpScreen;