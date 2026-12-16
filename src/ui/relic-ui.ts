import { gameAudioOutput } from '../share/audio-bus';
// W8: the Dawnstone on screen. The authority (relic.ts) decides who raises it and what it restores; this draws it:
//  - the stone button beside the weapon slots (key 5) with the number carried, and the ring that fills while it is
//    held up (press again to lower it)
//  - whoever raises one: both arms up, the carved stone above their head kindling from dull sandstone to gold, a ring of
//    glyphs turning on the ground, motes rising, a shaft of light climbing into the sky, a rising choir
//  - when it completes: a flash, a bell, and a wall of golden light rolling out across the city to the edge of what is
//    restored, motes thrown up all along it (the mended buildings and the cleared scars come with the next view)
//  - when it is broken off: the stone gutters out
import * as T from 'three';
import { camera, scene } from '../core/renderer';
import { WARM } from '../core/warmup';
import { S, player } from '../core/state';
import { isTouch } from '../core/util';
import { groundAt } from '../world/district';
import { FIGHTERS } from '../combat/fighters';
import { sfxCtx } from '../combat/guns';
import { RELIC } from '../conflict/relic';
import { cwToast, cwBanner } from '../conflict/cwui';
import { DRIVE } from '../vehicles/drive';
import { SOLOV } from './solo-ui';

const send = (c: any) => DRIVE.send && DRIVE.send(c);
const vnow = () => SOLOV.now + (performance.now() / 1000 - SOLOV.at);

/* ---------------------------------------------------------------- the button */
const ICON =
  '<svg viewBox="0 0 24 24"><path d="M12 2.5l5.5 5-2 11.5h-7l-2-11.5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9.5 9h5M10 12.5h4M10.5 16h3" stroke="currentColor" stroke-width="1.2" opacity=".75"/><path d="M12 0.5v1.4M4 5l1.2.9M20 5l-1.2.9" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
let bar: HTMLElement | null = null,
  btn: HTMLButtonElement | null = null;
let mine = { n: 0, rk: 0, at: -1e9 };
function build() {
  if (bar) return true;
  const root = document.getElementById('gunHud');
  if (!root) return false;
  bar = document.createElement('div');
  bar.id = 'relicBar';
  btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sh-b';
  btn.title = 'Raise the Dawnstone (5)';
  btn.innerHTML = `<i class="rg"></i>${ICON}<b></b><em>5</em>`;
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    press();
  });
  bar.appendChild(btn);
  root.prepend(bar);
  addEventListener('keydown', (e) => {
    if (S.mode !== 'play' || e.repeat || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    // every letter is taken (U buys a life and opens the showroom); 5 is free outside the dance picker
    const dn = document.getElementById('danceSheet');
    if (e.code === 'Digit5' && !(dn && !dn.hidden)) press();
  });
  return true;
}
function press() {
  if (mine.rk) return send({ t: 'relic', k: 'lower' });
  if (mine.n <= 0) return cwToast('You have no Dawnstone. Wexley & Thorne Antiquities sell them.');
  const wait = Math.ceil(RELIC.cool - (vnow() - mine.at));
  if (wait > 0) return cwToast(`The stone is still dim. Wait ${wait} s.`);
  send({ t: 'relic', k: 'raise' });
}
/** citywar.ts, every frame: the stones this player carries and whether they are raising one (the authority's). */
export function updRelicUi(me: any) {
  if (!build() || !bar || !btn) return;
  mine = { n: Math.max(0, Math.floor(Number(me && me.relic) || 0)), rk: (me && me.rk) || 0, at: me && me.relicAt != null ? me.relicAt : -1e9 };
  bar.hidden = (mine.n <= 0 && !mine.rk) || S.mode !== 'play' || !me || me.st !== 'ACTIVE' || me.side !== 'h';
  (btn.querySelector('b') as HTMLElement).textContent = mine.rk ? 'Lower' : '×' + mine.n;
  const k = mine.rk ? Math.min(1, (vnow() - mine.rk) / RELIC.chant) : 0;
  btn.classList.toggle('on', !!mine.rk);
  (btn.querySelector('.rg') as HTMLElement).style.setProperty('--k', (k * 360).toFixed(0) + 'deg');
}
/** citywar.ts: the authority refused (online the answer comes later). */
export function relicResult(c: any, r: any) {
  if (r && !r.ok && r.why) cwToast(r.why);
}

