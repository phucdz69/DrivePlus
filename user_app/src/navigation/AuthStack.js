import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import NavigationName from '../constants/NavigationName';
import LoginScreen from '../screens/LoginScreen';
import RegisterScreen from '../screens/RegisterScreen';

const Stack = createNativeStackNavigator();

const AuthStack = () => {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name={NavigationName.Login} component={LoginScreen} />
      <Stack.Screen name={NavigationName.Register} component={RegisterScreen} />
    </Stack.Navigator>
  );
};

export default AuthStack;