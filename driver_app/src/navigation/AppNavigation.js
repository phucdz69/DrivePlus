import React from 'react';
import { NavigationContainer } from '@react-navigation/native';

import AuthStack from './AuthStack';
import DriverStack from './DriverStack';
import AdminStack from './AdminStack';

import { useAuth } from '../context/AuthContext';

const AppNavigation = () => {
  const { isAuthenticated, userRole, loading } = useAuth();

  if (loading) {
    return null;
  }

  if (!isAuthenticated) {
    return (
      <NavigationContainer>
        <AuthStack />
      </NavigationContainer>
    );
  }

  return (
    <NavigationContainer>
      {userRole === 'admin' ? <AdminStack /> : <DriverStack />}
    </NavigationContainer>
  );
};

export default AppNavigation;