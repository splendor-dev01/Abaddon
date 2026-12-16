import { gameAudioOutput } from '../share/audio-bus';
// W4: what the shields look like and do on screen. The authority (conflict/shields.ts) decides every block; this file
// draws the shields on whoever has one up (from the view's `shu`), the rounds glancing off a gun shield and dropping
// to the street (where they stay), the clang of a fist on a combat shield, and the attacker's pain: they clutch the
// hand (or hop on the foot) that hit it, cry out, and swear at it.
// The cry is synthesized (formant-filtered voice-like buzz) and the words are spoken by the browser's own speech voice
// (Web Speech API): no recorded voice files ship with the game.
import * as T from 'three';
import { camera, scene } from '../core/renderer';
import { S as ST, player } from '../core/state';
import { groundAt } from '../world/district';
import { FIGHTERS } from './fighters';
import { sparkBurst } from './effects';
import { playAt, initGunSound } from './gunsound';
import { sfxCtx } from './guns';

const HERO = 0x3d8bff,
  VIL = 0xc0182a;
/* ---------------------------------------------------------------- the two shields (shared geometry) */
// gun shield: a curved ballistic panel (smoked polycarbonate), rubber edge, viewport band, faction stripe
const gPanel = new T.CylinderGeometry(0.95, 0.95, 0.98, 18, 1, true, -0.31, 0.62);
gPanel.rotateY(Math.PI); // convex face outwards (+Z of the shield's frame)
gPanel.translate(0, 0, 0.95);
const gEdgeV = new T.BoxGeometry(0.028, 0.99, 0.035);
const gEdgeH = new T.BoxGeometry(0.6, 0.028, 0.035);
const gBand = new T.BoxGeometry(0.56, 0.05, 0.012);
const gView = new T.BoxGeometry(0.42, 0.14, 0.01);
// combat shield: a round domed steel shield with a coloured rim and a boss
const cDome = new T.SphereGeometry(0.62, 28, 10, 0, Math.PI * 2, 0, 0.56);
cDome.rotateX(Math.PI / 2);
cDome.translate(0, 0, -0.52);
const cRim = new T.TorusGeometry(0.33, 0.022, 8, 40);
const cBoss = new T.SphereGeometry(0.075, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
cBoss.rotateX(Math.PI / 2);
cBoss.translate(0, 0, 0.1);
const cRing = new T.TorusGeometry(0.17, 0.012, 6, 32);

const glass = new T.MeshStandardMaterial({
  color: 0x1b2433,
  roughness: 0.12,
  metalness: 0.1,
  transparent: true,
  opacity: 0.62,
  side: T.DoubleSide,
  depthWrite: false,
});
const rubber = new T.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.85, metalness: 0 });
const viewM = new T.MeshStandardMaterial({
  color: 0x9fb6cc,
  roughness: 0.05,
  metalness: 0.2,
  transparent: true,
  opacity: 0.35,
});
const steel = new T.MeshStandardMaterial({ color: 0x8d939c, roughness: 0.34, metalness: 0.9 });
const darkSteel = new T.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.5, metalness: 0.85 });
const stripe = {
  h: new T.MeshStandardMaterial({ color: HERO, emissive: HERO, emissiveIntensity: 0.35, roughness: 0.4 }),
  v: new T.MeshStandardMaterial({ color: VIL, emissive: VIL, emissiveIntensity: 0.35, roughness: 0.4 }),
};

