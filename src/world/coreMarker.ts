// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { G, MAT_LIT, gb, gbAdd, gbGeo } from '../core/geom';
import { LEGACY_LIGHT, scene } from '../core/renderer';
import { TS } from '../data/nyc';
/* ================= the Core at Times Square (fictional objective marker) ================= */
export const core = new T.Group();
core.position.set(TS.x, 0, TS.z);
scene.add(core);
export const coreMat = new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
  ringMat = new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
{
  const b = gb();
  gbAdd(b, G.cyl12, 0, 0.25, 0, '#bdb5a2', { sx: 2.4, sy: 0.5, sz: 2.4 });
  gbAdd(b, G.cyl12, 0, 0.7, 0, '#8d8574', { sx: 1.6, sy: 0.4, sz: 1.6 });
  const bm = new T.Mesh(gbGeo(b), MAT_LIT);
  bm.castShadow = true;
  bm.receiveShadow = true;
  core.add(bm);
  const pyl = new T.Mesh(G.oct, coreMat);
  pyl.scale.set(0.85, 2.8, 0.85);
  pyl.position.y = 4.4;
  core.add(pyl);
  core.userData.pyl = pyl;
  const ring = new T.Mesh(new T.TorusGeometry(1.7, 0.08, 6, 40), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 3.1;
  core.add(ring);
  core.userData.ring = ring;
  const ring2 = new T.Mesh(new T.TorusGeometry(1.2, 0.06, 6, 32), ringMat);
  ring2.rotation.x = Math.PI / 2;
  ring2.position.y = 5.6;
  core.add(ring2);
  core.userData.ring2 = ring2;
  const pl = new T.PointLight(0xffffff, 1.6 * LEGACY_LIGHT, 55, 1.6);
  pl.position.y = 4.5;
  core.add(pl);
  core.userData.light = pl;
}
export const MON_R = 2.6,
  CTRL_R = 30;
