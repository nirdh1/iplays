#!/usr/bin/env node
/**
 * Live updates for the store app (Capgo updater, self-hosted, manual mode).
 * Runs after `vite build`: builds the web app once more the way the store app needs it
 * (VITE_NATIVE_PUSH from LIVE_NATIVE_PUSH), without the OCR files (the store app loads OCR from
 * https://iplays.io/ocr/), zips it and writes into dist/live/:
 *   bundle-<version>.zip   the screens the installed apps download in the background
 *   manifest.json          { version, url, checksum (sha256), minNative, builtAt }
 * The app checks manifest.json on start and when it returns to the foreground, downloads a new
 * bundle and applies it the next time it goes to the background (src/lib/liveUpdate.ts).
 * Only on Vercel production builds, or with LIVE_BUNDLE=1. A failure never fails the site build.
 * Kill switch: LIVE_DISABLE=1 on Vercel writes a manifest that sends every app back to its store version.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { zipSync } from 'fflate';

const root = new URL('..', import.meta.url).pathname;
const want = process.env.VERCEL_ENV === 'production' || process.env.LIVE_BUNDLE === '1';
if (!want) {
  console.log('[live] skipped (not a production build; set LIVE_BUNDLE=1 to force)');
  process.exit(0);
}

try {
  const out = join(root, 'dist', 'live');
  mkdirSync(out, { recursive: true });
  const { minNative } = JSON.parse(readFileSync(join(root, 'native-compat.json'), 'utf8'));
  if (process.env.LIVE_DISABLE === '1') {
    writeFileSync(join(out, 'manifest.json'), JSON.stringify({ version: 'builtin', minNative, builtAt: new Date().toISOString() }));
    console.log('[live] disabled: apps go back to their store version');
    process.exit(0);
  }

  const tmp = join(root, 'dist-live');
  rmSync(tmp, { recursive: true, force: true });
  process.env.VITE_NATIVE_PUSH = process.env.LIVE_NATIVE_PUSH === '1' ? '1' : '0';
  const { build } = await import('vite');
  await build({ root, logLevel: 'warn', build: { outDir: tmp, emptyOutDir: true } });

  const files = {};
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      const rel = relative(tmp, p).split('\\').join('/');
      if (rel === 'ocr' || rel.startsWith('ocr/') || rel === 'sw.js') continue;
      if (statSync(p).isDirectory()) walk(p);
      else files[rel] = readFileSync(p);
    }
  };
  walk(tmp);
  const zip = zipSync(files, { level: 9 });
  const version = (await import(join(root, 'scripts', 'bundle-version.mjs'))).default();
  const name = `bundle-${version}.zip`;
  writeFileSync(join(out, name), zip);
  const checksum = createHash('sha256').update(zip).digest('hex');
  writeFileSync(join(out, 'manifest.json'), JSON.stringify({ version, url: `live/${name}`, checksum, minNative, builtAt: new Date().toISOString() }));
  rmSync(tmp, { recursive: true, force: true });
  console.log(`[live] ${name} ${(zip.length / 1024).toFixed(0)} KB, ${Object.keys(files).length} files, minNative ${minNative}`);
} catch (e) {
  console.warn('[live] bundle NOT built (the site build is fine):', e?.message ?? e);
}
