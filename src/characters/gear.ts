import * as T from 'three';
import { REGION } from './humans';

/**
 * Uniform gear worn over the everyday body (civ_male_a / civ_female_a) by police officers, prison guards and inmates:
 * a peaked patrol cap, a chest badge, shoulder patches, a duty belt with holster, radio and cuff case, and the
 * stencilled lettering of an inmate's jumpsuit. Markings are original (a fictional city's police and corrections),
 * not any real agency's.
 *
 * Every piece is fitted to the body it is worn on: the head, chest, waist and upper arms are measured once per body
 * from the skinned mesh in its bind pose (`_region` per vertex), and each piece is parented to the bone it moves with,
 * so it follows the animation.
 */
export type GearKind = 'police' | 'guard' | 'inmate';

const RI = Object.fromEntries(REGION.map((r, i) => [r, i]));

/* ---------------------------------------------------------------- textures (canvas, made once) */
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'));
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, n = 5) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / n,
      rr = i % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
}
/** Shield badge: polished metal, a star at the centre, the agency arched above and a number below. */
function badgeTex(gold: boolean, top: string, num: string) {
  return canvasTex(128, 160, (g) => {
    const shield = () => {
      g.beginPath();
      g.moveTo(64, 4);
      g.bezierCurveTo(84, 14, 104, 14, 122, 8);
      g.lineTo(122, 70);
      g.bezierCurveTo(122, 116, 94, 142, 64, 156);
      g.bezierCurveTo(34, 142, 6, 116, 6, 70);
      g.lineTo(6, 8);
      g.bezierCurveTo(24, 14, 44, 14, 64, 4);
      g.closePath();
    };
    const gr = g.createLinearGradient(0, 0, 128, 160);
    if (gold) {
      gr.addColorStop(0, '#fff1b8');
      gr.addColorStop(0.45, '#d2a645');
      gr.addColorStop(1, '#7a5a1c');
    } else {
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(0.45, '#b9c0c9');
      gr.addColorStop(1, '#5c636d');
    }
    shield();
    g.fillStyle = gr;
    g.fill();
    g.lineWidth = 5;
    g.strokeStyle = gold ? '#5a3f10' : '#3c424b';
    g.stroke();
    g.fillStyle = gold ? '#1d2a4a' : '#1d2a4a';
    g.beginPath();
    g.arc(64, 74, 30, 0, Math.PI * 2);
    g.fill();
    star(g, 64, 75, 24);
    g.fillStyle = gold ? '#f6d77a' : '#e6ebf2';
    g.fill();
    g.fillStyle = '#1d2a4a';
    g.font = 'bold 17px Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText(top, 64, 34);
    g.font = 'bold 20px Arial, sans-serif';
    g.fillText(num, 64, 130);
  });
}
/** Shoulder patch: an embroidered arch with a skyline and the agency's name. */
function patchTex(police: boolean) {
  return canvasTex(128, 160, (g) => {
    const edge = police ? '#d6b54a' : '#c9ced6',
      fill = police ? '#1b2440' : '#3b4047';
    g.beginPath();
    g.moveTo(8, 40);
    g.quadraticCurveTo(64, -6, 120, 40);
    g.lineTo(120, 118);
    g.quadraticCurveTo(64, 166, 8, 118);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.lineWidth = 9;
    g.strokeStyle = edge;
    g.stroke();
    // skyline
    g.fillStyle = police ? '#e9eef7' : '#e0e3e8';
    const bars = [
      [28, 22],
      [38, 34],
      [48, 26],
      [56, 46],
      [64, 58],
      [72, 40],
      [82, 30],
      [92, 20],
    ];
    for (const [x, h] of bars) g.fillRect(x - 4, 98 - h, 8, h);
    g.fillRect(24, 96, 80, 5);
    g.fillStyle = edge;
    g.font = 'bold 17px Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText(police ? 'METRO' : 'CORRECTIONS', 64, 38);
    g.font = 'bold 16px Arial, sans-serif';
    g.fillText(police ? 'POLICE' : 'DEPT', 64, 124);
  });
}
/** Stencil on an inmate's jumpsuit (back and chest). */
function stencilTex(top: string, bottom: string) {
  return canvasTex(256, 128, (g) => {
    g.fillStyle = 'rgba(0,0,0,0)';
    g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#111317';
    g.textAlign = 'center';
    g.font = 'bold 54px Impact, Arial Black, sans-serif';
    g.fillText(top, 128, 62);
    g.font = 'bold 30px Impact, Arial Black, sans-serif';
    g.fillText(bottom, 128, 106);
  });
}
function nameTex(name: string) {
  return canvasTex(128, 32, (g) => {
    g.fillStyle = '#0f1115';
    g.fillRect(0, 0, 128, 32);
    g.strokeStyle = '#c9a54a';
    g.lineWidth = 3;
    g.strokeRect(2, 2, 124, 28);
    g.fillStyle = '#e9e2cc';
    g.font = 'bold 20px Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText(name, 64, 23);
  });
}

