import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import NavigationName from '../constants/NavigationName';
// Tạm thời tạo một màn hình placeholder cho tài xế
import { View, Text, StyleSheet } from 'react-native';

const DriverHomeScreen = () => (
  <View style={styles.center}><Text>Màn hình dành cho Tài xế</Text></View>
);

const styles = StyleSheet.create({ center: { flex: 1, justifyContent: 'center', alignItems: 'center' } });

const Stack = createNativeStackNavigator();

const DriverStack = () => {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name={NavigationName.DriverDashboard} component={DriverHomeScreen} />
    </Stack.Navigator>
  );
};

export default DriverStack;