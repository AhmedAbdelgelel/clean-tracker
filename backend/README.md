# Cleaning Plan Manager - backend

Fastify 5 + TypeScript (strict) API in front of Supabase (Postgres, Auth, Storage, Realtime, pg_cron/pg_net).
Everything runs in the cloud: no local database, no Docker. The API never uses the service-role key; it calls
Supabase with a **per-request client carrying the caller's JWT**, so Postgres RLS applies to every query.

Source of truth: the task brief (`Cleaning_Plan_Task.pdf`).

## Layout

```
src/app.ts            buildApp(): CORS, multipart (4 MB), Zod validator, error handler, routes
src/index.ts          entry (builds the app and listens on PORT/0.0.0.0)
src/plugins/          auth (Bearer JWT -> getClaims, role from app_metadata.role), errors
src/routes/           auth, rooms (+schedules), scans, reports, audit, staff
src/schemas/          Zod schemas (params / query / body)
src/i18n/             en/ar message catalogs + helpers (errors and report labels)
assets/fonts/         IBM Plex Sans Arabic (OFL) embedded in the PDF report
test/                 vitest: unit/, routes/ (mocked Supabase), live/ (cloud project)
src/lib/              env, supabase clients, errors, time (APP_TIMEZONE logic), proofReport (pure report builder + CSV), pdf, bidi, csv, qr, views
supabase/migrations/  schema, RLS, audit chain, RPCs, storage, realtime, push (pg_cron + pg_net)
supabase/seed.sql     demo data, pure SQL, re-runnable
```

## Setup on cloud Supabase

1. Create a Supabase project (or reuse one). Install the Supabase CLI.
2. `supabase login`, then `supabase link --project-ref <ref>` (from `backend/`).
3. `supabase db push` applies `supabase/migrations/*` in order. Extensions `pg_cron` and `pg_net` are enabled by migration `..07_push.sql`.
4. Run `supabase/seed.sql` once (SQL editor, `supabase db query --linked -f supabase/seed.sql`, or any owner-role SQL client). It can be re-run at any time: it wipes operational data and rebuilds the audit chain (see the header comment of the file for how it truncates the append-only `audit_log`).
5. Optional hardening: Auth > Policies > enable leaked password protection (plan dependent).
6. Copy `.env.example` to `.env` and fill `SUPABASE_URL` and `SUPABASE_ANON_KEY` (the publishable key).

## Environment variables