/* ---------------------------------------------------------------- shared materials */
let M: Record<string, T.Material> = null;
const TEX: Record<string, T.Texture> = {};
function mats() {
  if (M) return M;
  const std = (color: string, roughness: number, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });
  M = {
    capCrown: std('#141c30', 0.82),
    capBand: std('#07080b', 0.6),
    visor: std('#050506', 0.18, 0.1), // patent leather
    leather: std('#050506', 0.55, 0), // duty belt: basket-weave leather, polished
    metal: std('#c9ced6', 0.22, 1),
    gold: std('#d2a645', 0.28, 1),
    radio: std('#16181c', 0.7),
    guardCap: std('#262a30', 0.82),
  };
  return M;
}
function decal(key: string, make: () => T.Texture) {
  if (!TEX[key]) TEX[key] = make();
  return new T.MeshStandardMaterial({ map: TEX[key], transparent: true, alphaTest: 0.08, roughness: 0.5, metalness: 0, side: T.DoubleSide });
}
const DECAL_MATS: Record<string, T.Material> = {};
function decalMat(key: string, make: () => T.Texture, shiny = false) {
  if (!DECAL_MATS[key]) {
    const m = decal(key, make) as T.MeshStandardMaterial;
    if (shiny) {
      m.metalness = 0.85;
      m.roughness = 0.3;
    }
    DECAL_MATS[key] = m;
  }
  return DECAL_MATS[key];
}

