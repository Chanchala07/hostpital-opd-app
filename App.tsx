/**
 * @format
 */

import { useState } from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from './src/auth/AuthContext';
import NoInternetModal from './src/components/NoInternetModal';
import SplashVideo from './src/components/SplashVideo';
import RootNavigator from './src/navigation/RootNavigator';

function App() {
  // The launch video, once per start; the app loads underneath meanwhile.
  const [splash, setSplash] = useState(true);
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
      {/* Over every screen, signed in or not. */}
      <NoInternetModal />
      {splash ? <SplashVideo onDone={() => setSplash(false)} /> : null}
    </SafeAreaProvider>
  );
}

export default App;
