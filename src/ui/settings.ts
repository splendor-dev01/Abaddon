import { HX, setHudClassic } from './hud2';
import { CAMERA_PREF, saveCameraPreferences } from '../camera/preferences';
// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { CLIPS, setClipsOn } from '../share/clips';
import { renderer, scene, sun } from '../core/renderer';
import { GOV, SHADOW, pixelRatio } from '../core/governor';
import { PERF } from '../core/perfmon';
import { PROFILES, SH, applyShadows, setShadowProfile } from '../environment/shadows';
import { player } from '../core/state';
import { $, LITE } from '../core/util';
import { resize } from '../core/viewport';
import { PEDS, pedHead, pedLegL, pedLegR, pedTorso } from '../crowds/peds';
import { zoneAt } from '../data/nyc';
import { ENV, QUAL } from '../environment/env';
import { TILE_ARR } from '../world/streaming';
import { nearestRoad } from '../world/streets';
/* ================= settings, stats, location ================= */
export function applyQuality() {
  const q = QUAL[ENV.quality];
  renderer.setPixelRatio(pixelRatio());
  // shadows have their own profile (environment/shadows.ts); an automatic one follows the graphics preset down
  if (SH.auto && !q.shadow && SH.profile !== 'off' && SH.profile !== 'low') SH.profile = 'low';
  applyShadows();
  SHADOW.base = SHADOW.every = SH.p ? SH.p.every : 1;
  if (pedTorso) {
    const n = Math.min(PEDS.length, q.peds);
    pedTorso.count = pedHead.count = pedLegL.count = pedLegR.count = n;
  }
  resize();
}
$('sLite').hidden = !LITE;
$('sLiteOff').addEventListener('click', () => {
  try {
    localStorage.removeItem('abaddon-lite');
  } catch (e) {}
  location.reload();
});
export function syncSettings() {
  $('sTod').value = ENV.tod;
  $('sTodL').textContent = fmtTime(ENV.tod);
  $('sAuto').checked = ENV.auto;
  $('sStats').checked = ENV.stats;
  $('sLeftShoulder').checked = CAMERA_PREF.leftShoulder;
  $('sReduceShake').checked = CAMERA_PREF.reduceShake;
  $('sClips').checked = CLIPS.on;
  ($('sHudClassic') as HTMLInputElement).checked = !HX.on;
  ($('sClips') as HTMLInputElement).disabled = !CLIPS.ok;
  $('sAdapt').checked = GOV.on;
  const w = ENV.rain ? 'rain' : ENV.cloudy ? 'cloudy' : 'clear';
  for (const b of $('sWeather').children) b.setAttribute('aria-pressed', b.dataset.v === w ? 'true' : 'false');
  for (const b of $('sShadow').children) b.setAttribute('aria-pressed', b.dataset.v === SH.profile ? 'true' : 'false');
  $('sShadowL').textContent = SH.auto ? '(automatic)' : '';
  for (const b of $('sShadow').children)
  b.addEventListener('click', () => {
    setShadowProfile(b.dataset.v);
    SHADOW.base = SHADOW.every = SH.p ? SH.p.every : 1;
    syncSettings();
  });
void PROFILES;
for (const b of $('sQual').children) b.setAttribute('aria-pressed', b.dataset.v === ENV.quality ? 'true' : 'false');
}
export function fmtTime(t) {
  const h = Math.floor(t),
    m = Math.floor((t - h) * 60);
  return (h % 12 || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' am' : ' pm');
}
$('sTod').addEventListener('input', (e) => {
  ENV.tod = +e.target.value;
  $('sTodL').textContent = fmtTime(ENV.tod);
});
$('sAuto').addEventListener('change', (e) => {
  ENV.auto = e.target.checked;
});
$('sAdapt').addEventListener('change', (e) => {
  GOV.on = e.target.checked;
  if (!GOV.on) {
    GOV.scale = 1;
    applyQuality();
  }
});
GOV.onQuality = () => {
  applyQuality();
  syncSettings();
};
$('sLeftShoulder').addEventListener('change', (e) => { CAMERA_PREF.leftShoulder = (e.target as HTMLInputElement).checked; saveCameraPreferences(); });
$('sReduceShake').addEventListener('change', (e) => { CAMERA_PREF.reduceShake = (e.target as HTMLInputElement).checked; saveCameraPreferences(); });
$('sHudClassic').addEventListener('change', (e) => setHudClassic((e.target as HTMLInputElement).checked));
$('sClips').addEventListener('change', (e) => setClipsOn((e.target as HTMLInputElement).checked));
$('sStats').addEventListener('change', (e) => {
  ENV.stats = e.target.checked;
  $('stats').hidden = !ENV.stats;
});
for (const b of $('sWeather').children)
  b.addEventListener('click', () => {
    ENV.rain = b.dataset.v === 'rain';
    ENV.cloudy = b.dataset.v === 'cloudy';
    syncSettings();
  });