/* ---------------------------------------------------------------- the stone and its light */
let runeTex: T.CanvasTexture | null = null;
function runes() {
  if (runeTex) return runeTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#fff';
  g.lineWidth = 3;
  g.lineCap = 'round';
  // carved marks: a band of made-up glyphs (strokes, dots and arcs) round the stone
  let sd = 11;
  const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 14; i++) {
    const x = 10 + i * 17.5,
      y = 40;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.5) * 10, y + 20 + r() * 20);
    if (r() > 0.4) (g.moveTo(x - 4, y + 18), g.lineTo(x + 6, y + 14 + r() * 8));
    if (r() > 0.5) g.arc(x, y + 32, 4, 0, Math.PI * (1 + r()));
    g.stroke();
    if (r() > 0.6) (g.beginPath(), g.arc(x + 4, y - 8, 2, 0, 7), g.fill());
  }
  g.fillStyle = '#fff';
  g.fillRect(0, 10, 256, 3);
  g.fillRect(0, 112, 256, 3);
  runeTex = new T.CanvasTexture(c);
  runeTex.wrapS = T.RepeatWrapping;
  return runeTex;
}
let ringTex: T.CanvasTexture | null = null;
function ringTexture() {
  if (ringTex) return ringTex;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.translate(256, 256);
  g.strokeStyle = 'rgba(255,220,140,1)';
  g.fillStyle = 'rgba(255,220,140,1)';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(0, 0, 240, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 3;
  g.beginPath();
  g.arc(0, 0, 200, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(0, 0, 120, 0, Math.PI * 2);
  g.stroke();
  // glyphs between the rings, and spokes
  for (let i = 0; i < 24; i++) {
    g.save();
    g.rotate((i / 24) * Math.PI * 2);
    g.fillRect(-2, -236, 4, 30);
    g.beginPath();
    g.arc(0, -180 + (i % 3) * 6, 6 + (i % 2) * 3, 0, Math.PI * (i % 2 ? 2 : 1.2));
    g.stroke();
    if (i % 3 === 0) g.fillRect(-1.5, -196, 3, 76);
    g.restore();
  }
  for (let i = 0; i < 6; i++) {
    g.save();
    g.rotate((i / 6) * Math.PI * 2);
    g.beginPath();
    g.moveTo(0, -120);
    g.lineTo(104, 60);
    g.stroke();
    g.restore();
  }
  ringTex = new T.CanvasTexture(c);
  return ringTex;
}
let glowTex: T.CanvasTexture | null = null;
function glow() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,250,225,1)');
  gr.addColorStop(0.3, 'rgba(255,214,120,0.6)');
  gr.addColorStop(1, 'rgba(255,170,60,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  glowTex = new T.CanvasTexture(c);
  return glowTex;
}
const add = (m: T.Material) => Object.assign(m, { blending: T.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false });

/** The shaft of light: bright down its middle and soft at its edges (seen from any side), fading out as it climbs. */
function shaftMat() {
  return new T.ShaderMaterial({
    uniforms: { uOp: { value: 0 }, uCol: { value: new T.Color(1, 0.78, 0.42) } },
    vertexShader: `varying vec2 vUv; varying float vRim;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vRim = abs(dot(n, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float uOp; uniform vec3 uCol; varying vec2 vUv; varying float vRim;
      void main() {
        float core = pow(vRim, 2.5);
        float h = pow(1.0 - vUv.y, 1.4) * smoothstep(0.0, 0.012, vUv.y);
        gl_FragColor = vec4(uCol * (0.6 + core * 0.8), core * h * uOp);
      }`,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    toneMapped: false,
  });
}
/** One raising: the stone, the ground ring, the shaft, motes. No PointLight: adding one changes the scene's light
 *  count, which makes three.js recompile every lit material (a multi-second stall); the additive ring and halo light it. */
type Raise = { by: string; x: number; z: number; t0: number; g: T.Group; stone: T.Mesh; halo: T.Sprite; ring: T.Mesh; shaft: T.Mesh; motes: T.Points; mv: Float32Array; end: number; ok: boolean; snd: any };
const RAISES = new Map<string, Raise>();
// the raising and the wave compile behind the loading screen (core/warmup.ts), not on the first raise
WARM.push(() => {
  const r = makeRaise('', 0, 0, 0, true);
  scene.remove(r.g);
  const pg = new T.BufferGeometry();
  pg.setAttribute('position', new T.BufferAttribute(new Float32Array(3), 3));
  return [
    r.g,
    new T.Mesh(new T.RingGeometry(0.86, 1, 8, 1), add(new T.MeshBasicMaterial({ color: 0xffb648, opacity: 0.9, side: T.DoubleSide }))),
    new T.Points(pg, add(new T.PointsMaterial({ map: glow(), color: 0xffc860, size: 2.2, opacity: 1, sizeAttenuation: true }))),
  ];
});
function makeRaise(by: string, x: number, z: number, t0: number, quiet = false): Raise {
  const g = new T.Group();
  const stoneMat = new T.MeshStandardMaterial({ color: 0x8c7451, roughness: 0.85, metalness: 0.05, emissive: 0xffc35a, emissiveMap: runes(), emissiveIntensity: 0 });
  const geo = new T.CylinderGeometry(0.09, 0.13, 0.36, 8, 1);
  const stone = new T.Mesh(geo, stoneMat);
  stone.castShadow = true;
  const cap = new T.Mesh(new T.OctahedronGeometry(0.1, 0), stoneMat);
  cap.position.y = 0.22;
  cap.scale.set(0.95, 0.7, 0.95);
  stone.add(cap);
  const halo = new T.Sprite(add(new T.SpriteMaterial({ map: glow(), color: 0xffe2a0, opacity: 0 })) as T.SpriteMaterial);
  const ring = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), add(new T.MeshBasicMaterial({ map: ringTexture(), color: 0xffd27a, opacity: 0, side: T.DoubleSide })));
  ring.renderOrder = 2;
  const shaft = new T.Mesh(new T.CylinderGeometry(0.6, 1.6, 1, 24, 1, true).translate(0, 0.5, 0), shaftMat());
  const n = isTouch ? 70 : 160;
  const mv = new Float32Array(n * 4); // x, y, z, speed
  const mg = new T.BufferGeometry();
  mg.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3).setUsage(T.DynamicDrawUsage));
  const motes = new T.Points(mg, add(new T.PointsMaterial({ map: glow(), color: 0xffe6a8, size: 0.35, opacity: 0, sizeAttenuation: true })));
  motes.frustumCulled = false;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.3,
      r = 0.6 + Math.random() * 4.5;
    mv.set([Math.cos(a) * r, Math.random() * 6, Math.sin(a) * r, 0.6 + Math.random() * 1.8], i * 4);
  }
  g.add(stone, halo, ring, shaft, motes);
  scene.add(g);
  return { by, x, z, t0, g, stone, halo, ring, shaft, motes, mv, end: 0, ok: false, snd: quiet ? null : choir(x, z) };
}
function dropRaise(r: Raise) {
  scene.remove(r.g);
  r.g.traverse((o: any) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material && o.material.map !== runeTex && o.material.map !== ringTex) o.material.dispose();
  });
  if (r.snd) r.snd.stop();
}
/** Who is raising one (the view's rk on each player). */
const who = (id: string) => (id === (player as any)?.cw ? player : FIGHTERS.find((f: any) => f.cw === id || f.netId === id)) as any;
let seen = new Set<string>();
/** citywar.ts, every view: start a raising for every player holding a stone up. */
export function setRelic(v: any) {
  const now = new Set<string>();
  for (const [id, p] of Object.entries<any>((v && v.players) || {})) {
    if (!p.rk) continue;
    now.add(id);
    if (!RAISES.has(id)) RAISES.set(id, makeRaise(id, p.x, p.z, p.rk));
  }
  // ones that stopped without an event yet: let them gutter out
  for (const [id, r] of RAISES) if (!now.has(id) && !r.end) r.end = performance.now() / 1000;
  seen = now;
}
/** citywar.ts: relic events (raise, stop, fail, done). */
export function relicEvent(e: any) {
  const a = e.a || {};
  const r = RAISES.get(e.by);
  if (a.st === 'done') {
    if (r) ((r.ok = true), (r.end = performance.now() / 1000));
    wave(e.x, e.z, a.r || RELIC.r);
    cwBanner('The Dawnstone', e.m, 'h');
    return;
  }
  if ((a.st === 'fail' || a.st === 'stop') && r && !r.end) r.end = performance.now() / 1000;
  if (a.st === 'fail' && e.by === (player as any)?.cw) cwToast(e.m);
}