/* ---------------------------------------------------------------- body measurements (per body, once) */
type Fit = {
  headTop: number;
  head: T.Vector3; // centre of the cranium at brow height
  headR: number; // radius at brow height
  headFwd: number; // forward reach at brow height (z of the forehead)
  chestY: number;
  chestZ: number; // front of the chest at badge height
  chestX: number; // half width at badge height
  backZ: number; // back of the torso at stencil height
  waistY: number;
  waistRx: number;
  waistRz: number;
  waistZ: number; // centre of the waist ring (front/back)
  armL: [T.Vector3, T.Vector3]; // shoulder patch: point on the outer upper arm and its outward normal
  armR: [T.Vector3, T.Vector3];
  shell: T.Vector3[]; // torso and the shirt over it, to seat plates on the surface
};
/** Front of the torso (over the shirt) under a plate centred at x, y. */
function frontZ(f: Fit, x: number, y: number, w: number, h: number) {
  let z = -1;
  for (const p of f.shell) if (Math.abs(p.x - x) < w / 2 && Math.abs(p.y - y) < h / 2 && p.z > z) z = p.z;
  return z > 0 ? z : f.chestZ;
}
export const FITS: Record<string, Fit> = {};
const _v = new T.Vector3();
function measure(key: string, root: T.Object3D, body: T.SkinnedMesh, bones: Record<string, T.Bone>, cloth: T.Mesh[]): Fit {
  if (FITS[key]) return FITS[key];
  root.updateMatrixWorld(true);
  const geo = body.geometry as T.BufferGeometry;
  const reg = geo.getAttribute('_region') as T.BufferAttribute;
  const n = geo.getAttribute('position').count;
  const P: T.Vector3[][] = REGION.map(() => []);
  // every vertex would be ~10k skinning evaluations: a stride keeps it cheap and still dense enough to measure
  for (let i = 0; i < n; i += 3) {
    const r = Math.round(reg.getX(i));
    body.getVertexPosition(i, _v);
    P[r].push(_v.clone().applyMatrix4(body.matrixWorld));
  }
  // the garments worn over the body (shirt, trousers) stand off the skin: gear goes on top of them
  const C: T.Vector3[] = [];
  for (const m of cloth) {
    const cn = m.geometry.getAttribute('position').count;
    for (let i = 0; i < cn; i += 2) {
      m.getVertexPosition(i, _v);
      C.push(_v.clone().applyMatrix4(m.matrixWorld));
    }
  }
  const head = P[RI.head],
    torso = P[RI.torso],
    pelvis = P[RI.pelvis];
  const maxY = (a: T.Vector3[]) => a.reduce((m, p) => Math.max(m, p.y), -1e9);
  const minY = (a: T.Vector3[]) => a.reduce((m, p) => Math.min(m, p.y), 1e9);
  const headTop = maxY(head),
    headBot = minY(head);
  const browY = headTop - (headTop - headBot) * 0.28;
  const ring = head.filter((p) => Math.abs(p.y - browY) < 0.02);
  const cx = ring.reduce((s, p) => s + p.x, 0) / Math.max(1, ring.length),
    cz = (ring.reduce((m, p) => Math.max(m, p.z), -1e9) + ring.reduce((m, p) => Math.min(m, p.z), 1e9)) / 2;
  const headR = ring.reduce((m, p) => Math.max(m, Math.hypot(p.x - cx, (p.z - cz) * 0.92)), 0.08);
  const headFwd = ring.reduce((m, p) => Math.max(m, p.z), cz + 0.09);
  // chest: the badge sits on the left breast, about 70 % of the way up the torso
  const tTop = maxY(torso),
    tBot = minY(torso);
  const chestY = tBot + (tTop - tBot) * 0.62;
  const band = torso.filter((p) => Math.abs(p.y - chestY) < 0.025);
  const tw = band.reduce((m, p) => Math.max(m, Math.abs(p.x)), 0.15) + 0.04;
  const shell = torso.concat(C.filter((p) => Math.abs(p.x) < tw && p.y > tBot - 0.05 && p.y < tTop + 0.02));
  const chestZ = band.filter((p) => p.x > 0.03 && p.x < 0.14).reduce((m, p) => Math.max(m, p.z), 0.08);
  const chestX = band.reduce((m, p) => Math.max(m, Math.abs(p.x)), 0.15);
  const backY = tBot + (tTop - tBot) * 0.6;
  const backZ = shell.filter((p) => Math.abs(p.y - backY) < 0.08 && Math.abs(p.x) < 0.15).reduce((m, p) => Math.min(m, p.z), -0.1);
  // waist: the top of the pelvis region, where trousers are belted
  const pTop = maxY(pelvis);
  const waistY = pTop - 0.03;
  const bodyW = pelvis.concat(torso).filter((p) => Math.abs(p.y - waistY) < 0.025);
  const bw = bodyW.reduce((m, p) => Math.max(m, Math.abs(p.x)), 0.14) + 0.04;
  const wb = bodyW.concat(C.filter((p) => Math.abs(p.y - waistY) < 0.03 && Math.abs(p.x) < bw));
  const wzMax = wb.reduce((m, p) => Math.max(m, p.z), 0.1),
    wzMin = wb.reduce((m, p) => Math.min(m, p.z), -0.1);
  const waistRx = wb.reduce((m, p) => Math.max(m, Math.abs(p.x)), 0.16);
  // upper arms: a third of the way from shoulder to elbow, on the outer face
  const arm = (s: 'Left' | 'Right'): [T.Vector3, T.Vector3] => {
    const a = bones[s + 'Arm'].getWorldPosition(new T.Vector3()),
      b = bones[s + 'ForeArm'].getWorldPosition(new T.Vector3());
    const dir = b.clone().sub(a).normalize();
    const at = a.clone().lerp(b, 0.14);
    // outward: perpendicular to the arm, away from the body (for a hanging arm, the side; for a T-pose, up)
    const out = s === 'Left' ? new T.Vector3(0, 0, 1).cross(dir) : dir.clone().cross(new T.Vector3(0, 0, 1));
    out.normalize();
    // the arm's surface along that direction
    const L = a.distanceTo(b);
    const ua = P[RI.upperarm].concat(C).filter((p) => {
      const d = p.clone().sub(a),
        t = d.dot(dir) / L;
      return Math.abs(t - 0.14) < 0.06 && Math.sign(p.x) === Math.sign(at.x) && d.addScaledVector(dir, -t * L).length() < 0.1;
    });
    const reach = ua.reduce((m, p) => Math.max(m, p.clone().sub(at).dot(out)), 0.04);
    return [at.addScaledVector(out, reach + 0.004), out];
  };
  const fit: Fit = {
    headTop,
    head: new T.Vector3(cx, browY, cz),
    headR,
    headFwd,
    chestY,
    chestZ,
    chestX,
    backZ,
    waistY,
    waistRx: waistRx + 0.012,
    waistRz: (wzMax - wzMin) / 2 + 0.012,
    waistZ: (wzMax + wzMin) / 2,
    armL: arm('Left'),
    armR: arm('Right'),
    shell,
  };
  FITS[key] = fit;
  return fit;
}

