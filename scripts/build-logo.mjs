// Writes the iPlays mark files from src/components/logoArt.ts: favicon, brand SVGs and the PWA PNGs.
// Usage: node scripts/build-logo.mjs   (needs Playwright with Chromium for the PNGs)
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const root = new URL('..', import.meta.url).pathname;
const src = readFileSync(root + 'src/components/logoArt.ts', 'utf8')
  .replace(/\(id: string\): string/g, '(id)')
  .replace(/\(id: string, opts: \{ rounded\?: boolean \} = \{\}\): string/g, '(id, opts = {})');
const { markSvg } = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
const svg = markSvg('ip') + '\n';
for (const f of ['public/favicon.svg', 'public/brand/symbol.svg', 'public/brand/app-icon-dark.svg', 'public/brand/app-icon-light.svg']) writeFileSync(root + f, svg);
let chromium;
try { chromium = createRequire(import.meta.url)('playwright').chromium; }
catch { chromium = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright').chromium; }
const b = await chromium.launch();
const p = await b.newPage();
for (const [file, size, rounded] of [['public/icon-192.png', 192, false], ['public/icon-512.png', 512, false], ['public/apple-touch-icon.png', 180, false]]) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<body style="margin:0">${markSvg('ip', { rounded }).replace('<svg ', `<svg width="${size}" height="${size}" `)}</body>`);
  await p.screenshot({ path: root + file, omitBackground: false });
}
await b.close();
console.log('logo files written');
