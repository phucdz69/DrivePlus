import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import NavigationName from '../constants/NavigationName';
// Tạm thời tạo một màn hình placeholder cho tài xế
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useAuth } from '../context/AuthContext';

// Tài khoản tài xế dùng Driver App. Màn này chỉ báo để người dùng không bị kẹt, có nút đăng xuất.
const DriverHomeScreen = () => {
  const { logout } = useAuth();
  return (
    <View style={styles.center}>
      <Text style={styles.title}>Tài khoản này là tài khoản tài xế</Text>
      <Text style={styles.body}>
        Vui lòng dùng Driver App để nhận chuyến, hoặc đăng xuất rồi đăng nhập bằng tài khoản khách hàng.
      </Text>
      <TouchableOpacity style={styles.button} onPress={logout} activeOpacity={0.85}>
        <Text style={styles.buttonText}>Đăng xuất</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: '#FFFFFF' },
  title: { fontSize: 18, fontWeight: '700', color: '#1F2937', textAlign: 'center' },
  body: { marginTop: 8, fontSize: 14, color: '#6B7280', textAlign: 'center' },
  button: { marginTop: 20, paddingHorizontal: 28, paddingVertical: 12, borderRadius: 12, backgroundColor: '#2563EB' },
  buttonText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
});

const Stack = createNativeStackNavigator();

const DriverStack = () => {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name={NavigationName.DriverDashboard} component={DriverHomeScreen} />
    </Stack.Navigator>
  );
};

export default DriverStack;