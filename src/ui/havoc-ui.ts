// Havoc in the street (rules in src/conflict/havoc.ts; the authority decides every blast, fire and rebuild, this only
// shows them):
//  - launcher shells in flight: a dark round with a hot tracer and a smoke trail on a shallow arc
//  - storefronts: a scorch mark and broken glass when hit; flames, heat glow and a smoke column while on fire; a pile
//    of rubble, a boarded front, sawhorse barricades and caution tape once gutted. Intact again after a rebuild.
//  - the fire department's rescue engine (a red van with a roof light bar, ladder rack and side markings, drawn by
//    puppets.ts like the police) and the water from its roof cannon while it sprays, with steam off the fire
//  - the card at a damaged storefront (Heroes rebuild there), pins on the map, rows in the Activities sheet
import * as T from 'three';
import { scene } from '../core/renderer';
import { WARM } from '../core/warmup';
import { S, player } from '../core/state';
import { isTouch } from '../core/util';
import { DIST, groundAt } from '../world/district';
import { BLAST, FIREHOUSES, FUSE, HAVOC, HSITES, PLACES, RUIN, TOWERS, placeOf, type BlastKind } from '../conflict/havoc';
import { WEAPONS } from '../conflict/arms';
import { DRIVE } from '../vehicles/drive';
import { emit } from '../vehicles/fx';
import { blastAt, flameAt } from '../vehicles/burn';
import { PUPPET_DEBUG } from '../vehicles/puppets';
import { MINI_EXTRA } from './minimap';
import { SOLOV, sidewalkCorner } from './solo-ui';

const send = (c: any) => DRIVE.send && DRIVE.send(c);
const vnow = () => SOLOV.now + (performance.now() / 1000 - SOLOV.at);
const fmt = (n: number) => n.toLocaleString('en-US');
const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
type SiteV = { st: 'hit' | 'fire' | 'ruin'; hp: number; t: number; fireT?: number };
type EngV = { id: string; x: number; z: number; hd: number; st: 'go' | 'spray' | 'back'; site: string };
export const HV = {
  sites: {} as Record<string, SiteV>,
  engines: [] as EngV[],
  shells: [] as { id: string; x0: number; z0: number; x: number; z: number; t0: number; t1: number; by: string; k?: BlastKind }[],
  me: '',
};
export function setHavoc(v: any, me: string) {
  const h = v.havoc;
  HV.me = me;
  HV.sites = (h && h.sites) || {};
  HV.engines = (h && h.engines) || [];
  HV.shells = (h && h.shells) || [];
}

