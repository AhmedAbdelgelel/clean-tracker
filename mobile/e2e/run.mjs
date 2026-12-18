// Web e2e: export the app for web against the local API, then run the Playwright smoke test.
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';
const sh = process.platform === 'win32';

const up = async () => {
  try {
    return (await fetch(`${API}/health`)).ok;
  } catch {
    return false;
  }
};

let backend;
if (!(await up())) {
  console.log(`API not listening on ${API} - starting it (npm run dev in ../backend)`);
  backend = spawn('npm', ['run', 'dev'], { cwd: path.resolve(root, '../backend'), shell: sh, stdio: 'ignore' });
  for (let i = 0; i < 60 && !(await up()); i++) await new Promise((r) => setTimeout(r, 1000));
  if (!(await up())) throw new Error('API did not start');
}

const env = {
  ...process.env,
  EXPO_PUBLIC_API_URL: API,
  // seed staff account (see backend/supabase/seed.sql); override via env for other data
  E2E_EMAIL: process.env.E2E_EMAIL ?? 'staff@cleanplan.test',
  E2E_PASSWORD: process.env.E2E_PASSWORD ?? 'Staff123!',
};

const run = (cmd, args) => spawnSync(cmd, args, { cwd: root, env, stdio: 'inherit', shell: sh }).status ?? 1;
let code = run('npx', ['expo', 'export', '-p', 'web', '--output-dir', 'dist']);
if (code === 0) code = run('npx', ['playwright', 'test']);
if (backend) backend.kill();
process.exit(code);
