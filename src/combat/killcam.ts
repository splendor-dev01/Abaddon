import { gameAudioOutput } from '../share/audio-bus';
// W1: the bullet camera. When the player's own shot kills someone, or takes them in the head, the moment plays as a
// short cinematic that only the shooter sees: the world slows nearly to a stop, the camera zooms in and rides beside
// the bullet to the target, the target turns to an x-ray (a translucent body with the skeleton glowing through), the
// bone the round strikes flashes and cracks, and the camera pulls back out as the world speeds up again.
//
// The x-ray is stylised and bloodless by design (the owner's rule for this game: no graphic anatomical damage, no
// exposed organs, no gore): glowing bones in a ghost body, a white flash and fracture lines on the struck bone.
//
// Nothing here decides anything. The authority (rules.ts) already decided the hit and the kill before this plays;
// for passers-by the crowd (peds.ts) did. Other players never see it: their world runs at full speed. Tap, click or
// any key skips it; the Settings switch `fl_bulletcam = 0` turns it off.
import * as T from 'three';
import { camera, renderer, scene } from '../core/renderer';
import type { Human } from '../characters/humans';
import { sfxCtx } from './guns';
import { playAt, SND } from './gunsound';

const COOLDOWN = 6; // s between two bullet cameras, so a firefight is not a slideshow
const DUR = 2.45;
export const KC = {
  on: false,
  t: 0,
  scale: 1, // the game's time scale while it plays (main.ts multiplies the simulation step by it)
  last: -99,
  count: 0,
  zone: '',
  /** browser checks only: stop the clock at this point of the cinematic (0 = run) */
  hold: 0,
  enabled: () => {
    try {
      return localStorage.getItem('fl_bulletcam') !== '0';
    } catch (e) {
      return true;
    }
  },
};
type Target = { human: Human | null; pos: () => T.Vector3 };
let tgt: Target | null = null;
const M = new T.Vector3(), // muzzle
  H = new T.Vector3(), // the point struck
  D = new T.Vector3(), // the bullet's direction
  Sd = new T.Vector3(),
  UP = new T.Vector3(0, 1, 0);
let len = 1;
let boneName = 'Spine1';
let fov0 = 60;
const camFrom = new T.Vector3(),
  camTo = new T.Vector3(),
  look = new T.Vector3(),
  _v = new T.Vector3(),
  _w = new T.Vector3();
const qLive = new T.Quaternion(),
  qCine = new T.Quaternion();
const _m4 = new T.Matrix4();

/* ---------------------------------------------------------------- the bullet */
const bullet = new T.Group();
{
  const slug = new T.Mesh(new T.CapsuleGeometry(0.012, 0.03, 4, 8), new T.MeshStandardMaterial({ color: '#c9a24a', metalness: 1, roughness: 0.25 }));
  slug.rotation.x = Math.PI / 2;
  bullet.add(slug);
  // the air it pushes: a pale streak and two expanding wake rings
  const streak = new T.Mesh(
    new T.CylinderGeometry(0.004, 0.014, 1.6, 8, 1, true),
    new T.MeshBasicMaterial({ color: '#fff4d6', transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false }),
  );
  streak.rotation.x = Math.PI / 2;
  streak.position.z = -0.82;
  bullet.add(streak);
  for (let i = 0; i < 2; i++) {
    const r = new T.Mesh(
      new T.RingGeometry(0.03, 0.036, 24),
      new T.MeshBasicMaterial({ color: '#e8f4ff', transparent: true, opacity: 0.35, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false }),
    );
    r.position.z = -0.25 - i * 0.35;
    r.userData.wake = i;
    bullet.add(r);
  }
}
bullet.visible = false;
scene.add(bullet);

