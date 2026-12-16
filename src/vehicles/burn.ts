import { gameAudioOutput } from '../share/audio-bus';
// UI3: a car wrecked in a crash smokes, catches fire and blows up (docs/design/ABADDON_UI_REDESIGN.md).
// The authority decides it (rules.ts vdmg starts the fuse, tickBurn sets off the blast and deals its damage); this
// file only shows it: thick smoke from under the hood that grows darker, flames after a couple of seconds, then the
// blast (a fireball, a shock ring on the road, sparks, a dark smoke burst, a flash, a boom and a shake) and a burned
// shell that keeps burning for a while. No lights are added (a new light recompiles every material mid-game): the
// fireball and flames are bright additive sprites that the bloom pass picks up.
import * as T from 'three';
import { camera, renderer, scene } from '../core/renderer';
import { WARM } from '../core/warmup';
import { S, player } from '../core/state';
import { isTouch } from '../core/util';
import { sfxCtx } from '../combat/guns';
import { emit } from './fx';

type Burnable = { st: { x: number; z: number; yaw: number }; spec: { H: number; L: number; cgFront: number }; root: T.Object3D };
type Burn = { car: Burnable | null; x: number; z: number; t: number; fuse: number; blown: number; vid?: string; local: boolean };
export const BURNS: Burn[] = [];

/* ---------------------------------------------------------------- flames and sparks (one additive Points draw) */
const NF = isTouch ? 120 : 260;
const fp = new Float32Array(NF * 3),
  fs = new Float32Array(NF),
  fa = new Float32Array(NF),
  fk = new Float32Array(NF);
const fv = new Float32Array(NF * 3),
  fl = new Float32Array(NF),
  fage = new Float32Array(NF),
  fg = new Float32Array(NF),
  fgrav = new Float32Array(NF),
  fa0 = new Float32Array(NF);
let fhead = 0,
  flive = 0;
const fgeo = new T.BufferGeometry();
fgeo.setAttribute('position', new T.BufferAttribute(fp, 3).setUsage(T.DynamicDrawUsage));
fgeo.setAttribute('aSize', new T.BufferAttribute(fs, 1).setUsage(T.DynamicDrawUsage));
fgeo.setAttribute('aAlpha', new T.BufferAttribute(fa, 1).setUsage(T.DynamicDrawUsage));
fgeo.setAttribute('aK', new T.BufferAttribute(fk, 1).setUsage(T.DynamicDrawUsage));
/** The flame sprite: painted once on a canvas (no image file): a hot yellow-white root, an orange body that thins and
 *  frays upward, transparent at the tip; noise breaks the outline so overlapping sprites read as one fire. */