/* ---------------------------------------------------------------- shells in flight */
type Fly = { id: string; x0: number; y0: number; z0: number; x: number; z: number; t: number; dur: number; fly: number; k: BlastKind; mesh: T.Group };
const FLY: Fly[] = [];
const shellGeo = new T.CylinderGeometry(0.04, 0.04, 0.11, 10).rotateX(Math.PI / 2);
const shellMat = new T.MeshStandardMaterial({ color: 0x4a4f32, roughness: 0.6, metalness: 0.3 });
const shellGlowCanvas = document.createElement('canvas');
shellGlowCanvas.width = shellGlowCanvas.height = 64;
const shellGlowContext = shellGlowCanvas.getContext('2d')!;
const shellGlowGradient = shellGlowContext.createRadialGradient(32, 32, 0, 32, 32, 32);
shellGlowGradient.addColorStop(0, 'rgba(255,245,200,1)');
shellGlowGradient.addColorStop(.25, 'rgba(255,180,80,.6)');
shellGlowGradient.addColorStop(1, 'rgba(255,130,30,0)');
shellGlowContext.fillStyle = shellGlowGradient;
shellGlowContext.fillRect(0, 0, 64, 64);
const shellGlowTexture = new T.CanvasTexture(shellGlowCanvas);
shellGlowTexture.colorSpace = T.SRGBColorSpace;
const glowMat = new T.SpriteMaterial({ map: shellGlowTexture, color: 0xffb35a, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9, toneMapped: false });
// W5: the RK-9's rocket (olive body, warhead, four tail fins, a white-hot motor) and the frag grenade (a ridged egg,
// spoon and pin ring)
const rkBody = new T.CylinderGeometry(0.04, 0.04, 0.5, 12).rotateX(Math.PI / 2);
const rkHead = new T.ConeGeometry(0.07, 0.24, 14).rotateX(-Math.PI / 2).translate(0, 0, 0.36);
const rkFin = new T.BoxGeometry(0.005, 0.12, 0.09);
const rkMat = new T.MeshStandardMaterial({ color: 0x4a5330, roughness: 0.7, metalness: 0.15 });
const motorMat = new T.SpriteMaterial({ map: shellGlowTexture, color: 0xfff1c8, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 1, toneMapped: false });
const fragGeo = new T.SphereGeometry(0.045, 12, 10).scale(1, 1.25, 1);
const fragMat = new T.MeshStandardMaterial({ color: 0x3d4a2c, roughness: 0.65, metalness: 0.2 });
const spoonGeo = new T.BoxGeometry(0.012, 0.07, 0.006);
const spoonMat = new T.MeshStandardMaterial({ color: 0x9a9a92, roughness: 0.4, metalness: 0.8 });
function flyMesh(k: BlastKind = 'gl') {
  const g = new T.Group();
  g.name = 'projectile_' + k;
  if (k === 'rpg') {
    g.add(new T.Mesh(rkBody, rkMat), new T.Mesh(rkHead, rkMat));
    for (let i = 0; i < 4; i++) {
      const f = new T.Mesh(rkFin, rkMat);
      f.position.set(Math.cos((i * Math.PI) / 2) * 0.06, Math.sin((i * Math.PI) / 2) * 0.06, -0.22);
      f.rotation.z = (i * Math.PI) / 2;
      g.add(f);
    }
    const m = new T.Sprite(motorMat);
    m.scale.setScalar(0.9);
    m.position.z = -0.3;
    g.add(m);
  } else if (k === 'frag') {
    const b = new T.Mesh(fragGeo, fragMat);
    b.castShadow = true;
    const sp = new T.Mesh(spoonGeo, spoonMat);
    sp.position.set(0.045, 0.02, 0);
    g.add(b, sp);
  } else {
    g.add(new T.Mesh(shellGeo, shellMat));
    const s = new T.Sprite(glowMat);
    s.scale.setScalar(0.5);
    g.add(s);
  }
  scene.add(g);
  return g;
}
/** The local player just fired or threw (gunplay.ts): draw the round now, from the hand or muzzle to the aim point. */
export function launchFx(from: T.Vector3, to: T.Vector3, kind: BlastKind = 'gl', authorityDuration?: number) {
  const B = BLAST[kind];
  const d = Math.hypot(to.x - from.x, to.z - from.z);
  // Accepted authority endpoints have already been range- and wall-clamped relative to the shooter.
  const dd = Number.isFinite(authorityDuration) && authorityDuration! > 0 ? d : Math.min(d, B.range);
  const k = d > 0 ? dd / d : 0;
  const fly = Number.isFinite(authorityDuration) && authorityDuration! > 0 ? Math.max(.1, authorityDuration!) : Math.max(0.1, dd / B.spd);
  const mesh = flyMesh(kind);
  mesh.position.copy(from); // Never show a newly created projectile at the world origin.
  FLY.push({ id: 'local', x0: from.x, y0: from.y, z0: from.z, x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k, t: 0, dur: kind === 'frag' ? Math.max(FUSE, fly) : fly, fly, k: kind, mesh });
}
const seen = new Set<string>();
function updShells(dt: number) {
  // other players' rounds, as the authority has them in flight
  const t = vnow();
  for (const q of HV.shells) {
    if (seen.has(q.id) || q.by === HV.me) continue;
    seen.add(q.id);
    if (player && Math.hypot(player.x - q.x, player.z - q.z) > 400) continue;
    const el = Math.max(0, t - q.t0);
    const k = q.k || 'gl';
    const fly = Math.max(0.1, Math.hypot(q.x - q.x0, q.z - q.z0) / BLAST[k].spd);
    FLY.push({ id: q.id, x0: q.x0, y0: groundAt(q.x0, q.z0) + 1.4, z0: q.z0, x: q.x, z: q.z, t: el, dur: Math.max(0.1, q.t1 - q.t0), fly, k, mesh: flyMesh(k) });
  }
  if (seen.size > 200) seen.clear();
  for (let i = FLY.length - 1; i >= 0; i--) {
    const f = FLY[i];
    f.t += dt;
    const u = Math.min(1, f.t / f.fly);
    const d = Math.hypot(f.x - f.x0, f.z - f.z0);
    const frag = f.k === 'frag';
    const y1 = groundAt(f.x, f.z) + (frag ? 0.05 : 0.6);
    // a rocket flies nearly flat; a grenade goes up in a lob; the GL-40's round between
    const arc = (f.k === 'rpg' ? Math.min(0.8, d * 0.006) : frag ? Math.min(7, 1 + d * 0.28) : Math.min(5, d * 0.05)) * 4 * u * (1 - u);
    let x = f.x0 + (f.x - f.x0) * u,
      z = f.z0 + (f.z - f.z0) * u,
      y = f.y0 + (y1 - f.y0) * u + arc;
    if (frag) {
      // it lands, skips once and rolls a little before it goes off
      const r = f.t - f.fly;
      if (r > 0) {
        const roll = Math.min(1, r / 0.6);
        const ux = d > 0 ? (f.x - f.x0) / d : 0,
          uz = d > 0 ? (f.z - f.z0) / d : 0;
        const s = 0.9 * (1 - (1 - roll) * (1 - roll));
        x = f.x + ux * s;
        z = f.z + uz * s;
        y = groundAt(x, z) + 0.05 + Math.max(0, Math.sin(Math.min(1, r / 0.3) * Math.PI)) * 0.25;
        f.mesh.rotation.x += dt * 9 * (1 - roll);
      } else ((f.mesh.rotation.x += dt * 14), (f.mesh.rotation.z += dt * 6));
      f.mesh.position.set(x, y, z);
    } else {
      f.mesh.position.set(x, y, z);
      f.mesh.lookAt(f.x, y1, f.z);
    }
    if (f.k === 'rpg') {
      // the motor's thick white trail, hanging in the air
      for (let n = 0; n < (isTouch ? 2 : 4); n++) emit(x, y, z, (Math.random() - 0.5) * 0.4, 0.15 + Math.random() * 0.2, (Math.random() - 0.5) * 0.4, 0.2, 1.1, 2.2, 0.45, 0.9);
    } else if (!frag && Math.random() < dt * (isTouch ? 30 : 60)) emit(x, y, z, 0, 0.2, 0, 0.12, 0.7, 1.2, 0.35, 0.82);
    if (f.t >= f.dur) {
      scene.remove(f.mesh);
      FLY.splice(i, 1);
    }
  }
}
/** The authority says a round burst here (citywar.ts 'blast' event). */
export function blastEvent(x: number, z: number, k: BlastKind = 'gl') {
  blastAt(x, z);
  const d = player ? Math.hypot(player.x - x, player.z - z) : 1e9;
  // W5: a rocket's warhead is a bigger ball, with a second burst off the side; dust and debris thrown wide
  if (k === 'rpg') {
    const a = Math.random() * Math.PI * 2;
    setTimeout(() => blastAt(x + Math.cos(a) * 2.2, z + Math.sin(a) * 2.2), 90);
    if (d < 300) for (let i = 0; i < (isTouch ? 30 : 60); i++) {
      const b = Math.random() * Math.PI * 2,
        sp = 5 + Math.random() * 12;
      emit(x, groundAt(x, z) + 0.4, z, Math.cos(b) * sp, 3 + Math.random() * 7, Math.sin(b) * sp, 0.18, 1.4, 1.6 + Math.random() * 1.4, 0.55, 0.6);
    }
  }
  // the ground shakes for whoever is near
  const B = BLAST[k] || BLAST.gl;
  if (d < B.r * 5) S.shake = Math.max(S.shake, (k === 'rpg' ? 0.5 : k === 'frag' ? 0.25 : 0.3) * (1 - d / (B.r * 5)));
  // scorch the road where it burst (a decal that fades over a minute)
  if (d < 300) addScorch(x, z, k === 'rpg' ? 3.8 : k === 'frag' ? 1.7 : 2.4, 60);
}

