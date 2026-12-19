// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { LEGACY_LIGHT, camera, hemi, renderer, scene, sun } from '../core/renderer';
import { TAU, canvasEl, clamp, col, crand, isTouch, LITE, lerp, mulberry, rnd, smooth } from '../core/util';
import { GA, GBv } from '../data/nyc';
import { SH, fitSun } from './shadows';
/* ================= environment: sky, time of day, weather ================= */
/**
 * Laptops with integrated graphics (Intel HD/UHD/Iris, AMD Radeon Vega/Graphics APUs), software renderers and machines with
 * four or fewer CPU threads start on the medium preset; the player can still pick high in Settings.
 */
function weakDesktop() {
  try {
    if ((navigator.hardwareConcurrency || 8) <= 4) return true;
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    const r = String(gl && ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '').toLowerCase();
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return /intel|swiftshader|llvmpipe|software|microsoft basic|radeon\(tm\) graphics|vega \d+ graphics|mali|adreno/.test(r);
  } catch (e) {
    return false;
  }
}
export const ENV = {
  // The reference keyframe is a wet blue-hour city. Keep that as the playable default while preserving the live clock
  // and the weather controls: the pavement starts damp, the sky is overcast, and rain can still be toggled on.
  tod: 18.15,
  auto: false,
  rain: false,
  /** overcast without rain: soft shadows, flat light */
  cloudy: true,
  /** daylight sky-fill factor (1 under cloud, lower under a clear sky): updEnv, used by look.ts */
  fillK: 1,
  // high everywhere (phones get their own high profile below); the lighter mode after a lost 3D context starts low
  // phones that report little memory (navigator.deviceMemory, Chrome on Android) start a step lower
  quality: LITE ? 'low' : !isTouch && weakDesktop() ? 'medium' : isTouch && (navigator as any).deviceMemory && (navigator as any).deviceMemory <= 2 ? 'low' : isTouch && (navigator as any).deviceMemory && (navigator as any).deviceMemory <= 4 ? 'medium' : 'high',
  stats: false,
  day: 1,
  night: 0,
};
export const QUAL = {
  low: { R: 650, fog: 1600, shadow: false, peds: 380, people: 24, peopleR: 80, cars: 110, pr: 1, trees: 700 },
  medium: { R: 700, fog: 2300, shadow: true, peds: 560, people: 22, peopleR: 85, cars: 140, pr: 1.25, trees: 1400 },
  // high keeps every look (shadows, the long view, full-size textures) and drops what cost most for least: full-body
  // people 64 -> 40 (the rest of the crowd still walks as light figures), simulated pedestrians 1100 -> 900
  // PC lag (Dec 2026): the desktop preset was 3-4x the phone one in everything the CPU pays for each frame (900 simulated
  // pedestrians, 40 skinned people, 250 cars, pixel ratio 2), so ordinary laptops ran slower than phones. It now keeps
  // the long view and every material but simulates fewer things, and renders at most 1.5x pixel ratio.
  high: { R: 900, fog: 3100, shadow: true, peds: 680, people: 28, peopleR: 100, cars: 180, pr: 1.5, trees: 2600 },
};
// Phones: the low preset is lighter still (shorter view, fewer people and cars rendered as full bodies), so the game
// runs on ordinary handsets; the frame-rate governor lowers resolution further if needed.
if (isTouch) Object.assign(QUAL.low, { R: 460, fog: 1000, peds: 200, people: 6, peopleR: 40, cars: 45, trees: 300 });
// Phones (the game is mobile first): every preset is sized so a mid-range phone holds its frame rate. Measured on the
// phone profile before this change: 2.4 M triangles in about 520 draw calls a frame (3.3 M with the shadow pass), far
// past what a phone GPU draws at 60 fps. Phones keep the high materials, textures and lighting; they draw fewer and
// nearer things, render without the post chain (environment/look.ts), and only people cast shadows (core/cull.ts).
// The frame governor still lowers resolution if a phone struggles.
if (isTouch) Object.assign(QUAL.high, { R: 620, fog: 1900, peds: 340, people: 9, peopleR: 50, cars: 70, pr: 1.5, trees: 700 });
if (isTouch) Object.assign(QUAL.medium, { R: 540, fog: 1500, peds: 260, people: 7, peopleR: 45, cars: 55, pr: 1.25, trees: 500 });
if (LITE) Object.assign(QUAL.low, { R: 420, fog: 900, peds: 160, people: 6, peopleR: 40, cars: 40, trees: 200 });
export const skyU = {
  top: { value: new T.Color() },
  hor: { value: new T.Color() },
  sun: { value: new T.Vector3(0, 1, 0) },
  sunCol: { value: new T.Color() },
  sunAmt: { value: 1 },
};
export const sky = new T.Mesh(
  new T.SphereGeometry(3600, 32, 16),
  new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyU,
    vertexShader:
      'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader:
      'varying vec3 vP; uniform vec3 top,hor,sun,sunCol; uniform float sunAmt; void main(){ vec3 d=normalize(vP); float h=clamp(d.y,0.0,1.0); vec3 c=mix(hor,top,smoothstep(0.0,0.6,pow(h,0.75))); if(d.y<0.0) c=hor*0.92; float s=max(dot(d,normalize(sun)),0.0); c+=sunCol*(pow(s,6.0)*0.32+pow(s,60.0)*0.45)*sunAmt+vec3(1.0,0.95,0.82)*pow(s,1400.0)*sunAmt*1.6; gl_FragColor=vec4(c,1.0); }',
  }),
);
sky.frustumCulled = false;
sky.renderOrder = -10;
scene.add(sky);
export const stars = (() => {
  const n = 1400,
    p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU,
      y = Math.random() * 0.95 + 0.05,
      r = Math.sqrt(1 - y * y);
    p[i * 3] = Math.cos(a) * r * 3300;
    p[i * 3 + 1] = y * 3300;
    p[i * 3 + 2] = Math.sin(a) * r * 3300;
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(p, 3));
  const s = new T.Points(
    g,
    new T.PointsMaterial({
      color: 0xffffff,
      size: 1.6,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    }),
  );
  s.frustumCulled = false;
  scene.add(s);
  return s;
})();
export const cloudTex = (() => {
  const c = canvasEl(128, 64),
    g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 32, 2, 64, 32, 60);
  gr.addColorStop(0, 'rgba(255,255,255,.9)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.save();
  g.scale(1, 0.5);
  g.translate(0, 32);
  g.fillRect(0, -32, 128, 128);
  g.restore();
  return new T.CanvasTexture(c);
})();
export const clouds = [];
for (let i = 0; i < 22; i++) {
  const s = new T.Sprite(
    new T.SpriteMaterial({
      map: cloudTex,
      transparent: true,
      opacity: 0.5,
      fog: false,
      depthWrite: false,
      color: 0xffffff,
    }),
  );
  const a = crand() * TAU,
    r = 900 + crand() * 1900;
  s.position.set(Math.cos(a) * r, 420 + crand() * 380, Math.sin(a) * r);
  s.scale.set(600 + crand() * 700, 150 + crand() * 120, 1);
  s.userData.base = s.material.opacity = 0.4 + crand() * 0.3;
  scene.add(s);
  clouds.push(s);
}
/* rain */
export const RN = 2600,
  rainPos = new Float32Array(RN * 6);
