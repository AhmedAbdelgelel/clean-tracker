// Tooling only (not part of the app). Uploads /mobile to Expo Snack as a saved Snack and prints its URL.
//
// snack-sdk is NOT a dependency of the app; install it in a separate folder and run from there:
//   cd <snack-tool-folder> && npm i snack-sdk
//   node <path-to>/mobile/scripts/upload-snack.mjs <path-to>/mobile
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = path.resolve(process.argv[2] ?? '.');
const require = createRequire(path.join(process.cwd(), 'noop.js'));
const { Snack, getSupportedSDKVersions } = require('snack-sdk');

// Snack gets app source only: no tests, e2e, tooling, build output, env files or binary assets.
const SKIP_DIRS = new Set(['node_modules', 'scripts', '.git', '.expo', 'e2e', 'dist', 'test-results', 'e2e-shots', 'assets', '__tests__', 'test']);
const SKIP_FILES = new Set(['package-lock.json', 'README.md', 'tsconfig.json', 'package.json', 'jest.setup.ts', 'playwright.config.ts']);

function walk(dir, out = {}) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name), out);
    } else if (!SKIP_FILES.has(entry.name) && !entry.name.startsWith('.')) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(root, full).split(path.sep).join('/');
      out[rel] = { type: 'CODE', contents: fs.readFileSync(full, 'utf8') };
    }
  }
  return out;
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const sdkVersion = `${parseInt(String(pkg.dependencies.expo).replace(/[^\d.]/g, ''), 10)}.0.0`;
if (!getSupportedSDKVersions().includes(sdkVersion)) throw new Error(`Snack does not support SDK ${sdkVersion}`);

// Packages that ship with Expo Go use the SDK-bundled version Snack knows about ('*');
// pure-JS packages keep the version from package.json.
const JS_ONLY = ['@expo-google-fonts/inter', '@react-navigation/'];
const dependencies = Object.fromEntries(
  Object.entries(pkg.dependencies).map(([n, v]) => [
    n,
    { version: JS_ONLY.some((p) => n.startsWith(p)) || n === 'expo' ? v : '*' },
  ]),
);
const files = walk(root);

const snack = new Snack({
  name: process.env.SNACK_NAME ?? 'CleanTrack Staff',
  description: 'CleanTrack cleaning-staff app (React Native / Expo)',
  sdkVersion,
  files,
  dependencies,
  disabled: true,
});

const saved = await snack.saveAsync();
console.log(`SDK ${sdkVersion}, ${Object.keys(files).length} files`);
console.log(saved.url ?? `https://snack.expo.dev/${saved.id}`);
process.exit(0);
