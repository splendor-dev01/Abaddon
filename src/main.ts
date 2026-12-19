// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
// Module evaluation order mirrors the order of sections in the original single-file prototype.
import { cwBanner } from './conflict/cwui';
import { LOBBY, SOLO_MISSION } from './core/hooks';
import { initReports } from './net/report';
initReports();
import { updPulse } from './conflict/pulse-ui';
import { updActivities } from './ui/activities';
import { updLifeFx } from './ui/lifeline';
import { SHIELD_STAT, ricochetAt, updShieldFx } from './combat/shields-fx';
import { startAttack } from './combat/attacks';
import { postCount, postsNear } from './world/posts';
import { FOOD } from './conflict/rules';
import { CLIPS, clipFrame, clipNow, updClips } from './share/clips';
import { sessionFrame, updSessionRecorder } from './share/session-ui';
import './styles.css';
import './city/living-world.css';
import './ui/hud2.css';
import './ui/cine.css';
import './core/util';
import './core/renderer';
import './core/geom';
import './environment/env';
import './characters/skins';
import './characters/rig';
import './data/load';
import './data/nyc';
import './world/collision';
import './world/land';
import './world/streets';
import './world/roadMesh';
import './world/buildings';
import './world/streaming';
import './world/furniture';
import './world/billboards';
import './world/filler';
import './traffic/traffic';
import { WARM_RT, warmShaders } from './core/warmup';
import { GUARD, guardCompiles } from './core/compileguard';
import { MergedBlocks } from './world/loTiles';
import { setPrisonLighting } from './conflict/prison';
import { updateCull } from './core/cull';
import { KEY, SH, setShadowProfile, shadowStats, updKeyLights } from './environment/shadows';
import { PARKED, drawParked, initParked, planParking, updParked } from './world/parked';
import './crowds/peds';
import './navigation/nav';
import './world/coreMarker';
import './combat/fighters';
import './combat/attacks';
import './combat/effects';
import './characters/pose';
import './core/state';
import './combat/ai';
import './combat/player';
import './combat/simulate';
import './ui/hud';
import './ui/input';
import './ui/menu';
import './net/multiplayer';
import './globe/globe';
import './ui/command';
import './camera/flyover';
import './ui/settings';
import './ui/minimap';
import './camera/camera';
import './core/viewport';
import './net/recruit';
import * as T from 'three';
import { updCamera } from './camera/camera';
import { AIM_VIEW } from './camera/aim-view';
import { fly, startFlyover } from './camera/flyover';
import { pose } from './characters/pose';
import { CORE_BASES, cullHumans, loadHumans, loadLaterBases, startCharacterDownloads } from './characters/humans';
import { cleanSkin } from './characters/skins';
import { resetBots } from './combat/ai';
import { FAULT_C, updBlood, updFlash, updParticles, updRings } from './combat/effects';
import { updImpacts, IMPACT_STAT, bulletImpact } from './combat/impacts';
import { updLock, updPain } from './combat/meleefx';
import { KC, updKillCam, killCam, cancelKillCam } from './combat/killcam';
import { buildingAt } from './world/collision';
import { FIGHTERS, attachRig, mkFighter } from './combat/fighters';
import { FITS } from './characters/gear';
import { keys } from './combat/player';
import { separate, updFighter } from './combat/simulate';
import { LEGACY_LIGHT, camera, renderer, scene } from './core/renderer';
import { S, cam, input, player, setPlayer } from './core/state';
import { $, HERO, VILL, clamp, fail, isTouch, lerp, nextFrame } from './core/util';
import { resize } from './core/viewport';
import { gunFired, holdWeapon } from './combat/guns';
import { PEDS, PED_SHOT, crowdInfo, growCrowd, initPeds, updPeds } from './crowds/peds';
import { FANS_DEBUG, updFans } from './crowds/fans';
import { CW, initCityWar, updCityWar } from './conflict/citywar';
import { BW, TS } from './data/nyc';
import { ENV, QUAL, sky, stars, updEnv, updRain } from './environment/env';
import { LOOK, initLook, renderCity } from './environment/look';
import { DIST, buildDistrict, claimBuildings, inDistrict, loadDistrict, updDistrict } from './world/district';
import { buildGlobe, gCam, gScene, setGlobeClock, updGlobe } from './globe/globe';
import { indexNodes, initStaging } from './navigation/nav';
import { netTick } from './net/multiplayer';
import { initAccount } from './net/account';
import { CARS, drawTraffic, initTraffic, updTraffic } from './traffic/traffic';
import { openCommand, pickFaction } from './ui/command';
import { newRound, updHud } from './ui/hud';
import { buildHud2, updHud2 } from './ui/hud2';
import { BURN_DEBUG, updBurns } from './vehicles/burn';
import { enterCity, loadProfile, refreshMenu } from './ui/menu';
import { drawMini } from './ui/minimap';
import { capTextures } from './core/texcap';
import { geoFreeInfo, sweepGeometry } from './core/geofree';
import { applyQuality, updLocation, updStats } from './ui/settings';
import { DRIVE, DRIVE_DEBUG, driving, updDriving } from './vehicles/drive';
import { VFX_DEBUG } from './vehicles/fx';
import { PUPPET_DEBUG, updPuppets } from './vehicles/puppets';
import { EMERG_DEBUG, updEmergency } from './vehicles/emergency';
import { TRADE, updTrade } from './vehicles/trade';
import { updStrip } from './vehicles/strip-ui';
import { SOLO_DEBUG, updSolo } from './ui/solo-ui';
import { STORES_DEBUG, updStores } from './ui/stores-ui';
import { HAVOC_DEBUG, updHavoc } from './ui/havoc-ui';
import { RUIN_DEBUG, updRuin } from './ui/ruin-ui';
import { RELIC_DEBUG, updRelic } from './ui/relic-ui';
import { PERF, perfFrame } from './core/perfmon';
import { DONATE_DEBUG, updDonate } from './ui/donate-ui';
import { PLAY_DEBUG, updPlay } from './ui/play-ui';
import { PHONE_DEBUG, updPhone } from './ui/phone-ui';
import { DANCE_DEBUG, updDanceUI } from './ui/dance-ui';
import { renderShowroom, updShowroom } from './showroom/showroom';
import { updControls } from './ui/controls';
import { initLivingWorld, livingInfo, LIVING, preLivingUpdate, updLivingWorld } from './city/living-world';
import { updVehHud } from './vehicles/hud';
import { GOV, SHADOW, govern, shadowFrame } from './core/governor';
import { buildBillboards, updBillboards } from './world/billboards';
import { buildReferenceVisuals, referenceVisualInfo } from './city/reference-visuals';
import { buildBuildings, initFacades } from './world/buildings';
import { BLD, LODB, pushOut } from './world/collision';
import { core, coreMat, ringMat } from './world/coreMarker';
import { buildFiller } from './world/filler';
import { buildFurniture, cullTrees } from './world/furniture';
import { buildLand } from './world/land';
import { buildRoads } from './world/roadMesh';
import { TILE_ARR, streamTiles } from './world/streaming';
import { EDGES, NODES, ROADS, buildGraph } from './world/streets';
/* ================= boot ================= */
function setProg(p, txt) {
  $('lprog').style.width = (p * 100).toFixed(0) + '%';
  // the splash's loading ring
  const ld = document.getElementById('loading'),
    pc = document.getElementById('lpct');
  if (ld) ld.style.setProperty('--p', String(Math.max(0, Math.min(1, p))));
  if (pc) pc.textContent = String(Math.round(p * 100));
  const rp = ld && (ld.querySelector('.sp-rp') as SVGElement | null);
  if (rp) rp.style.strokeDasharray = `${(Math.max(0, Math.min(1, p)) * 100).toFixed(1)} 100`;
  if (txt) $('lstep').textContent = txt;
}
async function chunked(list, fn, p0, p1, txt) {
  let t0 = performance.now();
  for (let i = 0; i < list.length; i++) {
    fn(list[i], i);
    if (performance.now() - t0 > 30) {
      setProg(lerp(p0, p1, i / list.length), txt);
      await nextFrame();
      t0 = performance.now();
    }
  }
}
async function boot() {
  buildHud2();
  resize();
  applyQuality();
  loadProfile();
  // online sign-in panel in the menu (only when this page plays on a server that offers it)
  initAccount();
  setProg(0.02, 'Lighting: dusk HDRI from Poly Haven');
  await initLook();
  setProg(0.025, 'Midtown at street level: NYC Open Data footprints, sidewalks, curbs, trees, hydrants');
  await loadDistrict();
  // character downloads run in the background while the city is built below
  startCharacterDownloads();
  // the street-level district replaces the simplified buildings it covers, block by block
  claimBuildings(TILE_ARR);
  setProg(0.03, 'Reading NYC Open Data footprints for ' + BLD.length.toLocaleString() + ' Midtown buildings');
  await nextFrame();
  initFacades();
  setProg(0.08, 'Building Manhattan, the rivers and the far shores');
  await nextFrame();
  buildLand();
  buildGraph();
  indexNodes();
  initStaging();
  setProg(0.14, 'Laying ' + ROADS.length.toLocaleString() + ' street segments from US Census TIGER/Line');
  await nextFrame();
  buildRoads();
  setProg(0.2, 'Street trees, lamps, hydrants and signals');
  await nextFrame();
  buildFurniture();
  buildBillboards();
  buildFiller();
  // Art-direct the existing data-driven city toward the approved wet blue-hour reference: a real procedural
  // waterfront axis and bridge landmark, not a PNG overlay or replacement environment.
  buildReferenceVisuals();
  // __fl is created before boot starts so diagnostics are available to the loader; refresh the snapshot once the
  // landmark group has actually been attached.
  if (window.__fl) window.__fl.REFERENCE_LOOK = referenceVisualInfo();
  setProg(0.26, 'Raising the skyline beyond Midtown');
  await nextFrame();
  // The street district replaces the same footprints with its authored sidewalks/facades. The global skyline LOD is
  // otherwise still drawn over those walls, causing depth-buffer stipple where two building shells occupy one facade.
  // Keep the tallest skyline outside the authoritative district and let district hi/lo/detail versions own the inside.
  const farSource = DIST.on ? LODB.filter((b) => !inDistrict(b.cx, b.cz)) : LODB;
  const farChunks = [];
  for (let i = 0; i < farSource.length; i += 600) farChunks.push(farSource.slice(i, i + 600));
  await chunked(
    farChunks,
    (ch) => {
      scene.add(buildBuildings(ch, 'far'));
    },
    0.26,
    0.42,
    'Raising the skyline beyond Midtown',
  );
  // far versions of the game's own tiles, merged into large chunks (world/loTiles.ts)
  const loTiles = new MergedBlocks('city:lo', TILE_ARR.length, 900);
  await chunked(
    TILE_ARR,
    (t) => (t.lo = loTiles.add(buildBuildings(t.list, 'lo'), t.cx, t.cz)),
    0.42,
    0.62,
    'Midtown at a distance',
  );
  loTiles.finish(scene);
  const near = TILE_ARR.filter((t) => Math.hypot(t.cx - TS.x, t.cz - TS.z) < Math.min(700, QUAL[ENV.quality].R)).sort(
    (a, b) => Math.hypot(a.cx - TS.x, a.cz - TS.z) - Math.hypot(b.cx - TS.x, b.cz - TS.z),
  );
  await chunked(
    near,
    (t) => {
      t.hi = buildBuildings(t.list, 'hi');
      scene.add(t.hi);
      t.lo.visible = false;
    },
    0.62,
    0.86,
    'Detailing Times Square and Midtown streets',
  );
  if (DIST.on) {
    setProg(0.865, 'Midtown at street level: facades, storefronts, sidewalks and street furniture');
    await nextFrame();
    try {
      await buildDistrict(scene, TS.x, TS.z, nextFrame);
    } catch (e) {
      console.error('Street-level district failed to build', e);
    }
    try {
      planParking();
      initParked(scene);
    } catch (e) {
      console.error('Parked cars failed to build', e);
    }
  }
  setProg(0.87, 'Loading people: MakeHuman bodies with motion-captured movement');
  await loadHumans((k) => setProg(0.87 + 0.01 * k, 'Loading people: MakeHuman bodies with motion-captured movement'), CORE_BASES);
  setProg(0.88, 'Traffic, crowds and both teams');
  await nextFrame();
  initTraffic();
  initPeds();
  // The living-world layer attaches schedules, businesses and contextual activity to the existing city.
  // It is initialized after the shared crowd pool so every nearby civilian can receive a stable identity.
  initLivingWorld();
  setPlayer(
    mkFighter({
      type: 'player',
      side: S.side,
      name: S.name || 'You',
      skin: cleanSkin(S.skin, S.side),
      x: TS.x,
      z: TS.z + 8,
      hp: 140,
    }),
  );
  player.active = false;
  player.max = 140;
  resetBots('h', 8, 8);
  initCityWar();
  buildGlobe();
  // compile every shader now, behind the loading screen, instead of mid-game (see core/warmup.ts)
  setProg(0.99, 'Preparing the graphics');
  await nextFrame();
  setPrisonLighting(false, DIST.rig ? DIST.rig.lights : []);
  {
    camera.position.set(TS.x, 30, TS.z - 60);
    camera.lookAt(TS.x, 0, TS.z);
    capTextures(scene, 1e12); // phones: shrink what has loaded before the first upload (core/texcap.ts)
    sweepGeometry(scene); // what the warm-up draws gives up its page-memory copy (core/geofree.ts)
    WARM_RT.get = () => (LOOK.post && ENV.quality !== 'low' ? (LOOK.post as any).renderTarget1 : null);
    const ms = await warmShaders(scene, camera, () => renderCity(S.time), [[gScene, gCam]]);
    console.info('Shaders compiled in ' + Math.round(ms) + ' ms (' + renderer.info.programs!.length + ' programs)');
    guardCompiles(scene, camera); // from now on, new effects never make a frame wait for a shader (core/compileguard.ts)
  }
  setProg(1, 'Ready');
  camera.position.set(TS.x - BW.x * 200, 140, TS.z - BW.z * 200);
  camera.lookAt(TS.x, 20, TS.z);
  $('loading').hidden = true;
  // the other bodies (streetwear, the older sets, more passers-by) arrive after the loading screen
  loadLaterBases(growCrowd);
  let seen = false;
  try {
    seen = localStorage.getItem('faultline.nyc.seen') === '1';
  } catch (e) {}
  if (seen && S.skinSet) {
    openCommand();
  } else {
    S.mode = 'intro';
    S.view = 'globe';
    $('intro').hidden = false;
    setGlobeClock(0);
  }
  requestAnimationFrame(frame);
}

