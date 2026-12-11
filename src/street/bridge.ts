// Art-directed backdrop: a suspension-bridge silhouette closing the east end of the vista,
// as composed in reference/concepts/target-harlem-dusk.png. This is an ORIGINAL interpretation
// added for scene depth — real W 125th St has no bridge at its end; it is documented as a
// stand-in in docs/visual/05-nyc-asset-inventory.md and must never be presented as real
// geography of this street. Geometry is deliberately simple: it reads at 250+ m in fog.
import * as T from 'three';

const SLATE = 0x272d36;
const CABLE = 0x323944;

function box(w: number, h: number, d: number, x: number, y: number, z: number, mat: T.Material) {
  const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

function catenary(a: T.Vector3, b: T.Vector3, sag: number, mat: T.Material, seg = 24) {
  const pts: T.Vector3[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const p = a.clone().lerp(b, t);
    p.y -= sag * Math.sin(Math.PI * t) * 0.9; // shallow dip between towers
    pts.push(p);
  }
  return new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), seg, 0.55, 6, false), mat);
}

/**
 * Build the backdrop bridge group. `x` is the along-street position of the near tower,
 * `z` the corridor centre. The group faces down the street (deck runs along +x).
 */
export function buildBridge(x: number, z: number): T.Group {
  const g = new T.Group();
  g.name = 'bridge-backdrop';
  const mat = new T.MeshStandardMaterial({ color: SLATE, roughness: 0.85, metalness: 0.15 });
  const cableMat = new T.MeshStandardMaterial({ color: CABLE, roughness: 0.8, metalness: 0.2 });
  const lightMat = new T.MeshBasicMaterial({ color: 0xffc98a });

  const towerX = [x, x + 95];
  const deckY = 26;
  const towerTop = 88;

  // deck: long truss band with a warm light row (distant traffic lights)
  g.add(box(240, 4.2, 12, x + 45, deckY, z, mat));
  g.add(box(240, 1.4, 13.4, x + 45, deckY + 2.9, z, mat)); // railing/truss line
  for (let i = 0; i < 22; i++) {
    const l = new T.Mesh(new T.BoxGeometry(1.6, 0.5, 0.5), lightMat);
    l.position.set(x - 65 + i * 10.4, deckY + 3.4, z - 5.4);
    g.add(l);
  }

  // towers: twin columns with portal beams (Manhattan/Brooklyn Bridge family silhouette)
  for (const tx of towerX) {
    g.add(box(4.6, towerTop - deckY, 4.6, tx, (towerTop + deckY) / 2, z - 7.4, mat));
    g.add(box(4.6, towerTop - deckY, 4.6, tx, (towerTop + deckY) / 2, z + 7.4, mat));
    g.add(box(4.2, 3.6, 17, tx, towerTop - 6, z, mat)); // top portal beam
    g.add(box(4.2, 3.2, 17, tx, deckY + 9, z, mat)); // lower portal beam
    g.add(box(4.0, 2.4, 15, tx, towerTop - 18, z, mat)); // mid beam
  }

  // main cables + backstays + hangers
  for (const side of [-7.4, 7.4]) {
    const a = new T.Vector3(towerX[0], towerTop - 4, z + side);
    const b = new T.Vector3(towerX[1], towerTop - 4, z + side);
    g.add(catenary(a, b, 22, cableMat));
    g.add(catenary(new T.Vector3(x - 62, deckY + 2, z + side), a, 8, cableMat, 12)); // backstay
    g.add(catenary(b, new T.Vector3(x + 155, deckY + 2, z + side), 8, cableMat, 12));
    for (let i = 1; i < 12; i++) {
      const t = i / 12;
      const px = towerX[0] + (towerX[1] - towerX[0]) * t;
      const top = a.clone().lerp(b, t);
      top.y -= 22 * Math.sin(Math.PI * t) * 0.9;
      const h = top.y - (deckY + 3);
      if (h > 1) {
        const hang = new T.Mesh(new T.CylinderGeometry(0.16, 0.16, h, 5), cableMat);
        hang.position.set(px, (top.y + deckY + 3) / 2, z + side);
        g.add(hang);
      }
    }
  }
  return g;
}
