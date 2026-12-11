// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { scene } from '../core/renderer';
import { TAU, mulberry } from '../core/util';
import { AW, TS } from '../data/nyc';
import { ENV } from '../environment/env';
import { boxFacadeMaterial, cityStyle } from './cityFacade';
import { pip } from './collision';
import { _col, _o } from './furniture';
import { LAND, onLand } from './land';
/* ---------- far shore placeholders (procedural, not real buildings; drawn with the city facade shader) ---------- */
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
  const geo = new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  geo.setAttribute('aMUv', geo.attributes.uv);
  // per building: construction type, floor height, bay, ground floor (city facade shader, cityFacade.ts)
  const fac = new Float32Array(pts.length * 4),
    sty = new Float32Array(pts.length * 4);
  geo.setAttribute('aFac', new T.InstancedBufferAttribute(fac, 4));
  geo.setAttribute('aSty', new T.InstancedBufferAttribute(sty, 4));
  const m = new T.InstancedMesh(geo, boxFacadeMaterial(), pts.length);
  pts.forEach((p, i) => {
    const shore = Math.hypot(p[0] - TS.x, p[1] - TS.z) < 2600;
    const h = (shore ? 14 : 8) + p[2] * p[2] * (shore ? 55 : 26);
    _o.position.set(p[0], 0, p[1]);
    _o.rotation.set(0, Math.atan2(AW.x, AW.z) + (p[2] < 0.3 ? 0.4 : 0), 0);
    _o.scale.set(14 + p[2] * 22, h, 14 + ((p[2] * 7) % 1) * 22);
    _o.updateMatrix();
    m.setMatrixAt(i, _o.matrix);
    const st = cityStyle({ id: 500000 + i, h, v: h > 40 ? (p[2] < 0.5 ? 2 : 1) : p[2] < 0.55 ? 0 : 4 });
    m.setColorAt(i, st.tint);
    fac.set([st.fh, st.bay, st.gf, st.seed], i * 4);
    sty.set([st.kind, h, st.wr, st.tsel], i * 4);
  });
  scene.add(m);
}
