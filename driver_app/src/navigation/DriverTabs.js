import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import NavigationName from '../constants/NavigationName';
import DriverHomeScreen from '../screens/DriverHomeScreen';
import MaintenanceBoardScreen from '../screens/MaintenanceBoardScreen';
import HistoryScreen from '../screens/HistoryScreen';
import WalletScreen from '../screens/WalletScreen';
import DriverProfileScreen from '../screens/DriverProfileScreen';

const Tab = createBottomTabNavigator();

const TAB_ICONS = {
  [NavigationName.DriverDashboard]: { filled: 'speedometer', outline: 'speedometer-outline' },
  [NavigationName.DriverMaintenance]: { filled: 'construct', outline: 'construct-outline' },
  [NavigationName.DriverHistory]: { filled: 'time', outline: 'time-outline' },
  [NavigationName.DriverWallet]: { filled: 'wallet', outline: 'wallet-outline' },
  [NavigationName.DriverProfile]: { filled: 'person-circle', outline: 'person-circle-outline' },
};

export default function DriverTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.blue600,
        tabBarInactiveTintColor: colors.slate400,
        tabBarIcon: ({ color, size, focused }) => (
          <Ionicons
            name={focused ? TAB_ICONS[route.name].filled : TAB_ICONS[route.name].outline}
            size={size}
            color={color}
          />
        ),
      })}
    >
      <Tab.Screen
        name={NavigationName.DriverDashboard}
        component={DriverHomeScreen}
        options={{ tabBarLabel: 'Điều phối' }}
      />
      <Tab.Screen
        name={NavigationName.DriverMaintenance}
        component={MaintenanceBoardScreen}
        options={{ tabBarLabel: 'Bảo dưỡng' }}
      />
      <Tab.Screen
        name={NavigationName.DriverHistory}
        component={HistoryScreen}
        options={{ tabBarLabel: 'Lịch sử' }}
      />
      <Tab.Screen
        name={NavigationName.DriverWallet}
        component={WalletScreen}
        options={{ tabBarLabel: 'Thu nhập' }}
      />
      <Tab.Screen
        name={NavigationName.DriverProfile}
        component={DriverProfileScreen}
        options={{ tabBarLabel: 'Cá nhân' }}
      />
    </Tab.Navigator>
  );
}
