import React from 'react';
import { View } from 'react-native';
import type { NetInfoState } from '@react-native-community/netinfo';

/* ---------- expo-secure-store (in-memory) ---------- */
const secureMap = new Map<string, string>();
export const memorySecureStore = {
  map: secureMap,
  async getItemAsync(k: string): Promise<string | null> {
    return secureMap.get(k) ?? null;
  },
  async setItemAsync(k: string, v: string): Promise<void> {
    secureMap.set(k, v);
  },
  async deleteItemAsync(k: string): Promise<void> {
    secureMap.delete(k);
  },
};

/* ---------- @react-native-community/netinfo ---------- */
type Listener = (s: NetInfoState) => void;
const listeners = new Set<Listener>();
const state = (connected: boolean): NetInfoState =>
  ({ isConnected: connected, isInternetReachable: connected, type: connected ? 'wifi' : 'none', details: null }) as unknown as NetInfoState;
export const netInfoMock = {
  addEventListener(l: Listener): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  /** test helper: flip connectivity and notify subscribers */
  set(connected: boolean): void {
    listeners.forEach((l) => l(state(connected)));
  },
  listenerCount: () => listeners.size,
};

/* ---------- expo-camera ---------- */
export interface BarcodeEvent {
  data: string;
}
let scanHandler: ((e: BarcodeEvent) => void) | undefined;
let torchOn = false;
export const CameraViewMock = (p: {
  onBarcodeScanned?: (e: BarcodeEvent) => void;
  enableTorch?: boolean;
  testID?: string;
}): React.JSX.Element => {
  scanHandler = p.onBarcodeScanned;
  torchOn = !!p.enableTorch;
  return <View testID="camera-view" />;
};
export const cameraTest = {
  /** fire a QR read, as expo-camera would */
  scan: (data: string): void => scanHandler?.({ data }),
  hasHandler: (): boolean => scanHandler !== undefined,
  torch: (): boolean => torchOn,
  reset: (): void => {
    scanHandler = undefined;
    torchOn = false;
  },
};
let permission = { granted: true, canAskAgain: true };
export const cameraPermissionMock = {
  set: (p: { granted: boolean; canAskAgain: boolean }): void => {
    permission = p;
  },
  use: (): [typeof permission, () => Promise<typeof permission>] => [permission, async () => permission],
};

/* ---------- expo-image-picker / manipulator ---------- */
export const pickerState = { permissionGranted: true, canceled: false };
export const imagePickerMock = {
  requestCameraPermissionsAsync: async () => ({ granted: pickerState.permissionGranted }),
  launchCameraAsync: async () =>
    pickerState.canceled
      ? { canceled: true, assets: null }
      : { canceled: false, assets: [{ uri: 'file:///photo-original.jpg', width: 3000, height: 2000 }] },
};
export const imageManipulatorMock = {
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => ({
      resize: () => undefined,
      renderAsync: async () => ({ saveAsync: async () => ({ uri: 'file:///photo-compressed.jpg' }) }),
    }),
  },
};

/* ---------- expo-notifications ---------- */
export const notificationState = { granted: false, request: true, token: 'ExponentPushToken[test]', tokenFails: false };
export const notificationsMock = {
  getPermissionsAsync: async () => ({ granted: notificationState.granted }),
  requestPermissionsAsync: async () => ({ granted: notificationState.request }),
  getExpoPushTokenAsync: async () => {
    if (notificationState.tokenFails) throw new Error('no projectId');
    return { data: notificationState.token };
  },
};
