# CleanTrack Console (admin dashboard)

React 19 + Vite + TypeScript (strict) + Tailwind CSS v4. Talks to the CleanTrack REST API; Supabase JS is used only for the Realtime live scan feed.

## Setup
```
npm install
cp .env.example .env   # fill in values
npm run dev
```

## Environment
| Variable | Purpose |
|---|---|
| `VITE_API_URL` | Base URL of the deployed API (no trailing slash) |
| `VITE_SUPABASE_URL` | Supabase project URL (Realtime only) |
| `VITE_SUPABASE_ANON_KEY` | Supabase publishable/anon key (Realtime only) |

## Scripts
- `npm run dev` start dev server
- `npm run build` typecheck + production build to `dist/`
- `npm run lint` / `npm run typecheck` strict TypeScript check
- `npm run preview` serve the build
- `npm test` unit and component tests (vitest)
- `npm run test:e2e` Playwright end-to-end tests

## Testing
- **Unit/component (`npm test`)**: vitest + Testing Library + jsdom under `src/**/*.test.ts(x)`. Covers format/time helpers, API error mapping and token expiry, session storage, en/ar dictionary parity, KPI cards, room/schedule form validation, proof filters and export, theme persistence and RTL switching.
- **E2E (`npm run test:e2e`)**: Playwright in `e2e/` against the real dev server and the real local API. Start the API first (`npm run dev` in `../backend`, port 3000) or let Playwright's `webServer` start it; Vite is started automatically. Run once: `npx playwright install`.
  - Projects: chromium, firefox and webkit at desktop 1440x900 and tablet 768x1024 (`--project=chromium-desktop`).
  - Flows: login/logout/session, KPIs, realtime scan feed, rooms and schedules, proof filters and CSV/PDF downloads, loading and error states, axe accessibility (light, dark, Arabic), no horizontal overflow.
  - Screenshots of every page (theme x language x viewport) are written to `E2E_SHOTS_DIR` (default: a scratch folder outside the repo; not committed).
  - Credentials come from `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`, `E2E_STAFF_EMAIL`, `E2E_STAFF_PASSWORD` (defaults: the seed accounts). The tests create rooms and scans in the connected database.

## Test credentials
Admin: `admin@cleanplan.test` / `Admin123!` (staff accounts are rejected by the console).

## Notes
- Session lives in memory + `sessionStorage`; a 401 or token expiry signs out to the login screen.
- Realtime: after login the supabase-js client calls `auth.setSession` with the tokens from `POST /auth/login` and subscribes to INSERTs on `public.scans` (RLS limits this to admins).
- Proof export (CSV/PDF) is per room and period; if no room filter is set you are asked to pick one.
- Print QR uses a print-only CSS view of the door plaque (`window.print()`).
- Theme toggle (light/dark) persists in `localStorage`.
