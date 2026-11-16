import { Stack } from 'expo-router';

export default function AccountLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="sign-in-flow/index" />
      <Stack.Screen name="sign-up-flow/index" />
      <Stack.Screen name="sign-in-flow/sign-in-with-otp/index" />
    </Stack> 
  );
}