import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import NavigationName from '../constants/NavigationName';
import UserTabs from './UserTabs';
import BookingCarScreen from '../screens/BookingCarScreen';
import FavoriteDriversScreen from '../screens/FavoriteDriversScreen';
import TripTrackingScreen from '../screens/TripTrackingScreen';
import HireDriverScreen from '../screens/HireDriverScreen';
import AirportRideScreen from '../screens/AirportRideScreen';
import MaintenanceScreen from '../screens/MaintenanceScreen';
import MaintenanceServiceScreen from '../screens/MaintenanceServiceScreen';
import MaintenanceCenterScreen from '../screens/MaintenanceCenterScreen';
import MaintenanceTimeScreen from '../screens/MaintenanceTimeScreen';
import MaintenanceConfirmScreen from '../screens/MaintenanceConfirmScreen';
import AddressSearchScreen from '../screens/AddressSearchScreen';
import RatingScreen from '../screens/RatingScreen';

const Stack = createNativeStackNavigator();

const UserStack = () => {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {/* Tab dưới (Trang chủ / Hoạt động / Ví / Hồ sơ) là màn đầu tiên */}
      <Stack.Screen name={NavigationName.UserTabs} component={UserTabs} />
      {/* Các màn dịch vụ mở đè lên trên tab */}
      <Stack.Screen name={NavigationName.Rating} component={RatingScreen} />
      <Stack.Screen name={NavigationName.BookingCar} component={BookingCarScreen} />
      <Stack.Screen name={NavigationName.FavoriteDrivers} component={FavoriteDriversScreen} />
      <Stack.Screen name={NavigationName.TripTracking} component={TripTrackingScreen} />
      <Stack.Screen name={NavigationName.AddressSearch} component={AddressSearchScreen} />
      <Stack.Screen name={NavigationName.HireDriver} component={HireDriverScreen} />
      <Stack.Screen name={NavigationName.AirportRide} component={AirportRideScreen} />
      <Stack.Screen name={NavigationName.Maintenance} component={MaintenanceScreen} />
      <Stack.Screen name={NavigationName.MaintenanceService} component={MaintenanceServiceScreen} />
      <Stack.Screen name={NavigationName.MaintenanceCenter} component={MaintenanceCenterScreen} />
      <Stack.Screen name={NavigationName.MaintenanceTime} component={MaintenanceTimeScreen} />
      <Stack.Screen name={NavigationName.MaintenanceConfirm} component={MaintenanceConfirmScreen} />
    </Stack.Navigator>
  );
};

export default UserStack;
