// Captures the W 125th St vertical slice (street.html) in headless Chromium for visual QA.
//   node scripts/street-shots.mjs --url http://localhost:5173/street.html --out shots/street
// SwiftShader renders on CPU; frame rates here are for regression comparison only.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Resolve a usable Chromium: prefer Playwright's own browser, fall back to @sparticuz/chromium
// (a headless shell shipped inside an npm package, for sandboxes where the Playwright CDN is blocked).
async function resolveBrowser() {
  try {
    const p = chromium.executablePath();
    if (p && fs.existsSync(p)) return { executablePath: p, env: process.env };
  } catch {}
  const m = await import('@sparticuz/chromium');
  const sp = m.default;
  await m.inflate(path.join(root, 'node_modules/@sparticuz/chromium/bin/al2023.tar.br')).catch(() => {});
  const exe = await sp.executablePath();
  const libDir = '/tmp/al2023/lib';
  return {
    executablePath: exe,
    env: { ...process.env, LD_LIBRARY_PATH: fs.existsSync(libDir) ? `${libDir}:${process.env.LD_LIBRARY_PATH ?? ''}` : process.env.LD_LIBRARY_PATH },
  };
}
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : args[i + 1]; };
const url = opt('url', 'http://localhost:5173/street.html');
const out = path.resolve(root, opt('out', 'shots/street'));
const dpr = +opt('dpr', 1);
const mobile = args.includes('--mobile');
fs.mkdirSync(out, { recursive: true });

const { executablePath, env } = await resolveBrowser();
console.log('using browser:', executablePath);
const browser = await chromium.launch({ executablePath, env, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext(mobile ? { ...devices['Pixel 7'] } : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: dpr });
const page = await ctx.newPage();
const log = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => log.push('[pageerror] ' + e.message));

const wait = (ms) => page.waitForTimeout(ms);
const shot = async (name) => { await page.screenshot({ path: path.join(out, name + '.png'), timeout: 180000 }); console.log('  shot', name); };

const t0 = Date.now();
await page.goto(url);
await page.waitForFunction(() => document.getElementById('loading')?.hidden === true, null, { timeout: 240000 });
console.log('loaded in', ((Date.now() - t0) / 1000).toFixed(1), 's');
await wait(3000);
await shot('01-default-view');

// Walk forward down the sidewalk for a second angle
await page.keyboard.down('KeyW'); await wait(2500); await page.keyboard.up('KeyW');
await wait(800);
await shot('02-walked-forward');

// Look right toward the street/bridge
await page.keyboard.down('ArrowRight'); await wait(900); await page.keyboard.up('ArrowRight');
await wait(600);
await shot('03-looking-street');

// Toggle rain off to see dry state (R key)
await page.keyboard.press('KeyR'); await wait(1500);
await shot('04-rain-toggled');

const s = await page.evaluate(() => {
  const r = window.__fl?.renderer ?? (window.__street && window.__street.renderer);
  if (!r) return null;
  const i = r.info;
  return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures };
});
console.log('render stats', JSON.stringify(s));
console.log('console errors/warnings:', log.length);
for (const l of log.slice(0, 25)) console.log('  ', l);
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ url, dpr, mobile, stats: s, log }, null, 2));
await browser.close();
