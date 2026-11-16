import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import NavigationName from '../constants/NavigationName';
import { DriverSessionProvider } from '../context/DriverSessionContext';
import { MaintenanceProvider } from '../context/MaintenanceContext';
import DriverTabs from './DriverTabs';
import ActiveRideScreen from '../screens/ActiveRideScreen';
import MaintenanceJobScreen from '../screens/MaintenanceJobScreen';
import SupportScreen from '../screens/SupportScreen';

const Stack = createNativeStackNavigator();

const DriverStack = () => {
  return (
    // Provider ở đây để Home và ActiveRide dùng chung một nguồn realtime và một watcher GPS.
    <DriverSessionProvider>
      <MaintenanceProvider>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name={NavigationName.DriverTabs} component={DriverTabs} />
          <Stack.Screen name={NavigationName.JobDetail} component={ActiveRideScreen} />
          <Stack.Screen name={NavigationName.MaintenanceJob} component={MaintenanceJobScreen} />
          <Stack.Screen name={NavigationName.DriverSupport} component={SupportScreen} />
        </Stack.Navigator>
      </MaintenanceProvider>
    </DriverSessionProvider>
  );
};

export default DriverStack;
