// Repair garages in the street (rules.ts GARAGES: fictional businesses at real Midtown intersections). Each one gets a
// painted service bay on the road and a lit sign with its name, so a player can find it; the repair itself is asked of
// the authority (drive.ts requestRepair), which checks the place, the car's condition and the credits.
import * as T from 'three';
import { scene } from '../core/renderer';
import { GARAGES } from '../conflict/rules';
import { buildingAt } from '../world/collision';

let built = false;
function label(text: string, sub: string) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#10161f';
  g.fillRect(0, 0, 512, 160);
  g.fillStyle = '#2f6fd6';
  g.fillRect(0, 0, 512, 10);
  g.fillRect(0, 150, 512, 10);
  g.fillStyle = '#f4f6f8';
  g.font = '700 46px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText(text.toUpperCase(), 256, 78, 480);
  g.fillStyle = '#ffd36a';
  g.font = '600 30px system-ui, sans-serif';
  g.fillText(sub, 256, 124, 480);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function bayTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(235,240,245,0.85)';
  g.lineWidth = 10;
  g.strokeRect(12, 12, 232, 232);
  g.fillStyle = 'rgba(235,240,245,0.8)';
  g.font = '800 54px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText('REPAIR', 128, 112);
  g.font = '600 30px system-ui, sans-serif';
  g.fillText('STOP HERE', 128, 160);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
/** Build the garage markers once (called from the driving update). */
export function initGarages() {
  if (built) return;
  built = true;
  const bay = new T.MeshBasicMaterial({ map: bayTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
  for (const g of GARAGES) {
    const grp = new T.Group();
    grp.name = 'garage:' + g.id;
    const m = new T.Mesh(new T.PlaneGeometry(7, 7), bay);
    m.rotation.x = -Math.PI / 2;
    m.position.set(g.x, 0.015, g.z);
    m.renderOrder = 1;
    grp.add(m);
    // the sign stands at the nearest kerb: step out from the bay until the next metre would be inside a building
    let best = { x: g.x + 9, z: g.z, d: 1e9 };
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      for (let r = 6; r < 22; r += 1) {
        const x = g.x + Math.cos(ang) * r,
          z = g.z + Math.sin(ang) * r;
        if (buildingAt(x, z, 1)) {
          if (r < best.d) best = { x: g.x + Math.cos(ang) * (r - 1.5), z: g.z + Math.sin(ang) * (r - 1.5), d: r };
          break;
        }
      }
    }
    const post = new T.Mesh(new T.CylinderGeometry(0.07, 0.07, 3.4, 8), new T.MeshStandardMaterial({ color: 0x3a3f46, metalness: 0.6, roughness: 0.5 }));
    post.position.set(best.x, 1.7, best.z);
    grp.add(post);
    const tex = label(g.name, 'Repairs · ' + g.where);
    const panel = new T.Mesh(
      new T.BoxGeometry(2.6, 0.82, 0.08),
      [0, 1, 2, 3, 4, 5].map((i) =>
        i === 4 || i === 5 ? new T.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.6, roughness: 0.6 }) : new T.MeshStandardMaterial({ color: 0x10161f }),
      ),
    );
    panel.position.set(best.x, 3.6, best.z);
    panel.lookAt(g.x, 3.6, g.z);
    grp.add(panel);
    scene.add(grp);
  }
}
