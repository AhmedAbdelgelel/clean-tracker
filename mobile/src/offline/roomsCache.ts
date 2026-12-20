import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MyRoom } from '../api/types';

const key = (userId: string) => `cleantrack.rooms-cache.v1.${userId}`;

/** Last known GET /rooms/my result — lets the scanner identify rooms (via qr_hash) with no connection. */
export const roomsCache = {
  async get(userId: string): Promise<MyRoom[] | null> {
    try {
      const raw = await AsyncStorage.getItem(key(userId));
      return raw ? (JSON.parse(raw) as MyRoom[]) : null;
    } catch {
      return null;
    }
  },
  async set(userId: string, rooms: MyRoom[]): Promise<void> {
    try {
      await AsyncStorage.setItem(key(userId), JSON.stringify(rooms));
    } catch {
      /* cache is best-effort */
    }
  },
  async clear(userId: string): Promise<void> {
    try {
      await AsyncStorage.removeItem(key(userId));
    } catch {
      /* cache is best-effort */
    }
  },
};