/* ---------------------------------------------------------------- building */
// geometry is shared by everyone wearing the same piece on the same body: officers come and go all game, and shared
// geometry means nothing to free when they leave (the materials and textures are shared already)
const GEOS = new Map<unknown, Map<string, T.BufferGeometry>>();
function geo<A extends unknown[]>(C: new (...a: A) => T.BufferGeometry, ...a: A) {
  let byC = GEOS.get(C);
  if (!byC) GEOS.set(C, (byC = new Map()));
  const k = a.map((v) => (typeof v === 'number' ? v.toFixed(4) : String(v))).join(',');
  let g = byC.get(k);
  if (!g) byC.set(k, (g = new C(...a)));
  return g;
}
const _q = new T.Quaternion(),
  _bq = new T.Quaternion(),
  _bp = new T.Vector3();
/** Parent `o` (placed in the character's bind-pose space) to `bone`, keeping where it is. */
function wear(bone: T.Bone, o: T.Object3D) {
  bone.getWorldPosition(_bp);
  bone.getWorldQuaternion(_bq);
  _bq.invert();
  o.position.sub(_bp).applyQuaternion(_bq);
  _q.copy(_bq).multiply(o.quaternion);
  o.quaternion.copy(_q);
  bone.add(o);
  o.traverse((c: any) => {
    if (c.isMesh) {
      c.castShadow = true;
      c.frustumCulled = false;
    }
  });
}

/** A peaked patrol cap: soft crown, black band, glossy visor, a small badge on the front. */
function cap(f: Fit, kind: GearKind) {
  const m = mats();
  const g = new T.Group();
  const r = f.headR + 0.006;
  const bandH = 0.035,
    crownH = 0.06;
  const band = new T.Mesh(geo(T.CylinderGeometry, r, r, bandH, 28, 1, true), m.capBand);
  band.material.side = T.DoubleSide;
  const crown = new T.Mesh(geo(T.CylinderGeometry, r * 1.2, r * 1.02, crownH, 28, 1, true), kind === 'guard' ? m.guardCap : m.capCrown);
  crown.material.side = T.DoubleSide;
  crown.position.y = bandH / 2 + crownH / 2;
  const top = new T.Mesh(geo(T.CircleGeometry, r * 1.2, 28), crown.material);
  top.rotation.x = -Math.PI / 2;
  top.position.y = bandH / 2 + crownH;
  // the crown is a little higher at the front, like a real service cap
  crown.rotation.x = -0.12;
  top.rotation.x -= 0.12;
  top.position.z = -0.006;
  // the visor: a flattened half disc that tips down at the front
  const vg = geo(T.CircleGeometry, r * 1.02, 24, 0, Math.PI);
  const visor = new T.Mesh(vg, m.visor);
  visor.material.side = T.DoubleSide;
  visor.rotation.x = -Math.PI / 2 + 0.42;
  visor.scale.set(1, 0.62, 1);
  visor.position.set(0, -bandH / 2 + 0.004, r * 0.55);
  const cb = new T.Mesh(geo(T.PlaneGeometry, 0.034, 0.042), decalMat('capbadge', () => badgeTex(true, '', ''), true));
  cb.position.set(0, bandH / 2 + 0.012, r * 1.1 + 0.003);
  cb.rotation.x = -0.12;
  g.add(band, crown, top, visor, cb);
  // the cap sits on the brow, a little forward of the cranium's centre
  g.position.set(f.head.x, f.head.y + 0.012, f.head.z + 0.006);
  g.rotation.x = -0.05;
  return g;
}