/* ---------------------------------------------------------------- the x-ray */
const ghostMat = new T.MeshBasicMaterial({ color: '#1f5d9e', transparent: true, opacity: 0.32, depthWrite: false });
const boneMat = new T.MeshBasicMaterial({ color: '#e6f7ff', transparent: true, opacity: 0.95, depthTest: false, blending: T.AdditiveBlending });
const glowMat = new T.MeshBasicMaterial({ color: '#5fb4ff', transparent: true, opacity: 0.16, depthTest: false, blending: T.AdditiveBlending });
const xray = new T.Group();
xray.visible = false;
xray.renderOrder = 999;
scene.add(xray);
const LINKS: [string, string, number][] = [
  ['Hips', 'Spine', 0.03],
  ['Spine', 'Spine1', 0.028],
  ['Spine1', 'Neck', 0.024],
  ['Neck', 'Head', 0.02],
  ['Spine1', 'LeftShoulder', 0.018],
  ['LeftShoulder', 'LeftArm', 0.02],
  ['LeftArm', 'LeftForeArm', 0.02],
  ['LeftForeArm', 'LeftHand', 0.016],
  ['Spine1', 'RightShoulder', 0.018],
  ['RightShoulder', 'RightArm', 0.02],
  ['RightArm', 'RightForeArm', 0.02],
  ['RightForeArm', 'RightHand', 0.016],
  ['Hips', 'LeftUpLeg', 0.024],
  ['LeftUpLeg', 'LeftLeg', 0.026],
  ['LeftLeg', 'LeftFoot', 0.022],
  ['LeftFoot', 'LeftToeBase', 0.014],
  ['Hips', 'RightUpLeg', 0.024],
  ['RightUpLeg', 'RightLeg', 0.026],
  ['RightLeg', 'RightFoot', 0.022],
  ['RightFoot', 'RightToeBase', 0.014],
];
const cyl = new T.CylinderGeometry(1, 1, 1, 8, 1);
cyl.translate(0, 0.5, 0);
const linkMeshes = LINKS.map(([, , r]) => {
  const g = new T.Group();
  const b = new T.Mesh(cyl, boneMat);
  b.scale.set(r, 1, r);
  const h = new T.Mesh(cyl, glowMat);
  h.scale.set(r * 2.6, 1, r * 2.6);
  b.renderOrder = h.renderOrder = 999;
  g.add(h, b);
  xray.add(g);
  return g;
});
// skull, ribcage and pelvis: the shapes that read as a skeleton at a glance
const skull = new T.Mesh(new T.SphereGeometry(0.095, 16, 12), boneMat);
skull.scale.set(0.9, 1.1, 1);
const skullGlow = new T.Mesh(new T.SphereGeometry(0.13, 12, 10), glowMat);
const ribs = new T.Group();
for (let i = 0; i < 6; i++) {
  const r = new T.Mesh(new T.TorusGeometry(0.13 - Math.abs(i - 2) * 0.012, 0.009, 6, 24, Math.PI * 1.7), boneMat);
  r.rotation.x = Math.PI / 2;
  r.rotation.z = Math.PI * 0.65;
  r.position.y = 0.11 - i * 0.045;
  r.renderOrder = 999;
  ribs.add(r);
}
const pelvis = new T.Mesh(new T.TorusGeometry(0.11, 0.022, 6, 20), boneMat);
pelvis.rotation.x = Math.PI / 2;
for (const m of [skull, skullGlow, pelvis]) m.renderOrder = 999;
xray.add(skull, skullGlow, ribs, pelvis);
// the strike: a flash and fracture lines radiating on the bone
const crack = new T.Group();
{
  const pts: number[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + Math.random() * 0.3;
    let x = 0,
      y = 0;
    for (let k = 0; k < 3; k++) {
      const nx = x + Math.cos(a + (Math.random() - 0.5) * 0.6) * 0.035,
        ny = y + Math.sin(a + (Math.random() - 0.5) * 0.6) * 0.035;
      pts.push(x, y, 0, nx, ny, 0);
      x = nx;
      y = ny;
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
  const lines = new T.LineSegments(g, new T.LineBasicMaterial({ color: '#ffffff', transparent: true, depthTest: false, blending: T.AdditiveBlending }));
  lines.renderOrder = 1000;
  const flash = new T.Mesh(
    new T.SphereGeometry(0.07, 12, 10),
    new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthTest: false, blending: T.AdditiveBlending }),
  );
  flash.renderOrder = 1000;
  crack.add(lines, flash);
}
crack.visible = false;
scene.add(crack);

const saved: { m: T.Mesh; mat: any }[] = [];
function ghost(h: Human, on: boolean) {
  if (on) {
    saved.length = 0;
    h.root.traverse((o: any) => {
      if (o.isMesh && o.visible && !o.userData.blob) {
        saved.push({ m: o, mat: o.material });
        o.material = ghostMat;
      }
    });
  } else {
    for (const s of saved) s.m.material = s.mat;
    saved.length = 0;
  }
}
const _a = new T.Vector3(),
  _b = new T.Vector3();
function poseXray(h: Human) {
  const B = h.bones;
  h.root.updateMatrixWorld(true);
  LINKS.forEach(([p, c], i) => {
    const g = linkMeshes[i];
    const bp = B[p],
      bc = B[c];
    if (!bp || !bc) {
      g.visible = false;
      return;
    }
    g.visible = true;
    bp.getWorldPosition(_a);
    bc.getWorldPosition(_b);
    g.position.copy(_a);
    _v.subVectors(_b, _a);
    const L = _v.length();
    g.scale.set(1, Math.max(0.001, L), 1);
    g.quaternion.setFromUnitVectors(UP, _v.normalize());
  });
  if (B.Head) {
    B.Head.getWorldPosition(_a);
    skull.position.copy(_a).y += 0.09;
    skullGlow.position.copy(skull.position);
  }
  if (B.Spine1) {
    B.Spine1.getWorldPosition(_a);
    ribs.position.copy(_a);
    B.Spine1.getWorldQuaternion(ribs.quaternion);
  }
  if (B.Hips) {
    B.Hips.getWorldPosition(pelvis.position);
  }
}
const ZONE_BONE: Record<string, string> = {
  head: 'Head',
  torso: 'Spine1',
  chest: 'Spine1',
  gut: 'Spine',
  arms: 'RightForeArm',
  arm: 'RightForeArm',
  legs: 'LeftUpLeg',
  leg: 'LeftLeg',
  feet: 'LeftFoot',
};

