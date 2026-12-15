// The splash's city: 7th Avenue at W 41st Street at night, looking north into Times Square. Burning wrecks, a
// blast, Heroes and Destroyers trading fire, the crowd running towards the camera. Real-data Midtown (NYC Open
// Data footprints), the game's own people and cars, rendered by the game itself.
const { chromium } = require('playwright');
(async () => {
  const W = +(process.env.W || 1920), H = +(process.env.H || 1080);
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: W, height: H } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const wait = (ms) => p.waitForTimeout(ms);
  await p.goto('http://localhost:5300/?quality=high');
  await p.waitForFunction(() => document.getElementById('loading')?.hidden === true, null, { timeout: 300000 });
  await wait(1500);
  for (const id of ['#skip', '#joinV', '#cPlay']) { await p.evaluate((s) => { const e = document.querySelector(s); e && e.click(); }, id); await wait(1500); }
  // the home screen's Play goes straight to the street once a look is saved; otherwise through the character page
  for (let i = 0; i < 60; i++) { const m = await p.evaluate(() => window.__fl.S.mode); if (m === 'menu' || m === 'play') break; if (m === 'flyover') await p.mouse.click(W / 2, H / 2); await wait(1000); }
  await p.evaluate(() => { const g = document.getElementById('goBtn'); if (window.__fl.S.mode === 'menu' && g) g.click(); }); await wait(4000);
  for (let i = 0; i < 40; i++) { const m = await p.evaluate(() => window.__fl.S.mode); if (m === 'play') break; await p.mouse.click(W / 2, H - 40); await wait(1000); }
  const C = JSON.parse(process.env.C || '{}');
  // move there and let the district stream in
  await p.evaluate((C) => {
    const F = window.__fl, pl = F.player, L = F.CW.link, A = L.A, P = A.s.players[L.me];
    const x = C.x ?? -881.9, z = C.z ?? 2883.7;
    for (const o of [pl, P]) { o.x = x; o.z = z; }
    P.pt = A.s.now; P.tele = (P.tele || 0) + 1;
    F.ENV.tod = C.tod ?? 21.3; F.ENV.auto = false;
  }, C);
  for (let i = 0; i < 40; i++) { await p.evaluate(() => { for (let k = 0; k < 15; k++) window.__fl.update(1 / 30); }); }
  const info = await p.evaluate((C) => {
    const F = window.__fl, pl = F.player;
    F.CAPTURE.hold = true;
    F.GOV.crowd = 1; F.GOV.setCrowd && F.GOV.setCrowd(1); // the whole crowd, whatever the software renderer's frame rate
    const fx = 0.48607, fz = -0.87392, rx = 0.87392, rz = 0.48607; // north up the avenue; east
    const at = (f, s) => ({ x: pl.x + fx * f + rx * s, z: pl.z + fz * f + rz * s });
    const st = window.__st = { x0: pl.x, z0: pl.z, fx, fz, rx, rz, at, t: 0, fired: 0,
      booms: (C.booms || [[0.2, 70, 2], [1.1, 115, -5]]).map(([t, f, s]) => [t, at(f, s)]) };
    for (const [f, s] of C.burns || [[38, -5.5], [62, 6], [96, -3], [150, 4]]) { const q = at(f, s); F.BURN.startBurn(q.x, q.z, null, 999, undefined, true); }
    const bots = F.FIGHTERS.filter((f) => f !== pl && f.rig && f.cw);
    const hs = bots.filter((f) => f.side === 'h').slice(0, 3), vs = bots.filter((f) => f.side === 'v').slice(0, 3);
    st.duel = [];
    hs.forEach((f, i) => st.duel.push({ f, p: at((C.dh ?? 14) + i * 5, -6.5 - i * 0.8), w: ['rifle', 'smg', 'rifle'][i] }));
    vs.forEach((f, i) => st.duel.push({ f, p: at((C.dv ?? 20) + i * 6, 6 + i * 0.6), w: ['rifle', 'shotgun', 'smg'][i] }));
    for (const d of st.duel) F.GUNFX.holdWeapon(d.f, d.w);
    pl.rig.root.visible = false;
    // nothing over the picture
    const css = document.createElement('style');
    css.textContent = 'body *:not(#view){visibility:hidden!important} #view{visibility:visible!important}';
    document.head.appendChild(css);
    const loc = [...document.querySelectorAll('.hud *')].map((e) => e.children.length === 0 ? e.textContent : '').filter((t) => /St|Ave/.test(t)).slice(0, 3);
    return { bots: bots.length, h: hs.length, v: vs.length, peds: F.PEDS.length, loc, duel: st.duel.map((d) => ({ st: d.f.cw && d.f.cw.st, vis: d.f.rig.root.visible, x: +d.f.x.toFixed(1), z: +d.f.z.toFixed(1) })), near: F.PEDS.filter((q) => Math.hypot(q.x - pl.x, q.z - pl.z) < 60).length };
  }, C);
  console.log(JSON.stringify(info));
  // let the fires take hold before the first frame
  await p.evaluate((C) => { const F = window.__fl; for (let k = 0; k < (C.pre ?? 150); k++) F.update(1 / 24); if (C.fov) { F.camera.fov = C.fov; F.camera.updateProjectionMatrix(); }
    // the crowd: people off their sidewalk paths and running (the game's own flee mode), from the blasts up the
    // avenue towards and past the camera, spread over both sidewalks and the roadway
    const st = window.__st, pl = F.player;
    const crowd = F.PEDS.filter((q) => !(q.deadT > 0)).sort((a, b) => Math.hypot(a.x - pl.x, a.z - pl.z) - Math.hypot(b.x - pl.x, b.z - pl.z)).slice(0, C.crowd ?? 30);
    let sd = 11; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    crowd.forEach((q, k) => {
      const f = (C.c0 ?? 6) + rnd() * (C.cSpan ?? 38), sx = (rnd() - 0.5) * (C.cW ?? 26);
      const o = st.at(f, sx), thr = st.at(f + 40 + rnd() * 30, sx * 0.4 + (rnd() - 0.5) * 10);
      Object.assign(q, { x: o.x, z: o.z, free: true, fight: null, fleeT: 999, fx: thr.x, fz: thr.z, panic: 5, hid: 0 });
    });
    st.crowd = crowd;
  }, C);
  const N = +(process.env.N || 40), FPS = 24, out = process.env.OUT || 'city';
  const keep = (process.env.KEEP || '20,30,39').split(',').map(Number);
  for (let i = 0; i < N; i++) {
    await p.evaluate(({ i, FPS, C }) => {
      const F = window.__fl, st = window.__st, pl = F.player, T = F.T;
      const dt = 1 / FPS; st.t = i / FPS;
      F.GOV.crowd = 1; F.GOV.setCrowd && F.GOV.setCrowd(1);
      F.update(dt);
      pl.rig.root.visible = false;
      for (const d of st.duel) {
        const f = d.f; f.x = d.p.x; f.z = d.p.z; f.vx = f.vz = 0;
        const foe = st.duel.find((e) => e.f.side !== f.side) || d;
        f.yaw = f.tyaw = Math.atan2(foe.p.x - f.x, foe.p.z - f.z);
        f.gunRaise = true; if (f.gs) f.gs.aimDir.set(Math.sin(f.yaw), 0, Math.cos(f.yaw));
        const rate = d.w === 'shotgun' ? 0.7 : d.w === 'smg' ? 0.09 : 0.13;
        if (Math.sin(st.t * 2.3 + f.x) > -0.2 && Math.floor(st.t / rate) !== Math.floor((st.t - dt) / rate)) {
          F.GUNFX.gunFired(f, new T.Vector3(foe.p.x + (Math.random() - 0.5) * 2, 1.3 + Math.random() * 0.6, foe.p.z + (Math.random() - 0.5) * 2), false);
          st.fired++;
        }
      }
      for (const b of st.booms) if (!b.done && st.t >= b[0]) { b.done = true; F.BURN.boomAt(b[1].x, b[1].z); }
      // everyone near runs from the blasts: towards (and past) the camera
      const away = st.at(C.thr ?? 90, 0);
      for (const q of F.PEDS) if (!(st.crowd || []).includes(q) && Math.hypot(q.x - st.x0, q.z - st.z0) < 160) { q.panic = Math.max(q.panic || 0, 3); q.fx = away.x; q.fz = away.z; }
      for (const q of st.crowd || []) { q.fleeT = 999; q.free = true; }
      if (C.empty) for (const q of F.PEDS) if (Math.hypot(q.x - st.x0, q.z - st.z0) < C.empty) { q.x += 900; q.z += 900; } // C.empty: no one within this many metres (the home-screen backdrop)
      if (C.empty) for (const f of F.FIGHTERS) if (f !== pl && f.rig && !st.duel.some((d) => d.f === f) && Math.hypot(f.x - st.x0, f.z - st.z0) < C.empty) f.rig.root.visible = false;
      const c = F.camera, ch = C.camH ?? 2.6, back = C.back ?? 6;
      c.position.set(st.x0 - st.fx * back - st.rx * (C.side ?? 1.5), ch, st.z0 - st.fz * back - st.rz * (C.side ?? 1.5));
      if (C.fov && c.fov !== C.fov) { c.fov = C.fov; c.updateProjectionMatrix(); }
      c.lookAt(st.x0 + st.fx * 80, C.lookH ?? 9, st.z0 + st.fz * 80);
      c.updateMatrixWorld();
      // no traffic car parked in front of the lens
      const cam = c.position, near = F.CARS.filter((k) => Math.hypot(k.x - cam.x, k.z - cam.z) < (C.clear ?? 22));
      if (near.length || C.clearAll) {
        const m4 = new T.Matrix4(), v3 = new T.Vector3(), Z = new T.Matrix4().makeScale(0, 0, 0);
        F.scene.traverse((o) => {
          if (!o.isInstancedMesh) return;
          let ch = false;
          for (let j = 0; j < o.count; j++) { o.getMatrixAt(j, m4); v3.setFromMatrixPosition(m4); if ((C.clearAll && Math.hypot(v3.x - cam.x, v3.z - cam.z) < C.clearAll && v3.y < 3) || near.some((k) => Math.hypot(k.x - v3.x, k.z - v3.z) < 2.6)) { o.setMatrixAt(j, Z); ch = true; } }
          if (ch) o.instanceMatrix.needsUpdate = true;
        });
      }
      F.render();
    }, { i, FPS, C });
    if (keep.includes(i)) await p.screenshot({ path: `${out}-${String(i).padStart(3, '0')}.png` });
  }
  console.log(JSON.stringify({ errs: errs.slice(0, 5), fired: await p.evaluate(() => window.__st.fired) }));
  await b.close();
})();
