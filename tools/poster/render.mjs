// node tools/poster/render.mjs  (with `npm run dev -- --port 5310` running)
// Renders the four fighters for the home-screen face-off into public/assets/abaddon/faceoff/*.png (then WebP).
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://localhost:5310/tools/poster/render.html';
const OUT = process.env.OUT || 'public/assets/abaddon/faceoff/';
const JOBS = JSON.parse(process.env.JOBS || JSON.stringify([
  { n: 'hero_m', m: 'hero', side: 'h' },
  { n: 'hero_f', m: 'hero_f', side: 'h' },
  { n: 'destroyer_m', m: 'destroyer_m', side: 'v' },
  { n: 'destroyer_f', m: 'destroyer', side: 'v' },
]));
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const j of JOBS) {
  const p = await b.newPage();
  p.on('pageerror', (e) => console.log('err', e.message));
  const qs = new URLSearchParams(Object.fromEntries(Object.entries(j).filter(([k]) => k !== 'n'))).toString();
  await p.goto(BASE + '?' + qs);
  await p.waitForFunction(() => window.__shot, null, { timeout: 240000 });
  const data = await p.evaluate(() => window.__shot);
  fs.writeFileSync(OUT + j.n + '.png', Buffer.from(data.split(',')[1], 'base64'));
  console.log('wrote', j.n);
  await p.close();
}
await b.close();
