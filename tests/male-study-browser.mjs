// Test the production male selection and compressed asset in the character viewer.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = process.env.ABADDON_BASE_URL || 'http://127.0.0.1:5180';
const browser = await chromium.launch({ ...(process.env.ABADDON_CHROMIUM ? { executablePath: process.env.ABADDON_CHROMIUM } : {}), args: ['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
try {
  for (const touch of [false, true]) {
    const context = await browser.newContext({ viewport: {width: 700, height: 1000}, hasTouch: touch, isMobile: touch });
    const page = await context.newPage();
    const errors = [], requested = [];
    page.on('request', request => { if (request.url().includes('/assets/characters/')) requested.push(request.url()); });
    page.on('pageerror', e => errors.push(e.message));
    let served = 0;
    page.on('response', response => { if (response.url().includes('/assets/characters/male_villain.glb') && response.ok()) served++; });
    await page.goto(`${base}/tools/characters/faction.html?maleStudy=1&c=v&clip=idle`);
    await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
    const results = await page.evaluate(async () => {
      const {makeMaleStudyGrounder} = await import('/src/characters/male-grounding.ts');
      const h = window.__rigs[0].human;
      const shoes = h.model.getObjectByName('duo_shoes');
      if (!shoes?.isSkinnedMesh) throw Error('Study shoes missing or not skinned');
      const V = shoes.position.constructor, pt = new V();
      const bottom = () => {
        h.root.updateMatrixWorld(true);
        shoes.skeleton.update();
        let min = Infinity;
        for (let i = 0; i < shoes.geometry.attributes.position.count; i++) {
          shoes.getVertexPosition(i, pt); shoes.localToWorld(pt); min = Math.min(min, pt.y);
        }
        if (!Number.isFinite(min)) throw Error('Invalid shoe position');
        return min;
      };
      const stop = () => { h.mixer.stopAllAction(); h.oneShot = null; };
      const samples = {};
      const grounder = makeMaleStudyGrounder(h);
      const corrected = {};
      // The game's Human.blend helper drives the same looping mix as the gameplay pose system.
      for (const [name, weights] of Object.entries({idle: {idle:1}, walk: {walk:1}, blend: {idle:.5,walk:.5}, guard: {guard:1}})) {
        stop(); h.blend(weights); const heights = [];
        for (let i=0;i<30;i++) { h.mixer.update(1/30); heights.push(bottom()); }
        samples[name] = [Math.min(...heights), Math.max(...heights)];
        stop(); grounder.reset(); h.blend(weights); const adjusted = [];
        for (let i=0;i<30;i++) { h.mixer.update(1/30); grounder.update(0); adjusted.push(bottom()); }
        corrected[name] = [Math.min(...adjusted), Math.max(...adjusted)]; grounder.reset();
      }
      stop(); h.blend({guard:1}); h.mixer.update(.1); h.playOnce('punch', .65); const heights=[];
      for (let i=0;i<20;i++) { h.mixer.update(.65/20); heights.push(bottom()); }
      samples.punchOverGuard=[Math.min(...heights), Math.max(...heights)];
      stop(); h.blend({guard:1}); h.mixer.update(.1); h.playOnce('punch', .65); const adjusted=[];
      for (let i=0;i<20;i++) { h.mixer.update(.65/20); grounder.update(0); adjusted.push(bottom()); }
      corrected.punchOverGuard=[Math.min(...adjusted), Math.max(...adjusted)]; grounder.reset();
      h.root.position.y = 0; grounder.update(0); grounder.update(0, false);
      const resetY = h.root.position.y;
      return {base:h.base, standIn:h.standIn, clips:Object.keys(h.actions), samples, corrected, resetY, sampleCount:grounder.sampleCount};
    });
    assert.ok(!requested.some(url => url.includes('/male_villain.ktx2.glb')), 'must not load nonexistent/stale KTX2');
    assert.equal(served, 1); assert.equal(results.base, 'male_villain'); assert.equal(results.standIn, false);
    for (const clip of ['idle','walk','run','guard','punch','punch_l','kick','jump']) assert.ok(results.clips.includes(clip));
    for (const [name, [min,max]] of Object.entries(results.samples)) {
      console.log(`${touch?'touch':'desktop'} ${name} floor range ${min.toFixed(3)}..${max.toFixed(3)}m`);
      assert.ok(min > -0.10 && max < 0.10, `${name} has excessive foot penetration or floating`);
    }
    for (const [name, [min,max]] of Object.entries(results.corrected)) {
      console.log(`${touch?'touch':'desktop'} corrected ${name} floor ${min.toFixed(3)}..${max.toFixed(3)}m`);
      assert.ok(min > -0.025 && max < 0.025, `${name} preview correction outside tolerance`);
    }
    assert.ok(Math.abs(results.resetY) < 1e-7, 'disabling correction must restore root position');
    console.log(`Study correction samples: ${results.sampleCount}`);
    assert.deepEqual(errors, []);
    if (!touch) {
      await page.evaluate(() => { let h=window.__rigs[0].human; h.mixer.stopAllAction(); h.blend({idle:1}); h.mixer.update(.2); document.querySelector('#info').style.display='none'; });
      await page.screenshot({path: 'character-preview/male_villain_game_view.png'});
    }
    await context.close();
  }
} finally { await browser.close(); }
