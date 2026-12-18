// API base URL. Snack has no .env support, so edit the fallback below when needed:
//  - Snack web preview may be blocked from localhost; hosted Android needs a reachable HTTPS API.
//  - Expo Go on a phone: use the computer's LAN IP, e.g. 'http://192.168.1.20:3000'.
// EXPO_PUBLIC_API_URL overrides it for local/EAS builds.
export const API_URL: string = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';

/** Static checklist shown after a scan (fixed list from the design notes). */
export const CHECKLIST_LABELS: readonly string[] = [
  'Surfaces & high-touch points wiped',
  'Floor vacuumed & mopped',
  'Bins emptied & liners replaced',
  'Supplies restocked',
];

export const MAX_PHOTO_BYTES = 1_000_000;
