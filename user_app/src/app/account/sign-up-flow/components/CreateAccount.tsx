import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Modal } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import NavigationName from '../../../../constants/NavigationName';
import OTPScreen from './OTPScreen';

type Props = {
  cusType: string;
  setStep: (step: number) => void;
  emailSelect: (email: string) => void;
};

const CreateAccount = ({ cusType, setStep, emailSelect }: Props) => {
  const navigation = useNavigation<any>();
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [checkRules, setCheckRules] = useState(false);
  const [isShowOtp, setIsShowOtp] = useState(false);

  // Điều kiện kích hoạt nút tiếp tục
  const isDisable = !email || !phone || !checkRules;

  const handleSubmit = () => {
    // Giả lập gọi API đăng ký thành công -> Bật Modal OTP
    emailSelect(email);
    setIsShowOtp(true);
  };

  return (
    <View style={{ flex: 1, rowGap: 16 }}>
      <Text style={styles.label}>Email liên hệ</Text>
      <TextInput
        style={styles.input}
        placeholder="Nhập email của bạn"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
      />

      <Text style={styles.label}>Số điện thoại</Text>
      <TextInput
        style={styles.input}
        placeholder="Nhập số điện thoại"
        keyboardType="numeric"
        value={phone}
        onChangeText={setPhone}
      />

      <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 10 }}>
        <TouchableOpacity 
          onPress={() => setCheckRules(!checkRules)}
          style={[styles.checkbox, checkRules && { backgroundColor: '#2563EB' }]}
        >
          {checkRules && <Text style={{ color: '#fff' }}>✓</Text>}
        </TouchableOpacity>
        <Text style={{ fontSize: 13, color: '#4B5563' }}>
          Tôi đồng ý với <Text style={{ color: '#366AE2' }}>Chính sách bảo mật</Text>
        </Text>
      </View>

      <TouchableOpacity
        style={[styles.button, isDisable && { backgroundColor: '#9CA3AF' }]}
        disabled={isDisable}
        onPress={handleSubmit}
      >
        <Text style={{ color: '#fff', fontWeight: 'bold' }}>Tiếp tục</Text>
      </TouchableOpacity>

      <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: 20 }}>
        <Text style={{ color: '#4B5563' }}>Đã có tài khoản? </Text>
        <TouchableOpacity onPress={() => navigation.navigate(NavigationName.Login)}>
          <Text style={{ color: '#366AE2', fontWeight: 'bold' }}>Đăng nhập</Text>
        </TouchableOpacity>
      </View>

      {/* Modal OTP xuất hiện dạng popup đè lên */}
      <Modal visible={isShowOtp} animationType="slide">
        <OTPScreen
          email={email}
          onClose={() => setIsShowOtp(false)}
          resendOtp={() => alert('Đã gửi lại mã OTP!')}
          nextStep={(stepNum) => {
            setIsShowOtp(false);
            setStep(stepNum); // Chuyển sang bước tạo mật khẩu (step 2)
          }}
        />
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  label: { fontWeight: '600', color: '#374151', fontSize: 13 },
  input: { borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 8, padding: 12, backgroundColor: '#F9FAFB' },
  checkbox: { width: 20, height: 20, borderWidth: 1, borderColor: '#ccc', marginRight: 10, justifyContent: 'center', alignItems: 'center', borderRadius: 4 },
  button: { backgroundColor: '#2563EB', padding: 14, borderRadius: 8, alignItems: 'center' }
});

export default CreateAccount;