| Variable | Required | Notes |
|---|---|---|
| `SUPABASE_URL` | yes | `https://<ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | yes | publishable/anon key (no service-role key anywhere) |
| `APP_TIMEZONE` | no | default `Africa/Cairo`; defines "today", windows and reports (work week Sun-Thu) |
| `CORS_ORIGINS` | no | comma separated dashboard origins (`*` allows all); empty = no browser origin allowed |
| `PASSWORD_RESET_REDIRECT_URL` | no | link target of the reset-password email (must be in Auth > URL Configuration) |
| `PORT` | no | local only (default 3000) |

## Scripts

`npm run dev` (tsx watch, loads `.env`) - `npm run typecheck` - `npm run build` (tsc to `dist/`) - `npm start` - `npm test` - `npm run test:live`.

## QA regression checks

Run `npm test` to exercise Fastify in process, including validation, role boundaries, scan retries, reports and exports with a simulated Supabase boundary. This does not validate a live PostgreSQL instance. Apply migration `20261218000012_rpc_and_proof_guards.sql` to your test Supabase project before live photo/scan QA.

## Test credentials (seed)

| Role | Email | Password |
|---|---|---|
| admin | `admin@cleanplan.test` | `Admin123!` |
| staff (demo, most rooms) | `staff@cleanplan.test` | `Staff123!` |
| staff | `staff2@cleanplan.test` | `Staff123!` |
| staff | `staff3@cleanplan.test` | `Staff123!` |

Seed: 12 rooms (6 on floor 1, 6 on floor 2), one daily 1-hour daytime window per room between 07:30 and 17:00 (one `weekdays`: Conference Room A, one `weekends`: Pantry), 8 of 12 assigned to staff@ (Ahmed Hassan), the rest to Sara and Omar. Scans for the past 6 days sit inside their windows, in chronological order, with 3 deliberate missed cleanings (Restroom East 2 days ago, Executive Suite 4 days ago, Copy & Print Room yesterday). Today (Cairo time): only windows that have already ended get a scan, except the earliest-ended one, which stays unscanned so it shows as overdue; open and upcoming windows are due. So the demo status depends on when the seed is run (before 07:30 Cairo everything is due; there is no overdue room until the first window has ended). QR tokens look like `CT-F1-XXXX-XXXX-XXXX`; read them as admin from `GET /rooms`.

## Proof report (`GET /reports/proof?room_id&from&to&format=csv|pdf`)

`from`/`to` are whole local days in `APP_TIMEZONE` (`to` inclusive; ISO datetimes are snapped to their local date). The file name is `proof-<room>-<from>_to_<to>.csv|pdf`; labels follow `Accept-Language` (en/ar), data is never translated. The summary uses the same missed-cleaning logic as `/reports/overdue`.

**CSV** (UTF-8 with BOM, CRLF, RFC 4180 quoting, formula-injection guard on text cells):
1. Header block (label/value): title, room, floor, period, time zone, generated at (local), generated by.
2. Summary: scheduled cleanings, confirmed, missed, completion %, scans synced from offline (synced more than 60 s after scanning), scans with photo, audit chain status (from `verify_audit_chain()`).
3. Scans table, one row per scan in chronological order: #, date, scheduled window, scanned at, synced at, mode (Live / Offline, synced after N min), staff, checklist (e.g. 3/4), checklist items done, photo, audit events, latest audit hash, previous hash, scan id.
4. Missed cleanings: date, window, assigned staff, status (or a single "none" row).

**PDF** (A4, plain black on white, one font, thin grey rules): title, label/value lines (room, floor, period, time zone, generated at/by), a Summary with the same metrics as the CSV (including the audit chain status), a Scans table (#, date, window, scanned at, mode, staff, checklist, photo, audit hash shortened to 12 characters; the full hash is in the CSV), a Missed cleanings table, and "Page x of y" on every page (table header rows repeat). IBM Plex Sans Arabic (`assets/fonts`, SIL OFL) is embedded; mixed Arabic/Latin text is ordered with the Unicode bidi algorithm (brackets mirrored, word order kept) and Arabic mirrors the tables (first column on the right, right-aligned), so names render as real, joined glyphs.

## Testing

- `npm test` runs the offline suite (vitest): unit tests (time/Egypt work week/Cairo midnight and DST, CSV escaping, report builder, QR format, error mapping, i18n, bidi) and route tests with `app.inject()` over a mocked Supabase boundary (every route of the brief: Zod 400s, 401, 403, happy-path shapes, export headers, Arabic messages).
- `npm run test:live` runs integration tests against the cloud project in `.env` with the seed accounts `TEST_ADMIN_EMAIL`, `TEST_ADMIN_PASSWORD`, `TEST_STAFF_EMAIL`, `TEST_STAFF_PASSWORD` (see `.env.example`): roles, RLS with real user JWTs, scan idempotency and sync, photo upload + signed URL, audit chain, CSV/PDF exports, overdue vs proof consistency, a realtime `postgres_changes` event on `scans`, and contract checks of live responses against Zod mirrors of `dashboard/src/lib/types.ts` and `mobile/src/api/types.ts`. The live tests add scans and audit rows; re-run `supabase/seed.sql` to reset.

## Localization (English / Arabic)

Every user-facing error `message` (and the success messages of `/auth/forgot-password` and `PUT /auth/me/push-token`) is localized from the request `Accept-Language` header: first language `ar*` gives Arabic, anything else English. `statusCode` and `error` stay English. Messages live in a typed catalog (`src/i18n/en.ts`, `src/i18n/ar.ts`; TypeScript enforces identical keys). Validation errors are a concise `Invalid request: <fields>` / `طلب غير صالح: <fields>`. `Accept-Language` is in the CORS allowed headers.

## Routes

Errors are always `{ statusCode, error, message }`. Auth: `Authorization: Bearer <Supabase access token>`.

| Method | Route | Who | Notes |
|---|---|---|---|
| GET | `/health` | public | deploy check |
| POST | `/auth/register` | public | `{name,email,password}` -> 201 `{user, session\|null}` (role is always `staff`) |
| POST | `/auth/login` | public | `{email,password}` -> `{session, user}` |
| POST | `/auth/forgot-password` | public | `{email}` -> generic message |
| GET | `/auth/me` | any | `Profile` |
| PUT | `/auth/me/push-token` | staff | `{token}` (push bonus) |
| GET | `/rooms/my` | staff | today's rooms + status + `qr_hash` (sha256 of the QR token, never the token) |
| GET | `/rooms` | admin | `?q&floor&active`, includes `qr_token` and `schedules[]` |
| POST | `/rooms` | admin | `{name,floor}` -> 201 (token generated in DB) |
| PATCH | `/rooms/:id` | admin | `{name?,floor?,is_active?,regenerate_qr?}` |
| POST | `/rooms/:id/schedules` | admin | `{assigned_to,frequency,window_start,window_end}` |
| PATCH | `/schedules/:id` | admin | partial update, `is_active:false` deactivates |
| GET | `/staff` | admin | staff list for the assignment picker |
| POST | `/scans` | staff | idempotent on `scan_id`: 201 created / 200 duplicate |
| POST | `/scans/sync` | staff | 1..100 offline scans, per-item result |
| POST | `/scans/:id/photo` | staff owner | multipart `file`, jpeg/png <= 4 MB, returns signed URL (10 min) |
| GET | `/scans/my` | staff | paginated |
| GET | `/scans` | admin | `?room_id&user_id&from&to&page&page_size` (`YYYY-MM-DD` = whole days in APP_TIMEZONE, `to` inclusive; or ISO datetimes); items carry `audit_hash` |
| GET | `/reports/overdue` | admin | `?from&to&room_id&user_id`, default last 7 days |
| GET | `/reports/proof` | admin | `?room_id&from&to&format=pdf\|csv` file download with audit hashes |
| GET | `/audit/verify` | admin | `{valid, checked, first_broken_id}` |

## How the data rules are enforced

- Role = JWT claim `app_metadata.role`, copied from `profiles.role` by a trigger into `auth.users.raw_app_meta_data` (users cannot edit app_metadata). New users are always `staff`; the seed promotes the admin.
- RLS on every table. Staff cannot read `rooms`/`cleaning_schedules` (QR tokens never leak); they use `my_rooms_today()`, `confirm_scan()`, `attach_scan_photo()`, `my_scans()` (security definer, `search_path = ''`).
- `audit_log` is written only by triggers on `scans`, hash-chained (sha256) under an advisory lock, UPDATE/DELETE/TRUNCATE blocked. `verify_audit_chain()` recomputes it.
- Push bonus: `pg_cron` runs `notify_overdue()` every 5 minutes; it posts to the Expo push API through `pg_net` and records `overdue_notifications(schedule_id, date)` to avoid repeats. Timezone for that job is the function default `Africa/Cairo`.

