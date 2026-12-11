// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { scene } from '../core/renderer';
import { TAU, mulberry, pick } from '../core/util';
import { AW, TS } from '../data/nyc';
import { ENV, envHooks } from '../environment/env';
import { pip } from './collision';
import { _col, _o } from './furniture';
import { LAND, onLand } from './land';
/* ---------- far shore placeholders (procedural, not real buildings) ---------- */
export function buildFiller() {
  const pts = [];
  const r = mulberry(4242);
  const others = LAND.filter((l) => l.name !== 'Manhattan');
  let tries = 0;
  while (pts.length < (ENV.quality === 'low' ? 900 : 2200) && tries < 40000) {
    tries++;
    const a = r() * TAU,
      d = 900 + Math.sqrt(r()) * 4600;
    const x = TS.x + Math.cos(a) * d,
      z = TS.z + Math.sin(a) * d;
    let ok = false;
    for (const L of others) {
      for (const p of L.polys) {
        if (pip(p[0], x, -z)) {
          ok = true;
          break;
        }
      }
      if (ok) break;
    }
    if (!ok || onLand(x, z)) continue;
    pts.push([x, z, r()]);
  }
  const m = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    new T.MeshStandardMaterial({ color: 0xffffff }),
    pts.length,
  );
  pts.forEach((p, i) => {
    const shore = Math.hypot(p[0] - TS.x, p[1] - TS.z) < 2600;
    const h = (shore ? 14 : 8) + p[2] * p[2] * (shore ? 55 : 26);
    _o.position.set(p[0], 0, p[1]);
    _o.rotation.set(0, Math.atan2(AW.x, AW.z) + (p[2] < 0.3 ? 0.4 : 0), 0);
    _o.scale.set(14 + p[2] * 22, h, 14 + ((p[2] * 7) % 1) * 22);
    _o.updateMatrix();
    m.setMatrixAt(i, _o.matrix);
    m.setColorAt(i, _col.set(pick(['#a49c8e', '#8f8a83', '#b9b2a3', '#7f8792', '#9c7f6e'])));
  });
  scene.add(m);
  envHooks.push((day, night) => {
    m.material.emissive.setRGB(0.07 * night, 0.06 * night, 0.04 * night);
  });
}