/* ---------------------------------------------------------------- the wave */
type Wave = { x: number; z: number; r: number; t0: number; ring: T.Mesh; dome: T.Mesh; motes: T.Points; mp: Float32Array; mv: Float32Array };
const WAVES: Wave[] = [];
const WAVE_T = 3.2;
/** Checks only: hold every wave at this point of its run (0..1); -1 lets them run. */
const DBG = { u: -1 };
function wave(x: number, z: number, r: number) {
  const y = groundAt(x, z);
  const ring = new T.Mesh(new T.RingGeometry(0.86, 1, 96, 1).rotateX(-Math.PI / 2), add(new T.MeshBasicMaterial({ color: 0xffb648, opacity: 0.9, side: T.DoubleSide })));
  ring.position.set(x, y + 0.4, z);
  const dome = new T.Mesh(new T.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), add(new T.MeshBasicMaterial({ color: 0xffa838, opacity: 0.35, side: T.DoubleSide })));
  dome.position.set(x, y, z);
  const n = isTouch ? 160 : 400;
  const mp = new Float32Array(n * 3),
    mv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) ((mv[i * 2] = Math.random() * 6.3), (mv[i * 2 + 1] = Math.random()));
  const mg = new T.BufferGeometry();
  mg.setAttribute('position', new T.BufferAttribute(mp, 3).setUsage(T.DynamicDrawUsage));
  const motes = new T.Points(mg, add(new T.PointsMaterial({ map: glow(), color: 0xffc860, size: 2.2, opacity: 1, sizeAttenuation: true })));
  motes.frustumCulled = false;
  scene.add(ring, dome, motes);
  WAVES.push({ x, z, r, t0: performance.now() / 1000, ring, dome, motes, mp, mv });
  // the moment it goes: a flash on screen, the ground shakes, a bell
  const near = player ? Math.hypot(player.x - x, player.z - z) : 1e9;
  if (near < r * 1.3) {
    flash();
    S.shake = Math.max(S.shake || 0, near < 40 ? 0.5 : 0.25);
  }
  bell(x, z);
}
let fl: HTMLElement | null = null;
function flash() {
  if (!fl) {
    fl = document.createElement('div');
    fl.id = 'relicFlash';
    document.body.appendChild(fl);
  }
  fl.classList.remove('go');
  void fl.offsetWidth;
  fl.classList.add('go');
}

