// ABADDON: The Living World
// A local, reusable city-simulation layer that sits on top of the existing Manhattan scene.
// It deliberately does not replace the existing streets, buildings, traffic or crowd renderer. The layer owns
// schedules, business state, contextual interactions, events and the small set of activity props needed to make those
// systems legible at street level. Important shared events can later be moved behind the City War authority without
// changing the client-facing interfaces below.
import * as T from 'three';
import { camera, scene } from '../core/renderer';
import { S, player } from '../core/state';
import { ENV } from '../environment/env';
import { HERO_BASE, TS, VILL_BASE, zoneAt } from '../data/nyc';
import { PEDS, DANGER } from '../crowds/peds';
import { CARS } from '../traffic/traffic';
import { EDGES, edgePoint } from '../world/streets';
import { groundAt } from '../world/district';
import { isTouch, pick } from '../core/util';

export type LivingPhase = 'morning' | 'day' | 'evening' | 'night';
export type NpcRole =
  | 'office worker'
  | 'shop employee'
  | 'business owner'
  | 'security guard'
  | 'police officer'
  | 'doctor'
  | 'nurse'
  | 'paramedic'
  | 'taxi driver'
  | 'delivery worker'
  | 'construction worker'
  | 'student'
  | 'tourist'
  | 'street vendor'
  | 'restaurant customer'
  | 'club visitor'
  | 'resident'
  | 'pedestrian';
export type NpcState = 'home' | 'commute' | 'work' | 'shop' | 'socialize' | 'rest' | 'respond' | 'talk' | 'flee';

type Point = { x: number; z: number };
type LivingNpc = {
  id: string;
  name: string;
  role: NpcRole;
  personality: 'calm' | 'curious' | 'hasty' | 'friendly' | 'watchful' | 'private';
  home: string;
  workplace: string;
  ped: any;
  state: NpcState;
  stateSince: number;
  speed: number;
  conversation: LivingNpc | null;
  lastTalk: number;
};
type VenueType = 'nightclub' | 'bar' | 'restaurant' | 'market' | 'clothing' | 'hospital' | 'police' | 'warehouse';
type Venue = {
  id: string;
  name: string;
  type: VenueType;
  district: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  open: boolean;
  hours: [number, number];
  group: T.Group;
  actors: T.Group[];
  lights: T.PointLight[];
  sign: T.Sprite;
  doorway: Point;
  anim: number;
};
type LivingEvent = {
  id: string;
  kind:
    | 'medical emergency'
    | 'delivery arrival'
    | 'street performance'
    | 'car breakdown'
    | 'police investigation'
    | 'nightclub event';
  title: string;
  detail: string;
  x: number;
  z: number;
  venue: string;
  started: number;
  duration: number;
  stage: 'reported' | 'responding' | 'resolved';
  group: T.Group;
  danger?: { x: number; z: number; r: number; until: number };
};
type Job = {
  kind: 'delivery';
  origin: string;
  destination: string;
  state: 'available' | 'carrying' | 'complete';
  started: number;
};

type Action =
  | { kind: 'npc'; npc: LivingNpc; distance: number }
  | { kind: 'venue'; venue: Venue; distance: number }
  | { kind: 'event'; event: LivingEvent; distance: number }
  | { kind: 'job'; venue: Venue; distance: number; phase: 'pickup' | 'dropoff' };

const livingRoot = new T.Group();
livingRoot.name = 'abaddon_living_world';
const venueRoot = new T.Group();
venueRoot.name = 'living_businesses_and_interiors';
livingRoot.add(venueRoot);
const eventRoot = new T.Group();
eventRoot.name = 'living_city_events';
livingRoot.add(eventRoot);

const mats: Record<string, T.Material> = {};
function mat(name: string, color: string | number, options: any = {}) {
  if (!mats[name]) mats[name] = new T.MeshStandardMaterial({ color, roughness: 0.72, ...options });
  return mats[name];
}
const dark = mat('living-dark', '#151a24', { roughness: 0.84 });
const brick = mat('living-brick', '#8b3e3d', { roughness: 0.9 });
const concrete = mat('living-concrete', '#89919d', { roughness: 0.88 });
const glass = mat('living-glass', '#152c38', { roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.66 });
const warmGlass = mat('living-warm-glass', '#e8a64e', { emissive: '#b84b17', emissiveIntensity: 1.3, roughness: 0.2 });
const blueLight = mat('living-blue-light', '#63b8ff', { emissive: '#147bd2', emissiveIntensity: 2.2 });
const neonPink = mat('living-neon-pink', '#f05cff', { emissive: '#ff28cf', emissiveIntensity: 3.1 });
const neonAmber = mat('living-neon-amber', '#ffbf58', { emissive: '#ff6f16', emissiveIntensity: 2.2 });
const greenLight = mat('living-green-light', '#62e889', { emissive: '#1cba59', emissiveIntensity: 2.1 });
const whiteLight = mat('living-white-light', '#edf5ff', { emissive: '#b3d8ff', emissiveIntensity: 1.8 });
const asphalt = mat('living-asphalt', '#1b2028', { roughness: 0.91 });
const wood = mat('living-wood', '#5a3526', { roughness: 0.84 });
const steel = mat('living-steel', '#9aa5ad', { metalness: 0.72, roughness: 0.34 });
const skin = mat('living-skin', '#bc816c', { roughness: 0.8 });
const shirt = mat('living-shirt', '#334f75', { roughness: 0.8 });
const hiVis = mat('living-hi-vis', '#e2a72a', { emissive: '#6c3900', emissiveIntensity: 0.22 });