function flameTexture() {
  const N = 64,
    cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d')!;
  const img = g.createImageData(N, N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N - 0.5,
        v = (y + 0.5) / N; // 0 top .. 1 bottom
      const w = 0.07 + 0.36 * Math.pow(v, 0.75); // narrow at the top
      const n = Math.sin(x * 0.9 + y * 0.31) * 0.5 + Math.sin(x * 0.37 - y * 0.73) * 0.5;
      const e = Math.abs(u) / w + Math.pow(Math.max(0, v - 0.82) / 0.18, 2) + n * 0.12;
      let a = Math.max(0, 1 - e);
      a = Math.pow(a, 1.3) * Math.min(1, v * 2.2);
      const hot = Math.max(0, 1 - Math.abs(u) / (w * 0.55)) * Math.min(1, v * 1.4);
      const i = (y * N + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = Math.round(120 + 125 * hot);
      img.data[i + 2] = Math.round(30 + 150 * hot * hot);
      img.data[i + 3] = Math.round(255 * a);
    }
  g.putImageData(img, 0, 0);
  const t = new T.CanvasTexture(cv);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
const fmat = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
  uniforms: { uScale: { value: 400 }, uTime: { value: 0 }, uMap: { value: flameTexture() } },
  vertexShader: `attribute float aSize; attribute float aAlpha; attribute float aK; uniform float uScale;
    varying float vA; varying float vK; varying float vSeed;
    void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
      gl_PointSize = aAlpha > 0.0 ? aSize * uScale / max(0.5, -mv.z) : 0.0; vA = aAlpha; vK = aK;
      vSeed = fract(sin(dot(position.xz, vec2(12.9898, 78.233))) * 43758.5453); }`,
  // the sprite, mirrored for half of them and swaying; it reddens and fades as it dies
  fragmentShader: `varying float vA; varying float vK; varying float vSeed; uniform float uTime; uniform sampler2D uMap;
    void main(){ vec2 q = gl_PointCoord;
      if (vSeed > 0.5) q.x = 1.0 - q.x;
      q.x += sin(uTime * 11.0 + vSeed * 30.0 + q.y * 6.0) * 0.05 * (1.0 - q.y);
      vec4 t = texture2D(uMap, q);
      vec3 c = mix(t.rgb, t.rgb * vec3(1.0, 0.45, 0.2), smoothstep(0.35, 1.0, vK));
      float a = t.a * vA;
      gl_FragColor = vec4(c * a * 1.6, a); }`,
});
const flames = new T.Points(fgeo, fmat);
flames.frustumCulled = false;
flames.renderOrder = 4;
function fire(x: number, y: number, z: number, vx: number, vy: number, vz: number, s0: number, g: number, l: number, a: number, grav = 0) {
  const i = fhead;
  fhead = (fhead + 1) % NF;
  fp.set([x, y, z], i * 3);
  fv.set([vx, vy, vz], i * 3);
  fs[i] = s0;
  fg[i] = g;
  fl[i] = l;
  fage[i] = 0;
  fa0[i] = fa[i] = a;
  fgrav[i] = grav;
}
function updFlames(dt: number) {
  flive = 0;
  for (let i = 0; i < NF; i++) {
    if (fa[i] <= 0) continue;
    fage[i] += dt;
    const k = fage[i] / fl[i];
    if (k >= 1) {
      fa[i] = 0;
      continue;
    }
    flive++;
    const drag = Math.pow(fgrav[i] ? 0.6 : 0.35, dt);
    fv[i * 3] *= drag;
    fv[i * 3 + 2] *= drag;
    fv[i * 3 + 1] = fgrav[i] ? fv[i * 3 + 1] - fgrav[i] * dt : fv[i * 3 + 1] * drag + 1.2 * dt; // sparks fall, flames rise
    fp[i * 3] += fv[i * 3] * dt;
    fp[i * 3 + 1] = Math.max(0.05, fp[i * 3 + 1] + fv[i * 3 + 1] * dt);
    fp[i * 3 + 2] += fv[i * 3 + 2] * dt;
    fs[i] = Math.max(0.02, fs[i] + fg[i] * dt);
    fk[i] = k;
    fa[i] = fa0[i] * (1 - k * k) * Math.min(1, fage[i] * 14);
  }
  if (flive || flames.visible) for (const n of ['position', 'aSize', 'aAlpha', 'aK']) (fgeo.attributes[n] as T.BufferAttribute).needsUpdate = true;
  flames.visible = flive > 0;
  fmat.uniforms.uTime.value += dt;
  fmat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(((camera.fov || 60) * Math.PI) / 360));
}

/* ---------------------------------------------------------------- the blast: fireball and shock ring */
const ballMat = new T.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
const ball = new T.Mesh(new T.SphereGeometry(1, 20, 14), ballMat);
const ringMat = new T.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false, side: T.DoubleSide });
const ring = new T.Mesh(new T.RingGeometry(0.9, 1, 64), ringMat);
ring.rotation.x = -Math.PI / 2;
ball.visible = ring.visible = false;
WARM.push(() => [flames, ball, ring]);
let added = false,
  blastT = -1,
  bx = 0,
  bz = 0;