/* ---------------------------------------------------------------- per frame */
const _x = new T.Vector3();
export function updRelic(dt: number) {
  const now = performance.now() / 1000;
  for (const [id, r] of RAISES) {
    const f = who(id);
    const held = !r.end;
    // the stone over the raiser's head (or where the raising started, if they are not drawn)
    const px = f ? f.x : r.x,
      pz = f ? f.z : r.z,
      gy = groundAt(px, pz);
    if (f) f.relicUp = held ? Math.min(1, (f.relicUp || 0) + dt * 3) : 0;
    const age = Math.max(0, vnow() - r.t0);
    const k = held ? Math.min(1, age / RELIC.chant) : 0;
    const fade = r.end ? Math.max(0, 1 - (now - r.end) / (r.ok ? 1.2 : 0.8)) : 1;
    if (r.end && fade <= 0) {
      dropRaise(r);
      RAISES.delete(id);
      continue;
    }
    const lift = f ? f.relicUp || 0 : 1;
    r.stone.position.set(px, gy + 1.95 + 0.42 * lift + Math.sin(now * 2) * 0.03 * k, pz);
    r.stone.rotation.y += dt * (0.4 + k * 3);
    const m = r.stone.material as T.MeshStandardMaterial;
    m.emissiveIntensity = (held ? 0.3 + k * 4 : (r.ok ? 4 : 1) * fade) * (0.85 + 0.15 * Math.sin(now * 9));
    (m.emissiveMap as T.Texture).offset.x += dt * 0.15;
    r.halo.position.copy(r.stone.position);
    r.halo.scale.setScalar(0.6 + k * 2.8 + (r.ok ? (1 - fade) * 8 : 0));
    (r.halo.material as T.SpriteMaterial).opacity = (0.25 + k * 0.75) * fade;
    // the glyph ring on the ground, growing and turning faster as it builds
    r.ring.position.set(px, gy + 0.05, pz);
    r.ring.scale.setScalar(2 + k * 7);
    r.ring.rotation.y -= dt * (0.3 + k * 1.6);
    (r.ring.material as T.MeshBasicMaterial).opacity = Math.min(1, k * 2) * 0.85 * fade;
    // the shaft of light: climbs from the stone into the sky in the last half
    const sk = Math.max(0, (k - 0.35) / 0.65);
    r.shaft.position.set(px, gy + 2.2, pz);
    r.shaft.scale.set(0.4 + sk * 0.8, 0.01 + sk * 260, 0.4 + sk * 0.8);
    (r.shaft.material as T.ShaderMaterial).uniforms.uOp.value = sk * 0.8 * fade * (0.85 + 0.15 * Math.sin(now * 15));
    // motes drawn up the column
    const pos = r.motes.geometry.attributes.position as T.BufferAttribute;
    const n = pos.count;
    for (let i = 0; i < n; i++) {
      let y = r.mv[i * 4 + 1] + dt * r.mv[i * 4 + 3] * (1 + k * 3);
      if (y > 9) y = 0;
      r.mv[i * 4 + 1] = y;
      const pull = 1 - Math.min(1, y / 9) * k;
      pos.setXYZ(i, px + r.mv[i * 4] * pull, gy + y, pz + r.mv[i * 4 + 2] * pull);
    }
    pos.needsUpdate = true;
    (r.motes.material as T.PointsMaterial).opacity = Math.min(1, k * 1.5) * fade;
    if (r.snd) r.snd.k(k, held);
  }
  for (let i = WAVES.length - 1; i >= 0; i--) {
    const w = WAVES[i];
    const u = DBG.u >= 0 ? DBG.u : (now - w.t0) / WAVE_T;
    if (u >= 1) {
      scene.remove(w.ring, w.dome, w.motes);
      for (const o of [w.ring, w.dome, w.motes]) (o.geometry.dispose(), (o.material as T.Material).dispose());
      WAVES.splice(i, 1);
      continue;
    }
    // fast at first, easing out at the edge of what it restores
    const e = 1 - Math.pow(1 - u, 2.4);
    const R = 2 + e * w.r;
    w.ring.scale.set(R, 1, R);
    (w.ring.material as T.MeshBasicMaterial).opacity = 0.95 * (1 - u * u);
    w.dome.scale.set(R, Math.min(60, R * 0.35), R);
    (w.dome.material as T.MeshBasicMaterial).opacity = 0.28 * (1 - u);
    // motes thrown up along the front
    const n = w.mv.length / 2;
    for (let j = 0; j < n; j++) {
      const a = w.mv[j * 2],
        h = w.mv[j * 2 + 1];
      const rr = R * (0.94 + h * 0.06);
      const x = w.x + Math.cos(a) * rr,
        z = w.z + Math.sin(a) * rr;
      w.mp[j * 3] = x;
      w.mp[j * 3 + 1] = groundAt(x, z) + 1 + h * 12 * (1 - u) + u * 6;
      w.mp[j * 3 + 2] = z;
    }
    (w.motes.geometry.attributes.position as T.BufferAttribute).needsUpdate = true;
    (w.motes.material as T.PointsMaterial).opacity = 1 - u;
  }
}

