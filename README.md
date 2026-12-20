# CleanTrack — Cleaning Plan Manager

QR scan app, REST API and admin dashboard as one connected system, in TypeScript throughout. Cleaning staff scan the QR tag on each room's door, and that scan is the only way a cleaning counts. Admins see the proof live and export it.

| Folder | What | Stack |
|---|---|---|
| [`backend/`](backend/README.md) | REST API, SQL migrations, seed | Node.js · Fastify · Zod · Supabase (Postgres, Auth, Storage, Realtime) |
| [`dashboard/`](dashboard/README.md) | Admin web dashboard | React (Vite) · TypeScript · Tailwind CSS |
| [`mobile/`](mobile/README.md) | Cleaning-staff app | Expo SDK 54 · React Native · TypeScript |

The database, auth, file storage and realtime all run on a cloud Supabase project. There is no local database or Docker.

## Quick start
1. **Backend.** Follow [`backend/README.md`](backend/README.md):
   - copy `.env.example` to `.env` and fill in your Supabase URL and publishable key;
   - push the migrations, then run `supabase/seed.sql`;
   - run `npm install && npm run dev` (port 3000).
2. **Dashboard.** Copy `dashboard/.env.example` to `.env`, then run `npm install && npm run dev` (port 5173).
3. **Mobile.** Open the Snack, https://snack.expo.dev/GWqN17LLY686Wk_RqZ7mU, in Expo Go. Set `API_URL` in `src/config.ts` to your computer's LAN IP, e.g. `http://192.168.1.20:3000`.

## Test credentials (seed data)
| Role | Email | Password |
|---|---|---|
| Admin (dashboard) | `admin@cleanplan.test` | `Admin123!` |
| Cleaning staff (mobile) | `staff@cleanplan.test` | `Staff123!` |

The seed creates 12 rooms on 2 floors with schedules, plus a week of scans that includes missed cleanings. Re-running `seed.sql` resets all demo data and rebuilds the audit chain.

## Videos
- Walkthrough (4–5 min): https://drive.google.com/file/d/1xCES45sdNHpae2fmZvrPOsUsAynh19Rz/view?usp=drivesdk
- Strength showcase — Backend (2–3 min): https://drive.google.com/file/d/1K-egQvcejXper4vIVWXxfKtrCgj4TTMO/view?usp=drivesdk
- Drive folder (both videos): https://drive.google.com/drive/folders/1iJTwhdlqp6ZENNb3_RfubIUkSzhNLERq

## Tests
| Where | Command | What it covers |
|---|---|---|
| backend | `npm test` | Unit tests (time and overdue rules, CSV/PDF report builder, QR tokens, errors, i18n) and route tests for every endpoint over a mocked Supabase (Zod 400s, 401/403, response shapes) |
| backend | `npm run test:live` | Against the cloud project: RLS, idempotent scans and sync, photo signed URLs, audit chain, exports, Supabase Realtime delivery, and contract checks that the dashboard and mobile types match the API |
| dashboard | `npm test` | Component and logic tests (Vitest + Testing Library) |
| dashboard | `npm run test:e2e` | Playwright against the real API in Chromium, Firefox and WebKit, at desktop (1440) and tablet (768): login and roles, KPIs, live feed, rooms/schedules/QR, proof trail and exports, loading/error states, axe accessibility, no overflow, light/dark and en/ar |
| mobile | `npm test` | jest-expo + Testing Library: auth, rooms, filters, QR-only scan flow, offline queue and sync, history, profile, RTL |
| mobile | `npm run test:e2e` | The web build in Playwright against the real API |

The live and e2e suites write scans to the cloud database. Re-run the seed afterwards.

## How the brief is covered
| Brief item | Where |
|---|---|
| Login, register, forgot password; JWT in SecureStore; auto-logout on expiry | `mobile/src/auth`, `backend/src/routes/auth.ts` |
| Today's rooms: name, floor, window, due/done/overdue; search, floor/status filters, pull-to-refresh, skeletons, empty state | `mobile/src/screens/RoomsScreen.tsx`, `GET /rooms/my` |
| QR scan only (expo-camera, no manual check-off), then optional checklist and photo, then confirmation | `mobile/src/screens/{Scan,Confirm,Done}Screen.tsx` |
| Offline buffer: client `scan_id` UUID + timestamp, "pending sync" badge, safe auto-sync | `mobile/src/offline`, `POST /scans/sync` |
| Bottom tabs Rooms · Scan · History · Profile; loading, error and empty states | `mobile/src/navigation` |
| Every API route in the brief, Zod on every route, `{ statusCode, error, message }` errors | `backend/src/routes`, `backend/src/plugins/errors.ts` |
| Roles via Supabase RLS + JWT role claim; private photo bucket with signed URLs; secrets in `.env` | `backend/supabase/migrations` |
| Tables `profiles`, `rooms`, `cleaning_schedules`, `scans`, `audit_log` (hash chain, append-only) | `backend/supabase/migrations` |
| Dashboard: admin-only login, KPI cards, rooms and schedules with printable QR, proof trail with filters, overdue view, PDF/CSV export | `dashboard/src/pages` |
| Sidebar, responsive (desktop and tablet), skeletons, toasts | `dashboard/src/components` |
| Bonus: live scan feed (Realtime), overdue push (Expo Notifications), dark/light theme | `dashboard/src/hooks/useLiveScans.ts`, `backend/supabase/migrations/20261218000007_push.sql`, both apps |
| Seed of ≥10 rooms on 2 floors and a week of scans with a missed cleaning; test credentials | `backend/supabase/seed.sql` |

Both apps are also available in Arabic, with a right-to-left layout.

## Proof export
`GET /reports/proof?room_id=…&from=…&to=…&format=csv|pdf` (admin) produces a plain report with these parts:
- a header: room, period, time zone, generated at and by;
- a summary: scheduled, confirmed and missed cleanings, completion, offline-synced scans, photos, and audit-chain status;
- one row per scan, with its local time, mode, staff, checklist, photo and audit hash;
- the missed cleanings.

Labels follow `Accept-Language` (English or Arabic).