function gunShieldMesh(side: string) {
  const g = new T.Group();
  const pan = new T.Mesh(gPanel, glass);
  g.add(pan);
  for (const sx of [-0.295, 0.295]) {
    const e = new T.Mesh(gEdgeV, rubber);
    e.position.set(sx, 0, 0.045);
    g.add(e);
  }
  for (const sy of [-0.49, 0.49]) {
    const e = new T.Mesh(gEdgeH, rubber);
    e.position.set(0, sy, 0.0);
    g.add(e);
  }
  const b = new T.Mesh(gBand, stripe[side === 'v' ? 'v' : 'h']);
  b.position.set(0, -0.2, 0.012);
  g.add(b);
  const vw = new T.Mesh(gView, viewM);
  vw.position.set(0, 0.3, 0.012);
  g.add(vw);
  g.traverse((o: any) => o.isMesh && (o.castShadow = true));
  return g;
}
function combatShieldMesh(side: string) {
  const g = new T.Group();
  g.add(new T.Mesh(cDome, steel));
  const r = new T.Mesh(cRim, stripe[side === 'v' ? 'v' : 'h']);
  r.position.z = 0.002;
  g.add(r);
  const ring = new T.Mesh(cRing, darkSteel);
  ring.position.z = 0.05;
  g.add(ring);
  g.add(new T.Mesh(cBoss, darkSteel));
  g.traverse((o: any) => o.isMesh && (o.castShadow = true));
  return g;
}

type Held = { g: T.Group | null; c: T.Group | null; raise: number; kind: '' | 'g' | 'c'; side: string; flash: number };
const held = new Map<any, Held>();
const _f = new T.Vector3(),
  _l = new T.Vector3(),
  _p = new T.Vector3(),
  _q = new T.Quaternion(),
  _e = new T.Euler(),
  _d = new T.Vector3();
const ease = (u: number) => u * u * (3 - 2 * u);
const all = () => (player ? [player, ...FIGHTERS.filter((f) => f !== player)] : FIGHTERS);

/** Is (x, z) in front of the raised shield of kind k on fighter t? (the same rule the authority uses) */
export function shieldFace(t: any, x: number, z: number, k: 'g' | 'c'): boolean {
  if (!t || t.shu !== k) return false;
  const dx = x - t.x,
    dz = z - t.z,
    d = Math.hypot(dx, dz);
  if (d < 1e-3) return true;
  return (Math.sin(t.yaw) * dx + Math.cos(t.yaw) * dz) / d > (k === 'g' ? 0.1 : -0.17);
}
/** Where a round from (x, z) meets t's gun shield: on its face, about chest height. */
export function shieldPoint(t: any, x: number, z: number, out = new T.Vector3()) {
  const gy = groundAt(t.x, t.z) + (t.y || 0);
  out.set(t.x + Math.sin(t.yaw) * 0.55, gy + 1.0 + (Math.random() - 0.5) * 0.5, t.z + Math.cos(t.yaw) * 0.55);
  // across the panel, a little toward the shooter's line
  const sx = Math.cos(t.yaw),
    sz = -Math.sin(t.yaw);
  out.x += sx * (Math.random() - 0.5) * 0.4;
  out.z += sz * (Math.random() - 0.5) * 0.4;
  void x;
  void z;
  return out;
}

/* ---------------------------------------------------------------- spent rounds on the street */
const SLUGS = 220;
const slugGeo = new T.CylinderGeometry(0.0062, 0.0085, 0.017, 7);
const slugMat = new T.MeshStandardMaterial({ color: 0x9a7a52, roughness: 0.45, metalness: 0.8 });
const slugs = new T.InstancedMesh(slugGeo, slugMat, SLUGS);
slugs.frustumCulled = false;
slugs.count = 0;
slugs.instanceMatrix.setUsage(T.DynamicDrawUsage);
scene.add(slugs);
type Slug = { p: T.Vector3; v: T.Vector3; r: T.Euler; w: T.Vector3; rest: boolean; t: number };
const S: Slug[] = [];
let slugNext = 0;
const _m = new T.Matrix4(),
  _s = new T.Vector3(1, 1, 1);
export const SHIELD_STAT = { rico: 0, slugs: 0, clang: 0, ouch: 0 };
/** A round stopped by a gun shield at p, travelling along dir: sparks, the ricochet whine, and the flattened slug
 *  bouncing off and down to the street, where it stays. */