/** A duty belt: wide leather band, buckle, holster on the strong (right) side, radio, cuffs, a torch. */
function dutyBelt(f: Fit) {
  const m = mats();
  const g = new T.Group();
  const ring = new T.Mesh(geo(T.CylinderGeometry, 1, 1, 0.05, 36, 1, true), m.leather);
  ring.material.side = T.DoubleSide;
  ring.scale.set(f.waistRx + 0.004, 1, f.waistRz + 0.004);
  const buckle = new T.Mesh(geo(T.BoxGeometry, 0.05, 0.036, 0.01), m.metal);
  buckle.position.set(0, 0, f.waistRz + 0.008);
  // holster: on the character's right hip (−x), a dark box with the pistol grip showing above it
  const holster = new T.Group();
  const hb = new T.Mesh(geo(T.BoxGeometry, 0.045, 0.17, 0.085), m.leather);
  hb.position.y = -0.065;
  const grip = new T.Mesh(geo(T.BoxGeometry, 0.032, 0.06, 0.05), m.radio);
  grip.position.set(0, 0.035, -0.012);
  grip.rotation.x = -0.25;
  holster.add(hb, grip);
  holster.position.set(-(f.waistRx + 0.03), -0.01, 0.0);
  // radio on the left hip, cuffs at the back, a torch ring on the left front
  const radio = new T.Mesh(geo(T.BoxGeometry, 0.03, 0.09, 0.055), m.radio);
  radio.position.set(f.waistRx + 0.022, 0.005, -0.03);
  const ant = new T.Mesh(geo(T.CylinderGeometry, 0.004, 0.004, 0.06, 6), m.radio);
  ant.position.set(f.waistRx + 0.022, 0.075, -0.042);
  const cuffs = new T.Mesh(geo(T.BoxGeometry, 0.07, 0.05, 0.03), m.leather);
  cuffs.position.set(0.05, -0.006, -(f.waistRz + 0.012));
  const pouch = new T.Mesh(geo(T.BoxGeometry, 0.04, 0.055, 0.03), m.leather);
  pouch.position.set(0.09, -0.008, f.waistRz - 0.01);
  pouch.rotation.y = 0.5;
  // keeps every piece from floating off a body whose waist is narrower front-to-back
  for (const o of [radio, cuffs, pouch]) o.position.y -= 0.002;
  g.add(ring, buckle, holster, radio, ant, cuffs, pouch);
  g.position.set(0, f.waistY, f.waistZ);
  return g;
}