const boxGeo = new Map<string, T.BoxGeometry>();
function box(
  size: [number, number, number],
  material: T.Material,
  position: [number, number, number],
  parent: T.Object3D,
  name = '',
) {
  const key = size.join(',');
  let geo = boxGeo.get(key);
  if (!geo) {
    geo = new T.BoxGeometry(...size);
    boxGeo.set(key, geo);
  }
  const m = new T.Mesh(geo, material);
  m.position.set(...position);
  m.name = name;
  m.castShadow = !isTouch;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function cyl(
  radius: number,
  height: number,
  material: T.Material,
  position: [number, number, number],
  parent: T.Object3D,
  radial = 8,
) {
  const m = new T.Mesh(new T.CylinderGeometry(radius, radius * 1.04, height, radial), material);
  m.position.set(...position);
  m.castShadow = !isTouch;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function sphere(radius: number, material: T.Material, position: [number, number, number], parent: T.Object3D) {
  const m = new T.Mesh(new T.SphereGeometry(radius, 10, 7), material);
  m.position.set(...position);
  m.castShadow = !isTouch;
  parent.add(m);
  return m;
}
function signTexture(text: string, color: string, sub = 'ABADDON CITY') {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, c.width, c.height);
  g.fillStyle = 'rgba(6,10,16,.94)';
  g.fillRect(5, 5, c.width - 10, c.height - 10);
  g.strokeStyle = color;
  g.lineWidth = 4;
  g.stroke();
  g.font = '800 46px Arial Narrow, Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.shadowColor = color;
  g.shadowBlur = 16;
  g.fillText(text, c.width / 2, 72);
  g.shadowBlur = 0;
  g.font = '600 16px Arial, sans-serif';
  g.fillStyle = 'rgba(235,242,255,.72)';
  g.fillText(sub, c.width / 2, 122);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  const s = new T.Sprite(new T.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  s.scale.set(5.3, 1.32, 1);
  return s;
}
function strip(parent: T.Object3D, x: number, y: number, z: number, w: number, material: T.Material, rot = 0) {
  const m = box([w, 0.055, 0.055], material, [x, y, z], parent, 'neon-strip');
  m.rotation.y = rot;
  return m;
}
function addWindowGrid(parent: T.Object3D, w: number, h: number, d: number) {
  const cols = Math.max(3, Math.floor(w / 2.3));
  const rows = Math.max(2, Math.floor(h / 1.85));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lit = (r * 7 + c * 3) % 5 < 2;
      const p = lit ? warmGlass : glass;
      const x = -w / 2 + (c + 0.5) * (w / cols);
      const y = 1.25 + (r + 0.5) * ((h - 1.5) / rows);
      box([Math.max(0.36, w / cols - 0.26), 0.92, 0.035], p, [x, y, -d / 2 - 0.02], parent, 'window');
    }
  }
}
function makePerson(parent: T.Group, x: number, z: number, shirtMat: T.Material, scale = 1) {
  const g = new T.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  parent.add(g);
  box([0.42, 0.62, 0.25], shirtMat, [0, 1.05, 0], g, 'npc-torso');
  box([0.14, 0.58, 0.14], dark, [-0.12, 0.42, 0], g, 'npc-leg');
  box([0.14, 0.58, 0.14], dark, [0.12, 0.42, 0], g, 'npc-leg');
  cyl(0.065, 0.65, skin, [-0.29, 1.03, 0], g, 6);
  cyl(0.065, 0.65, skin, [0.29, 1.03, 0], g, 6);
  sphere(0.17, skin, [0, 1.55, 0], g);
  sphere(0.18, dark, [0, 1.64, -0.005], g);
  g.userData.phase = Math.random() * Math.PI * 2;
  return g;
}