export function ricochetAt(p: T.Vector3, dir: T.Vector3, nrm?: T.Vector3) {
  SHIELD_STAT.rico++;
  sparkBurst(p.x, p.y, p.z, '#ffa13a', 10, 5.5);
  const ac = sfxCtx();
  if (ac) initGunSound(ac);
  playAt(Math.random() < 0.7 ? 'rico' : 'metal', p.x, p.z, 0.9);
  const n = nrm || _d.copy(dir).multiplyScalar(-1).setY(0).normalize();
  // reflect, lose most of the speed, scatter
  const v = dir.clone().normalize();
  v.addScaledVector(n, -2 * v.dot(n)).multiplyScalar(2.2 + Math.random() * 2.5);
  v.x += (Math.random() - 0.5) * 2.5;
  v.y = 0.8 + Math.random() * 2;
  v.z += (Math.random() - 0.5) * 2.5;
  const s: Slug = {
    p: p.clone().addScaledVector(n, 0.03),
    v,
    r: new T.Euler(Math.random() * 6, Math.random() * 6, 0),
    w: new T.Vector3((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, 0),
    rest: false,
    t: 0,
  };
  if (S.length < SLUGS) S.push(s);
  else S[slugNext] = s;
  slugNext = (slugNext + 1) % SLUGS;
  SHIELD_STAT.slugs = S.length;
}
function updSlugs(dt: number) {
  for (let i = 0; i < S.length; i++) {
    const s = S[i];
    if (!s.rest) {
      s.v.y -= 9.8 * dt;
      s.p.addScaledVector(s.v, dt);
      s.r.x += s.w.x * dt;
      s.r.y += s.w.y * dt;
      const gy = groundAt(s.p.x, s.p.z) + 0.006;
      if (s.p.y < gy) {
        s.p.y = gy;
        if (Math.abs(s.v.y) > 1.2) {
          // a little bounce and a tick on the pavement
          s.v.y = -s.v.y * 0.32;
          s.v.x *= 0.5;
          s.v.z *= 0.5;
          s.w.multiplyScalar(0.5);
        } else {
          s.rest = true;
          s.r.x = Math.PI / 2;
          s.r.z = Math.random() * 6;
        }
      }
    }
    _q.setFromEuler(s.r);
    _m.compose(s.p, _q, _s);
    slugs.setMatrixAt(i, _m);
  }
  slugs.count = S.length;
  slugs.instanceMatrix.needsUpdate = true;
}

/* ---------------------------------------------------------------- the clang, and the attacker's pain */
/** A strike landed on a raised combat shield (predicted for one's own strikes; the authority's 'ouch' confirms). */
export function shieldClang(att: any, tg: any, foot: boolean) {
  SHIELD_STAT.clang++;
  const gy = groundAt(tg.x, tg.z) + (tg.y || 0);
  sparkBurst(
    tg.x + Math.sin(tg.yaw) * 0.45,
    gy + (foot ? 0.9 : 1.25),
    tg.z + Math.cos(tg.yaw) * 0.45,
    '#fff3d6',
    7,
    3.5,
  );
  const ac = sfxCtx();
  if (ac) initGunSound(ac);
  playAt('metal', tg.x, tg.z, 1);
  const h = held.get(tg);
  if (h) h.flash = 1;
  ouch(att, foot);
}
/** The attacker is hurt: clutch the hand (or hop on the foot), a cry and a curse. Once per blow. */
export function ouch(f: any, foot: boolean) {
  if (!f || (f.ouchT || 0) > 1.2) return;
  SHIELD_STAT.ouch++;
  f.ouchT = 1.8;
  f.ouchFoot = foot;
  // the swing in progress finishes (it already landed); no new one starts while it hurts (attacks.startAttack)
  if (f === player) ST.shake = Math.max(ST.shake || 0, 0.12);
  const d = Math.hypot(f.x - camera.position.x, f.z - camera.position.z);
  if (d < 40) voice(f, Math.max(0.15, 1 - d / 40));
}
let lastVoice = 0;
function voice(f: any, vol: number) {
  const c = sfxCtx();
  const now = performance.now();
  if (now - lastVoice < 900) return;
  lastVoice = now;
  const fem = !!(f.skin && (f.skin.gd === 'f' || f.skin.g === 'f'));
  if (c) cry(c, vol, fem);
  // the words, in the browser's own speech voice, low and strained
  try {
    const ss = (window as any).speechSynthesis;
    if (ss && typeof SpeechSynthesisUtterance !== 'undefined') {
      setTimeout(() => {
        const u = new SpeechSynthesisUtterance('Aah! W T F, bro!');
        u.pitch = fem ? 0.9 : 0.55;
        u.rate = 0.92;
        u.volume = Math.min(1, vol);
        ss.cancel();
        ss.speak(u);
      }, 420);
    }
  } catch {
    /* no speech voice on this device: the cry alone */
  }
}
/** A pained cry: a voice-like buzz (glottal pulse train) through vowel formants for "aah", pitch sliding up then
 *  breaking down, with a rough tremble. */
function cry(c: AudioContext, vol: number, fem: boolean) {
  const t0 = c.currentTime + 0.02;
  const dur = 0.55;
  const o = c.createOscillator();
  o.type = 'sawtooth';
  const f0 = fem ? 330 : 170;
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.linearRampToValueAtTime(f0 * 1.55, t0 + 0.12);
  o.frequency.linearRampToValueAtTime(f0 * 1.2, t0 + 0.32);
  o.frequency.exponentialRampToValueAtTime(f0 * 0.75, t0 + dur);
  const lfo = c.createOscillator(),
    lg = c.createGain();
  lfo.frequency.value = 9;
  lg.gain.value = f0 * 0.05;
  lfo.connect(lg).connect(o.frequency);
  const out = c.createGain();
  out.gain.setValueAtTime(0, t0);
  out.gain.linearRampToValueAtTime(0.32 * vol, t0 + 0.03);
  out.gain.setValueAtTime(0.32 * vol, t0 + 0.3);
  out.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  // vowel "ah": formants near 800, 1150, 2900 Hz (higher for a higher voice)
  const fm = fem ? [950, 1400, 3000] : [760, 1150, 2700];
  const gains = [1, 0.6, 0.25];
  fm.forEach((fq, i) => {
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = fq;
    bp.Q.value = 7;
    const g = c.createGain();
    g.gain.value = gains[i] * 3;
    o.connect(bp).connect(g).connect(out);
  });
  // breath noise
  const nb = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const ch = nb.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * 0.25;
  const ns = c.createBufferSource();
  ns.buffer = nb;
  const nf = c.createBiquadFilter();
  nf.type = 'bandpass';
  nf.frequency.value = 1500;
  nf.Q.value = 0.8;
  ns.connect(nf).connect(out);
  out.connect(gameAudioOutput(c));
  o.start(t0);
  lfo.start(t0);
  ns.start(t0);
  o.stop(t0 + dur + 0.05);
  lfo.stop(t0 + dur + 0.05);
  ns.stop(t0 + dur + 0.05);
}

/* ---------------------------------------------------------------- per frame */
export function updShieldFx(dt: number) {
  updSlugs(dt);
  for (const f of all()) {
    if (!f || !f.rig) continue;
    if ((f.ouchT || 0) > 0) f.ouchT -= dt;
    let h = held.get(f);
    const want = f.dead > 0 || f.hideArrest || !f.rig.root.visible ? '' : f.shu || '';
    if (!h) {
      if (!want) continue;
      h = { g: null, c: null, raise: 0, kind: '', side: f.side, flash: 0 };
      held.set(f, h);
    }
    if (want) h.kind = want;
    h.raise = Math.max(0, Math.min(1, h.raise + (want ? dt / 0.22 : -dt / 0.3)));
    f.shRaise = h.kind ? ease(h.raise) : 0;
    f.shKind = h.kind;
    if (h.kind === 'g' && !h.g) scene.add((h.g = gunShieldMesh(f.side)));
    if (h.kind === 'c' && !h.c) scene.add((h.c = combatShieldMesh(f.side)));
    const m = h.kind === 'g' ? h.g : h.kind === 'c' ? h.c : null;
    const other = h.kind === 'g' ? h.c : h.g;
    if (other) other.visible = false;
    if (!m) continue;
    m.visible = h.raise > 0.01;
    if (!m.visible) {
      if (!want) h.kind = '';
      continue;
    }
    // from the hip (slung, edge-on) to the front of the body
    const r = f.shRaise;
    const gy = groundAt(f.x, f.z) + (f.y || 0);
    _f.set(Math.sin(f.yaw), 0, Math.cos(f.yaw));
    _l.set(_f.z, 0, -_f.x); // the character's left
    if (h.kind === 'g') {
      _p.set(f.x, gy, f.z)
        .addScaledVector(_f, 0.12 + 0.4 * r)
        .addScaledVector(_l, 0.32 - 0.24 * r);
      _p.y += 0.62 + 0.42 * r;
      m.position.copy(_p);
      _e.set(-0.06 * r, f.yaw - (1 - r) * 1.4, (1 - r) * 0.3, 'YXZ');
    } else {
      _p.set(f.x, gy, f.z)
        .addScaledVector(_f, 0.1 + 0.34 * r)
        .addScaledVector(_l, 0.3 - 0.14 * r);
      _p.y += 0.85 + 0.38 * r;
      m.position.copy(_p);
      _e.set(-0.12 * r, f.yaw - (1 - r) * 1.5 + 0.18 * r, 0.25 * (1 - r), 'YXZ');
    }
    m.quaternion.setFromEuler(_e);
    // a struck shield flashes for a moment
    if (h.flash > 0) {
      h.flash = Math.max(0, h.flash - dt * 4);
      m.position.addScaledVector(_f, -0.04 * h.flash);
    }
  }
}

/* ---------------------------------------------------------------- the body (pose.ts calls this every frame) */
const _up = new T.Vector3(0, 1, 0);
/** The left arm holds the shield up; a hurt attacker clutches the hand or the foot that hit it. `side` is the
 *  character's left axis in world space. */
export function shieldPose(h: any, f: any, side: T.Vector3) {
  const r = f.shRaise || 0;
  if (r > 0.01) {
    if (f.shKind === 'g') {
      h.addWorldRot('LeftArm', side, -1.05 * r);
      h.addWorldRot('LeftForeArm', _up, -0.95 * r);
      h.addWorldRot('LeftHand', side, -0.4 * r);
      h.addWorldRot('Spine1', side, 0.08 * r);
    } else {
      h.addWorldRot('LeftArm', side, -1.2 * r);
      h.addWorldRot('LeftForeArm', _up, -1.25 * r);
      h.addWorldRot('LeftForeArm', side, -0.35 * r);
      h.addWorldRot('Spine1', side, 0.1 * r);
    }
  }
  const t = f.ouchT || 0;
  if (t > 0) {
    // in fast, out slow; the body shakes with it
    const u = 1 - t / 1.8;
    const k = u < 0.1 ? u / 0.1 : t < 0.5 ? t / 0.5 : 1;
    const shake = Math.sin(performance.now() / 32) * 0.05 * k;
    if (f.ouchFoot) {
      h.addWorldRot('Spine', side, 0.45 * k);
      h.addWorldRot('Spine1', side, 0.2 * k);
      h.addWorldRot('RightUpLeg', side, -0.75 * k);
      h.addWorldRot('RightLeg', side, 1.25 * k);
      h.addWorldRot('RightArm', side, -0.55 * k);
      h.addWorldRot('LeftArm', side, -0.5 * k);
      h.addWorldRot('Neck', side, 0.25 * k);
      h.addWorldRot('Spine', _up, shake);
    } else {
      h.addWorldRot('Spine', side, 0.42 * k);
      h.addWorldRot('Spine1', side, 0.22 * k);
      h.addWorldRot('Neck', side, 0.35 * k);
      // the hurt (right) hand comes in to the chest; the left hand cups it
      h.addWorldRot('RightArm', side, -0.75 * k);
      h.addWorldRot('RightForeArm', _up, 1.35 * k);
      h.addWorldRot('RightHand', side, 0.5 * k + shake * 3);
      h.addWorldRot('LeftArm', side, -0.85 * k);
      h.addWorldRot('LeftForeArm', _up, -1.4 * k);
      h.addWorldRot('Spine', _up, shake);
      h.addWorldRot('Head', _up, -shake * 2);
    }
  }
}
