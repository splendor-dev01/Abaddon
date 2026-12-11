// Drives the game through its main flow in headless Chromium and captures screenshots + render stats.
//
//   node scripts/screenshots.mjs --url http://localhost:5173/ --out shots/current
//   node scripts/screenshots.mjs --ref --out shots/reference      (the original single-file prototype)
//
// Options: --dpr 1|2, --seed N (seeds Math.random so two runs are comparable), --mobile (Pixel 7 emulation).
// Note: headless Chromium renders WebGL with SwiftShader (CPU). Frame rates measured here are NOT
// representative of real GPUs; they are recorded only so regressions between runs are visible.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Playwright is resolved like require() so a globally installed copy works (no project dependency needed).
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Resolve a usable Chromium: prefer Playwright's own browser, fall back to @sparticuz/chromium
// (headless shell shipped via npm, for sandboxes where the Playwright CDN is blocked).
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
const flag = (k) => args.includes('--' + k);
const REF = flag('ref');
const url = REF ? 'file://' + path.join(root, 'reference/fault-line-nyc.html') : opt('url', 'http://localhost:5173/');
const out = path.resolve(root, opt('out', REF ? 'shots/reference' : 'shots/current'));
const dpr = +opt('dpr', 1);
const seed = +opt('seed', 12345);
const mobile = flag('mobile');
fs.mkdirSync(out, { recursive: true });

const { executablePath, env } = await resolveBrowser();
const browser = await chromium.launch({ executablePath, env, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext(mobile ? { ...devices['Pixel 7'] } : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: dpr });
const page = await ctx.newPage();
const log = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => log.push('[pageerror] ' + e.message));
// Seeded Math.random so the reference and the port make the same random choices where call order matches.
await page.addInitScript((s) => {
  let a = s;
  Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}, seed);
if (REF) {
  // cdnjs is not reachable from every environment; serve the identical r128 build from reference/vendor.
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', (r) =>
    r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(path.join(root, 'reference/vendor/three-r128.min.js')) }));
}

const wait = (ms) => page.waitForTimeout(ms);
const shot = async (name) => { await page.screenshot({ path: path.join(out, name + '.png'), timeout: 180000 }); console.log('  shot', name); };
const stats = async (label) => {
  const s = await page.evaluate(async () => {
    const fl = window.__fl; const i = fl.renderer.info;
    // count frames over 3 s of wall time
    const t0 = performance.now(); let n = 0;
    await new Promise((res) => { const tick = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(tick); else res(); }; requestAnimationFrame(tick); });
    return { fps: +(n / ((performance.now() - t0) / 1000)).toFixed(1), calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, hiTiles: fl.TILE_ARR.filter((t) => t.hi).length, tiles: fl.TILE_ARR.length, cars: fl.CARS.length, peds: fl.PEDS.length, fighters: fl.FIGHTERS.length, quality: fl.ENV.quality };
  });
  console.log('  stats', label, JSON.stringify(s));
  return { label, ...s };
};

const t0 = Date.now();
await page.goto(url);
await page.waitForFunction(() => document.getElementById('loading')?.hidden === true, null, { timeout: 240000 });
const loadSec = (Date.now() - t0) / 1000;
console.log('loaded in', loadSec, 's');
const results = { url, dpr, mobile, loadSec, stats: [] };

await wait(2500); await shot('01-opening');
await page.click('#skip'); await wait(1200); await shot('02-choose');
await page.click('#joinH'); await wait(1500); await shot('03-command-center');
await page.click('#cPlay'); await wait(3500); await shot('04-flyover');
// SwiftShader is too slow to play the whole 7 s flyover; the game skips it on click/tap.
await page.mouse.click(640, 360);
await page.waitForFunction(() => window.__fl.S.mode === 'menu', null, { timeout: 60000 });
// SwiftShader cannot render the full-quality city at capture speed; drop to low quality and a
// smaller viewport for the CPU tour (real GPUs use the player's own quality setting).
await page.evaluate(() => { window.__fl.ENV.quality = 'low'; });
await page.setViewportSize({ width: 960, height: 540 });
await wait(1500); await shot('05-character-builder');
await page.fill('#callsign', 'Tester');
await page.click('#goBtn'); await wait(4000);
// SwiftShader cannot render the full-quality city at capture speed; drop to low quality and a
// smaller viewport for the CPU tour (real GPUs use the player's own quality setting).
await page.evaluate(() => { window.__fl.ENV.quality = 'low'; });
await page.setViewportSize({ width: 960, height: 540 });
await wait(2500); await shot('06-times-square-street');
results.stats.push(await stats('street'));
// move forward a bit and punch, to exercise movement + combat
await page.keyboard.down('KeyW'); await wait(1200); await page.keyboard.up('KeyW');
await page.keyboard.press('KeyJ'); await wait(400); await page.keyboard.press('KeyE'); await wait(600);
await shot('07-combat');
// aerial over Times Square looking north-east up the grid
await page.evaluate(() => {
  const fl = window.__fl, V = fl.camera.position.constructor;
  fl.S.camOverride = { p: new V(fl.TS.x - 260, 260, fl.TS.z + 320), t: new V(fl.TS.x + 150, 0, fl.TS.z - 250) };
});
await wait(5000); await shot('08-aerial-midtown');
results.stats.push(await stats('aerial'));
await page.evaluate(() => { window.__fl.ENV.tod = 21.5; });
await wait(2500); await shot('09-aerial-night');
await page.evaluate(() => { window.__fl.S.camOverride = null; });
await wait(2500); await shot('10-street-night');
await page.evaluate(() => { window.__fl.ENV.tod = 13; window.__fl.ENV.rain = true; });
await wait(2500); await shot('11-street-rain');
await page.evaluate(() => { window.__fl.ENV.rain = false; window.__fl.ENV.tod = 17.6; });
await page.keyboard.press('KeyC'); await wait(1500); await shot('12-wardrobe');
await page.keyboard.press('Escape'); await wait(500);
results.log = log;
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2));
console.log('console errors/warnings:', log.length); for (const l of log.slice(0, 20)) console.log('  ', l);
await browser.close();