function nearestSidewalk(x: number, z: number): Point {
  let best: { d: number; p: Point } | null = null;
  for (const e of EDGES) {
    if (!e.inD || e.cls > 3 || e.len < 15) continue;
    const p = edgePoint(e, e.len / 2, { x: 0, z: 0, tx: 0, tz: 0 });
    const d = Math.hypot(p.x - x, p.z - z);
    if (!best || d < best.d) {
      const side = Math.round(d * 10) & 1 ? 1 : -1;
      const off = e.w / 2 + 4.2;
      best = { d, p: { x: p.x + -p.tz * off * side, z: p.z + p.tx * off * side } };
    }
  }
  return best?.p || { x, z };
}
function addInterior(v: Venue) {
  const g = new T.Group();
  g.name = `${v.id}-interior`;
  v.group.add(g);
  const w = v.width - 0.55;
  const d = v.depth - 0.7;
  box(
    [w, 0.1, d],
    v.type === 'nightclub' ? mat('club-floor', '#28213d', { roughness: 0.24, metalness: 0.32 }) : asphalt,
    [0, 0.08, 0],
    g,
    'interior-floor',
  );
  box([w, 3.6, 0.16], v.type === 'hospital' ? concrete : dark, [0, 2.0, d / 2], g, 'interior-back-wall');
  box([0.16, 3.6, d], dark, [-w / 2, 2, 0], g, 'interior-side-wall');
  box([0.16, 3.6, d], dark, [w / 2, 2, 0], g, 'interior-side-wall');
  for (let x = -w / 2 + 1.1; x < w / 2; x += 1.7)
    strip(
      g,
      x,
      3.45,
      -d / 2 + 0.3,
      1.2,
      v.type === 'nightclub' ? neonPink : v.type === 'hospital' ? blueLight : warmGlass,
    );
  if (v.type === 'nightclub') {
    box(
      [w * 0.7, 0.08, d * 0.44],
      mat('dance-floor', '#161326', { metalness: 0.55, roughness: 0.16 }),
      [0, 0.16, 0.05],
      g,
      'dance-floor',
    );
    for (let x = -w / 2 + 0.55; x < w / 2; x += 1.45) {
      box([0.85, 0.95, 0.42], wood, [x, 0.54, d / 2 - 1.0], g, 'booth');
      box([0.65, 0.06, 0.65], neonPink, [x, 1.03, d / 2 - 1.0], g, 'booth-light');
    }
    box([w * 0.86, 1.05, 0.55], wood, [0, 0.62, -d / 2 + 0.55], g, 'bar');
    box([w * 0.7, 0.07, 0.06], neonAmber, [0, 1.18, -d / 2 + 0.2], g, 'bar-light');
    box([1.5, 0.55, 0.55], dark, [0, 1.15, d / 2 - 0.28], g, 'dj-console');
    for (let i = 0; i < 5; i++) {
      const p = makePerson(g, -2.8 + i * 1.35, -0.35 + (i % 2) * 0.65, i % 2 ? shirt : neonPink, 0.9);
      p.userData.dancer = true;
      v.actors.push(p);
    }
  } else if (v.type === 'hospital') {
    box([2.0, 0.95, 0.52], concrete, [0, 0.6, -d / 2 + 0.7], g, 'reception');
    box([1.75, 0.8, 0.04], blueLight, [0, 1.08, -d / 2 + 0.68], g, 'reception-screen');
    for (let i = 0; i < 3; i++) {
      box([0.95, 0.55, 0.95], whiteLight, [-2.1 + i * 2.1, 0.36, 0.15], g, 'waiting-seat');
      box([0.18, 0.25, 0.18], steel, [-2.1 + i * 2.1, 0.76, 0.15], g, 'chair-back');
    }
    for (let i = 0; i < 3; i++) {
      box([1.4, 0.12, 0.62], whiteLight, [-2.0 + i * 2.0, 0.48, 1.75], g, 'hospital-bed');
      cyl(0.07, 0.65, steel, [-2.0 + i * 2.0, 0.32, 1.75], g, 6);
      makePerson(g, -2.0 + i * 2.0, 1.55, i === 0 ? whiteLight : blueLight, 0.82);
    }
    makePerson(g, -2.7, -0.9, whiteLight, 0.86);
    makePerson(g, 2.25, -0.85, blueLight, 0.86);
  } else if (v.type === 'market') {
    for (let row = -2.5; row <= 2.5; row += 1.25) {
      box([0.42, 1.4, d * 0.54], steel, [row, 0.78, 0.42], g, 'market-aisle');
      for (let z = -d * 0.1; z < d * 0.52; z += 0.42)
        box([0.24, 0.14, 0.16], Math.round((z + row) * 10) & 1 ? neonAmber : greenLight, [row, 1.25, z], g, 'product');
    }
    box([1.4, 0.8, 0.6], wood, [w / 2 - 1.0, 0.5, -d / 2 + 0.7], g, 'checkout');
    box([0.9, 0.06, 0.45], warmGlass, [w / 2 - 1.0, 0.94, -d / 2 + 0.7], g, 'checkout-screen');
    makePerson(g, -w / 2 + 0.55, -d / 2 + 0.65, greenLight, 0.87);
  } else if (v.type === 'clothing') {
    for (const x of [-2.5, 0, 2.5]) {
      cyl(0.035, 1.8, steel, [x, 1.05, 0.2], g, 6);
      box([1.8, 0.08, 0.08], steel, [x, 1.7, 0.2], g, 'clothing-rack');
      for (let i = -2; i <= 2; i++)
        box([0.23, 0.7, 0.12], i % 2 ? neonPink : blueLight, [x + i * 0.29, 1.32, 0.2], g, 'hanging-clothes');
    }
    box([1.1, 2.3, 0.04], glass, [w / 2 - 0.55, 1.2, d / 2 - 0.18], g, 'mirror');
    makePerson(g, -w / 2 + 0.65, -d / 2 + 0.6, neonPink, 0.88);
  } else if (v.type === 'restaurant' || v.type === 'bar') {
    box([1.0, 1.0, 0.6], wood, [0, 0.62, d / 2 - 0.65], g, 'service-counter');
    for (let x = -2.2; x <= 2.2; x += 2.2) {
      cyl(0.48, 0.08, wood, [x, 0.47, 0.15], g, 12);
      for (const sx of [-0.62, 0.62]) box([0.22, 0.5, 0.22], dark, [x + sx, 0.24, 0.15], g, 'chair');
    }
    makePerson(g, -w / 2 + 0.55, d / 2 - 0.6, warmGlass, 0.88);
  } else if (v.type === 'warehouse' || v.type === 'police') {
    for (let x = -2.8; x <= 2.8; x += 1.4)
      for (let z = -1.7; z <= 1.7; z += 1.2)
        box([0.9, 0.8, 0.8], v.type === 'police' ? blueLight : wood, [x, 0.45, z], g, 'storage');
    makePerson(g, 0, -d / 2 + 0.6, v.type === 'police' ? blueLight : hiVis, 0.9);
  }
  v.group.userData.interior = g;
}
function createVenue(
  spec: Omit<Venue, 'group' | 'actors' | 'lights' | 'sign' | 'doorway' | 'open' | 'anim'> & { hours: [number, number] },
): Venue {
  const g = new T.Group();
  g.name = `venue:${spec.id}`;
  g.position.set(spec.x, groundAt(spec.x, spec.z) + 0.04, spec.z);
  venueRoot.add(g);
  const v = {
    ...spec,
    group: g,
    actors: [],
    lights: [],
    sign: null as any,
    doorway: { x: spec.x, z: spec.z - spec.depth / 2 - 1.1 },
    open: true,
    anim: Math.random() * Math.PI * 2,
  } as Venue;
  const base =
    spec.type === 'hospital'
      ? concrete
      : spec.type === 'nightclub' || spec.type === 'bar'
        ? brick
        : spec.type === 'warehouse'
          ? concrete
          : brick;
  box([spec.width, 0.16, spec.depth], asphalt, [0, 0, 0], g, 'venue-plinth');
  box([spec.width, 4.4, 0.2], base, [0, 2.25, spec.depth / 2], g, 'venue-back');
  box([0.2, 4.4, spec.depth], base, [-spec.width / 2, 2.25, 0], g, 'venue-side');
  box([0.2, 4.4, spec.depth], base, [spec.width / 2, 2.25, 0], g, 'venue-side');
  box([spec.width, 0.18, spec.depth], dark, [0, 4.48, 0], g, 'venue-roof');
  addWindowGrid(g, spec.width - 0.7, 2.25, spec.depth);
  box([1.05, 2.4, 0.08], glass, [0, 1.25, -spec.depth / 2 - 0.04], g, 'front-door');
  box([spec.width - 1.6, 1.9, 0.055], glass, [0, 1.25, -spec.depth / 2 - 0.06], g, 'front-window');
  box(
    [spec.width - 1.6, 0.1, 0.1],
    spec.type === 'hospital' ? blueLight : spec.type === 'nightclub' ? neonPink : warmGlass,
    [0, 0.32, -spec.depth / 2 - 0.11],
    g,
    'front-glow',
  );
  box(
    [1.35, 0.1, 0.35],
    spec.type === 'nightclub' ? neonPink : spec.type === 'hospital' ? blueLight : warmGlass,
    [0, 2.55, -spec.depth / 2 - 0.14],
    g,
    'awning',
  );
  v.sign = signTexture(
    spec.name,
    spec.type === 'nightclub'
      ? '#f05cff'
      : spec.type === 'hospital'
        ? '#72beff'
        : spec.type === 'warehouse'
          ? '#ffbf58'
          : '#ffd37a',
  );
  v.sign.position.set(0, 3.7, -spec.depth / 2 - 0.17);
  g.add(v.sign);
  addInterior(v);
  box([0.08, 2.4, 0.12], steel, [-0.57, 1.25, -spec.depth / 2 - 0.13], g, 'door-frame');
  box([0.08, 2.4, 0.12], steel, [0.57, 1.25, -spec.depth / 2 - 0.13], g, 'door-frame');
  box([0.04, 0.08, 0.04], steel, [0.37, 1.2, -spec.depth / 2 - 0.2], g, 'door-handle');
  const light = new T.PointLight(
    spec.type === 'nightclub' ? 0xd05dff : spec.type === 'hospital' ? 0x69bfff : 0xff9f55,
    spec.type === 'nightclub' ? 4.4 : 2.5,
    18,
    1.7,
  );
  light.position.set(0, 2.2, -spec.depth / 2 - 1.8);
  light.castShadow = false;
  g.add(light);
  v.lights.push(light);
  return v;
}

const firstNames = [
  'Mara',
  'Theo',
  'June',
  'Kofi',
  'Nadia',
  'Inez',
  'Ravi',
  'Sloane',
  'Ari',
  'Mateo',
  'Lena',
  'Darius',
  'Camila',
  'Noah',
  'Yara',
  'Jules',
  'Amina',
  'Eli',
  'Wren',
  'Sofia',
  'Andre',
  'Pia',
  'Malik',
  'Tess',
];
const lastNames = [
  'Rivera',
  'Bennett',
  'Okafor',
  'Park',
  'Santos',
  'Hale',
  'Morgan',
  'Adeyemi',
  'Chen',
  'Brooks',
  'Williams',
  'Singh',
  'Clarke',
  'Dawson',
  'Ibrahim',
  'Mori',
];
const roles: NpcRole[] = [
  'office worker',
  'office worker',
  'office worker',
  'shop employee',
  'business owner',
  'security guard',
  'police officer',
  'doctor',
  'nurse',
  'paramedic',
  'taxi driver',
  'delivery worker',
  'construction worker',
  'student',
  'tourist',
  'street vendor',
  'restaurant customer',
  'club visitor',
  'resident',
  'pedestrian',
];
const personalities: LivingNpc['personality'][] = ['calm', 'curious', 'hasty', 'friendly', 'watchful', 'private'];
const homeDistricts = ['Midtown', 'Murray Hill', 'Hell’s Kitchen', 'Koreatown', 'Turtle Bay'];