/* ---------------------------------------------------------------- decals: scorch marks */
let scorchTex: T.CanvasTexture | null = null;
function scorchTexture() {
  if (scorchTex) return scorchTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(8,6,5,0.95)');
  gr.addColorStop(0.45, 'rgba(18,14,12,0.75)');
  gr.addColorStop(1, 'rgba(30,26,22,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  // streaks out from the centre
  g.strokeStyle = 'rgba(10,8,7,0.5)';
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + Math.random() * 0.2;
    g.lineWidth = 1 + Math.random() * 3;
    g.beginPath();
    g.moveTo(64 + Math.cos(a) * 14, 64 + Math.sin(a) * 14);
    g.lineTo(64 + Math.cos(a) * (36 + Math.random() * 26), 64 + Math.sin(a) * (36 + Math.random() * 26));
    g.stroke();
  }
  scorchTex = new T.CanvasTexture(c);
  scorchTex.colorSpace = T.SRGBColorSpace;
  return scorchTex;
}
const SCORCH: { m: T.Mesh; until: number }[] = [];
const scorchGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
function addScorch(x: number, z: number, r: number, life: number) {
  const mat = new T.MeshBasicMaterial({ map: scorchTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, opacity: 1 });
  const m = new T.Mesh(scorchGeo, mat);
  m.scale.set(r * 2, 1, r * 2);
  m.rotation.y = Math.random() * Math.PI * 2;
  m.position.set(x, groundAt(x, z) + 0.03, z);
  m.renderOrder = 1;
  scene.add(m);
  SCORCH.push({ m, until: S.time + life });
  while (SCORCH.length > 24) drop(SCORCH.shift()!);
  return m;
}
function drop(s: { m: T.Mesh }) {
  scene.remove(s.m);
  (s.m.material as T.Material).dispose();
}

/* ---------------------------------------------------------------- the storefronts */
type Prop = { id: string; x: number; z: number; yaw: number; st: string; g: T.Group | null };
const PROPS: Prop[] = [];
const OFF = new Set<string>();
let built = false;
const M = {
  glass: new T.MeshStandardMaterial({ color: 0xbfd8e6, roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.85 }),
  ply: new T.MeshStandardMaterial({ color: 0xb8925e, roughness: 0.85, metalness: 0 }),
  post: new T.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.5, metalness: 0.6 }),
  tape: new T.MeshStandardMaterial({ color: 0xf2c400, roughness: 0.6, emissive: 0x332700, side: T.DoubleSide }),
  rubble: new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }),
  stripe: new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }),
};
let stripeTex: T.CanvasTexture | null = null;
function stripes() {
  if (stripeTex) return stripeTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 16;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? '#f2f2f2' : '#e8641c';
    g.beginPath();
    g.moveTo(i * 16, 0);
    g.lineTo(i * 16 + 16, 0);
    g.lineTo(i * 16 + 8, 16);
    g.lineTo(i * 16 - 8, 16);
    g.fill();
  }
  stripeTex = new T.CanvasTexture(c);
  stripeTex.colorSpace = T.SRGBColorSpace;
  M.stripe.map = stripeTex;
  M.stripe.needsUpdate = true;
  return stripeTex;
}
function plyTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b8925e';
  g.fillRect(0, 0, 256, 192);
  // grain and the seams of three sheets
  for (let i = 0; i < 140; i++) {
    g.strokeStyle = `rgba(${90 + Math.random() * 40},${60 + Math.random() * 30},30,${0.15 + Math.random() * 0.2})`;
    g.beginPath();
    const y = Math.random() * 192;
    g.moveTo(0, y);
    g.bezierCurveTo(80, y + Math.random() * 6 - 3, 170, y + Math.random() * 6 - 3, 256, y + Math.random() * 4 - 2);
    g.stroke();
  }
  g.fillStyle = 'rgba(60,40,20,0.6)';
  g.fillRect(84, 0, 2, 192);
  g.fillRect(170, 0, 2, 192);
  // a stencilled notice (an original design: no real agency)
  g.fillStyle = 'rgba(20,20,22,0.85)';
  g.font = '900 22px Impact, "Arial Black", sans-serif';
  g.textAlign = 'center';
  g.fillText('DANGER · KEEP OUT', 128, 70);
  g.font = '700 14px system-ui, sans-serif';
  g.fillText('FIRE DAMAGE · BUILDING CLOSED', 128, 96);
  g.fillText('BY ORDER OF THE CITY', 128, 116);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