let last = performance.now(),
  treeT = 0,
  hudT = 0,
  miniT = 0;
// Phones: at most 60 frames a second. Many phones refresh at 90 or 120 Hz; drawing every refresh doubles the GPU work,
// the phone heats up, and the system then slows the GPU down: smooth for a few minutes, then lag. Frames are skipped
// on a 60 Hz schedule (two of every three at 90 Hz, every other one at 120 Hz).
const FRAME_MS = 1000 / 60;
let nextFrame60 = 0,
  geoT = 0;
/** Offline capture (the splash video, scripts/): holds the loop so a script can step, place the camera and draw. */
const CAPTURE = { hold: false };
function frame(now) {
  requestAnimationFrame(frame);
  if (CAPTURE.hold) {
    last = now;
    return;
  }
  if (isTouch) {
    if (now < nextFrame60 - 3) return;
    // the next slot; after a stall, start the schedule again from now
    nextFrame60 = now - nextFrame60 > FRAME_MS ? now + FRAME_MS : nextFrame60 + FRAME_MS;
  }
  if (!SOLO_MISSION.current) govern(now - last);
  perfFrame(now - last, S.mode === 'play');
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const prof = ENV.stats;
  const updateStart = prof ? performance.now() : 0;
  update(dt);
  if (prof) PERF.cpu.updateMs = performance.now() - updateStart;
  if (!SOLO_MISSION.current) capTextures(scene, now);
  // City resources are unchanged during the mission; do not traverse them while it owns the frame.
  if (!SOLO_MISSION.current && now - geoT > 3000) {
    geoT = now;
    sweepGeometry(scene);
  }
  const renderStart = prof ? performance.now() : 0;
  render();
  if (prof) PERF.cpu.renderSubmitMs = performance.now() - renderStart;
}
function render() {
  if (SOLO_MISSION.current) { renderer.info.reset(); SOLO_MISSION.current.render(); return; }
  renderer.info.reset(); // one aggregate for every pass of this frame, including shadows/post
  if (S.view === 'globe') {
    if (!LOBBY.cover) renderer.render(gScene, gCam);
  }
  else if (S.showroom) renderShowroom();
  else {
    // draw only what somebody can see (core/cull.ts): after the camera has moved, right before rendering
    if (isTouch) {
      const now = performance.now();
      if (now > treeT) {
        treeT = now + 400;
        cullTrees(camera.position.x, camera.position.z, 240);
      }
    }
    updateCull(shadowFrame());
    cullHumans();
    drawTraffic();
    drawParked();
    renderCity(S.time);
    // the clip recorder copies the frame just drawn (share/clips.ts)
    clipFrame();
    sessionFrame();
  }
}
function update(dt) {
  if (SOLO_MISSION.current) { SOLO_MISSION.current.update(dt); return; }
  updStats(dt);
  if (S.view === 'globe') {
    if (!LOBBY.cover) updGlobe(dt);
    return;
  }
  let sdt = dt;
  if (S.hitstop > 0) {
    S.hitstop -= dt;
    sdt *= 0.12;
  }
  // W1: the bullet camera slows the player's own world while it plays
  if (KC.on) sdt *= KC.scale;
  S.time += sdt;
  if (S.mode === 'menu' || S.mode === 'wardrobe' || S.mode === 'flyover') {
    for (const f of FIGHTERS) if (f.type === 'bot') f.active = true;
    if (player) player.active = false;
  }
  updFlash(dt);
  if (S.roundEnd > 0) {
    S.roundEnd -= sdt;
    if (S.roundEnd <= 0) newRound();
  }
  const frozen = S.mode === 'wardrobe';
  for (const f of FIGHTERS.slice()) {
    if (f === player && S.mode !== 'play') {
      f.dead = 0;
      continue;
    }
    updFighter(f, frozen && f === player ? 0 : sdt);
  }
  separate();
  updDriving(sdt);
  updBurns(sdt);
  updPuppets(sdt);
  updTrade(sdt);
  updStrip(sdt);
  updSolo(sdt);
  updStores(sdt);
  updHavoc(sdt);
  updRuin(sdt);
  updRelic(sdt);
  updDonate(sdt);
  updPlay(sdt);
  updPhone(sdt);
  updDanceUI(sdt);
  updPulse(sdt);
  updActivities(sdt);
  updLifeFx(sdt);
  updSessionRecorder();
  updClips(dt, keys);
  updShowroom(dt);
  // Gunplay renews its camera request every frame; stale/disconnected sessions cannot hold ADS.
  AIM_VIEW.requested = false;
  updCityWar(sdt);
  updEmergency(sdt);
  let cpuStart = ENV.stats ? performance.now() : 0;
  updTraffic(sdt);
  if (ENV.stats) PERF.cpu.trafficMs = performance.now() - cpuStart;
  cpuStart = ENV.stats ? performance.now() : 0;
  preLivingUpdate(sdt);
  updPeds(sdt, S.time);
  if (ENV.stats) PERF.cpu.pedsMs = performance.now() - cpuStart;
  updLivingWorld(sdt);
  updFans(sdt);
  updParticles(sdt);
  updBlood(sdt);
  updImpacts(sdt);
  updShieldFx(sdt);
  if (player) {
    updPain(player.hp / (player.max || 100), S.mode === 'play' && player.dead <= 0 && !player.inPrison, dt);
    if (player.lockT > 0) player.lockT -= dt;
    updLock(player.lockT > 0 && S.mode === 'play' && !GUN_IN.firearm ? player.lock : null, (player.lock && player.lock.gy) || 0, dt);
  }
  updRings(sdt);
  updRain(dt);
  updBillboards(dt, ENV.night);
  for (const f of FIGHTERS) {
    pose(f, f.type === 'player' && S.mode !== 'play' ? dt * 0.2 : sdt);
    f.rig.root.visible =
      !(f.dead > 0 && f.deadT > 3.2) &&
      !(f === player && S.mode === 'flyover' && fly && fly.t < fly.dur * 0.8) &&
      !(f === player && driving() && DRIVE.phase !== 'enter');
  }
  for (const f of FIGHTERS) {
    // fighters far from the camera use the reduced meshes and skip the shadow pass, like the crowd
    const h = f.rig && f.rig.human;
    if (h && f !== player) {
      const d = Math.hypot(f.x - camera.position.x, f.z - camera.position.z);
      // phones: reduced meshes from closer in, shadows only near the camera
      h.setLod(d > (isTouch ? 15 : 28));
      h.setShadow(d < (isTouch ? 24 : 45));
    }
    const show =
      f.active &&
      f.dead <= 0 &&
      f.type !== 'player' &&
      Math.hypot(f.x - camera.position.x, f.z - camera.position.z) < 32;
    f.bar.visible = show;
    if (show) {
      f.bar.position.set(f.x, f.y + 2.15, f.z);
      f.bar.quaternion.copy(camera.quaternion);
      const w = clamp(f.hp / f.max, 0, 1);
      f.bar.userData.fill.scale.x = Math.max(0.001, w);
      f.bar.userData.fill.position.x = -(1 - w) * 0.5;
      f.bar.userData.fill.material.color.set(f.side === 'h' ? HERO : f.side === 'v' ? VILL : f.side === 'p' ? '#cfe0ff' : '#9aa3ad');
    }
    if (f.tag) {
      // a fixed size on screen (a little larger up close), so a name reads the same across the street or down the
      // block; hidden past 300 m so a full city does not bury the view in names
      f.tag.position.set(f.x, f.y + 2.5, f.z);
      const d = camera.position.distanceTo(f.tag.position);
      f.tag.visible = f.active && f.dead <= 0 && f.type === 'remote' && d < 300;
      const k = clamp(14 / Math.max(d, 1), 1, 1.3);
      f.tag.scale.set(0.5 * k, 0.156 * k, 1);
    }
  }
  if (S.mode === 'play') netTick(dt);
  updCamera(dt, KC.on);
  if (KC.on && (!player || player.dead > 0 || driving() || S.mode !== 'play')) cancelKillCam();
  updKillCam(dt);
  // In tight cover the boom can put the lens inside the player's head. Keep other fighters
  // visible, but hide the local body until the lens has room again (never during killcam).
  if (S.mode === 'play' && !KC.on && !driving() && player && player.rig && player.rig.root.visible) {
    const dx = camera.position.x - player.x, dy = camera.position.y - (player.y + 1.55), dz = camera.position.z - player.z;
    if (dx * dx + dy * dy + dz * dz < 0.64) player.rig.root.visible = false;
  }
  // in prison the city keeps streaming around the spot where the player was taken
  const fx = S.mode === 'flyover' ? { x: camera.position.x, z: camera.position.z } : player.inPrison ? CW.cityPos : player;
  updEnv(dt, player);
  updKeyLights(dt, ENV.night, player);
  {
    const dc = DRIVE.phase === 'drive' && DRIVE.car && S.mode === 'play' && !player.inPrison ? DRIVE.car.st : null;
    DIST.vx = dc ? dc.vx : 0;
    DIST.vz = dc ? dc.vz : 0;
  }
  updDistrict(fx.x, fx.z, S.time, ENV.rain, (scene.fog as T.Fog).color);
  updParked(fx.x, fx.z);
  const inPr = player && player.inPrison && S.mode !== 'flyover';
  setPrisonLighting(!!inPr, DIST.rig ? DIST.rig.lights : []);
  streamTiles(dt, inPr ? fx.x : (fx.x + camera.position.x) / 2, inPr ? fx.z : (fx.z + camera.position.z) / 2, S.mode === 'flyover' ? 14 : 7);
  sky.position.copy(camera.position);
  stars.position.copy(camera.position);
  {
    const t = S.time,
      k = clamp(S.ctl / 100, -1, 1);
    const c = new T.Color(),
      a = new T.Color(HERO),
      b = new T.Color(VILL),
      w = new T.Color(FAULT_C);
    if (k >= 0) c.copy(w).lerp(a, k);
    else c.copy(w).lerp(b, -k);
    coreMat.color.copy(c);
    ringMat.color.copy(c);
    core.userData.light.color.copy(c);
    core.userData.light.intensity = (1 + 1.6 * ENV.night) * LEGACY_LIGHT;
    core.userData.pyl.rotation.y = t * 0.8;
    core.userData.ring.rotation.z = t * 0.6;
    core.userData.ring2.rotation.z = -t * 0.9;
    core.userData.pyl.position.y = 4.4 + Math.sin(t * 1.5) * 0.2;
  }
  updControls(dt);
  updVehHud();
  updHud2(dt);
  hudT += dt;
  if (hudT > 0.05) {
    updHud(hudT);
    hudT = 0;
  }
  miniT += dt;
  if (miniT > 0.1 && S.mode === 'play') {
    drawMini();
    miniT = 0;
  }
  updLocation(dt);
}
import { FSTAT } from './street/facades';
import { GUN_IN } from './combat/gunInput';
import { TSTAT } from './world/streaming';
window.__fl = {
  get W4() {
    return { SHIELD_STAT, startAttack, ricochetAt };
  },
  get INPUT() {
    return input;
  },
  KC,
  IMPACT_STAT,
  get W1() {
    return { bulletImpact, killCam, buildingAt };
  },
  CLIPS,
  cwBanner,
  clipNow,
  SHADOW,
  LOOK,
  LIVING,
  livingInfo,
  T,
  renderCity,
  PARKED,
  TSTAT,
  FSTAT,
  GOV,
  DIST,
  update,
  S,
  FIGHTERS,
  get player() {
    return player;
  },
  enterCity,
  refreshMenu,
  CW,
  POSTS: { postsNear, postCount, pushOut },
  FOOD,
  camera,
  scene,
  renderer,
  keys,
  ENV,
  TS,
  TILE_ARR,
  CARS,
  PEDS,
  PED_SHOT,
  CAPTURE,
  render,
  GUNFX: { gunFired, holdWeapon },
  EDGES,
  NODES,
  pickFaction,
  startFlyover,
  openCommand,
  applyQuality,
  gScene,
  gCam,
  cam,
  GUN_IN,
  crowdInfo,
  geoFreeInfo,
  DRIVE,
  DRIVE_DEBUG,
  SOLO: SOLO_DEBUG,
  STORES: STORES_DEBUG,
  HAVOC: HAVOC_DEBUG,
  RUIN: RUIN_DEBUG,
  RELIC: RELIC_DEBUG,
  DONATE: DONATE_DEBUG,
  PERF,
  GUARD,
  FANS: FANS_DEBUG,
  PLAY: PLAY_DEBUG,
  PHONE: PHONE_DEBUG,
  DANCE: DANCE_DEBUG,
  RIGS: { mkFighter, attachRig, FITS },
  EMERG: EMERG_DEBUG,
  VFX: VFX_DEBUG,
  BURN: BURN_DEBUG,
  PUP: PUPPET_DEBUG,
  REFERENCE_LOOK: referenceVisualInfo(),
  TRADE,
  SH,
  KEY,
  setShadowProfile,
  shadowStats,
};
boot().catch((e) => {
  console.error(e);
  fail('Something went wrong while building the city: ' + ((e && e.message) || e));
});