export const LIVING = {
  enabled: true,
  phase: 'evening' as LivingPhase,
  hour: 17.6,
  district: 'Midtown',
  weather: 'clear' as 'clear' | 'cloudy' | 'rain',
  traffic: 0.78,
  activePopulation: 0,
  openVenues: 0,
  npcCount: 0,
  conversationCount: 0,
  event: null as LivingEvent | null,
  job: null as Job | null,
  inside: null as string | null,
  lastAction: null as Action | null,
  npcs: [] as LivingNpc[],
  venues: [] as Venue[],
  message: 'The city is waking up around you.',
  metrics: { full: 0, medium: 0, far: 0, updates: 0 },
  setTime(hour: number) {
    ENV.tod = ((hour % 24) + 24) % 24;
    for (const v of LIVING.venues) v.open = openFor(v, ENV.tod);
  },
  setWeather(weather: 'clear' | 'cloudy' | 'rain') {
    ENV.rain = weather === 'rain';
    ENV.cloudy = weather === 'cloudy';
  },
  trigger(kind?: LivingEvent['kind']) {
    spawnEvent(kind);
  },
  acceptDelivery() {
    if (!LIVING.job)
      LIVING.job = {
        kind: 'delivery',
        origin: 'market24',
        destination: 'juniper-table',
        state: 'available',
        started: performance.now() / 1000,
      };
  },
};

let clockAccumulator = 0;
let socialAccumulator = 0;
let eventAccumulator = 0;
let uiAccumulator = 0;
let initialized = false;
let currentAction: Action | null = null;
let conversationEl: HTMLElement | null = null;
let pulseEl: HTMLElement | null = null;
let promptEl: HTMLElement | null = null;
let eventEl: HTMLElement | null = null;
let statusEl: HTMLElement | null = null;
let jobEl: HTMLElement | null = null;
let toastTimer = 0;

