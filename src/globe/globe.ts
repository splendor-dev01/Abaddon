// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { LEGACY_LIGHT, maxAniso } from '../core/renderer';
import { S } from '../core/state';
import { $, HERO, VILL, canvasEl, lerp, mulberry, rnd, smooth } from '../core/util';
import { DATA } from '../data/load';
import { i16 } from '../data/nyc';
import { showChoose } from '../ui/command';
/* ================= opening: the planet ================= */
export const LIM = 8000;
export const gScene = new T.Scene(),
  gCam = new T.PerspectiveCamera(38, 1, 1, 6000);
export const CITIES: any[] = [
  ['New York City', 40.7128, -74.006, 'battle', 'United States'],
  ['Los Angeles', 34.0522, -118.2437, 'h', 'United States'],
  ['Miami', 25.7617, -80.1918, 'v', 'United States'],
  ['Chicago', 41.8781, -87.6298, 'h', 'United States'],
  ['San Francisco', 37.7749, -122.4194, 'h', 'United States'],
  ['Las Vegas', 36.1699, -115.1398, 'v', 'United States'],
  ['Washington DC', 38.9072, -77.0369, 'h', 'United States'],
  ['Houston', 29.7604, -95.3698, 'v', 'United States'],
  ['Seattle', 47.6062, -122.3321, 'h', 'United States'],
  ['Toronto', 43.6532, -79.3832, 'h', 'Canada'],
  ['Vancouver', 49.2827, -123.1207, 'h', 'Canada'],
  ['Montreal', 45.5017, -73.5673, 'v', 'Canada'],
  ['Dubai', 25.2048, 55.2708, 'v', 'United Arab Emirates'],
  ['Abu Dhabi', 24.4539, 54.3773, 'h', 'United Arab Emirates'],
];
export function geo(lat, lon, r) {
  const la = (lat * Math.PI) / 180,
    lo = (lon * Math.PI) / 180;
  return new T.Vector3(Math.cos(la) * Math.cos(lo) * r, Math.sin(la) * r, -Math.cos(la) * Math.sin(lo) * r);
}
export const gMarkers = [];
export let gLight = null;
export function buildGlobe() {
  const W = 2048,
    H = 1024,
    c = canvasEl(W, H),
    g = c.getContext('2d');
  const oc = g.createLinearGradient(0, 0, 0, H);
  oc.addColorStop(0, '#0a2440');
  oc.addColorStop(0.5, '#0f3b66');
  oc.addColorStop(1, '#0a2440');
  g.fillStyle = oc;
  g.fillRect(0, 0, W, H);
  const a = i16(DATA.globe);
  let i = 0;
  g.fillStyle = '#35553a';
  g.strokeStyle = '#7fa07a';
  g.lineWidth = 1.2;
  while (i < a.length) {
    const n = a[i++];
    g.beginPath();
    for (let k = 0; k < n; k++) {
      const lon = a[i + k * 2] / 90,
        lat = a[i + k * 2 + 1] / 90,
        x = ((lon + 180) / 360) * W,
        y = ((90 - lat) / 180) * H;
      if (k) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    i += n * 2;
    g.closePath();
    g.fill();
    g.stroke();
  }
  const r = mulberry(3);
  for (let k = 0; k < 9000; k++) {
    const x = r() * W,
      y = r() * H;
    const p = g.getImageData(x | 0, y | 0, 1, 1).data;
    if (p[1] > 70 && p[2] < 80) {
      g.fillStyle = 'rgba(' + (r() < 0.5 ? '90,80,50' : '40,70,40') + ',' + (r() * 0.35).toFixed(2) + ')';
      g.fillRect(x, y, 4 + r() * 10, 3 + r() * 6);
    }
  }
  for (const C of CITIES) {
    const x = ((C[2] + 180) / 360) * W,
      y = ((90 - C[1]) / 180) * H;
    const gr = g.createRadialGradient(x, y, 0, x, y, 22);
    const cc = C[3] === 'h' ? '61,184,255' : C[3] === 'v' ? '255,90,43' : '214,200,255';
    gr.addColorStop(0, 'rgba(' + cc + ',.9)');
    gr.addColorStop(1, 'rgba(' + cc + ',0)');
    g.fillStyle = gr;
    g.fillRect(x - 22, y - 22, 44, 44);
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  const earth = new T.Mesh(
    new T.SphereGeometry(100, 96, 64),
    new T.MeshPhongMaterial({ map: tex, specular: 0x0c1218, shininess: 30 }),
  );
  gScene.add(earth);
  const atm = new T.Mesh(
    new T.SphereGeometry(107, 64, 48),
    new T.ShaderMaterial({
      side: T.BackSide,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      vertexShader:
        'varying vec3 vN; void main(){ vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader:
        'varying vec3 vN; void main(){ float i=pow(max(0.0,0.74-dot(vN,vec3(0.0,0.0,1.0))),3.0); gl_FragColor=vec4(0.35,0.62,1.0,1.0)*i*1.4; }',
    }),
  );
  gScene.add(atm);
  const sp = new T.Points(
    (() => {
      const n = 3000,
        p = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) {
        const v = new T.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(2500);
        p[k * 3] = v.x;
        p[k * 3 + 1] = v.y;
        p[k * 3 + 2] = v.z;
      }
      const gg = new T.BufferGeometry();
      gg.setAttribute('position', new T.BufferAttribute(p, 3));
      return gg;
    })(),
    new T.PointsMaterial({ color: 0xffffff, size: 1.4, sizeAttenuation: false }),
  );
  gScene.add(sp);
  gLight = new T.DirectionalLight(0xffffff, 1.6 * LEGACY_LIGHT);
  gScene.add(gLight);
  gScene.add(new T.AmbientLight(0x3a4a6a, 0.7 * LEGACY_LIGHT));
  const dot = (() => {
    const c2 = canvasEl(64, 64),
      q = c2.getContext('2d'),
      gr = q.createRadialGradient(32, 32, 0, 32, 32, 30);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.35, 'rgba(255,255,255,.8)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    q.fillStyle = gr;
    q.fillRect(0, 0, 64, 64);
    return new T.CanvasTexture(c2);
  })();
  for (const C of CITIES) {
    const s = new T.Sprite(
      new T.SpriteMaterial({
        map: dot,
        color: C[3] === 'h' ? HERO : C[3] === 'v' ? VILL : '#ffffff',
        transparent: true,
        depthWrite: false,
      }),
    );
    s.position.copy(geo(C[1], C[2], 101));
    s.scale.setScalar(C[3] === 'battle' ? 7 : 4);
    s.userData.city = C;
    gScene.add(s);
    gMarkers.push(s);
  }
}
export const NYC_LL = [40.758, -73.98];
export let gT = 0;
export function updGlobe(dt) {
  gT += dt;
  const nyc = NYC_LL;
  let lat, lon, dist;
  if (S.mode === 'intro' || S.mode === 'choose') {
    const k = smooth(0, 1, Math.min(1, gT / 9));
    lat = lerp(8, 34, k);
    lon = lerp(nyc[1] + 105, nyc[1] + 8, k);
    dist = lerp(560, 250, k);
    if (S.mode === 'choose') lon += Math.sin(gT * 0.1) * 2;
  } else {
    lat = 34 + Math.sin(gT * 0.12) * 3;
    lon = nyc[1] + 6 + Math.sin(gT * 0.09) * 7;
    dist = 232;
  }
  gCam.position.copy(geo(lat, lon, dist));
  gCam.lookAt(geo(nyc[0], nyc[1], 100).multiplyScalar(S.mode === 'command' ? 0.55 : 0.25));
  gCam.up.set(0, 1, 0);
  if (gLight) {
    gLight.position.copy(gCam.position).applyAxisAngle(new T.Vector3(0, 1, 0), 0.7);
    gLight.position.y += 120;
  }
  for (const m of gMarkers) {
    if (m.userData.city[3] === 'battle') m.scale.setScalar(6 + Math.sin(gT * 4) * 1.6);
  }
  if (S.mode === 'intro') {
    const lines: any[] = [
      [0, 3.2, 'Earth. Eight billion people. One civilization.'],
      [3.4, 6.6, 'Something is coming for it.'],
      [6.8, 99, ''],
    ];
    for (const l of lines) {
      if (gT >= l[0] && gT < l[1]) {
        if ($('iLine').textContent !== l[2]) $('iLine').textContent = l[2];
      }
    }
    if (gT > 7.2) showChoose();
  }
}
export function setGlobeClock(t) {
  gT = t;
}
