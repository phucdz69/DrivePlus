import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

// Alert.alert không chạy trên web: thay bằng hộp thoại trình duyệt (chỉ áp dụng khi Platform.OS === 'web')
import './src/utils/webAlert';
import { AuthProvider } from './src/context/AuthContext';
import AppNavigation from './src/navigation/AppNavigation';

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <AppNavigation />
      </AuthProvider>
    </SafeAreaProvider>
  );
}