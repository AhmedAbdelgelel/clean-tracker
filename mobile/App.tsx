import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/inter';
import {
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_500Medium,
  IBMPlexSansArabic_600SemiBold,
  IBMPlexSansArabic_700Bold,
} from '@expo-google-fonts/ibm-plex-sans-arabic';
import { animateTo } from './src/components/ui';
import { I18nProvider, useI18n } from './src/i18n/I18nContext';
import { AuthProvider, useAuth } from './src/auth/AuthContext';
import { SyncProvider } from './src/offline/SyncProvider';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import { AppNavigator, AuthNavigator } from './src/navigation/RootNavigator';

function Shell(): React.JSX.Element {
  const { status } = useAuth();
  const { c, isDark } = useTheme();
  const { lang } = useI18n();
  // soft crossfade whenever the theme or language flips
  const fade = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    fade.setValue(0.4);
    animateTo(fade, 1, { duration: 260 });
  }, [isDark, lang, fade]);
  const base = isDark ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: { ...base.colors, background: c.bg, card: c.surface, text: c.ink, border: c.border, primary: c.primary },
  };

  if (status === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}>
        <ActivityIndicator color={c.primary} />
      </View>
    );
  }
  return (
    <Animated.View style={{ flex: 1, opacity: fade, backgroundColor: c.bg }}>
      <NavigationContainer theme={theme}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        {status === 'signedIn' ? <AppNavigator /> : <AuthNavigator />}
      </NavigationContainer>
    </Animated.View>
  );
}

export default function App(): React.JSX.Element | null {
  const [loaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
    IBMPlexSansArabic_400Regular,
    IBMPlexSansArabic_500Medium,
    IBMPlexSansArabic_600SemiBold,
    IBMPlexSansArabic_700Bold,
  });
  if (!loaded) return null;
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <I18nProvider>
          <AuthProvider>
            <SyncProvider>
              <Shell />
            </SyncProvider>
          </AuthProvider>
        </I18nProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
