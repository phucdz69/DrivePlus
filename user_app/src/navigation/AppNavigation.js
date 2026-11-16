import React from 'react';
import { NavigationContainer } from '@react-navigation/native';

import AuthStack from './AuthStack';
import UserStack from './UserStack';
import DriverStack from './DriverStack';
import AdminStack from './AdminStack';

import { useAuth } from '../context/AuthContext';

const AppNavigation = () => {
  const { isAuthenticated, userRole } = useAuth();

  if (!isAuthenticated) {
    return (
      <NavigationContainer>
        <AuthStack />
      </NavigationContainer>
    );
  }

  return (
    <NavigationContainer>
      {userRole === 'admin' ? (
        <AdminStack />
      ) : userRole === 'driver' ? (
        <DriverStack />
      ) : (
        <UserStack />
      )}
    </NavigationContainer>
  );
};

export default AppNavigation;