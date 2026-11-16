import React, { useState, useMemo } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import NavigationName from '../../../../constants/NavigationName';

type Props = { email: string };

const CreatePassword = ({ email }: Props) => {
  const navigation = useNavigation<any>();
  const [password, setPassword] = useState('');
  const [rePassword, setRePassword] = useState('');

  // Các quy tắc kiểm tra mật khẩu
  const rules = [
    { regex: /.{6,}$/, message: 'Ít nhất 6 ký tự' },
    { regex: /[a-z]/, message: 'Có chữ thường' },
    { regex: /[A-Z]/, message: 'Có chữ hoa' },
    { regex: /(?=.*[0-9])/, message: 'Có chữ số' },
  ];

  const valHint = useMemo(() => rules.map(r => ({ message: r.message, pass: r.regex.test(password) })), [password]);
  const isDisable = valHint.some(item => !item.pass) || password !== rePassword;

  const handleSubmit = () => {
    Alert.alert('Thành công', 'Đăng ký tài khoản DrivePlus thành công!', [
      { text: 'Đăng nhập ngay', onPress: () => navigation.navigate(NavigationName.Login) }
    ]);
  };

  return (
    <View style={{ flex: 1, rowGap: 14 }}>
      <Text style={{ color: '#4B5563' }}>Tài khoản đăng ký: <Text style={{ fontWeight: 'bold' }}>{email}</Text></Text>

      <Text style={{ fontWeight: '600', color: '#374151' }}>Mật khẩu mới</Text>
      <TextInput style={styles.input} placeholder="Nhập mật khẩu" secureTextEntry value={password} onChangeText={setPassword} />

      {/* Hiển thị gợi ý quy tắc mật khẩu */}
      <View style={{ backgroundColor: '#F3F4F6', padding: 12, borderRadius: 8, gap: 6 }}>
        {valHint.map((item, idx) => (
          <Text key={idx} style={{ color: item.pass ? '#16A34A' : '#DC2626', fontSize: 13 }}>
            {item.pass ? '✓' : '✕'} {item.message}
          </Text>
        ))}
      </View>

      <Text style={{ fontWeight: '600', color: '#374151' }}>Nhập lại mật khẩu</Text>
      <TextInput style={styles.input} placeholder="Xác nhận mật khẩu" secureTextEntry value={rePassword} onChangeText={setRePassword} />

      <TouchableOpacity
        style={[styles.button, isDisable && { backgroundColor: '#9CA3AF' }]}
        disabled={isDisable}
        onPress={handleSubmit}
      >
        <Text style={{ color: '#fff', fontWeight: 'bold' }}>Hoàn tất</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 8, padding: 12, backgroundColor: '#F9FAFB' },
  button: { backgroundColor: '#2563EB', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 10 }
});

export default CreatePassword;