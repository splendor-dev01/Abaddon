// Quick probe: drive the game to the character builder and report liveness + console errors.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
async function resolveBrowser() {
  try {
    const p = chromium.executablePath();
    if (p && fs.existsSync(p)) return { executablePath: p, env: process.env };
  } catch {}
  const m = await import('@sparticuz/chromium');
  await m.inflate(path.join(root, 'node_modules/@sparticuz/chromium/bin/al2023.tar.br')).catch(() => {});
  const libDir = '/tmp/al2023/lib';
  return { executablePath: await m.default.executablePath(), env: { ...process.env, LD_LIBRARY_PATH: `${libDir}:${process.env.LD_LIBRARY_PATH ?? ''}` } };
}
const { executablePath, env } = await resolveBrowser();
const browser = await chromium.launch({ executablePath, env, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 800, height: 450 } })).newPage();
const log = [];
page.on('console', (m) => log.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => log.push('[pageerror] ' + e.message));
await page.goto('http://localhost:5173/');
await page.waitForFunction(() => document.getElementById('loading')?.hidden === true, null, { timeout: 240000 });
console.log('loaded');
await page.click('#skip'); await page.waitForTimeout(800);
await page.click('#joinH'); await page.waitForTimeout(800);
await page.click('#cPlay'); await page.waitForTimeout(2500);
await page.mouse.click(400, 225);
await page.waitForFunction(() => window.__fl?.S?.mode === 'menu', null, { timeout: 60000 }).catch((e) => console.log('mode wait failed:', e.message.split('\n')[0]));
await page.waitForTimeout(1200);
const info = await page.evaluate(async () => {
  const fl = window.__fl;
  let frames = 0;
  const t0 = performance.now();
  await new Promise((res) => { const tick = () => { frames++; performance.now() - t0 < 2000 ? requestAnimationFrame(tick) : res(); }; requestAnimationFrame(tick); });
  return { mode: fl?.S?.mode, framesIn2s: frames, tone: fl?.renderer?.toneMapping, calls: fl?.renderer?.info?.render?.calls, tris: fl?.renderer?.info?.render?.triangles };
});
console.log('probe:', JSON.stringify(info));
await page.screenshot({ path: path.join(root, 'shots/probe-builder.png'), timeout: 45000 }).then(() => console.log('shot ok')).catch((e) => console.log('shot failed:', e.message.split('\n')[0]));
console.log('console log tail:');
for (const l of log.slice(-15)) console.log('  ', l);
await browser.close();
