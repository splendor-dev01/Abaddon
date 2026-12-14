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
/** Shared with the menus: lean -1..1 (hovering Destroy / Save on the choose screen), doom 0..1 (how far the cracks
 *  have spread: the intro wakes them, then the global war's villain share keeps them there). Display only. */
export const GFX = { lean: 0, doom: 0, wake: 0 };
let earthMat: T.ShaderMaterial | null = null,
  corona: T.Sprite | null = null,
  embers: T.Points | null = null,
  emberV: Float32Array | null = null;
const HOT_N = 16;
const bolt = { t: 0, next: 2, i: 0 };
const EARTH_VS = `varying vec2 vUv; varying vec3 vP; varying vec3 vW;
void main(){ vUv=uv; vP=normalize(position); vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const EARTH_FS = `uniform sampler2D uLand; uniform sampler2D uLights; uniform vec3 uSun; uniform float uTime; uniform float uDoom; uniform float uLean;
uniform vec4 uHot[${HOT_N}]; uniform vec4 uBolt;
varying vec2 vUv; varying vec3 vP; varying vec3 vW;
vec3 h3(vec3 p){ p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6))); return fract(sin(p)*43758.5453); }
vec2 cell(vec3 x){ vec3 i=floor(x), f=fract(x); float a=8.0, b=8.0;
  for(int k=-1;k<=1;k++) for(int j=-1;j<=1;j++) for(int l=-1;l<=1;l++){ vec3 g=vec3(float(l),float(j),float(k)); vec3 r=g+h3(i+g)-f; float d=dot(r,r); if(d<a){ b=a; a=d; } else if(d<b) b=d; }
  return vec2(sqrt(a),sqrt(b)); }
float vn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  float a=h3(i).x, b=h3(i+vec3(1,0,0)).x, c=h3(i+vec3(0,1,0)).x, d=h3(i+vec3(1,1,0)).x, e=h3(i+vec3(0,0,1)).x, g=h3(i+vec3(1,0,1)).x, k=h3(i+vec3(0,1,1)).x, l=h3(i+vec3(1,1,1)).x;
  return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y),mix(mix(e,g,f.x),mix(k,l,f.x),f.y),f.z); }
