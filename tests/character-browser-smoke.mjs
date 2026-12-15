// With a Vite server running: ABADDON_BASE_URL=http://127.0.0.1:5173 node tests/character-browser-smoke.mjs
// Set ABADDON_CHROMIUM to use a specific Chromium binary; otherwise Playwright's installed browser is used.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch({
  ...(process.env.ABADDON_CHROMIUM ? { executablePath: process.env.ABADDON_CHROMIUM } : {}),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const base = process.env.ABADDON_BASE_URL || 'http://127.0.0.1:5173';
try {
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext({ viewport: { width: 640, height: 480 }, hasTouch: mobile, isMobile: mobile });
    const page = await ctx.newPage();
    const requested = [], errors = [];
    let failed = 0;
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/assets/characters/*', (route) => {
      const path = new URL(route.request().url()).pathname;
      requested.push(path);
      // The first female download fails: the production loader must retry, not cache the failure forever.
      if (!mobile && path.endsWith('/duo_female.glb') && failed++ === 0) return route.abort('failed');
      return route.continue();
    });
    await page.goto(`${base}/tools/characters/faction.html?duo=1&c=v&clip=idle${mobile ? '&ktx2=on' : ''}`);
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
    const result = await page.evaluate(async () => {
      const { defaultSkin, fighterLook } = await import('/src/characters/skins.ts');
      const { makeRig } = await import('/src/characters/rig.ts');
      const female = makeRig(defaultSkin('v'), 'v');
      const out = {
        base: female.human.base, standIn: female.human.standIn,
        emblemAttached: !!female.emblem.parent, clips: Object.keys(female.human.actions),
        maleHeroBase: fighterLook(defaultSkin('h'), 'h').base,
      };
      return out;
    });
    assert.equal(result.base, 'duo_female');
    assert.equal(result.standIn, false);
    assert.equal(result.emblemAttached, false);
    assert.equal(result.maleHeroBase, 'hero_male_white');
    for (const clip of ['idle', 'walk', 'run', 'punch', 'kick', 'jump', 'down', 'getup']) assert.ok(result.clips.includes(clip), `missing ${clip}`);
    assert.ok(requested.some((p) => p.endsWith('/duo_female.glb')));
    assert.ok(!requested.some((p) => p.endsWith('/duo_female.ktx2.glb')), 'stale mobile variant loaded');
    if (!mobile) assert.equal(failed, 2, 'female asset was not retried');
    assert.deepEqual(errors, []);
    if (!mobile) {
      const maleClips = await page.evaluate(async () => {
        const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
        const T = await import('/node_modules/three/build/three.module.js');
        const glb = await new GLTFLoader().loadAsync('/character-preview/male_villain_working.glb');
        const mixer = new T.AnimationMixer(glb.scene);
        const head = glb.scene.getObjectByName('Head');
        if (!head) throw new Error('Male study is missing its head bone');
        for (const clip of glb.animations) {
          mixer.stopAllAction(); mixer.clipAction(clip).play(); mixer.update(clip.duration * 0.42);
          glb.scene.updateMatrixWorld(true);
          if (!head.matrixWorld.elements.every(Number.isFinite)) throw new Error(`Invalid pose: ${clip.name}`);
        }
        return glb.animations.map((a) => a.name);
      });
      for (const clip of ['idle', 'walk', 'run', 'punch', 'kick', 'jump', 'down', 'getup']) assert.ok(maleClips.includes(clip));
      console.log(`Male prototype: ${maleClips.length} clips loaded and sampled (not a gameplay playtest).`);
    }
    console.log(`${mobile ? 'Touch' : 'Desktop'}: female model and clips loaded; white-clothed male hero routing verified.`);
    await ctx.close();
  }
} finally {
  await browser.close();
}
