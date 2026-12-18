import type { MyRoom } from '../api/types';

export type AuthStackParams = {
  Login: undefined;
  Register: { tab?: 'register' | 'reset' } | undefined;
};

export type ScanStackParams = {
  ScanHome: undefined;
  Confirm: { room: MyRoom; qrToken: string; scannedAt: string };
  Done: { roomName: string; floor: number; scannedAt: string; outcome: 'saved' | 'queued' | 'photo-pending' };
};

export type TabParams = {
  Rooms: undefined;
  Scan: undefined;
  History: undefined;
  Profile: undefined;
};

export type RootParams = {
  Tabs: undefined;
  OfflineQueue: undefined;
};
