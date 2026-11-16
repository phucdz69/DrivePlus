import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import NavigationName from '../constants/NavigationName';
import { View, Text, StyleSheet } from 'react-native';

const AdminDashboardScreen = () => (
  <View style={styles.center}><Text>Màn hình Quản trị Admin</Text></View>
);

const styles = StyleSheet.create({ center: { flex: 1, justifyContent: 'center', alignItems: 'center' } });

const Stack = createNativeStackNavigator();

const AdminStack = () => {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name={NavigationName.AdminDashboard} component={AdminDashboardScreen} />
    </Stack.Navigator>
  );
};

export default AdminStack;