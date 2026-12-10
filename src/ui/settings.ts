// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { renderer, scene, sun } from '../core/renderer';
import { player } from '../core/state';
import { $ } from '../core/util';
import { resize } from '../core/viewport';
import { PEDS, pedHead, pedLegL, pedLegR, pedTorso } from '../crowds/peds';
import { zoneAt } from '../data/nyc';
import { ENV, QUAL } from '../environment/env';
import { TILE_ARR } from '../world/streaming';
import { nearestRoad } from '../world/streets';
/* ================= settings, stats, location ================= */
export function applyQuality() {
  const q = QUAL[ENV.quality];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pr));
  const sh = q.shadow;
  if (renderer.shadowMap.enabled !== sh) {
    renderer.shadowMap.enabled = sh;
    sun.castShadow = sh;
    scene.traverse((o: any) => {
      if (o.material) {
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => (m.needsUpdate = true));
      }
    });
  }
  if (pedTorso) {
    const n = Math.min(PEDS.length, q.peds);
    pedTorso.count = pedHead.count = pedLegL.count = pedLegR.count = n;
  }
  resize();
}
export function syncSettings() {
  $('sTod').value = ENV.tod;
  $('sTodL').textContent = fmtTime(ENV.tod);
  $('sAuto').checked = ENV.auto;
  $('sStats').checked = ENV.stats;
  for (const b of $('sWeather').children)
    b.setAttribute('aria-pressed', (b.dataset.v === 'rain') === ENV.rain ? 'true' : 'false');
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
$('sStats').addEventListener('change', (e) => {
  ENV.stats = e.target.checked;
  $('stats').hidden = !ENV.stats;
});
for (const b of $('sWeather').children)
  b.addEventListener('click', () => {
    ENV.rain = b.dataset.v === 'rain';
    syncSettings();
  });
for (const b of $('sQual').children)
  b.addEventListener('click', () => {
    ENV.quality = b.dataset.v;
    applyQuality();
    syncSettings();
  });
for (const id of ['setBtn', 'cSet'])
  $(id).addEventListener('click', () => {
    const p = $('settings');
    p.hidden = !p.hidden;
    syncSettings();
  });
$('sClose').addEventListener('click', () => {
  $('settings').hidden = true;
});
export let fpsN = 0,
  fpsT = 0,
  fps = 0;
export function updStats(dt) {
  fpsN++;
  fpsT += dt;
  if (fpsT < 0.5) return;
  fps = fpsN / fpsT;
  fpsN = 0;
  fpsT = 0;
  if (!ENV.stats) return;
  const i = renderer.info;
  const hiN = TILE_ARR.filter((t) => t.hi).length;
  const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB' : 'n/a';
  $('stats').textContent =
    'FPS ' +
    fps.toFixed(0) +
    '\nDraw calls ' +
    i.render.calls +
    '\nTriangles ' +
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
    ENV.quality;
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
