import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { api, errorMessage } from './api/client';

export type PushResult =
  | { ok: true }
  | { ok: false; code: 'web' | 'denied' | 'unavailable' | 'error'; message: string };

interface EasExtra {
  eas?: { projectId?: string };
}

/**
 * Overdue-alert registration: permission -> Expo push token -> PUT /auth/me/push-token.
 * expo-notifications is imported lazily so that Expo Go / web, where remote push is
 * unavailable, cannot break app start-up.
 */
export async function registerForOverdueAlerts(): Promise<PushResult> {
  if (Platform.OS === 'web') {
    return { ok: false, code: 'web', message: 'Push alerts are not available in the web preview.' };
  }
  try {
    // require (not import()) keeps the load lazy under Metro and in Jest alike
    const Notifications = require('expo-notifications') as typeof import('expo-notifications');
    const existing = await Notifications.getPermissionsAsync();
    let granted = existing.granted;
    if (!granted) granted = (await Notifications.requestPermissionsAsync()).granted;
    if (!granted) return { ok: false, code: 'denied', message: 'Notification permission was denied.' };

    const extra = Constants.expoConfig?.extra as EasExtra | undefined;
    const projectId = extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    let token: string;
    try {
      token = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
    } catch {
      return { ok: false, code: 'unavailable', message: 'Push tokens are not available here.' };
    }
    await api.setPushToken(token);
    return { ok: true };
  } catch (e) {
    return { ok: false, code: 'error', message: errorMessage(e) };
  }
}