function phaseFor(hour: number): LivingPhase {
  if (hour >= 5 && hour < 10) return 'morning';
  if (hour >= 10 && hour < 17) return 'day';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'night';
}
function phaseLabel(phase: LivingPhase) {
  return phase === 'morning'
    ? 'MORNING COMMUTE'
    : phase === 'day'
      ? 'MIDDAY FLOW'
      : phase === 'evening'
        ? 'EVENING SHIFT'
        : 'NIGHT CITY';
}
function fmtHour(hour: number) {
  const h = Math.floor(hour) % 24;
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
function scheduleState(role: NpcRole, phase: LivingPhase): NpcState {
  if (role === 'club visitor')
    return phase === 'night' || phase === 'evening' ? 'socialize' : phase === 'morning' ? 'home' : 'commute';
  if (role === 'doctor' || role === 'nurse' || role === 'paramedic') return 'work';
  if (role === 'office worker')
    return phase === 'morning' ? 'commute' : phase === 'evening' || phase === 'night' ? 'home' : 'work';
  if (role === 'shop employee' || role === 'business owner') return phase === 'night' ? 'rest' : 'work';
  if (role === 'restaurant customer') return phase === 'day' || phase === 'evening' ? 'socialize' : 'commute';
  if (role === 'delivery worker' || role === 'taxi driver') return 'work';
  if (role === 'student')
    return phase === 'morning' || phase === 'day' ? 'commute' : phase === 'evening' ? 'socialize' : 'home';
  if (role === 'tourist' || role === 'street vendor') return phase === 'night' ? 'rest' : 'shop';
  return phase === 'night' ? 'rest' : phase === 'morning' ? 'commute' : 'socialize';
}
function openFor(v: Venue, hour: number) {
  const [from, to] = v.hours;
  return from < to ? hour >= from && hour < to : hour >= from || hour < to;
}
function livingPosition(p: any): Point {
  return { x: Number.isFinite(p?.x) ? p.x : TS.x, z: Number.isFinite(p?.z) ? p.z : TS.z };
}
function dist2(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
function toast(text: string, accent = '#f7cb69') {
  const el = document.getElementById('livingToast') || document.createElement('div');
  el.id = 'livingToast';
  el.className = 'living-toast';
  el.innerHTML = `<i style="background:${accent}"></i><span></span>`;
  el.querySelector('span')!.textContent = text;
  if (!el.parentElement) document.body.appendChild(el);
  toastTimer = 4;
}
function setText(el: HTMLElement | null, text: string) {
  if (el && el.textContent !== text) el.textContent = text;
}
function buildUI() {
  if (pulseEl) return;
  pulseEl = document.createElement('section');
  pulseEl.id = 'livingPulse';
  pulseEl.className = 'living-pulse';
  pulseEl.hidden = true;
  pulseEl.innerHTML = `
    <div class="living-pulse-head"><span class="living-live"><i></i> LIVE CITY</span><span id="livingDistrict">MIDTOWN</span><button id="livingPulseToggle" aria-label="Open city pulse">⌄</button></div>
    <div class="living-phase"><strong id="livingPhase">EVENING SHIFT</strong><span id="livingClock">17:36</span><span id="livingWeather">CLEAR</span></div>
    <div class="living-stats"><span><b id="livingPeople">0</b> people active</span><span><b id="livingTraffic">LOW</b> traffic</span><span><b id="livingOpen">0</b> venues open</span></div>
    <div id="livingPulseBody" class="living-pulse-body" hidden>
      <div class="living-routine"><span class="living-dot amber"></span><div><b id="livingRoutineTitle">The city is moving</b><small id="livingRoutineText">Workers, shop staff and late commuters share the sidewalks.</small></div></div>
      <div class="living-metrics"><span><b id="livingFull">0</b><small>nearby detail</small></span><span><b id="livingMed">0</b><small>mid-range</small></span><span><b id="livingFar">0</b><small>background</small></span></div>
      <div class="living-demo-actions"><button data-time="8.2">MORNING</button><button data-time="13">DAY</button><button data-time="20.5">NIGHT</button><button data-weather="rain">RAIN</button></div>
      <p class="living-note">Shared events are local until an authority service is connected. No economy or account balance is fabricated here.</p>
    </div>`;
  document.body.appendChild(pulseEl);
  pulseEl.querySelector('#livingPulseToggle')!.addEventListener('click', () => {
    const body = pulseEl!.querySelector('#livingPulseBody') as HTMLElement;
    const open = body.hidden;
    body.hidden = !open;
    pulseEl!.classList.toggle('expanded', open);
  });
  pulseEl.querySelectorAll<HTMLButtonElement>('[data-time]').forEach((b) =>
    b.addEventListener('click', () => {
      LIVING.setTime(Number(b.dataset.time));
      toast(`World clock set to ${fmtHour(ENV.tod)} · schedules recalculated`, '#f7cb69');
    }),
  );
  pulseEl.querySelector('[data-weather="rain"]')?.addEventListener('click', () => {
    LIVING.setWeather(ENV.rain ? 'clear' : 'rain');
    toast(ENV.rain ? 'Rain is falling across Midtown' : 'The rain has cleared', '#79c8ff');
  });

  promptEl = document.createElement('div');
  promptEl.id = 'livingPrompt';
  promptEl.className = 'living-prompt';
  promptEl.hidden = true;
  promptEl.innerHTML = '<kbd>E</kbd><span></span><small>context action</small>';
  promptEl.addEventListener('click', () => {
    if (currentAction) interact(currentAction);
  });
  document.body.appendChild(promptEl);
  eventEl = document.createElement('div');
  eventEl.id = 'livingEvent';
  eventEl.className = 'living-event';
  eventEl.hidden = true;
  eventEl.innerHTML = '<span class="living-event-icon">!</span><div><small>LIVE EVENT</small><b></b><p></p></div>';
  document.body.appendChild(eventEl);
  jobEl = document.createElement('div');
  jobEl.id = 'livingJob';
  jobEl.className = 'living-job';
  jobEl.hidden = true;
  document.body.appendChild(jobEl);
  statusEl = document.createElement('div');
  statusEl.id = 'livingStatus';
  statusEl.className = 'living-status';
  statusEl.hidden = true;
  statusEl.innerHTML = '<span></span>';
  document.body.appendChild(statusEl);
  window.addEventListener('keydown', onLivingKey, { capture: true });
}
function onLivingKey(e: KeyboardEvent) {
  if (e.code === 'Escape' && conversationEl) {
    e.preventDefault();
    e.stopImmediatePropagation();
    closeConversation();
    return;
  }
  if (e.code !== 'KeyE' || e.repeat || S.mode !== 'play') return;
  if (conversationEl) {
    e.preventDefault();
    e.stopImmediatePropagation();
    return;
  }
  if (!currentAction) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  interact(currentAction);
}
function buildVenues() {
  // The existing game stages heroes and destroyers on opposite ends of Midtown. Keep a few destinations near each
  // stage and keep the denser commercial/entertainment cluster around Times Square, so both factions enter a city with
  // something meaningful within a short walk instead of a detached showcase island.
  const target = (base: Point, dx: number, dz: number) => nearestSidewalk(base.x + dx, base.z + dz);
  const specs = [
    {
      id: 'lantern-room',
      name: 'The Lantern Room',
      type: 'nightclub' as VenueType,
      district: 'Theater District',
      ...target(HERO_BASE, 42, 22),
      width: 11,
      depth: 7,
      hours: [18, 4] as [number, number],
    },
    {
      id: 'mercy-general',
      name: 'Mercy General',
      type: 'hospital' as VenueType,
      district: 'Midtown',
      ...target(HERO_BASE, -58, 18),
      width: 12,
      depth: 8,
      hours: [0, 24] as [number, number],
    },
    {
      id: 'market24',
      name: 'Market 24',
      type: 'market' as VenueType,
      district: 'Midtown',
      ...target(HERO_BASE, 18, -48),
      width: 10,
      depth: 7,
      hours: [6, 23] as [number, number],
    },
    {
      id: 'threadline',
      name: 'Threadline',
      type: 'clothing' as VenueType,
      district: 'Garment District',
      ...target(TS, -32, -35),
      width: 9,
      depth: 6,
      hours: [9, 21] as [number, number],
    },
    {
      id: 'juniper-table',
      name: 'Juniper Table',
      type: 'restaurant' as VenueType,
      district: 'Midtown',
      ...target(TS, 72, -20),
      width: 9,
      depth: 6,
      hours: [11, 23] as [number, number],
    },
    {
      id: 'switchyard',
      name: 'Switchyard Works',
      type: 'warehouse' as VenueType,
      district: 'Hudson Yards',
      ...target(VILL_BASE, 96, 48),
      width: 12,
      depth: 8,
      hours: [6, 20] as [number, number],
    },
    {
      id: 'precinct-17',
      name: '17th Precinct',
      type: 'police' as VenueType,
      district: 'Midtown',
      ...target(VILL_BASE, -96, -56),
      width: 9,
      depth: 7,
      hours: [0, 24] as [number, number],
    },
  ];
  LIVING.venues = specs.map(createVenue);
}
function buildNpcs() {
  LIVING.npcs.length = 0;
  const count = Math.min(PEDS.length, isTouch ? 120 : 220);
  for (let i = 0; i < count; i++) {
    const role = roles[i % roles.length];
    const n: LivingNpc = {
      id: `npc-${String(i + 1).padStart(3, '0')}`,
      name: `${firstNames[i % firstNames.length]} ${lastNames[(i * 3) % lastNames.length]}`,
      role,
      personality: personalities[(i * 5) % personalities.length],
      home: homeDistricts[i % homeDistricts.length],
      workplace:
        role === 'doctor' || role === 'nurse' || role === 'paramedic'
          ? 'Mercy General'
          : role === 'club visitor'
            ? 'The Lantern Room'
            : role === 'shop employee'
              ? 'Market 24'
              : role,
      ped: PEDS[i],
      state: 'commute',
      stateSince: 0,
      speed: 1.0 + (i % 5) * 0.17,
      conversation: null,
      lastTalk: -99,
    };
    n.ped.living = n;
    n.ped.livingBaseSpeed = n.speed;
    LIVING.npcs.push(n);
  }
  LIVING.npcCount = LIVING.npcs.length;
}
function addEventMarker(e: LivingEvent) {
  const g = new T.Group();
  g.position.set(e.x, groundAt(e.x, e.z) + 0.06, e.z);
  g.name = `event:${e.id}`;
  const ring = new T.Mesh(
    new T.RingGeometry(1.5, 1.72, 32),
    new T.MeshBasicMaterial({
      color: e.kind === 'medical emergency' ? 0xff5d62 : 0xffc852,
      transparent: true,
      opacity: 0.82,
      side: T.DoubleSide,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  g.add(ring);
  const beacon = new T.Mesh(
    new T.CylinderGeometry(0.08, 0.3, 3.4, 8),
    new T.MeshBasicMaterial({
      color: e.kind === 'medical emergency' ? 0xff4960 : 0xffcf64,
      transparent: true,
      opacity: 0.82,
    }),
  );
  beacon.position.y = 1.7;
  g.add(beacon);
  // A small responder prop makes public-service events readable in the world without spawning a second traffic fleet.
  if (e.kind === 'medical emergency' || e.kind === 'police investigation') {
    const responseMat = e.kind === 'medical emergency' ? whiteLight : dark;
    box(
      [2.5, 0.72, 1.25],
      responseMat,
      [2.8, 0.43, 1.1],
      g,
      e.kind === 'medical emergency' ? 'ambulance' : 'police-response-car',
    );
    box([1.15, 0.32, 0.9], glass, [2.8, 0.92, 1.1], g, 'responder-cab');
    box(
      [0.52, 0.07, 0.08],
      e.kind === 'medical emergency' ? neonAmber : blueLight,
      [2.45, 1.03, 1.1],
      g,
      'responder-light',
    );
    box(
      [0.52, 0.07, 0.08],
      e.kind === 'medical emergency' ? neonPink : neonAmber,
      [3.15, 1.03, 1.1],
      g,
      'responder-light',
    );
    for (const wx of [2.05, 3.55]) cyl(0.2, 0.12, dark, [wx, 0.22, 0.62], g, 10);
  }
  const tag = signTexture(
    e.kind === 'street performance' ? 'LIVE' : 'RESPOND',
    e.kind === 'medical emergency' ? '#ff626d' : '#ffd266',
    e.kind.toUpperCase(),
  );
  tag.scale.set(2.3, 0.58, 1);
  tag.position.y = 3.65;
  g.add(tag);
  eventRoot.add(g);
  e.group = g;
}
function spawnEvent(kind?: LivingEvent['kind']) {
  if (LIVING.event && LIVING.event.stage !== 'resolved') return;
  const venue = pick(LIVING.venues);
  const chosen =
    kind ||
    (LIVING.phase === 'night'
      ? pick(['nightclub event', 'street performance', 'car breakdown'] as LivingEvent['kind'][])
      : pick([
          'delivery arrival',
          'medical emergency',
          'police investigation',
          'street performance',
          'car breakdown',
        ] as LivingEvent['kind'][]));
  const copy: Record<LivingEvent['kind'], [string, string]> = {
    'medical emergency': ['Medical emergency', 'Paramedics are responding near Mercy General. Clear a path.'],
    'delivery arrival': ['Delivery arrival', 'A late shipment is being unloaded at a local business.'],
    'street performance': ['Street performance', 'A crowd is gathering around a live performer.'],
    'car breakdown': ['Car breakdown', 'A stalled vehicle is slowing the avenue. Traffic is merging around it.'],
    'police investigation': ['Police investigation', 'Officers are securing a small scene and asking for witnesses.'],
    'nightclub event': ['Nightclub event', 'The Lantern Room has opened its doors. Security is checking the queue.'],
  };
  const p =
    chosen === 'medical emergency'
      ? LIVING.venues.find((v) => v.id === 'mercy-general') || venue
      : chosen === 'nightclub event'
        ? LIVING.venues.find((v) => v.id === 'lantern-room') || venue
        : venue;
  const e = {
    id: `event-${Math.floor(Math.random() * 1e6)}`,
    kind: chosen,
    title: copy[chosen][0],
    detail: copy[chosen][1],
    x: p.x + 2.5,
    z: p.z - p.depth / 2 - 2.7,
    venue: p.id,
    started: performance.now() / 1000,
    duration: chosen === 'medical emergency' ? 0.35 : 0.22,
    stage: 'reported' as const,
    group: new T.Group(),
  } as LivingEvent;
  addEventMarker(e);
  if (chosen === 'medical emergency' || chosen === 'police investigation') {
    e.danger = { x: e.x, z: e.z, r: 14, until: performance.now() / 1000 + 18 };
    DANGER.push(e.danger);
  }
  LIVING.event = e;
  eventAccumulator = 0;
  toast(`${e.title} · ${p.name}`, chosen === 'medical emergency' ? '#ff6974' : '#ffd266');
}
function clearEvent() {
  const e = LIVING.event;
  if (!e) return;
  if (e.group.parent) e.group.parent.remove(e.group);
  if (e.danger) {
    const i = DANGER.indexOf(e.danger);
    if (i >= 0) DANGER.splice(i, 1);
  }
  LIVING.event = null;
}
function makeConversation(npc: LivingNpc) {
  conversationEl?.remove();
  conversationEl = document.createElement('section');
  conversationEl.className = 'living-dialogue';
  const role = npc.role[0].toUpperCase() + npc.role.slice(1);
  conversationEl.innerHTML = `<div class="living-dialogue-card"><button class="living-dialogue-close" aria-label="Close">×</button><small>LOCAL CONVERSATION · ${role.toUpperCase()}</small><h3>${npc.name}</h3><p class="living-dialogue-line"></p><div class="living-choices"><button data-i="0">Ask about the neighborhood</button><button data-i="1">Ask what they are doing</button><button data-i="2">Say goodbye</button></div></div>`;
  document.body.appendChild(conversationEl);
  const lines = [
    `${npc.personality === 'watchful' ? 'Keep your voice down. ' : ''}The ${npc.workplace} has been busy since ${phaseLabel(LIVING.phase).toLowerCase()}.`,
    npc.role === 'tourist'
      ? 'I am trying to find the waterfront. The avenue is louder than the map suggested.'
      : npc.role === 'delivery worker'
        ? 'Two more stops before the shift is over. The signals are helping tonight.'
        : `I am a ${npc.role}. I usually cross ${npc.home} before heading home.`,
    'Good luck out there. Watch the crossings.',
  ];
  const line = conversationEl.querySelector('.living-dialogue-line')!;
  line.textContent = lines[0];
  conversationEl.querySelector('.living-dialogue-close')!.addEventListener('click', closeConversation);
  conversationEl.querySelectorAll<HTMLButtonElement>('[data-i]').forEach((b) =>
    b.addEventListener('click', () => {
      const i = Number(b.dataset.i);
      line.textContent = lines[i];
      if (i === 2) window.setTimeout(closeConversation, 500);
      if (i === 0 && npc.role === 'tourist')
        toast('Direction shared · the tourist heads toward the waterfront', '#91cfff');
    }),
  );
}
function closeConversation() {
  conversationEl?.remove();
  conversationEl = null;
}
function enterVenue(v: Venue) {
  if (!v.open) {
    toast(`${v.name} is closed · open ${fmtHour(v.hours[0])}–${fmtHour(v.hours[1])}`, '#ff9a78');
    return;
  }
  LIVING.inside = v.id;
  if (player) {
    player.x = v.x;
    player.z = v.z - 0.3;
    player.vx = player.vz = 0;
    player.yaw = 0;
  }
  const interior = v.group.userData.interior as T.Group;
  if (interior) interior.visible = true;
  toast(`Entered ${v.name} · ${v.type} interior active`, v.type === 'nightclub' ? '#f05cff' : '#79c8ff');
}
function exitVenue(v: Venue) {
  LIVING.inside = null;
  if (player) {
    player.x = v.doorway.x;
    player.z = v.doorway.z;
    player.vx = player.vz = 0;
    player.yaw = Math.PI;
  }
  toast(`Back on the ${LIVING.district} street`, '#f7cb69');
}
function acceptJob() {
  LIVING.job = {
    kind: 'delivery',
    origin: 'market24',
    destination: 'juniper-table',
    state: 'carrying',
    started: performance.now() / 1000,
  };
  toast('Delivery accepted · collect from Market 24, then deliver to Juniper Table', '#9dffbc');
}
function completeJob() {
  if (!LIVING.job) return;
  LIVING.job.state = 'complete';
  toast('Delivery complete · local activity finished (account economy not modified)', '#9dffbc');
  window.setTimeout(() => {
    LIVING.job = null;
  }, 4200);
}
function interact(a: Action) {
  if (a.kind === 'npc') {
    a.npc.lastTalk = performance.now() / 1000;
    a.npc.state = 'talk';
    makeConversation(a.npc);
    return;
  }
  if (a.kind === 'event') {
    if (a.event.kind === 'delivery arrival' && !LIVING.job) {
      acceptJob();
      return;
    }
    a.event.stage = 'resolved';
    toast(`${a.event.title} reported · responders have the scene`, '#9dffbc');
    return;
  }
  if (a.kind === 'job') {
    if (a.phase === 'pickup') {
      acceptJob();
      return;
    }
    completeJob();
    return;
  }
  if (a.kind === 'venue') {
    if (LIVING.inside) {
      const inside = LIVING.venues.find((v) => v.id === LIVING.inside);
      if (inside && dist2(livingPosition(player), inside.doorway) < 10) exitVenue(inside);
      return;
    }
    if (a.venue.id === 'market24' && !LIVING.job) {
      acceptJob();
      return;
    }
    enterVenue(a.venue);
  }
}
function nearestAction(): Action | null {
  if (!player || !player.active || S.mode !== 'play') return null;
  const pp = livingPosition(player);
  if (LIVING.inside) {
    const v = LIVING.venues.find((x) => x.id === LIVING.inside);
    if (v) return { kind: 'venue', venue: v, distance: dist2(pp, v.doorway) };
  }
  let best: Action | null = null;
  if (LIVING.job?.state === 'carrying') {
    const dest = LIVING.venues.find((v) => v.id === LIVING.job!.destination);
    if (dest) {
      const d = dist2(pp, dest.doorway);
      if (d < 8) best = { kind: 'job', venue: dest, distance: d, phase: 'dropoff' };
    }
  }
  if (!best && LIVING.event && LIVING.event.stage !== 'resolved') {
    const d = dist2(pp, LIVING.event);
    if (d < 8) best = { kind: 'event', event: LIVING.event, distance: d };
  }
  if (!best) {
    for (const v of LIVING.venues) {
      const d = dist2(pp, v.doorway);
      // A venue owns a small curbside interaction zone. Collision resolution can nudge the player a metre or two
      // away from a doorway when the original city footprint is nearby, so do not require pixel-perfect alignment.
      if (d < 11 && (!best || d < best.distance)) best = { kind: 'venue', venue: v, distance: d };
    }
  }
  if (!best) {
    for (const n of LIVING.npcs) {
      const p = livingPosition(n.ped);
      const d = dist2(pp, p);
      if (d < 4.2 && (!best || d < best.distance)) best = { kind: 'npc', npc: n, distance: d };
    }
  }
  return best;
}
function updateNpcSchedules(now: number) {
  const hour = ENV.tod;
  const phase = phaseFor(hour);
  for (const v of LIVING.venues) v.open = openFor(v, hour);
  for (const n of LIVING.npcs) {
    const d = livingPosition(n.ped);
    const cameraD = Math.hypot(d.x - camera.position.x, d.z - camera.position.z);
    const background = cameraD > 150;
    if (background && n.id.charCodeAt(4) % 3 !== Math.floor(now) % 3) continue;
    const wanted = n.conversation && n.lastTalk > now - 7 ? 'talk' : scheduleState(n.role, phase);
    if (n.state !== wanted) {
      n.state = wanted;
      n.stateSince = now;
    }
    const p = n.ped;
    p.livingState = n.state;
    p.livingRole = n.role;
    p.livingBaseSpeed = n.speed;
    if (
      n.state === 'talk' ||
      n.state === 'rest' ||
      (n.state === 'work' && ['doctor', 'nurse', 'shop employee'].includes(n.role))
    )
      p.v = 0;
    else if (n.state === 'commute') p.v = n.speed * 1.12;
    else if (n.state === 'flee') p.v = n.speed * 2.1;
    else p.v = n.speed;
  }
}
function updateSocial(now: number) {
  LIVING.conversationCount = 0;
  for (const n of LIVING.npcs) n.conversation = null;
  const active = LIVING.npcs.filter(
    (n) => Math.hypot(n.ped.x - camera.position.x, n.ped.z - camera.position.z) < 90 && n.ped.deadT <= 0 && !n.ped.hid,
  );
  for (let i = 0; i < active.length; i++) {
    const a = active[i];
    if (a.lastTalk > now - 6 || a.state === 'flee') continue;
    for (let j = i + 1; j < active.length; j++) {
      const b = active[j];
      if (b.lastTalk > now - 6 || b.state === 'flee') continue;
      if (Math.hypot(a.ped.x - b.ped.x, a.ped.z - b.ped.z) > 3.5) continue;
      if (a.role === 'police officer' && b.role === 'club visitor') continue;
      a.conversation = b;
      b.conversation = a;
      a.lastTalk = b.lastTalk = now;
      a.state = b.state = 'talk';
      a.ped.v = b.ped.v = 0;
      a.ped.livingTalkPhase = Math.random() * Math.PI * 2;
      b.ped.livingTalkPhase = Math.random() * Math.PI * 2;
      LIVING.conversationCount++;
      break;
    }
  }
}
function updateActors(dt: number) {
  for (const v of LIVING.venues) {
    v.anim += dt;
    const night = v.type === 'nightclub' && v.open;
    v.sign.material.opacity = v.open ? 0.95 : 0.32;
    for (let i = 0; i < v.lights.length; i++)
      v.lights[i].intensity = v.open ? (night ? 4 + Math.sin(v.anim * 4 + i) * 1.2 : 2.2) : 0.28;
    for (let i = 0; i < v.actors.length; i++) {
      const a = v.actors[i];
      const phase = a.userData.phase || 0;
      if (a.userData.dancer && night) {
        a.position.y = Math.abs(Math.sin(v.anim * 2.7 + phase)) * 0.12;
        a.rotation.y += dt * (0.3 + (i % 3) * 0.1);
      } else a.position.y = Math.sin(v.anim * 0.8 + phase) * 0.012;
    }
  }
  const e = LIVING.event;
  if (e && e.group) {
    const ring = e.group.children[0];
    const beacon = e.group.children[1];
    if (ring) ring.scale.setScalar(0.92 + Math.sin(performance.now() / 180) * 0.08);
    if (beacon) beacon.visible = Math.floor(performance.now() / 330) % 2 === 0;
  }
}
function updateEvent(dt: number) {
  const now = performance.now() / 1000;
  if (LIVING.event) {
    const e = LIVING.event;
    if (e.stage === 'reported' && now - e.started > 6) {
      e.stage = 'responding';
      toast(`${e.title} · public services are on scene`, '#79c8ff');
    }
    if (e.stage === 'responding' && now - e.started > 23) {
      e.stage = 'resolved';
      toast(`${e.title} resolved · the street is returning to normal`, '#9dffbc');
    }
    if (e.stage === 'resolved' && now - e.started > 28) clearEvent();
    return;
  }
  eventAccumulator += dt;
  if (eventAccumulator > 12) spawnEvent();
}
function updateUI(dt: number) {
  uiAccumulator += dt;
  if (uiAccumulator < 0.12) return;
  uiAccumulator = 0;
  if (pulseEl) pulseEl.hidden = false;
  const phase = phaseFor(ENV.tod);
  LIVING.phase = phase;
  LIVING.hour = ENV.tod;
  LIVING.weather = ENV.rain ? 'rain' : ENV.cloudy ? 'cloudy' : 'clear';
  LIVING.district = player ? zoneAt(player.x, player.z) : 'Midtown';
  LIVING.openVenues = LIVING.venues.filter((v) => v.open).length;
  const rush = phase === 'morning' || phase === 'evening' ? 1.18 : phase === 'night' ? 0.62 : 0.94;
  const weatherDrag = ENV.rain ? 0.82 : ENV.cloudy ? 0.92 : 1;
  LIVING.traffic = Math.min(1, (CARS.length / 180) * rush * weatherDrag);
  currentAction = nearestAction();
  LIVING.lastAction = currentAction;
  setText(document.getElementById('livingDistrict'), LIVING.district.toUpperCase());
  setText(document.getElementById('livingPhase'), phaseLabel(phase));
  setText(document.getElementById('livingClock'), fmtHour(ENV.tod));
  setText(document.getElementById('livingWeather'), LIVING.weather.toUpperCase());
  setText(document.getElementById('livingPeople'), String(LIVING.activePopulation));
  setText(document.getElementById('livingOpen'), String(LIVING.openVenues));
  const traffic = LIVING.traffic > 0.72 ? 'BUSY' : LIVING.traffic > 0.4 ? 'MOVING' : 'LIGHT';
  setText(document.getElementById('livingTraffic'), traffic);
  setText(
    document.getElementById('livingRoutineTitle'),
    phase === 'morning'
      ? 'Commuters are leaving home'
      : phase === 'day'
        ? 'The commercial streets are active'
        : phase === 'evening'
          ? 'Restaurants and venues are filling up'
          : 'Night shift and nightlife are in motion',
  );
  setText(
    document.getElementById('livingRoutineText'),
    phase === 'morning'
      ? 'Cafés open, deliveries arrive and office workers converge on Midtown.'
      : phase === 'day'
        ? 'Shoppers, workers and tourists share the crossings around you.'
        : phase === 'evening'
          ? 'The Lantern Room is warming up while hospital and security crews stay on duty.'
          : 'Club visitors gather, street lights glow and public services continue their rounds.',
  );
  setText(document.getElementById('livingFull'), String(LIVING.metrics.full));
  setText(document.getElementById('livingMed'), String(LIVING.metrics.medium));
  setText(document.getElementById('livingFar'), String(LIVING.metrics.far));
  const event = LIVING.event && LIVING.event.stage !== 'resolved' ? LIVING.event : null;
  if (eventEl) {
    eventEl.hidden = !event;
    if (event) {
      eventEl.querySelector('b')!.textContent = event.title;
      eventEl.querySelector('p')!.textContent = event.detail;
      eventEl.classList.toggle('responding', event.stage === 'responding');
    }
  }
  if (promptEl) {
    promptEl.hidden = !currentAction || !!conversationEl;
    const span = promptEl.querySelector('span')!;
    if (currentAction?.kind === 'npc')
      span.textContent = `Talk to ${currentAction.npc.name} · ${currentAction.npc.role}`;
    else if (currentAction?.kind === 'event') span.textContent = `Respond to ${currentAction.event.title}`;
    else if (currentAction?.kind === 'job')
      span.textContent =
        currentAction.phase === 'dropoff'
          ? `Deliver package to ${currentAction.venue.name}`
          : `Collect package at ${currentAction.venue.name}`;
    else if (currentAction?.kind === 'venue')
      span.textContent = LIVING.inside
        ? `Exit ${currentAction.venue.name}`
        : currentAction.venue.id === 'market24' && !LIVING.job
          ? `Take a delivery shift at ${currentAction.venue.name}`
          : `Enter ${currentAction.venue.name}`;
  }
  if (jobEl) {
    jobEl.hidden = !LIVING.job;
    if (LIVING.job) {
      const dest = LIVING.venues.find((v) => v.id === LIVING.job!.destination);
      jobEl.innerHTML = `<small>ACTIVE ACTIVITY · DELIVERY</small><b>${LIVING.job.state === 'complete' ? 'COMPLETE' : LIVING.job.state === 'available' ? 'Pick up at Market 24' : `Deliver to ${dest?.name || 'destination'}`}</b><span>${LIVING.job.state === 'carrying' ? 'Follow the city streets. No account balance is changed.' : 'Local session activity'}</span>`;
    }
  }
  if (statusEl) {
    statusEl.hidden = !LIVING.inside && !LIVING.message;
    statusEl.querySelector('span')!.textContent = LIVING.inside
      ? `INSIDE · ${LIVING.venues.find((v) => v.id === LIVING.inside)?.name || ''}`
      : LIVING.message;
  }
  const t = document.getElementById('livingToast');
  if (t) {
    toastTimer -= dt;
    if (toastTimer <= 0) t.remove();
  }
}
function updateMetrics() {
  const p = player ? livingPosition(player) : { x: camera.position.x, z: camera.position.z };
  let full = 0;
  let medium = 0;
  let far = 0;
  let active = 0;
  for (const n of LIVING.npcs) {
    const d = dist2(p, n.ped);
    if (d < 45) full++;
    else if (d < 120) medium++;
    else far++;
    if (d < 120) active++;
  }
  LIVING.metrics.full = full;
  LIVING.metrics.medium = medium;
  LIVING.metrics.far = far;
  LIVING.activePopulation = active;
}

export function initLivingWorld() {
  if (initialized) return;
  initialized = true;
  scene.add(livingRoot);
  buildUI();
  buildVenues();
  buildNpcs();
  LIVING.message = 'The city is awake. Nearby people have routines, roles and places to be.';
  LIVING.npcCount = LIVING.npcs.length;
  LIVING.venues.forEach((v) => {
    const interior = v.group.userData.interior as T.Group;
    if (interior) interior.visible = true;
  });
  updateMetrics();
}
export function preLivingUpdate(dt: number) {
  if (!initialized || S.mode !== 'play') return;
  clockAccumulator += dt;
  if (clockAccumulator > 0.45) {
    clockAccumulator = 0;
    updateNpcSchedules(performance.now() / 1000);
  }
}
export function updLivingWorld(dt: number) {
  if (!initialized || S.mode !== 'play') return;
  const now = performance.now() / 1000;
  if (socialAccumulator <= 0) {
    socialAccumulator = 0.9;
    updateSocial(now);
    updateMetrics();
  } else socialAccumulator -= dt;
  updateEvent(dt);
  updateActors(dt);
  updateUI(dt);
  LIVING.metrics.updates++;
}
export function livingInfo() {
  return {
    phase: LIVING.phase,
    hour: LIVING.hour,
    weather: LIVING.weather,
    district: LIVING.district,
    npcs: LIVING.npcCount,
    activePopulation: LIVING.activePopulation,
    conversations: LIVING.conversationCount,
    venues: LIVING.venues.map((v) => ({ id: v.id, name: v.name, type: v.type, open: v.open })),
    event: LIVING.event ? { id: LIVING.event.id, kind: LIVING.event.kind, stage: LIVING.event.stage } : null,
    job: LIVING.job ? { ...LIVING.job } : null,
    metrics: { ...LIVING.metrics },
  };
}