for (const b of $('sQual').children)
  b.addEventListener('click', () => {
    ENV.quality = b.dataset.v;
    // a preset picked by hand is kept: the governor stops changing it
    GOV.on = false;
    GOV.scale = 1;
    applyQuality();
    syncSettings();
  });
for (const id of ['setBtn', 'cSet'])
  $(id).addEventListener('click', () => {
    const p = $('settings');
    p.hidden = !p.hidden;
    syncSettings();
  });
const closeSettings = () => ($('settings').hidden = true);
$('sClose').addEventListener('click', closeSettings);
$('sX').addEventListener('click', closeSettings);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && !$('settings').hidden) closeSettings();
});
// a tap anywhere outside the card closes it too (phones: the card covers much of the screen)
window.addEventListener(
  'pointerdown',
  (e) => {
    const p = $('settings');
    const t = e.target as Element;
    if (!p.hidden && !p.contains(t) && !(t.closest && t.closest('#setBtn,#cSet,[aria-label=Settings]'))) closeSettings();
  },
  true,
);
export let fpsN = 0,
  fpsT = 0,
  fps = 0;
let fpsAt = performance.now();
export function updStats(_dt) {
  // real time, not the game's step (which is capped at 50 ms and would overstate the frame rate on slow machines)
  fpsN++;
  const now = performance.now();
  fpsT = (now - fpsAt) / 1000;
  if (fpsT < 0.5) return;
  fps = fpsN / fpsT;
  fpsN = 0;
  fpsAt = now;
  if (!ENV.stats) return;
  const i = renderer.info;
  const hiN = TILE_ARR.filter((t) => t.hi).length;
  const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB' : 'n/a';
  $('stats').textContent =
    'FPS ' +
    fps.toFixed(0) +
    '\nWhole-frame draw calls ' +
    i.render.calls +
    '\nWhole-frame triangles ' +
    (i.render.triangles / 1000).toFixed(0) +
    'k\nDetailed tiles ' +
    hiN +
    ' / ' +
    TILE_ARR.length +
    '\nGeometries ' +
    i.memory.geometries +
    ' · Textures ' +
    i.memory.textures +
    '\nJS heap ' +
    mem +
    '\nQuality ' +
    ENV.quality +
    (GOV.on ? ' (auto) · resolution ' + Math.round(GOV.scale * 100) + '%' : '') +
    (PERF.live
      ? '\nFrame ms p50 ' + PERF.live.p50 + ' · p95 ' + PERF.live.p95 + ' · p99 ' + PERF.live.p99 +
        '\n1% low ' + (PERF.live.low1 === null ? 'n/a (<100 frames)' : PERF.live.low1 + ' FPS') +
        '\nFrames >50 / >100 ms: ' + PERF.live.hitch + ' / ' + PERF.live.stall + ' (window)'
      : '') +
    '\nMain thread ms: update ' + PERF.cpu.updateMs.toFixed(1) + ' · traffic ' + PERF.cpu.trafficMs.toFixed(1) +
    ' · peds ' + PERF.cpu.pedsMs.toFixed(1) + '\nRender submit ' + PERF.cpu.renderSubmitMs.toFixed(1) + ' ms (not GPU time)';
}
export let locT = 0;
export function updLocation(dt) {
  locT -= dt;
  if (locT > 0 || !player) return;
  locT = 0.4;
  const r = nearestRoad(player.x, player.z, 28, (rr) => rr.cls <= 3 || rr.cls === 6);
  const z = zoneAt(player.x, player.z);
  $('loc').textContent = (r && r.name ? r.name + ' · ' : '') + z;
}
// W1: the bullet camera on or off (combat/killcam.ts reads the same key)
{
  const bc = $('sBulletCam') as HTMLInputElement;
  try {
    bc.checked = localStorage.getItem('fl_bulletcam') !== '0';
  } catch (e) {
    bc.checked = true;
  }
  bc.addEventListener('change', () => {
    try {
      localStorage.setItem('fl_bulletcam', bc.checked ? '1' : '0');
    } catch (e) {}
  });
}