void main(){
  vec3 n=normalize(vP);
  vec4 L=texture2D(uLand,vUv); float land=L.r, coast=L.g;
  float day=smoothstep(-0.08,0.5,dot(n,uSun));
  vec3 col=mix(vec3(0.0025,0.003,0.0045), vec3(0.011,0.012,0.014), land);
  col+=coast*vec3(0.16,0.17,0.19)*(0.25+0.75*day);
  col*=0.55+2.2*day;
  float li=texture2D(uLights,vUv).r;
  col+=vec3(1.0,0.84,0.62)*pow(li,1.4)*1.5*(1.0-0.85*day);
  float vil=0.0, her=0.0, rip=0.0;
  for(int i=0;i<${HOT_N};i++){ vec4 H=uHot[i]; if(H.w==0.0) continue; float d=distance(n,H.xyz);
    if(H.w<0.0) vil=max(vil, 1.0-smoothstep(0.0, 0.1+0.38*uDoom, d));
    else { float k=1.0-smoothstep(0.0,0.11,d); her=max(her,k); rip+=k*smoothstep(0.82,1.0,sin(d*120.0-uTime*2.2)); } }
  // fractures: a warped cell pattern, only some of its edges open, hottest at the centre of each Destroyer city
  vec3 w=vec3(vn(n*3.0),vn(n*3.0+7.1),vn(n*3.0+13.7))-0.5;
  vec2 F=cell(n*4.5+w*1.6); float e=F.y-F.x;
  vec2 G=cell(n*13.0+w*2.4); float e2=G.y-G.x;
  float open=smoothstep(0.42,0.62,vn(n*5.0+31.0)+vil*0.35);
  float core=(1.0-smoothstep(0.0,0.018,e))*open, halo=exp(-e*26.0)*open*0.5;
  float fine=(1.0-smoothstep(0.0,0.03,e2))*smoothstep(0.45,0.95,vil)*0.7;
  float crack=(core+halo+fine)*vil;
  float pulse=0.75+0.25*sin(uTime*1.6+F.x*9.0)+0.25*max(0.0,-uLean);
  vec3 hot=mix(vec3(0.95,0.10,0.03),vec3(1.0,0.55,0.25),core*vil);
  col=mix(col,col*0.4,smoothstep(0.2,1.0,vil)*0.6);
  col+=hot*crack*2.4*pulse + vec3(0.8,0.06,0.02)*vil*vil*0.12*(1.0+max(0.0,-uLean));
  col+=vec3(0.2,1.0,0.45)*(rip*0.35+her*her*0.05)*(1.0+max(0.0,uLean)*1.5);
  col+=vec3(0.75,0.8,1.0)*uBolt.w*exp(-pow(distance(n,uBolt.xyz),2.0)*260.0)*3.0;
  vec3 V=normalize(cameraPosition-vW); float fr=pow(1.0-max(0.0,dot(n,V)),4.0);
  col+=vec3(0.6,0.66,0.75)*fr*0.35*(0.3+day);
  gl_FragColor=vec4(col,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
function glowTex(stops: [number, string][], n = 256) {
  const c = canvasEl(n, n),
    q = c.getContext('2d')!,
    gr = q.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  for (const [k, v] of stops) gr.addColorStop(k, v);
  q.fillStyle = gr;
  q.fillRect(0, 0, n, n);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
export function buildGlobe() {
  // land mask (red) and coastlines (green), drawn from the Natural Earth outlines
  const W = 2048,
    H = 1024,
    c = canvasEl(W, H),
    g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  const a = i16(DATA.globe);
  let i = 0;
  g.fillStyle = '#ff0000';
  g.strokeStyle = '#00ff00';
  g.lineWidth = 1.6;
  g.globalCompositeOperation = 'lighter';
  const paths: Path2D[] = [];
  while (i < a.length) {
    const n = a[i++];
    const pa = new Path2D();
    for (let k = 0; k < n; k++) {
      const lon = a[i + k * 2] / 90,
        lat = a[i + k * 2 + 1] / 90,
        x = ((lon + 180) / 360) * W,
        y = ((90 - lat) / 180) * H;
      if (k) pa.lineTo(x, y);
      else pa.moveTo(x, y);
    }
    i += n * 2;
    pa.closePath();
    paths.push(pa);
  }
  for (const pa of paths) g.fill(pa);
  for (const pa of paths) g.stroke(pa);
  const tex = new T.CanvasTexture(c);
  tex.anisotropy = maxAniso;
  // city lights at night: NASA Black Marble (public domain), lights only, 2048 grey
  const lights = new T.TextureLoader().load(import.meta.env.BASE_URL + 'assets/abaddon/globe-lights.webp');
  lights.anisotropy = maxAniso;
  const hot: T.Vector4[] = [];
  for (let k = 0; k < HOT_N; k++) {
    const C = CITIES[k];
    if (!C) hot.push(new T.Vector4());
    else {
      const p = geo(C[1], C[2], 1);
      hot.push(new T.Vector4(p.x, p.y, p.z, C[3] === 'h' ? 1 : C[3] === 'v' || C[3] === 'battle' ? -1 : 0));
    }
  }
  earthMat = new T.ShaderMaterial({
    uniforms: {
      uLand: { value: tex },
      uLights: { value: lights },
      uSun: { value: new T.Vector3(0, 0, 1) },
      uTime: { value: 0 },
      uDoom: { value: 0 },
      uLean: { value: 0 },
      uHot: { value: hot },
      uBolt: { value: new T.Vector4() },
    },
    vertexShader: EARTH_VS,
    fragmentShader: EARTH_FS,
  });
  const earth = new T.Mesh(new T.SphereGeometry(100, 128, 96), earthMat);
  gScene.add(earth);
  // the thin lit edge of the air
  const atm = new T.Mesh(
    new T.SphereGeometry(103, 64, 48),
    new T.ShaderMaterial({
      side: T.BackSide,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      vertexShader:
        'varying vec3 vN; void main(){ vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader:
        'varying vec3 vN; void main(){ float i=pow(max(0.0,0.62-dot(vN,vec3(0.0,0.0,1.0))),2.4); gl_FragColor=vec4(0.75,0.8,0.9,1.0)*i*1.1; }',
    }),
  );
  gScene.add(atm);
  // an eclipse: the sun sits just behind the planet, so the world is a black disc ringed with light
  corona = new T.Sprite(
    new T.SpriteMaterial({
      map: glowTex([
        [0, 'rgba(255,255,255,1)'],
        [0.34, 'rgba(255,250,240,.95)'],
        [0.4, 'rgba(255,214,190,.45)'],
        [0.55, 'rgba(160,40,30,.16)'],
        [1, 'rgba(0,0,0,0)'],
      ]),
      blending: T.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
    }),
  );
  corona.scale.setScalar(560);
  gScene.add(corona);
  const sp = new T.Points(
    (() => {
      const n = 2600,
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
    new T.PointsMaterial({ color: 0x9aa3b4, size: 1.1, sizeAttenuation: false }),
  );
  gScene.add(sp);
  // embers and ash drifting past the lens (children of the camera, so they stay on screen)
  {
    const n = 260,
      p = new Float32Array(n * 3);
    emberV = new Float32Array(n * 2);
    for (let k = 0; k < n; k++) {
      p.set([rnd(-60, 60), rnd(-40, 40), -rnd(30, 160)], k * 3);
      emberV.set([rnd(0.6, 3.2), rnd(0, 6.28)], k * 2);
    }
    const gg = new T.BufferGeometry();
    gg.setAttribute('position', new T.BufferAttribute(p, 3).setUsage(T.DynamicDrawUsage));
    embers = new T.Points(
      gg,
      new T.PointsMaterial({
        map: glowTex([
          [0, 'rgba(255,255,255,1)'],
          [0.25, 'rgba(255,255,255,.6)'],
          [1, 'rgba(255,255,255,0)'],
        ], 64),
        color: 0xff5a2a,
        size: 0.9,
        transparent: true,
        opacity: 0.85,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    embers.frustumCulled = false;
    gCam.add(embers);
    gScene.add(gCam);
  }
  gLight = new T.DirectionalLight(0xffffff, 1.6 * LEGACY_LIGHT);
  gScene.add(gLight);
  const dot = glowTex([
    [0, 'rgba(255,255,255,1)'],
    [0.35, 'rgba(255,255,255,.8)'],
    [1, 'rgba(255,255,255,0)'],
  ], 64);
  for (const C of CITIES) {
    const s = new T.Sprite(
      new T.SpriteMaterial({
        map: dot,
        color: C[3] === 'h' ? HERO : C[3] === 'v' ? VILL : '#ffffff',
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    s.position.copy(geo(C[1], C[2], 101));
    s.scale.setScalar(C[3] === 'battle' ? 7 : 3);
    s.userData.city = C;
    gScene.add(s);
    gMarkers.push(s);
  }
}
const _v = new T.Vector3();
function updFx(dt: number) {
  if (!earthMat) return;
  const U = earthMat.uniforms;
  U.uTime.value = gT;
  // the cracks wake during the intro, then follow the war
  const doomTo = S.mode === 'intro' ? smooth(3.0, 6.4, gT) * 0.7 : Math.max(0.4, GFX.doom);
  U.uDoom.value += (doomTo - U.uDoom.value) * Math.min(1, dt * 1.5);
  U.uLean.value += (GFX.lean - U.uLean.value) * Math.min(1, dt * 5);
  // the sun just behind the planet, a little above: a thin crescent of day and a corona
  _v.copy(gCam.position).normalize();
  U.uSun.value.copy(_v).multiplyScalar(-1).add(new T.Vector3(0, 0.38, 0)).applyAxisAngle(new T.Vector3(0, 1, 0), 0.32).normalize();
  if (corona) corona.position.copy(_v).multiplyScalar(-160).add(new T.Vector3(0, 26, 0));
  // lightning over a Destroyer city now and then
  bolt.next -= dt;
  if (bolt.next <= 0) {
    const vs = CITIES.filter((C) => C[3] === 'v' || C[3] === 'battle');
    const C = vs[(Math.random() * vs.length) | 0];
    const p = geo(C[1] + rnd(-4, 4), C[2] + rnd(-4, 4), 1);
    U.uBolt.value.set(p.x, p.y, p.z, 1);
    bolt.t = 0;
    bolt.next = rnd(1.6, 4.5);
  }
  bolt.t += dt;
  U.uBolt.value.w = bolt.t < 0.06 ? 1 : bolt.t < 0.12 ? 0.15 : bolt.t < 0.2 ? 0.8 : Math.max(0, 0.5 - bolt.t) * 0.6;
  if (embers && emberV) {
    const a = embers.geometry.attributes.position as T.BufferAttribute,
      p = a.array as Float32Array;
    const boost = 1 + Math.max(0, -GFX.lean) * 1.5;
    for (let k = 0; k < p.length / 3; k++) {
      const s = emberV[k * 2];
      p[k * 3 + 1] += s * dt * 4 * boost;
      p[k * 3] += Math.sin(gT * 0.7 + emberV[k * 2 + 1]) * dt * 2;
      if (p[k * 3 + 1] > 42) {
        p[k * 3 + 1] = -42;
        p[k * 3] = rnd(-60, 60);
      }
    }
    a.needsUpdate = true;
    (embers.material as T.PointsMaterial).color.setHex(GFX.lean > 0.3 ? 0x9cffb8 : 0xff5a2a);
  }
}
export const NYC_LL = [40.758, -73.98];
export let gT = 0;
export function updGlobe(dt) {
  gT += dt;
  updFx(dt);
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
    // the trailer: two lines, the cracks wake, the name lands (styles in ui/cine.css)
    const lines: any[] = [
      [0.4, 3.0, 'Earth · eight billion souls'],
      [3.2, 5.8, 'Something beneath it is awake'],
      [5.8, 99, ''],
    ];
    for (const l of lines) {
      if (gT >= l[0] && gT < l[1]) {
        if ($('iLine').textContent !== l[2]) {
          $('iLine').textContent = l[2];
          $('iLine').classList.remove('in');
          void $('iLine').offsetWidth;
          if (l[2]) $('iLine').classList.add('in');
        }
      }
    }
    const logo = document.getElementById('iLogo');
    if (logo && gT >= 6 && !logo.classList.contains('slam')) {
      logo.classList.add('slam');
      document.body.classList.add('quake');
      setTimeout(() => document.body.classList.remove('quake'), 700);
    }
    if (gT > 9.4) showChoose();
  }
}
export function setGlobeClock(t) {
  gT = t;
}