function boomSound(d: number) {
  const ctx = sfxCtx();
  if (!ctx) return;
  const t = ctx.currentTime,
    vol = Math.max(0.05, 0.5 / (1 + d / 25));
  const len = Math.floor(ctx.sampleRate * 1.8);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(1800, t);
  lp.frequency.exponentialRampToValueAtTime(140, t + 1.4);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 1.8);
  src.connect(lp).connect(g).connect(gameAudioOutput(ctx));
  src.start(t);
  // the thump under it
  const o = ctx.createOscillator(),
    og = ctx.createGain();
  o.frequency.setValueAtTime(70, t);
  o.frequency.exponentialRampToValueAtTime(28, t + 0.9);
  og.gain.setValueAtTime(vol * 1.4, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + 1);
  o.connect(og).connect(gameAudioOutput(ctx));
  o.start(t);
  o.stop(t + 1.05);
}
/** The burned shell: every material of the car, cloned so the other cars of that model keep theirs, goes dark. */
function char(c: Burnable) {
  c.root.traverse((o: any) => {
    if (!o.isMesh || o.userData.charred) return;
    o.userData.charred = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const out = mats.map((m: any) => {
      const n = m.clone();
      if (n.color) n.color.multiplyScalar(0.07).offsetHSL(0, -0.6, 0);
      if ('roughness' in n) n.roughness = 1;
      if ('metalness' in n) n.metalness = 0.15;
      if ('clearcoat' in n) n.clearcoat = 0;
      if ('envMapIntensity' in n) n.envMapIntensity = 0.12;
      if ('sheen' in n) n.sheen = 0;
      if (n.emissive) n.emissive.setRGB(0, 0, 0);
      if (n.transparent && n.opacity < 1) n.opacity = 0.15; // the glass is gone
      return n;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
  });
}
function where(b: Burn) {
  if (b.car) {
    b.x = b.car.st.x;
    b.z = b.car.st.z;
  }
  return b;
}
function blow(b: Burn) {
  where(b);
  b.blown = 0.0001;
  blastT = 0;
  bx = b.x;
  bz = b.z;
  ball.position.set(bx, 1.2, bz);
  ring.position.set(bx, 0.08, bz);
  ball.visible = ring.visible = true;
  // the burst: fire outwards and up, sparks that fall, a dark cloud
  // the fireball: a tight cluster of big flame sprites that billows out and up, under a second of light
  for (let i = 0; i < (isTouch ? 32 : 60); i++) {
    const a = Math.random() * Math.PI * 2,
      u = Math.pow(Math.random(), 0.6);
    fire(bx + Math.cos(a) * u, 0.5 + Math.random() * 1.4, bz + Math.sin(a) * u, Math.cos(a) * (2 + 6 * u), 1 + Math.random() * 4.5, Math.sin(a) * (2 + 6 * u), 1 + Math.random() * 1.3, 1.1, 0.3 + Math.random() * 0.45, 0.62);
  }
  for (let i = 0; i < (isTouch ? 24 : 50); i++) {
    const a = Math.random() * Math.PI * 2;
    fire(bx, 1, bz, Math.cos(a) * (6 + Math.random() * 10), 5 + Math.random() * 9, Math.sin(a) * (6 + Math.random() * 10), 0.12, -0.05, 1 + Math.random() * 0.8, 1, 16);
  }
  for (let i = 0; i < (isTouch ? 18 : 30); i++) {
    const a = Math.random() * Math.PI * 2;
    emit(bx + Math.cos(a), 1.5, bz + Math.sin(a), Math.cos(a) * 4, 2 + Math.random() * 3, Math.sin(a) * 4, 1.6, 1.8, 3.5 + Math.random() * 3, 0.6, 0.08);
  }
  if (b.car) char(b.car);
  const d = player ? Math.hypot(player.x - bx, player.z - bz) : 50;
  S.shake = Math.max(S.shake || 0, Math.min(1.2, 14 / (4 + d)));
  boomSound(d);
  if (d < 45) {
    const f = document.getElementById('flash');
    if (f) {
      f.classList.add('boom');
      setTimeout(() => f.classList.remove('boom'), 260);
    }
  }
}

/** A wreck starts burning (the authority's 'burn' event, or a local estimate until it answers). */
export function startBurn(x: number, z: number, car: Burnable | null, fuse = 5, vid?: string, local = false) {
  let b = BURNS.find((q) => (vid && q.vid === vid) || (car && q.car === car) || Math.hypot(where(q).x - x, q.z - z) < 4);
  if (b) {
    // the authority's event came first (no car known then): attach the car that is burning
    if (car && !b.car) b.car = car;
    if (!local) {
      b.local = false;
      b.fuse = b.t + fuse; // the authority's clock wins
      if (vid) b.vid = vid;
    }
    return b;
  }
  b = { car, x, z, t: 0, fuse, blown: 0, vid, local };
  BURNS.push(b);
  return b;
}
/** The authority says it blew up (anywhere in the city: only shown if near enough to see). */
export function boomAt(x: number, z: number, vid?: string) {
  let b = BURNS.find((q) => (vid && q.vid === vid) || Math.hypot(where(q).x - x, q.z - z) < 8);
  if (!b) {
    if (player && Math.hypot(player.x - x, player.z - z) > 300) return;
    b = { car: null, x, z, t: 0, fuse: 0, blown: 0, vid, local: false };
    BURNS.push(b);
  }
  if (!b.blown) blow(b);
}
/** A launcher round bursts (N7): the same blast as a car, with nothing left burning afterwards. */
export function blastAt(x: number, z: number) {
  if (player && Math.hypot(player.x - x, player.z - z) > 300) return;
  const b: Burn = { car: null, x, z, t: 0, fuse: 0, blown: 0, local: false };
  blow(b);
  b.blown = 44; // past the burning shell: gone in a second
  BURNS.push(b);
}
/** One flame sprite somewhere in the world (a storefront on fire, havoc-ui.ts). */
export function flameAt(x: number, y: number, z: number, vx: number, vy: number, vz: number, s0: number, g: number, l: number, a: number) {
  fire(x, y, z, vx, vy, vz, s0, g, l, a);
  flames.visible = true; // so updBurns runs (and adds the Points) on the next frame
}
export function burningCar(c: Burnable | null) {
  return !!c && BURNS.some((b) => b.car === c && !b.blown);
}

export function updBurns(dt: number) {
  dt *= BURN_DEBUG.scale;
  if (!BURNS.length && blastT < 0 && !flames.visible) return;
  if (!added) {
    scene.add(flames, ball, ring);
    added = true;
  }
  for (let i = BURNS.length - 1; i >= 0; i--) {
    const b = where(BURNS[i]);
    b.t += dt;
    const far = player ? Math.hypot(player.x - b.x, player.z - b.z) > 220 : false;
    const H = b.car ? b.car.spec.H : 1.4;
    const yaw = b.car ? b.car.st.yaw : 0;
    const ahead = b.car ? b.car.spec.cgFront + 0.3 : 1.2;
    const hx = b.x + Math.sin(yaw) * ahead,
      hz = b.z + Math.cos(yaw) * ahead;
    if (!b.blown) {
      // before the blast: smoke that thickens and darkens, then flames under the hood
      const k = Math.min(1, b.t / Math.max(0.1, b.fuse));
      if (!far && Math.random() < (8 + 22 * k) * dt)
        emit(hx + (Math.random() - 0.5) * 0.6, H * 0.72, hz + (Math.random() - 0.5) * 0.6, 0, 1.6 + k, 0, 0.35 + 0.3 * k, 0.9 + 0.9 * k, 2.2 + 1.5 * k, 0.22 + 0.3 * k, 0.5 - 0.44 * k);
      if (!far && k > 0.35) {
        const n = Math.floor((30 + 90 * (k - 0.35)) * dt + Math.random());
        for (let j = 0; j < n; j++)
          fire(hx + (Math.random() - 0.5) * 1.1, H * 0.62, hz + (Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 0.3, 1.8 + Math.random(), (Math.random() - 0.5) * 0.3, 0.22 + 0.32 * k * Math.random(), 0.15, 0.4 + Math.random() * 0.35, 0.6);
      }
      // no authority to say so (or it is very late): blow on the local clock
      if (b.t >= b.fuse + (b.local ? 0 : 3)) blow(b);
    } else {
      b.blown += dt;
      // the shell keeps burning, then smoulders
      const k = Math.max(0, 1 - b.blown / 26);
      if (!far) {
        const L = b.car ? b.car.spec.L * 0.42 : 1.6;
        const n = Math.floor(110 * k * dt + Math.random());
        for (let j = 0; j < n; j++) {
          const u = (Math.random() - 0.5) * 2 * L,
            w = (Math.random() - 0.5) * 1.4;
          fire(b.x + Math.sin(yaw) * u + Math.cos(yaw) * w, H * (0.3 + 0.4 * Math.random()), b.z + Math.cos(yaw) * u - Math.sin(yaw) * w, 0, 0.8 + Math.random() * 1.2, 0, 0.35 + 0.5 * k * Math.random(), 0.25, 0.35 + Math.random() * 0.3, 0.6);
        }
      }
      if (!far && Math.random() < (5 + 10 * k) * dt) emit(b.x, H + 0.8, b.z, 0, 2.6, 0, 0.7, 1.6, 5, 0.38 * Math.max(0.3, k), 0.07);
      if (b.blown > 45) BURNS.splice(i, 1);
    }
  }
  if (blastT >= 0) {
    blastT += dt;
    const k = blastT / 0.55;
    // a white-hot core for a split second (the flame sprites carry the rest)
    const kb = blastT / 0.22;
    ball.scale.setScalar(0.6 + 2.2 * Math.min(1, kb));
    ballMat.opacity = Math.max(0, 1 - kb) * 0.85;
    ballMat.color.setRGB(1, 0.85 - 0.3 * Math.min(1, kb), 0.55 - 0.4 * Math.min(1, kb));
    const r = blastT / 0.5;
    ring.scale.setScalar(1 + 13 * (1 - Math.pow(1 - Math.min(1, r), 2)));
    ringMat.opacity = Math.max(0, 1 - r) * 0.55;
    if (k >= 1 && r >= 1) {
      blastT = -1;
      ball.visible = ring.visible = false;
    }
  }
  updFlames(dt);
}
/** For checks in the browser (window.__fl.BURN). */
export const BURN_DEBUG = {
  /** slow motion for screenshots in a software-rendered browser (1 in the game) */
  scale: 1,
  BURNS,
  startBurn,
  boomAt,
  get flames() {
    return flive;
  },
};
