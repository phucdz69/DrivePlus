import React, { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from './src/context/AuthContext';
import AppNavigation from './src/navigation/AppNavigation';
import AppIntroSplash from './src/components/AppIntroSplash';

export default function App() {
  const [showIntro, setShowIntro] = useState(true);

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <View style={{ flex: 1 }}>
          <AppNavigation />
          {showIntro ? <AppIntroSplash onFinish={() => setShowIntro(false)} /> : null}
        </View>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
