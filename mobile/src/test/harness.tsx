import React from 'react';
import { render, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthProvider, useAuth } from '../auth/AuthContext';
import { I18nProvider } from '../i18n/I18nContext';
import { SyncProvider } from '../offline/SyncProvider';
import { ThemeProvider } from '../theme/ThemeContext';
import { FakeApi, STAFF, session } from './fakeApi';
import { cameraTest, memorySecureStore, netInfoMock, cameraPermissionMock, pickerState, notificationState } from './mocks';

export const SESSION_KEY = 'cleantrack.session.v1';

export function storeSession(expiresInSec = 3600): void {
  memorySecureStore.map.set(SESSION_KEY, JSON.stringify({ user: STAFF, session: session(expiresInSec) }));
}

/** Fresh world for every test. */
export async function resetWorld(): Promise<FakeApi> {
  memorySecureStore.map.clear();
  await AsyncStorage.clear();
  cameraTest.reset();
  cameraPermissionMock.set({ granted: true, canAskAgain: true });
  pickerState.permissionGranted = true;
  pickerState.canceled = false;
  Object.assign(notificationState, { granted: false, request: true, tokenFails: false });
  const api = new FakeApi();
  api.install();
  return api;
}

const Stack = createNativeStackNavigator();
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

/** Providers matching App.tsx (no fonts/crossfade shell). */
export function renderApp(ui: React.ReactNode): RenderResult {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider>
        <I18nProvider>
          <AuthProvider>
            <SyncProvider>{ui}</SyncProvider>
          </AuthProvider>
        </I18nProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

/** Screens only exist in the app after sign-in; mirror that so effects see the user from the start. */
function SignedInOnly({ children }: { children: React.ReactNode }): React.JSX.Element | null {
  const { status } = useAuth();
  return status === 'signedIn' ? <>{children}</> : null;
}

/** Mount a single screen inside a navigator (screens use navigation hooks). */
export function renderScreen(Component: React.ComponentType): RenderResult {
  return renderApp(
    <SignedInOnly>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Test" component={Component} />
        </Stack.Navigator>
      </NavigationContainer>
    </SignedInOnly>,
  );
}

/** Full signed-in app (tabs + root stack), as App.tsx renders it. */
export function renderSignedInApp(Navigator: React.ComponentType): RenderResult {
  return renderApp(
    <SignedInOnly>
      <NavigationContainer>
        <Navigator />
      </NavigationContainer>
    </SignedInOnly>,
  );
}

export const setOnline = (v: boolean): void => netInfoMock.set(v);
export { cameraTest };