export const rainGeo = new T.BufferGeometry();
rainGeo.setAttribute('position', new T.BufferAttribute(rainPos, 3));
export const rain = new T.LineSegments(
  rainGeo,
  new T.LineBasicMaterial({ color: 0xaabbd0, transparent: true, opacity: 0.45, fog: false }),
);
rain.frustumCulled = false;
rain.visible = false;
scene.add(rain);
export const rainDrops = [];
for (let i = 0; i < RN; i++) rainDrops.push({ x: rnd(-45, 45), y: rnd(0, 40), z: rnd(-45, 45), v: rnd(24, 32) });
export function updRain(dt) {
  if (!rain.visible) return;
  const cx = camera.position.x,
    cy = camera.position.y,
    cz = camera.position.z;
  for (let i = 0; i < RN; i++) {
    const d = rainDrops[i];
    d.y -= d.v * dt;
    if (d.y < -cy - 1 || d.y < -12) {
      d.y = rnd(15, 40);
      d.x = rnd(-45, 45);
      d.z = rnd(-45, 45);
    }
    const x = cx + d.x,
      y = cy + d.y,
      z = cz + d.z;
    rainPos[i * 6] = x;
    rainPos[i * 6 + 1] = y;
    rainPos[i * 6 + 2] = z;
    rainPos[i * 6 + 3] = x + 0.05;
    rainPos[i * 6 + 4] = y - 0.9;
    rainPos[i * 6 + 5] = z + 0.05;
  }
  rainGeo.attributes.position.needsUpdate = true;
}
/* water */
export const waterNormal = (() => {
  const S = 256,
    c = canvasEl(S, S),
    g = c.getContext('2d'),
    img = g.createImageData(S, S);
  const h = new Float32Array(S * S);
  const r = mulberry(7);
  for (let o = 0; o < 4; o++) {
    const f = 4 << o,
      a = 1 / (o + 1);
    const grid = [];
    for (let i = 0; i <= f; i++) {
      grid.push([]);
      for (let j = 0; j <= f; j++) grid[i].push(r());
    }
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const gx = (x / S) * f,
          gy = (y / S) * f,
          ix = Math.floor(gx),
          iy = Math.floor(gy),
          fx = gx - ix,
          fy = gy - iy;
        const v = lerp(
          lerp(grid[iy][ix], grid[iy][(ix + 1) % f], fx),
          lerp(grid[(iy + 1) % f][ix], grid[(iy + 1) % f][(ix + 1) % f], fx),
          fy,
        );
        h[y * S + x] += v * a;
      }
  }
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)],
        dy = h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x];
      const nx = -dx * 2,
        ny = -dy * 2,
        nz = 1,
        l = Math.hypot(nx, ny, nz);
      const i = (y * S + x) * 4;
      img.data[i] = ((nx / l) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((ny / l) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((nz / l) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(160, 160);
  return t;
})();
export const waterMat = new T.MeshPhongMaterial({
  color: col('#2a5878'),
  specular: 0x8899aa,
  shininess: 90,
  normalMap: waterNormal,
  normalScale: new T.Vector2(0.55, 0.55),
});
export const water = new T.Mesh(new T.PlaneGeometry(24000, 24000), waterMat);
water.rotation.x = -Math.PI / 2;
water.position.y = -1.6;
water.receiveShadow = true;
scene.add(water);

export const SUNV = new T.Vector3();
export const C_SKY = {
  // Blue-hour palette from the approved target: teal cloud ceiling, a desaturated green-grey horizon, and warm
  // sodium light reserved for windows, shopfronts and signals rather than the whole sky.
  dayTop: new T.Color('#4d7891'),
  dayHor: new T.Color('#b7c8c4'),
  setTop: new T.Color('#245563'),
  setHor: new T.Color('#789a98'),
  // Manhattan at night: no black sky; low cloud and haze keep the city readable.
  nightTop: new T.Color('#081b22'),
  nightHor: new T.Color('#203c40'),
  rainTop: new T.Color('#3e606b'),
  rainHor: new T.Color('#91a9a6'),
};

export function sunVec(tod, out) {
  const h = ((tod - 6) / 12) * Math.PI,
    el = Math.sin(h) * 1.05;
  const bx = GBv[0],
    bz = -GBv[1],
    sx = -GA[0],
    sz = GA[1];
  const hx = Math.cos(h) * bx + Math.sin(h) * sx,
    hz = Math.cos(h) * bz + Math.sin(h) * sz;
  const ce = Math.cos(clamp(el, -1.2, 1.2));
  out.set(hx * ce, Math.sin(el), hz * ce).normalize();
  return out;
}
export const _ct = new T.Color(),
  _ch = new T.Color(),
  _c2 = new T.Color();
export const LAMP_ON = new T.Color('#ffe1a6'),
  LAMP_OFF = new T.Color('#55524a');
export const envHooks = [];
export function updEnv(dt, focus) {
  if (ENV.auto) ENV.tod = (ENV.tod + (dt * 24) / (20 * 60)) % 24;
  sunVec(ENV.tod, SUNV);
  const el = SUNV.y;
  const day = smooth(-0.04, 0.3, el),
    night = 1 - smooth(-0.14, 0.02, el),
    sunset = clamp(1 - Math.abs(el - 0.04) / 0.24, 0, 1) * (1 - night * 0.7);
  ENV.day = day;
  ENV.night = night;
  _ct
    .copy(C_SKY.nightTop)
    .lerp(C_SKY.dayTop, day)
    .lerp(C_SKY.setTop, sunset * 0.55);
  _ch
    .copy(C_SKY.nightHor)
    .lerp(C_SKY.dayHor, day)
    .lerp(C_SKY.setHor, sunset * 0.85);
  if (ENV.rain) {
    _c2.copy(C_SKY.rainTop).multiplyScalar(0.25 + 0.75 * day);
    _ct.lerp(_c2, 0.8);
    _c2.copy(C_SKY.rainHor).multiplyScalar(0.2 + 0.8 * day);
    _ch.lerp(_c2, 0.8);
  }
  // the sky shader writes these as linear light; by day they keep the values the look was tuned with, at night
  // they are converted like the fog's, so the night sky is as dark as the haze the city fades into
  skyU.top.value.copy(_ct).lerp(_c2.copy(_ct).convertSRGBToLinear(), night);
  skyU.hor.value.copy(_ch).lerp(_c2.copy(_ch).convertSRGBToLinear(), night);
  skyU.sun.value.copy(SUNV);
  skyU.sunCol.value.setRGB(1, 0.62 + 0.3 * day, 0.35 + 0.5 * day);
  skyU.sunAmt.value = (ENV.rain ? 0.15 : 1) * smooth(-0.08, 0.02, el);
  scene.fog.color.copy(_ch).lerp(_ct, 0.22).convertSRGBToLinear();
  const q = QUAL[ENV.quality];
  (scene.fog as T.Fog).far = ENV.rain ? Math.min(900, q.fog) : q.fog;
  (scene.fog as T.Fog).near = ENV.rain ? 60 : q.fog * 0.3;
  // cloud cover eases in and out (about 4 s) so the light does not jump when the weather changes
  SH.cloud += ((ENV.rain ? 0.85 : ENV.cloudy ? 0.6 : 0) - SH.cloud) * Math.min(1, dt * 0.25);
  const rainK = ENV.rain ? 0.35 : 1 - 0.5 * SH.cloud;
  // Sun against sky fill under a clear sky. Measured on an 18% grey card in open sky, the old balance made sunlit
  // surfaces only 2.4x brighter than shaded ones at noon (1.8x mid-afternoon); real clear days are about 4-6x. That is
  // why shadows read as faint smudges. By day the fill drops 45% and the sun rises 40%, which keeps sunlit surfaces
  // as bright as before and gives shade its real depth (about 4.5x at noon). Clouds bring the old flat balance back.
  const clear = day * (1 - SH.cloud);
  ENV.fillK = 1 - 0.45 * clear;
  if (el > -0.02) {
    sun.intensity = 2.3 * smooth(-0.02, 0.2, el) * rainK * (1 + 0.4 * clear) * LEGACY_LIGHT;
    sun.color.set('#ffae66').lerp(_c2.set('#fff1dc'), smooth(0.02, 0.45, el));
    sun.position.copy(SUNV);
  } else {
    // moonlight: faint and cool; the street is lit by lamps, windows and signs
    sun.intensity = 0.09 * rainK * LEGACY_LIGHT;
    sun.color.set('#9fb4dc');
    sun.position.copy(SUNV).multiplyScalar(-1);
    sun.position.y = Math.abs(sun.position.y) + 0.4;
  }
  hemi.intensity = ((0.05 + 0.95 * day) * (ENV.rain ? 0.75 : 1 + 0.15 * SH.cloud) * ENV.fillK + 0.025) * LEGACY_LIGHT;
  // night fill: the sky glow above (city light reflected by haze), sodium and LED light bounced off the street below
  hemi.color.set('#cfe0ff').lerp(_c2.set('#5a5468'), night);
  hemi.groundColor.set('#8d7c6c').lerp(_c2.set('#3a2c20'), night);
  // lower by day (the sun is many times brighter than the dusk the look was tuned at), higher at night
  renderer.toneMappingExposure = 1.1 + 0.3 * (1 - day) + 0.12 * night;
  // light pollution: only the brightest stars show over Manhattan
  stars.material.opacity = night * (ENV.rain ? 0 : 0.22);
  for (const c of clouds) {
    c.material.color.copy(_ch).lerp(_c2.set('#ffffff'), day * 0.6);
    c.material.opacity = c.userData.base * (ENV.rain ? 1.6 : 1 + 0.8 * SH.cloud) * (0.35 + 0.65 * Math.max(day, sunset));
  }
  waterMat.color.set('#2a5878').lerp(_c2.set('#0a1322'), night).convertSRGBToLinear();
  waterMat.specular.setScalar(0.25 + 0.5 * day * rainK + 0.2 * sunset);
  waterNormal.offset.x += dt * 0.004;
  waterNormal.offset.y += dt * 0.0025;
  rain.visible = ENV.rain;
  // the sun's shadow area: ahead of the camera, snapped to whole texels (environment/shadows.ts)
  if (focus) fitSun(focus);
  for (const h of envHooks) h(day, night);
}
