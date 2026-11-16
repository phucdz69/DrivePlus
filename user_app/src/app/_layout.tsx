import React, { useState, useEffect } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';

// Import các Stacks đã tạo
import AuthStack from '../navigation/AuthStack';
import UserStack from '../navigation/UserStack';
import DriverStack from '../navigation/DriverStack';
import AdminStack from '../navigation/AdminStack';

export default function RootLayout() {
  // Trạng thái giả lập để kiểm tra (Sau này sẽ lấy từ AsyncStorage hoặc Redux/Context)
  const [isLoading, setIsLoading] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false); // Đổi thành true để test màn hình User/Driver/Admin
  const [userRole, setUserRole] = useState('user'); // Các giá trị: 'user', 'driver', 'admin'

  // Màn hình chờ khi đang check token đăng nhập
  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#2563EB" />
      </View>
    );
  }

  // 1. Chưa đăng nhập -> Hiện luồng Auth (Màn hình Đăng nhập)
  if (!isLoggedIn) {
    return <AuthStack />;
  }

  // 2. Đã đăng nhập -> Phân quyền hiển thị Stack tương ứng
  switch (userRole) {
    case 'admin':
      return <AdminStack />;
    case 'driver':
      return <DriverStack />;
    case 'user':
    default:
      return <UserStack />;
  }
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F8F9FA',
  },
});