/** A small flat plate facing +z (front) or −z (back) at a point on the torso. */
function plate(mat: T.Material, w: number, h: number, x: number, y: number, z: number, back = false) {
  const p = new T.Mesh(geo(T.PlaneGeometry, w, h), mat);
  p.position.set(x, y, z);
  if (back) p.rotation.y = Math.PI;
  return p;
}
/** A plate seated on the front of the chest, tilted to follow its slope. */
function chestPlate(f: Fit, mat: T.Material, w: number, h: number, x: number, y: number) {
  const zt = frontZ(f, x, y + h / 3, w, h / 3),
    zb = frontZ(f, x, y - h / 3, w, h / 3),
    zl = frontZ(f, x + w / 3, y, w / 3, h),
    zr = frontZ(f, x - w / 3, y, w / 3, h),
    zc = frontZ(f, x, y, w, h);
  const p = plate(mat, w, h, x, y, Math.max(zc, zt, zb, zl, zr) + 0.009); // the shirt shifts a little with the arms in the clips
  // follow the chest's slope both ways (the breast curves back toward the sides)
  p.rotation.set(Math.atan2(zt - zb, (h * 2) / 3) * 0.8, Math.atan2(zr - zl, (w * 2) / 3) * 0.8, 0, 'YXZ');
  return p;
}
function patch(mat: T.Material, at: [T.Vector3, T.Vector3], w = 0.07) {
  const p = new T.Mesh(geo(T.PlaneGeometry, w, w * 1.25), mat);
  p.position.copy(at[0]);
  // face along the outward normal, upright along the arm
  p.lookAt(at[0].clone().add(at[1]));
  return p;
}

/** Dress a Human in the gear of `kind`. Returns the gear objects (children of its bones). */
const NAMES = ['R. OKAFOR', 'M. DELGADO', 'J. KOWALSKI', 'A. CHEN', 'T. BRENNAN', 'S. PATEL', 'L. WASHINGTON', 'D. ROSSI', 'K. NGUYEN', 'E. MORALES'];
export function addGear(h: { base: string; root: T.Object3D; body: T.SkinnedMesh; bones: Record<string, T.Bone>; pieces: Record<string, T.Object3D> }, kind: GearKind, id = 0) {
  const num = String(1000 + ((id * 7919) % 9000));
  if (!h.body || !h.bones.Hips || !h.bones.Head || !h.bones.Spine1) return [];
  const cloth = ['top_long', 'bottom_pants'].map((n) => h.pieces[n] as T.Mesh).filter((m) => m && m.visible && (m as any).isMesh);
  const f = measure(h.base + '|' + cloth.length, h.root, h.body, h.bones, cloth);
  const out: T.Object3D[] = [];
  const put = (bone: string, o: T.Object3D) => {
    const b = h.bones[bone];
    if (!b) return;
    wear(b, o);
    out.push(o);
  };
  if (kind === 'police' || kind === 'guard') {
    const police = kind === 'police';
    put('Head', cap(f, kind));
    put('Hips', dutyBelt(f));
    // badge over the left breast, name plate over the right
    const bx = Math.min(0.095, f.chestX * 0.55);
    put('Spine1', chestPlate(f, decalMat((police ? 'badgeP' : 'badgeG') + (id % 6), () => badgeTex(police, police ? 'METRO' : 'D.O.C.', String(1000 + (((id % 6) * 1637) % 9000))), true), 0.06, 0.075, bx, f.chestY));
    const nm = NAMES[id % NAMES.length];
    put('Spine1', chestPlate(f, decalMat('name' + nm, () => nameTex(nm)), 0.07, 0.018, -bx, f.chestY - 0.005));
    const pm = decalMat(police ? 'patchP' : 'patchG', () => patchTex(police));
    // on the shoulder (clavicle) bone, not the upper arm: the retargeted clips roll the upper-arm bone about its
    // length, which would turn a patch on it edge-on, while the sleeve near the seam barely turns
    put('LeftShoulder', patch(pm, f.armL, 0.06));
    put('RightShoulder', patch(pm, f.armR, 0.06));
  } else {
    const st = decalMat('stencil' + num, () => stencilTex('INMATE', 'MDC ' + num));
    put('Spine1', plate(st, 0.3, 0.15, 0, f.chestY - 0.02, f.backZ - 0.008, true));
    put('Spine1', chestPlate(f, decalMat('stencilS' + num, () => stencilTex('MDC', num)), 0.1, 0.05, Math.min(0.09, f.chestX * 0.55), f.chestY + 0.01));
  }
  return out;
}
