# CleanTrack Staff (Expo / React Native)

Cleaning-staff app: login/register/forgot password, today's rooms, QR scan + checklist + photo, offline queue, history, profile (light/dark, overdue alerts). Tested in **Expo Snack** with **Expo SDK 54** (Snack's SDK 57/58 bundler currently fails to build `react-native-screens`, so 54 is the newest that loads).

## Run in Snack (no local Expo setup)
1. Generate a Snack from the current source (app files only: no tests, secrets or assets):
   `cd <folder with snack-sdk installed> && node <repo>/mobile/scripts/upload-snack.mjs <repo>/mobile` (prints the Snack id; open `https://snack.expo.dev/<id>`).
2. Phone: install **Expo Go**, scan the Snack QR ("My Device"). Web preview: the "Web" tab (camera / SecureStore are native-only; SecureStore falls back to sessionStorage on web).
3. Test login: `staff@cleanplan.test` / `Staff123!`

## API URL
`src/config.ts` -> `process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000'`. The API runs from `/backend` (`npm run dev`, port 3000) against the cloud Supabase; nothing is deployed.
- Snack **web** preview may block local HTTP access. Snack’s hosted Android emulator also cannot access your computer’s localhost; use a reachable HTTPS API for hosted end-to-end tests, or Expo Go on the same LAN.
- **Expo Go on a phone**: set the constant to the computer's LAN IP, e.g. `http://192.168.1.20:3000` (phone and computer on the same Wi-Fi).

## Offline demo
1. Sign in, open Rooms once (rooms are cached for offline identification).
2. Turn on airplane mode -> an "Offline · No connection" banner appears.
3. Scan a room QR (sha256 of the code is matched to `qr_hash`), tick checklist / add photo, Confirm Cleaning -> "Queued — will sync automatically".
4. History shows it under "Queued offline" (Pending Sync); Profile -> Pending sync shows the buffer.
5. Turn airplane mode off -> auto sync (`POST /scans/sync`, then photo upload). "Sync now" retries it when connected; the app also syncs on foreground. Retries are safe (same `scan_id`).

## Languages & themes
English and Arabic (RTL, IBM Plex Sans Arabic) — switch on Login/Register or Profile; default follows the device language. Light/Dark under Profile > Appearance. Both persist.

## Notes
- Session JWT is stored in expo-secure-store; the app signs out at `expires_at` and on any 401.
- Overdue alerts need an Expo push token; Expo Go may not provide one, in which case a non-blocking note is shown.
- `npm install && npx tsc --noEmit` type-checks (node_modules is not uploaded to Snack).

## Testing
| command | what it runs |
|---|---|
| `npm test` | Jest (jest-expo) + Testing Library: auth, rooms, scan flow, offline queue/sync, history pagination, profile theme/language (RTL), tabs, en/ar key parity. Native modules (camera, secure-store, netinfo, notifications, image picker) are typed in-memory mocks in `src/test/`. |
| `npm run test:e2e` | Exports the app for web (`expo export -p web`, `EXPO_PUBLIC_API_URL` baked in), serves `dist/`, and runs a Playwright smoke test at 390x844 against the real local API: login, rooms with real statuses, history, profile (dark, Arabic), logout. Starts `../backend` (`npm run dev`) if port 3000 is not listening. Uses the seed staff account (`E2E_EMAIL` / `E2E_PASSWORD`, defaulting to the seed credentials above) and the installed Edge/Chrome (`E2E_BROWSER`). Screenshots go to `SHOTS_DIR` (default `e2e-shots/`). |
| `npx tsc --noEmit` | type check |
| `npx expo install --check` / `npx expo-doctor` | SDK 54 dependency compatibility |

Test tooling is in `devDependencies` only; Snack reads `dependencies`.