/* ---------------------------------------------------------------- sound (synthesised) */
const vol = (x: number, z: number) => Math.max(0, 1 - Math.hypot(x - camera.position.x, z - camera.position.z) / 160);
/** A choir that swells while the stone is held: voices on a chord, through an "ah" vowel, rising with it. */
function choir(x: number, z: number) {
  const v = vol(x, z);
  const c = v > 0.02 ? sfxCtx() : null;
  if (!c) return null;
  const out = c.createGain();
  out.gain.value = 0;
  out.connect(gameAudioOutput(c));
  const f1 = c.createBiquadFilter(),
    f2 = c.createBiquadFilter();
  f1.type = f2.type = 'bandpass';
  f1.frequency.value = 780;
  f2.frequency.value = 1180;
  f1.Q.value = f2.Q.value = 3;
  f1.connect(out);
  f2.connect(out);
  const oscs: OscillatorNode[] = [];
  // D minor to D major: a chord that brightens as it builds
  for (const fq of [146.8, 220, 293.7, 349.2, 440, 587.3]) {
    for (const det of [-6, 5]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = fq;
      o.detune.value = det + (Math.random() - 0.5) * 6;
      const g = c.createGain();
      g.gain.value = 0.05;
      o.connect(g);
      g.connect(f1);
      g.connect(f2);
      o.start();
      oscs.push(o);
    }
  }
  const third = oscs.slice(6, 8);
  let done = false;
  return {
    k(k: number, held: boolean) {
      if (done) return;
      const t = c.currentTime;
      out.gain.setTargetAtTime(held ? (0.15 + k * 0.5) * v : 0, t, held ? 0.2 : 0.25);
      f1.frequency.setTargetAtTime(700 + k * 300, t, 0.3);
      f2.frequency.setTargetAtTime(1100 + k * 700, t, 0.3);
      // the minor third lifts to a major third as it nears the end
      for (const o of third) o.frequency.setTargetAtTime(k > 0.75 ? 370 : 349.2, t, 0.4);
    },
    stop() {
      if (done) return;
      done = true;
      const t = c.currentTime;
      out.gain.setTargetAtTime(0, t, 0.3);
      for (const o of oscs) o.stop(t + 1.5);
    },
  };
}
/** The moment it is released: a deep bell with its overtones, and a rushing wind with the wave. */
function bell(x: number, z: number) {
  const v = Math.max(0.25, vol(x, z));
  const c = sfxCtx();
  if (!c) return;
  const t = c.currentTime + 0.02;
  for (const [fq, g, d] of [
    [98, 0.5, 5],
    [196, 0.3, 4],
    [293.7, 0.22, 3.2],
    [466, 0.12, 2.4],
    [740, 0.07, 1.6],
  ] as const) {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = fq;
    const e = c.createGain();
    e.gain.setValueAtTime(0, t);
    e.gain.linearRampToValueAtTime(g * v, t + 0.01);
    e.gain.exponentialRampToValueAtTime(0.0008, t + d);
    o.connect(e).connect(gameAudioOutput(c));
    o.start(t);
    o.stop(t + d + 0.1);
  }
  const len = 3;
  const nb = c.createBuffer(1, c.sampleRate * len, c.sampleRate);
  const ch = nb.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  const n = c.createBufferSource();
  n.buffer = nb;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 0.8;
  f.frequency.setValueAtTime(300, t);
  f.frequency.exponentialRampToValueAtTime(2400, t + 0.6);
  f.frequency.exponentialRampToValueAtTime(500, t + len);
  const e = c.createGain();
  e.gain.setValueAtTime(0, t);
  e.gain.linearRampToValueAtTime(0.35 * v, t + 0.25);
  e.gain.exponentialRampToValueAtTime(0.001, t + len);
  n.connect(f).connect(e).connect(gameAudioOutput(c));
  n.start(t);
}
export const RELIC_DEBUG = { RAISES, WAVES, DBG };