function rnd(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}
function buildProp(p: Prop, st: string) {
  const g = new T.Group();
  g.position.set(p.x, groundAt(p.x, p.z), p.z);
  g.rotation.y = p.yaw;
  const r = rnd(p.id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 2147483646 || 1);
  // glass on the sidewalk (every damaged state)
  const nG = isTouch ? 18 : 36;
  const gl = new T.InstancedMesh(new T.PlaneGeometry(0.12, 0.09).rotateX(-Math.PI / 2), M.glass, nG);
  const m4 = new T.Matrix4(),
    q = new T.Quaternion(),
    sc = new T.Vector3(),
    ps = new T.Vector3();
  for (let i = 0; i < nG; i++) {
    ps.set((r() - 0.5) * 5, 0.02 + r() * 0.01, (r() - 0.2) * 3.5);
    q.setFromEuler(new T.Euler(r() * 0.3, r() * Math.PI * 2, r() * 0.3));
    const s = 0.4 + r() * 1.3;
    sc.set(s, 1, s);
    gl.setMatrixAt(i, m4.compose(ps, q, sc));
  }
  g.add(gl);
  if (st === 'ruin') {
    // rubble: brick, concrete and charred timber in a pile against the front
    const nR = isTouch ? 34 : 64;
    const rb = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), M.rubble, nR);
    const cols = [0x5a2e22, 0x6b3828, 0x4a4743, 0x5c5954, 0x1c1815, 0x3a3632, 0x2b2622];
    const col = new T.Color();
    for (let i = 0; i < nR; i++) {
      const a = r() * Math.PI,
        rr = Math.sqrt(r()) * 2.6;
      const h = Math.max(0.05, (1 - rr / 2.8) * 1.1 * r());
      ps.set(Math.cos(a) * rr, h * 0.5, -1.2 + Math.sin(a) * rr * 0.7);
      q.setFromEuler(new T.Euler(r() * 0.6, r() * Math.PI, r() * 0.6));
      sc.set(0.15 + r() * 0.5, 0.1 + r() * 0.3, 0.15 + r() * 0.4);
      rb.setMatrixAt(i, m4.compose(ps, q, sc));
      rb.setColorAt(i, col.setHex(cols[Math.floor(r() * cols.length)]));
    }
    rb.castShadow = true;
    rb.receiveShadow = true;
    g.add(rb);
    // a plywood front across the doorway, behind the pile
    const ply = new T.Mesh(new T.BoxGeometry(3.6, 2.5, 0.04), new T.MeshStandardMaterial({ map: plyTex(), roughness: 0.85 }));
    ply.position.set(0, 1.25, -2.4);
    ply.castShadow = true;
    g.add(ply);
    // two sawhorse barricades and caution tape between posts
    stripes();
    for (const sx of [-2.2, 2.2]) {
      const b = new T.Group();
      const board = new T.Mesh(new T.BoxGeometry(1.4, 0.2, 0.03), M.stripe);
      board.position.y = 0.95;
      b.add(board);
      for (const lx of [-0.6, 0.6])
        for (const lz of [-0.18, 0.18]) {
          const leg = new T.Mesh(new T.BoxGeometry(0.05, 1, 0.05), M.post);
          leg.position.set(lx, 0.48, lz * 0.5);
          leg.rotation.x = lz > 0 ? -0.2 : 0.2;
          b.add(leg);
        }
      b.position.set(sx, 0, 1.6);
      b.rotation.y = (r() - 0.5) * 0.4;
      g.add(b);
    }
    const tape = new T.Mesh(new T.PlaneGeometry(4.4, 0.07), M.tape);
    tape.position.set(0, 0.95, 1.6);
    g.add(tape);
  }
  // a scorch mark on the sidewalk and the front (hit, fire, ruin)
  const sm = new T.Mesh(scorchGeo, new T.MeshBasicMaterial({ map: scorchTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, opacity: st === 'hit' ? 0.7 : 1 }));
  sm.scale.set(st === 'hit' ? 4 : 7, 1, st === 'hit' ? 4 : 7);
  sm.position.y = 0.025;
  g.add(sm);
  scene.add(g);
  return g;
}
function dispose(g: T.Group) {
  scene.remove(g);
  g.traverse((o: any) => {
    if (o.isMesh && o.geometry !== scorchGeo) o.geometry.dispose();
    if (o.isMesh && o.material && !Object.values(M).includes(o.material) && o.material !== M.glass) {
      if (o.material.map && o.material.map !== scorchTex && o.material.map !== stripeTex) o.material.map.dispose();
      o.material.dispose();
    }
  });
}
function buildAnchors() {
  if (built || !DIST.gi) return;
  built = true;
  for (const q of HSITES) {
    const c = sidewalkCorner(q.x, q.z, 14);
    if (!c) {
      OFF.add(q.id);
      continue;
    }
    // the prop's -z faces the building on the corner (away from the intersection)
    PROPS.push({ id: q.id, x: c.x, z: c.z, yaw: Math.atan2(q.x - c.x, q.z - c.z), st: 'ok', g: null });
  }
}
function updProps(dt: number) {
  for (const p of PROPS) {
    const sv = HV.sites[p.id];
    const st = sv ? sv.st : 'ok';
    const near = player && Math.hypot(player.x - p.x, player.z - p.z) < 280;
    const want = near ? (st === 'fire' ? 'hit' : st) : 'ok';
    if (want !== p.st) {
      if (p.g) dispose(p.g);
      p.g = want === 'ok' ? null : buildProp(p, want);
      p.st = want;
    }
    if (st === 'fire' && near) burnAt(p, dt, sv!);
    else if (GLOW.has(p.id)) {
      const g = GLOW.get(p.id)!;
      scene.remove(g);
      (g.material as T.Material).dispose();
      GLOW.delete(p.id);
    }
  }
}
/** A storefront on fire: flames across the front, a glow, and a column of black smoke. */
function burnAt(p: Prop, dt: number, sv: SiteV) {
  const y0 = groundAt(p.x, p.z);
  const fx = Math.sin(p.yaw),
    fz = Math.cos(p.yaw);
  const sx = Math.cos(p.yaw),
    sz = -Math.sin(p.yaw);
  const age = vnow() - (sv.fireT || sv.t);
  const k = Math.min(1, 0.4 + age / 20); // grows for the first seconds
  const spraying = HV.engines.some((e) => e.site === p.id && e.st === 'spray');
  // counts per frame, not chances: a slow frame must not thin the fire out
  const n = Math.min(24, Math.floor((isTouch ? 45 : 90) * k * (spraying ? 0.35 : 1) * dt + Math.random()));
  for (let i = 0; i < n; i++) {
    const u = (Math.random() - 0.5) * 5.5,
      w = -1.6 - Math.random() * 1.6;
    const h = Math.random();
    // big licks low down out of the windows and door, smaller tongues higher up
    flameAt(p.x + sx * u + fx * w, y0 + 0.2 + h * 2.6 * k, p.z + sz * u + fz * w, (Math.random() - 0.5) * 0.4, 1.4 + Math.random() * 1.8, (Math.random() - 0.5) * 0.4, (1.0 + Math.random() * 1.1) * (1 - h * 0.45) * (0.6 + 0.4 * k), 0.35, 0.55 + Math.random() * 0.5, 0.75);
  }
  const m = Math.min(4, Math.floor((isTouch ? 5 : 9) * dt + Math.random()));
  for (let i = 0; i < m; i++)
    emit(p.x - fx * 2.4 + sx * (Math.random() - 0.5) * 3, y0 + 3 + Math.random(), p.z - fz * 2.4 + sz * (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 0.8, 2.4 + Math.random() * 1.2, (Math.random() - 0.5) * 0.8, 1.3, 1.1, 6, spraying ? 0.4 : 0.6, spraying ? 0.72 : 0.06);
  // the glow of the fire on the street (one flickering additive sprite per storefront)
  glowOf(p).position.set(p.x - fx * 1.8, y0 + 1.3, p.z - fz * 1.8);
  const gm = glowOf(p).material as T.SpriteMaterial;
  gm.opacity = (spraying ? 0.25 : 0.55) * k * (0.8 + 0.2 * Math.sin(S.time * 17 + p.x) * Math.sin(S.time * 7.3));
}
const GLOW = new Map<string, T.Sprite>();
let glowTex: T.CanvasTexture | null = null;
function glowOf(p: Prop) {
  let g = GLOW.get(p.id);
  if (g) return g;
  if (!glowTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,190,110,1)');
    gr.addColorStop(0.35, 'rgba(255,120,40,0.45)');
    gr.addColorStop(1, 'rgba(255,80,20,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
    glowTex = new T.CanvasTexture(c);
  }
  g = new T.Sprite(new T.SpriteMaterial({ map: glowTex, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false }));
  g.scale.setScalar(9);
  scene.add(g);
  GLOW.set(p.id, g);
  return g;
}

/* ---------------------------------------------------------------- the engine: markings, and water while it sprays */
const RIGGED = new WeakSet<object>();
function markTex() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4f1e8';
  g.fillRect(0, 34, 512, 10);
  g.fillRect(0, 50, 512, 4);
  g.fillStyle = '#ffffff';
  g.font = '900 30px Impact, "Arial Black", sans-serif';
  g.textAlign = 'center';
  g.fillText('MIDTOWN FIRE  ·  RESCUE', 256, 28);
  g.font = '800 18px system-ui, sans-serif';
  g.fillText('EMERGENCY · DIAL 911', 256, 82);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
let markMat: T.MeshBasicMaterial | null = null;
const barMats = [
  new T.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1a10, emissiveIntensity: 0.2, toneMapped: false }),
  new T.MeshStandardMaterial({ color: 0x404040, emissive: 0xffffff, emissiveIntensity: 0.2, toneMapped: false }),
];
// every material here first shows mid-fight: compile them behind the loading screen (core/warmup.ts)
WARM.push(() => {
  const box = new T.BoxGeometry(0.1, 0.1, 0.1);
  const out: T.Object3D[] = [shellMat, rkMat, fragMat, spoonMat, ...Object.values(M), ...barMats].map((m) => new T.Mesh(box, m));
  out.push(new T.Sprite(glowMat), new T.Sprite(motorMat));
  out.push(new T.Mesh(scorchGeo, new T.MeshBasicMaterial({ map: scorchTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, opacity: 1 })));
  return out;
});
function rigEngine(car: any) {
  if (RIGGED.has(car)) return;
  RIGGED.add(car);
  const spec = car.spec;
  const g = new T.Group();
  g.name = 'fireRig';
  // light bar (red and white heads alternating), a ladder rack, a roof cannon
  const H = spec.H,
    L = spec.L,
    W = spec.W || 2;
  for (let i = 0; i < 4; i++) {
    const b = new T.Mesh(new T.BoxGeometry(W * 0.18, 0.09, 0.22), barMats[i % 2]);
    b.position.set(-W * 0.3 + i * W * 0.2, H + 0.06, L * 0.32);
    g.add(b);
  }
  for (const sx of [-W * 0.32, W * 0.32]) {
    const rail = new T.Mesh(new T.BoxGeometry(0.05, 0.05, L * 0.6), M.post);
    rail.position.set(sx, H + 0.12, -L * 0.05);
    g.add(rail);
  }
  for (let i = 0; i < 7; i++) {
    const rung = new T.Mesh(new T.BoxGeometry(W * 0.64, 0.03, 0.03), M.post);
    rung.position.set(0, H + 0.12, -L * 0.32 + i * L * 0.09);
    g.add(rung);
  }
  const mon = new T.Mesh(new T.CylinderGeometry(0.06, 0.08, 0.5, 10).rotateX(Math.PI / 2), M.post);
  mon.position.set(0, H + 0.25, L * 0.12);
  mon.name = 'cannon';
  g.add(mon);
  if (!markMat) markMat = new T.MeshBasicMaterial({ map: markTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
  for (const sx of [-1, 1]) {
    const m = new T.Mesh(new T.PlaneGeometry(L * 0.78, L * 0.78 * 0.1875), markMat);
    m.position.set(sx * (W * 0.5 + 0.01), H * 0.55, -L * 0.05);
    m.rotation.y = sx * Math.PI / 2;
    g.add(m);
  }
  car.root.add(g);
}
// water: one Points cloud of droplets on ballistic arcs
const NW = isTouch ? 220 : 420;
const wp = new Float32Array(NW * 3),
  wv = new Float32Array(NW * 3),
  wl = new Float32Array(NW);
const wgeo = new T.BufferGeometry();
wgeo.setAttribute('position', new T.BufferAttribute(wp, 3));
const water = new T.Points(wgeo, new T.PointsMaterial({ color: 0xd9ecff, size: 0.22, transparent: true, opacity: 0.75, depthWrite: false }));
water.frustumCulled = false;
let wHead = 0,
  wAdded = false;
function spray(dt: number) {
  let any = false;
  const pup = PUPPET_DEBUG.PUP as Map<string, any>;
  for (const e of HV.engines) {
    const p = pup.get('f:' + e.id);
    if (!p) continue;
    rigEngine(p.car);
    // the light bar flashes while it is out on a call
    const on = e.st !== 'back';
    const ph = Math.floor(S.time * 6) % 2;
    barMats[0].emissiveIntensity = on ? (ph ? 9 : 0.4) : 0.2;
    barMats[1].emissiveIntensity = on ? (ph ? 0.4 : 9) : 0.2;
    if (e.st !== 'spray') continue;
    const q = PROPS.find((o) => o.id === e.site);
    if (!q) continue;
    any = true;
    const c = p.car;
    const sx = c.st.x,
      sz = c.st.z,
      sy = groundAt(sx, sz) + c.spec.H + 0.35;
    const tx = q.x - Math.sin(q.yaw) * 2,
      tz = q.z - Math.cos(q.yaw) * 2,
      ty = groundAt(q.x, q.z) + 1.5;
    const d = Math.hypot(tx - sx, tz - sz);
    const T0 = Math.max(0.5, d / 18); // time of flight
    const n = Math.floor((isTouch ? 120 : 240) * dt + Math.random());
    for (let i = 0; i < n; i++) {
      const j = wHead;
      wHead = (wHead + 1) % NW;
      wp[j * 3] = sx;
      wp[j * 3 + 1] = sy;
      wp[j * 3 + 2] = sz;
      const jt = 1 + (Math.random() - 0.5) * 0.12;
      wv[j * 3] = ((tx - sx) / T0) * jt + (Math.random() - 0.5) * 0.6;
      wv[j * 3 + 1] = (ty - sy) / T0 + 0.5 * 9.8 * T0 + (Math.random() - 0.5) * 0.5;
      wv[j * 3 + 2] = ((tz - sz) / T0) * jt + (Math.random() - 0.5) * 0.6;
      wl[j] = T0 * 1.1;
    }
    // steam where it lands
    if (Math.random() < 10 * dt) emit(tx + (Math.random() - 0.5) * 2, ty, tz + (Math.random() - 0.5) * 2, 0, 1.5, 0, 0.6, 0.9, 2.5, 0.35, 0.95);
  }
  for (let i = 0; i < NW; i++) {
    if (wl[i] <= 0) {
      wp[i * 3 + 1] = -100;
      continue;
    }
    wl[i] -= dt;
    wv[i * 3 + 1] -= 9.8 * dt;
    wp[i * 3] += wv[i * 3] * dt;
    wp[i * 3 + 1] += wv[i * 3 + 1] * dt;
    wp[i * 3 + 2] += wv[i * 3 + 2] * dt;
  }
  if (any || water.visible) {
    if (!wAdded) (scene.add(water), (wAdded = true));
    (wgeo.attributes.position as T.BufferAttribute).needsUpdate = true;
    water.visible = any || wl.some((l) => l > 0);
  }
}

/* ---------------------------------------------------------------- map */
function drawMap(ctx: CanvasRenderingContext2D, sc: number, big: boolean) {
  const r0 = (big ? 4.5 : 5) / sc;
  const blink = Math.floor(performance.now() / 400) % 2;
  for (const q of HSITES) {
    const sv = HV.sites[q.id];
    if (!sv || OFF.has(q.id)) continue;
    if (sv.st === 'fire') {
      ctx.fillStyle = blink ? '#ff7a1a' : '#ffcf3f';
      ctx.beginPath();
      ctx.arc(q.x, q.z, r0 * 1.25, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = sv.st === 'ruin' ? '#c9ccd2' : '#e0a040';
      ctx.lineWidth = 2 / sc;
      ctx.beginPath();
      ctx.moveTo(q.x - r0, q.z - r0);
      ctx.lineTo(q.x + r0, q.z + r0);
      ctx.moveTo(q.x + r0, q.z - r0);
      ctx.lineTo(q.x - r0, q.z + r0);
      ctx.stroke();
    }
  }
  // W6: high-rises: a square outline, filled while burning
  for (const q of TOWERS) {
    const sv = HV.sites[q.id];
    if (!sv) continue;
    const r1 = r0 * 1.6;
    if (sv.st === 'fire') {
      ctx.fillStyle = blink ? '#ff5a12' : '#ffcf3f';
      ctx.fillRect(q.x - r1, q.z - r1, r1 * 2, r1 * 2);
    } else {
      ctx.strokeStyle = sv.st === 'ruin' ? '#c9ccd2' : '#e0a040';
      ctx.lineWidth = 2.4 / sc;
      ctx.strokeRect(q.x - r1, q.z - r1, r1 * 2, r1 * 2);
    }
  }
  ctx.fillStyle = '#ff2a2a';
  for (const e of HV.engines) ctx.fillRect(e.x - r0 * 0.6, e.z - r0 * 0.6, r0 * 1.2, r0 * 1.2);
}

/* ---------------------------------------------------------------- the card */
let card: HTMLElement | null = null;
let shown = '',
  dismissed = '',
  lastHtml = '';
let building: { id: string; t0: number } | null = null;
let torching: { id: string; t0: number } | null = null;
function ui() {
  if (card) return;
  card = document.createElement('div');
  card.id = 'hvCard';
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Storefront');
  document.body.append(card);
  card.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
    if (!b || b.disabled) return;
    if (b.dataset.a === 'x') {
      dismissed = shown;
      card!.hidden = true;
    } else if (b.dataset.a === 'build') send({ t: 'havoc', k: 'build', id: b.dataset.id });
    else if (b.dataset.a === 'burn') send({ t: 'havoc', k: 'burn', id: b.dataset.id });
  });
  MINI_EXTRA.push(drawMap);
}
function which() {
  if (!player || !SOLOV.me || DRIVE.phase !== 'foot' || SOLOV.me.st !== 'ACTIVE') return '';
  // W6: a Destroyer gets the card at an intact place too (to set it on fire); high-rises from further off
  const vil = SOLOV.me.side === 'v';
  for (const q of PLACES) {
    if (OFF.has(q.id) || (!HV.sites[q.id] && !vil)) continue;
    if (Math.hypot(player.x - q.x, player.z - q.z) < (q.tower ? 16 : HAVOC.buildR - 1.5)) return q.id;
  }
  return '';
}
function render() {
  const id = which();
  if (id !== shown) shown = id;
  if (!id || id === dismissed) {
    card!.hidden = true;
    if (!id) dismissed = '';
    return;
  }
  card!.hidden = false;
  const q = placeOf(id)!;
  const sv = HV.sites[id] || { st: 'ok' as const, hp: 100, t: 0 };
  const side = SOLOV.me.side;
  const what = q.tower ? 'high-rise' : 'storefront';
  const buildFor = q.tower ? RUIN.towerBuild : HAVOC.buildFor;
  // W6: a Destroyer can set it on fire (intact or damaged): a few seconds on site, then the authority lights it
  const torch = () => {
    if (torching && torching.id === id) {
      const f = Math.min(1, (performance.now() / 1000 - torching.t0) / RUIN.torchFor);
      return `<div class="bar burn"><i style="width:${Math.round(f * 100)}%"></i></div><p class="fine">Pouring the fuel... stay close.</p>`;
    }
    return `<button class="go burn" data-a="burn" data-id="${id}">Set it on fire · ${RUIN.torchFor} s</button><p class="fine">Arson is a crime: the police come. Every place in ruins pushes the city towards the Destroyers; at ${RUIN.fallAt}% it falls.</p>`;
  };
  const head = (t: string) => `<div class="sh"><b>${t}</b><small>${esc(q.name)} · ${esc(q.where)}</small><button data-a="x" aria-label="Close">×</button></div>`;
  let html = '';
  if (sv.st === 'ok') {
    html = head('INTACT') + `<p class="sl">${q.tower ? 'Offices and homes, dozens of floors of them.' : 'Open for business.'}</p>` + torch();
  } else if (sv.st === 'fire') {
    const e = HV.engines.find((o) => o.site === id);
    const left = Math.max(0, Math.ceil((q.tower ? RUIN.towerBurn : HAVOC.burnFor) - (vnow() - (sv.fireT || sv.t))));
    html =
      head('ON FIRE') +
      `<p class="sl">${e ? (e.st === 'spray' ? 'The fire department is putting it out.' : 'A fire engine is on its way.') : 'Burning.'} Stand clear: the fire hurts.</p>` +
      `<p class="fine">Left to burn, it is gutted in ${left} s.</p>`;
  } else {
    const st = sv.st === 'ruin' ? 'GUTTED' : 'DAMAGED';
    if (side === 'h') {
      let act = '';
      if (building && building.id === id) {
        const f = Math.min(1, (performance.now() / 1000 - building.t0) / buildFor);
        act = `<div class="bar"><i style="width:${Math.round(f * 100)}%"></i></div><p class="fine">Rebuilding... stay at the ${what}.</p>`;
      } else act = `<button class="go" data-a="build" data-id="${id}">Rebuild · ${buildFor} s · +$${q.tower ? RUIN.towerPay : HAVOC.buildPay}</button>`;
      html = head(st) + `<p class="sl">${sv.st === 'ruin' ? 'Burned out and boarded up.' : 'Windows out, scorched.'} Heroes put the city back together: the city pays for each rebuild.</p>` + act + `<p class="fine">Paid for ${HAVOC.payDay} rebuilds a day.</p>`;
    } else
      html =
        head(st) +
        `<p class="sl">${sv.st === 'ruin' ? 'Gutted.' : 'Damaged.'} Heroes will try to rebuild it.</p>` +
        (sv.st === 'hit' ? torch() : `<p class="fine">A place you set on fire pays $${HAVOC.wreckPay} when it is gutted (${HAVOC.payDay} a day).</p>`);
  }
  if (html !== lastHtml) {
    card!.innerHTML = html;
    lastHtml = html;
    // nothing to press: on a phone it shrinks to a strip at the top, clear of the fire controls
    card!.classList.toggle('mini', !card!.querySelector('button.go') && !card!.querySelector('.bar'));
  }
}
/** citywar.ts: the authority's answer to a havoc command. */
export function havocResult(c: any, r: any) {
  if (!r.ok) return r.why || '';
  if (c.k === 'build') building = { id: c.id, t0: performance.now() / 1000 };
  if (c.k === 'burn') torching = { id: c.id, t0: performance.now() / 1000 };
  return '';
}

/* ---------------------------------------------------------------- per frame */
let tm = 0;
export function updHavoc(dt: number) {
  updShells(dt);
  for (let i = SCORCH.length - 1; i >= 0; i--) {
    const s = SCORCH[i];
    const left = s.until - S.time;
    if (left < 10) (s.m.material as T.MeshBasicMaterial).opacity = Math.max(0, left / 10);
    if (left <= 0) (drop(s), SCORCH.splice(i, 1));
  }
  if (S.mode !== 'play' || !player) {
    if (card) card.hidden = true;
    return;
  }
  ui();
  buildAnchors();
  updProps(dt);
  spray(dt);
  if (building && (performance.now() / 1000 - building.t0 > RUIN.towerBuild + 2 || HV.sites[building.id] === undefined)) building = null;
  if (torching && (performance.now() / 1000 - torching.t0 > RUIN.torchFor + 2 || (HV.sites[torching.id] && HV.sites[torching.id].st === 'fire'))) torching = null;
  if ((tm -= dt) > 0) return;
  tm = 0.2;
  render();
}

/* ---------------------------------------------------------------- the Activities sheet */
export function havocRows(
  row: (label: string, sub: string, on: (() => void) | null, cls?: string) => void,
  pin: (x: number, z: number, label: string, k: string) => void,
  dist: (x: number, z: number) => number,
  fmtD: (m: number) => string,
) {
  const me = SOLOV.me;
  if (!me) return;
  const bad = PLACES.filter((q) => HV.sites[q.id] && !OFF.has(q.id));
  const fires = bad.filter((q) => HV.sites[q.id].st === 'fire');
  const near = <Q extends { x: number; z: number }>(l: Q[]) => l.reduce<Q | null>((a, q) => (!a || dist(q.x, q.z) < dist(a.x, a.z) ? q : a), null);
  if (me.side === 'h') {
    const todo = near(bad.filter((q) => HV.sites[q.id].st !== 'fire'));
    row(
      `Rebuild the city: ${bad.length} place${bad.length === 1 ? '' : 's'} damaged`,
      todo ? `Nearest: ${todo.name}, ${todo.where} · ${fmtD(dist(todo.x, todo.z))} · +$${todo.tower ? RUIN.towerPay : HAVOC.buildPay}` : fires.length ? `${fires.length} on fire: the fire department is on it` : 'Every storefront and high-rise is in one piece',
      todo ? () => pin(todo.x, todo.z, todo.name, 'build') : null,
      todo ? 'act-go' : 'act-done',
    );
  } else {
    // W6: the torch: any intact place, high-rises included
    const tt = near(PLACES.filter((q) => (!HV.sites[q.id] || HV.sites[q.id].st === 'hit') && !OFF.has(q.id)));
    row(
      'Burn the city down',
      tt ? `Nearest: ${tt.name}${tt.tower ? ' (high-rise)' : ''}, ${tt.where} · ${fmtD(dist(tt.x, tt.z))} · set it on fire on site` : 'Nothing left standing',
      tt ? () => pin(tt.x, tt.z, tt.name, 'wreck') : null,
      tt ? 'act-go' : 'act-done',
    );
    const owns = !!(me.stats && me.stats.shop && Array.isArray(me.stats.shop.guns) && me.stats.shop.guns.includes('gl'));
    const t = near(HSITES.filter((q) => !HV.sites[q.id] && !OFF.has(q.id)));
    row(
      owns ? 'Wreck a storefront (GL-40 in your loadout)' : `Wreck storefronts: a GL-40 is $${fmt(WEAPONS.gl.price)} at a gun store`,
      t ? `Nearest intact: ${t.name}, ${t.where} · ${fmtD(dist(t.x, t.z))} · +$${HAVOC.wreckPay} when it is gutted` : 'Every storefront is already damaged',
      t ? () => pin(t.x, t.z, t.name, 'wreck') : null,
      'act-go',
    );
  }
  if (fires.length) {
    const f = near(fires)!;
    row(`Fire: ${f.name}`, `${f.where} · ${fmtD(dist(f.x, f.z))}`, () => pin(f.x, f.z, 'Fire: ' + f.name, 'fire'), 'act-go');
  }
}
export const HAVOC_DEBUG = { HV, PROPS, OFF, FLY, FIREHOUSES };
