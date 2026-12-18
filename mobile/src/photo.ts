import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { MAX_PHOTO_BYTES } from './config';

export interface Photo {
  uri: string;
  bytes: number;
  takenAt: string;
}

export type PhotoResult =
  | { ok: true; photo: Photo }
  | { ok: false; reason: 'cancelled' | 'denied' | 'error'; message?: string };

async function sizeOf(uri: string): Promise<number> {
  const blob = await (await fetch(uri)).blob();
  return blob.size;
}

/** Re-encode as JPEG, shrinking until it is <= ~1MB. */
async function compress(uri: string, width: number): Promise<Photo> {
  const attempts: { width: number; quality: number }[] = [
    { width: Math.min(width, 1600), quality: 0.7 },
    { width: 1280, quality: 0.55 },
    { width: 1024, quality: 0.45 },
    { width: 800, quality: 0.4 },
  ];
  let last: { uri: string; bytes: number } | null = null;
  for (const a of attempts) {
    const ctx = ImageManipulator.manipulate(uri);
    ctx.resize({ width: a.width });
    const rendered = await ctx.renderAsync();
    const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: a.quality });
    const bytes = await sizeOf(saved.uri);
    last = { uri: saved.uri, bytes };
    if (bytes <= MAX_PHOTO_BYTES) break;
  }
  if (!last) throw new Error('Could not process photo');
  return { ...last, takenAt: new Date().toISOString() };
}

export async function takePhoto(): Promise<PhotoResult> {
  try {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return { ok: false, reason: 'denied' };
    const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
    if (res.canceled || !res.assets[0]) return { ok: false, reason: 'cancelled' };
    const asset = res.assets[0];
    return { ok: true, photo: await compress(asset.uri, asset.width) };
  } catch (e) {
    return { ok: false, reason: 'error', message: e instanceof Error ? e.message : 'Could not take photo' };
  }
}
