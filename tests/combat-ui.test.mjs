import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch({ ...(process.env.ABADDON_CHROMIUM ? { executablePath: process.env.ABADDON_CHROMIUM } : {}), args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 640 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto((process.env.ABADDON_BASE_URL || 'http://127.0.0.1:5175') + '/?adapt=0');
  await page.waitForFunction(() => document.getElementById('loading')?.hidden === true, null, { timeout: 240000 });
  await page.evaluate(() => { window.__fl.CAPTURE.hold = true; window.__fl.pickFaction('v'); window.__fl.enterCity(); document.querySelector('#command').hidden = true; });
  await page.waitForFunction(() => !!document.getElementById('ghControls'), null, { timeout: 120000 });
  const result = await page.evaluate(async () => {
    const { updFighter } = await import('/src/combat/simulate.ts');
    const { nameSprite } = await import('/src/combat/fighters.ts');
    const { drawGunHud } = await import('/src/ui/gunhud.ts');
    drawGunHud(true, { sel: 1, slots: ['knife', 'pistol', ''], names: {knife: 'Knife', pistol: 'Pistol'}, cls: {knife:'melee',pistol:'pistol'}, id:'pistol', name:'Pistol', mag:12, m:12, r:24, rel:0, armor:[], load:{ok:true,label:'B',armory:false}, touch:false });
    const f = { type: 'remote', x: 0, z: 0, tx: 0, tz: 0, y: 0, ty: 0, tyaw: 0, yaw: 0, px: 0, pz: 0, speed: 0, inv: 1.5, hurt: 0, hp: 100, dead: 0 };
    for (let i = 0; i < 20; i++) updFighter(f, .1);
    const sprite = nameSprite('Omah', 'h');
    const c = new AudioContext();
    const durations = [];
    for (const name of ['boo', 'yay', 'crowd-boo', 'crowd-cheer']) durations.push((await c.decodeAudioData(await (await fetch(`/assets/audio/crowd/${name}.mp3`)).arrayBuffer())).duration);
    await c.close();
    return { inv: f.inv, scale: sprite.scale.x, durations, help: document.getElementById('ghControls').textContent, hidden: document.getElementById('ghControls').hidden };
  });
  assert.equal(result.inv, 0, 'remote respawn immunity expires');
  assert.equal(result.scale, 0.26);
  assert.ok(result.durations.every(n => n > 0));
  assert.ok(!result.hidden && result.help.includes('1–4') && result.help.includes('click'));
  assert.deepEqual(errors, []);
  console.log('Browser combat UI:', JSON.stringify(result));
} finally { await browser.close(); }
