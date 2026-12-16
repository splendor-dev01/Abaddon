// Local rendering/integration smoke, not a natural-input or multiplayer acceptance test.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser = await chromium.launch({ executablePath: process.env.ABADDON_CHROMIUM || await chromiumBinary.executablePath(), args: ['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(process.env.ABADDON_BASE_URL || 'http://127.0.0.1:5176', { timeout: 120000 });
  await page.waitForFunction(() => document.getElementById('loading')?.hidden === true, null, {timeout: 240000});
  await page.evaluate(() => { window.__fl.CAPTURE.hold = true; window.__fl.pickFaction('h'); window.__fl.enterCity(); document.querySelector('#command').hidden = true; });
  await page.waitForFunction(() => !!window.__fl.player?.rig?.human, null, {timeout: 120000});
  const result = await page.evaluate(async () => {
    const gun = await import('/src/combat/guns.ts');
    const fl = window.__fl, f = fl.player;
    await gun.loadWeapons();
    const out = {};
    for (const id of ['pistol','smg','rifle','shotgun','sniper','lmg','gl','rpg']) {
      gun.holdWeapon(f, id);
      const g = gun.gunState(f);
      if (!g.held) throw new Error('missing held model: ' + id);
      gun.gunReload(f, 1, id === 'shotgun' ? 2 : 1);
      gun.updGunFx(0.4);
      gun.poseGun(f, 0.016, false);
      out[id] = { elapsed: g.rel?.t, hinge: g.held.hinge?.rotation.x ?? null };
      gun.updGunFx(0.61);
      out[id].finished = g.rel === null;
    }
    // Delayed hull must emerge from the moved weapon, not its former location.
    gun.holdWeapon(f, 'shotgun');
    const shotgun = gun.gunState(f);
    shotgun.held.root.visible = true;
    shotgun.held.root.position.set(f.x, 2, f.z);
    gun.gunFired(f, null, false);
    const scene = shotgun.held.root.parent;
    const hull = scene.children.find(o => o.name === 'gun_casing_sh' && !o.visible);
    if (!hull) throw new Error('delayed shotgun hull missing');
    shotgun.held.root.position.x += 5;
    shotgun.held.root.updateMatrixWorld(true);
    const port = shotgun.held.eject.getWorldPosition(new fl.T.Vector3());
    gun.updGunFx(0.25);
    out.hull = { visible: hull.visible, distance: hull.position.distanceTo(port) };
    // A rejected reload must stop its presentation clock, including future cues.
    gun.holdWeapon(f, 'rifle'); gun.gunReload(f, 2, 1);
    const cancelled = gun.gunState(f).rel;
    gun.gunState(f).rel = null; gun.updGunFx(1);
    out.cancelElapsed = cancelled.t;
    // A rocket is not visually reloaded merely because time has passed after firing.
    gun.holdWeapon(f, 'rpg');
    const g = gun.gunState(f); g.held.root.visible = true;
    gun.gunFired(f, null, false);
    out.rocketAfterShot = g.held.war.visible;
    gun.updGunFx(4);
    out.rocketBeforeReload = g.held.war.visible;
    gun.gunReload(f, 1, 1); gun.updGunFx(1);
    out.rocketAfterReload = g.held.war.visible;
    return out;
  });
  for (const id of ['pistol','smg','rifle','shotgun','sniper','lmg','gl','rpg']) {
    assert.ok(Math.abs(result[id].elapsed - 0.4) < 1e-6, id);
    assert.equal(result[id].finished, true, id);
  }
  assert.ok(result.gl.hinge < -0.4, 'GL barrel opens');
  assert.equal(result.hull.visible, true);
  assert.ok(result.hull.distance < 0.01, `hull emitted away from moving port: ${result.hull.distance}`);
  assert.equal(result.cancelElapsed, 0);
  assert.equal(result.rocketAfterShot, false);
  assert.equal(result.rocketBeforeReload, false);
  assert.equal(result.rocketAfterReload, true);
  assert.deepEqual(errors, []);
  console.log('Browser gun presentation smoke:', JSON.stringify(result));
} finally { await browser.close(); }
