type Mocks = typeof import('./src/test/mocks');
const mocks = (): Mocks => jest.requireActual<Mocks>('./src/test/mocks');

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('expo-secure-store', () => ({
  getItemAsync: (k: string) => mocks().memorySecureStore.getItemAsync(k),
  setItemAsync: (k: string, v: string) => mocks().memorySecureStore.setItemAsync(k, v),
  deleteItemAsync: (k: string) => mocks().memorySecureStore.deleteItemAsync(k),
}));

jest.mock('expo-crypto', () => {
  const nodeCrypto = jest.requireActual<typeof import('node:crypto')>('node:crypto');
  return {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    digestStringAsync: async (_algo: string, text: string) => nodeCrypto.createHash('sha256').update(text).digest('hex'),
    randomUUID: () => nodeCrypto.randomUUID(),
  };
});

jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: mocks().netInfoMock }));
jest.mock('expo-camera', () => ({
  CameraView: mocks().CameraViewMock,
  useCameraPermissions: () => mocks().cameraPermissionMock.use(),
}));
jest.mock('expo-image-picker', () => mocks().imagePickerMock);
jest.mock('expo-image-manipulator', () => mocks().imageManipulatorMock);
jest.mock('expo-notifications', () => mocks().notificationsMock);
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { extra: {} }, easConfig: undefined } }));

import { configure } from '@testing-library/react-native';
configure({ asyncUtilTimeout: 5000 });
jest.setTimeout(20000);
