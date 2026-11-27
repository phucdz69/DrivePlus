import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import NavigationName from '../constants/NavigationName';
import HomeScreen from '../screens/HomeScreen';
import ActivityScreen from '../screens/ActivityScreen';
import WalletScreen from '../screens/WalletScreen';
import ProfileScreen from '../screens/ProfileScreen';

const Tab = createBottomTabNavigator();

// Thanh tab dưới của User App: 4 tab chính.
// Các màn đặt xe / bảo dưỡng mở đè lên trên tab (chúng nằm ở Stack),
// nên tab đang đứng yên không đổi khi vào các màn đó.
const TABS = [
  { name: NavigationName.Home, title: 'Trang chủ', component: HomeScreen, icon: 'home', iconOutline: 'home-outline' },
  { name: NavigationName.Activity, title: 'Hoạt động', component: ActivityScreen, icon: 'time', iconOutline: 'time-outline' },
  { name: NavigationName.Wallet, title: 'Ví', component: WalletScreen, icon: 'wallet', iconOutline: 'wallet-outline' },
  { name: NavigationName.Profile, title: 'Hồ sơ', component: ProfileScreen, icon: 'person', iconOutline: 'person-outline' },
];

const UserTabs = () => {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => {
        const tab = TABS.find((t) => t.name === route.name);
        return {
          headerShown: false,
          tabBarActiveTintColor: '#2563EB',
          tabBarInactiveTintColor: '#94A3B8',
          tabBarIcon: ({ focused, color, size }) => (
            <Ionicons name={focused ? tab.icon : tab.iconOutline} size={size} color={color} />
          ),
        };
      }}
    >
      {TABS.map((tab) => (
        <Tab.Screen
          key={tab.name}
          name={tab.name}
          component={tab.component}
          options={{ title: tab.title }}
        />
      ))}
    </Tab.Navigator>
  );
};

export default UserTabs;
