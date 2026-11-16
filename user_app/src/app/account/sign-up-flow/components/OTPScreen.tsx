import React, { useEffect, useState } from 'react';
import { SafeAreaView, TouchableOpacity, View, StyleSheet, Text } from 'react-native';
import { OtpInput } from 'react-native-otp-entry';

type Props = {
  onClose: () => void;
  email: string;
  resendOtp: () => void;
  nextStep: (step: number) => void;
};

const OTPScreen = ({ onClose, email, resendOtp, nextStep }: Props) => {
  const [otp, setOtp] = useState('');
  const [remainingTime, setRemainingTime] = useState(300); // 5 phút

  useEffect(() => {
    const timer = setInterval(() => {
      setRemainingTime(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff', padding: 16 }}>
      <TouchableOpacity onPress={onClose} style={{ marginBottom: 20 }}>
        <Text style={{ fontSize: 24, color: '#120D26' }}>←</Text>
      </TouchableOpacity>

      <Text style={{ fontSize: 24, fontWeight: 'bold', color: '#00204D', marginBottom: 10 }}>Xác thực OTP</Text>
      <Text style={{ color: '#666', marginBottom: 20 }}>Mã xác thực đã được gửi tới email: <Text style={{ fontWeight: 'bold' }}>{email}</Text></Text>

      <OtpInput
        numberOfDigits={6}
        focusColor="#2563EB"
        autoFocus={true}
        onTextChange={setOtp}
      />

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginVertical: 20 }}>
        <TouchableOpacity onPress={resendOtp}>
          <Text style={{ color: '#366AE2', fontWeight: '600' }}>Gửi lại mã</Text>
        </TouchableOpacity>
        <Text style={{ color: '#999' }}>Hết hạn sau: {formatTime(remainingTime)}</Text>
      </View>

      <TouchableOpacity
        style={[styles.button, otp.length !== 6 && { backgroundColor: '#9CA3AF' }]}
        disabled={otp.length !== 6}
        onPress={() => nextStep(2)}
      >
        <Text style={{ color: '#fff', fontWeight: 'bold' }}>Xác nhận</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  button: { backgroundColor: '#2563EB', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 10 }
});

export default OTPScreen;