/* ---------------------------------------------------------------- the screen: letterbox, vignette, label */
let el: HTMLDivElement | null = null;
function screen(on: boolean, label = '') {
  if (!el) {
    el = document.createElement('div');
    el.id = 'kcam';
    el.innerHTML = '<i class="kb t"></i><i class="kb b"></i><i class="kv"></i><b class="kl"></b><span class="ks">Tap to skip</span>';
    document.body.appendChild(el);
    const skip = (e: Event) => {
      if (KC.on && KC.t > 0.25) {
        KC.t = Math.max(KC.t, DUR - 0.45);
        e.stopPropagation();
      }
    };
    el.addEventListener('pointerdown', skip);
    addEventListener('keydown', (e) => KC.on && skip(e), true);
  }
  el.classList.toggle('on', on);
  document.body.classList.toggle('killcam', on);
  (el.querySelector('.kl') as HTMLElement).textContent = label;
}
function xrayScreen(on: boolean) {
  el && el.classList.toggle('xr', on);
}

/* ---------------------------------------------------------------- sound */
function whoosh(dur: number) {
  const c = sfxCtx();
  if (!c) return;
  const t = c.currentTime;
  const n = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
  const d = n.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource();
  s.buffer = n;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 4;
  bp.frequency.setValueAtTime(380, t);
  bp.frequency.exponentialRampToValueAtTime(1600, t + dur * 0.85);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.35, t + dur * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(bp).connect(g).connect(gameAudioOutput(c));
  s.start(t);
}
function heartbeat() {
  const c = sfxCtx();
  if (!c) return;
  for (const at of [0, 0.28]) {
    const t = c.currentTime + at;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(62, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.16);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(at ? 0.35 : 0.5, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(gameAudioOutput(c));
    o.start(t);
    o.stop(t + 0.22);
  }
}
function boneCrack() {
  const c = sfxCtx();
  if (!c) return;
  const t = c.currentTime;
  const n = c.createBuffer(1, Math.floor(c.sampleRate * 0.12), c.sampleRate);
  const d = n.getChannelData(0);
  for (let i = 0; i < d.length; i++) {
    // a cluster of tiny dry snaps
    const k = i / c.sampleRate;
    d[i] = (Math.random() * 2 - 1) * Math.exp(-k * 45) * (Math.random() < 0.08 ? 3 : 1);
  }
  const s = c.createBufferSource();
  s.buffer = n;
  const hp = c.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 1200;
  const g = c.createGain();
  g.gain.value = 0.45;
  s.connect(hp).connect(g).connect(gameAudioOutput(c));
  s.start(t);
}

/* ---------------------------------------------------------------- start and run */
/**
 * Start the bullet camera for the player's shot from `muzzle` into a target. `human` is the target's skinned body
 * (null when it is too far to have one: the cinematic then plays without the x-ray), `pos` gives its current place.
 * Returns false when it did not start (cooling down, switched off, already playing).
 */
export function killCam(muzzle: T.Vector3, human: Human | null, pos: () => T.Vector3, zone: string, label: string): boolean {
  const now = performance.now() / 1000;
  if (KC.on || now - KC.last < COOLDOWN || !KC.enabled()) return false;
  KC.on = true;
  KC.t = 0;
  KC.last = now;
  KC.count++;
  KC.zone = zone;
  tgt = { human, pos };
  boneName = ZONE_BONE[zone] || 'Spine1';
  M.copy(muzzle);
  const b = human && human.bones[boneName];
  if (b) {
    human!.root.updateMatrixWorld(true);
    b.getWorldPosition(H);
  } else H.copy(pos()).y += zone === 'head' ? 1.65 : 1.2;
  D.subVectors(H, M);
  len = Math.max(0.5, D.length());
  D.divideScalar(len);
  Sd.crossVectors(D, UP).normalize();
  if (Sd.lengthSq() < 0.5) Sd.set(1, 0, 0);
  camFrom.copy(camera.position);
  fov0 = camera.fov;
  bullet.visible = false;
  screen(true, label);
  whoosh(1.0);
  return true;
}
/** What the camera looks at while the target is shown: halfway between the point struck and the chest, so the
 * whole body is in the shot whatever was hit. */
function frameBody(out: T.Vector3) {
  const h = tgt && tgt.human;
  const c = h && h.bones.Spine1;
  if (c) c.getWorldPosition(out);
  else out.copy(tgt ? tgt.pos() : H).y += 1.2;
  return out.lerp(H, 0.4);
}
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** Run after the normal camera has been placed (main.ts): `dt` is real time. */
export function updKillCam(dt: number) {
  if (!KC.on) return;
  KC.t += dt;
  if (KC.hold > 0 && KC.t > KC.hold) KC.t = KC.hold;
  const t = KC.t;
  const A = 0.3,
    B = Math.min(1.15, 0.3 + Math.max(0.35, Math.min(0.85, len / 30))),
    C = B + 0.8,
    E = DUR;
  // the world's speed
  KC.scale = t < A ? 1 - ease(t / A) * 0.94 : t < C ? (t < B ? 0.06 : 0.035) : 0.035 + ease((t - C) / (E - C)) * 0.965;
  SND.rate = Math.max(0.35, KC.scale);
  // the live camera (just placed by the game) is the start and the end of the move
  qLive.copy(camera.quaternion);
  _w.copy(camera.position);
  let k = 0; // how much of the cinematic camera is used
  const h = tgt && tgt.human;
  if (t < B) {
    // ride beside the bullet
    const u = ease(Math.max(0, (t - A * 0.4) / (B - A * 0.4))) * 0.985;
    bullet.visible = true;
    bullet.position.copy(M).addScaledVector(D, len * u);
    bullet.quaternion.setFromUnitVectors(_v.set(0, 0, 1), D);
    bullet.children.forEach((c) => {
      if (c.userData.wake !== undefined) c.scale.setScalar(1 + ((t * 6 + c.userData.wake) % 1) * 2.5);
    });
    camTo.copy(bullet.position).addScaledVector(D, -0.9).addScaledVector(Sd, 0.42).addScaledVector(UP, 0.12);
    look.copy(bullet.position).addScaledVector(D, 1.5);
    k = ease(t / A);
  } else if (t < C) {
    // the strike: an orbit round the point hit, the target in x-ray
    if (bullet.visible) {
      bullet.visible = false;
      if (h) {
        ghost(h, true);
        xray.visible = true;
        crack.visible = true;
        xrayScreen(true);
      }
      boneCrack();
      heartbeat();
      playAt('flesh', H.x, H.z, 0.8);
    }
    if (h) {
      poseXray(h);
      const b = h.bones[boneName];
      if (b) b.getWorldPosition(H);
      crack.position.copy(H);
      crack.quaternion.copy(camera.quaternion);
      const f = (t - B) / (C - B);
      crack.scale.setScalar(1 + f * 0.6);
      (crack.children[1] as T.Mesh).scale.setScalar(Math.max(0.01, 1.6 - f * 3));
    } else H.copy(tgt!.pos()).y += 1.2;
    const f = ease((t - B) / (C - B));
    const ang = 0.9 - f * 0.9;
    _v.copy(Sd).multiplyScalar(Math.cos(ang)).addScaledVector(D, -Math.sin(ang)).normalize();
    frameBody(look);
    camTo.copy(look).addScaledVector(_v, 2.9 - f * 0.4).addScaledVector(UP, 0.15);
    k = 1;
    // the world goes dark around the x-ray (the environment sets the exposure every frame; this follows it)
    if (h) renderer.toneMappingExposure *= 0.42;
  } else {
    if (xray.visible || crack.visible) {
      if (h) ghost(h, false);
      xray.visible = false;
      crack.visible = false;
      xrayScreen(false);
    }
    const f = ease((t - C) / (E - C));
    frameBody(look);
    camTo.copy(look).addScaledVector(Sd, 2.9).addScaledVector(UP, 0.2);
    k = 1 - f;
  }
  // blend the cinematic camera over the live one
  _m4.lookAt(camTo, look, UP);
  qCine.setFromRotationMatrix(_m4);
  camera.position.lerpVectors(_w, camTo, k);
  camera.quaternion.slerpQuaternions(qLive, qCine, k);
  const fov = fov0 + (Math.min(fov0, 44) - fov0) * k;
  if (Math.abs(camera.fov - fov) > 0.01) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  if (t >= E) stop();
}
function stop() {
  KC.on = false;
  KC.scale = 1;
  SND.rate = 1;
  bullet.visible = false;
  xray.visible = false;
  crack.visible = false;
  if (tgt && tgt.human) ghost(tgt.human, false);
  tgt = null;
  if (camera.fov !== fov0) {
    camera.fov = fov0;
    camera.updateProjectionMatrix();
  }
  screen(false);
  xrayScreen(false);
}
/** Cancel at once (death, entering a car, leaving play). */
export function cancelKillCam() {
  if (KC.on) stop();
}
