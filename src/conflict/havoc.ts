// Havoc (N7): heavy weapons, storefronts that can be wrecked, fire, the fire department, and Heroes rebuilding.
// Shared by the page (solo), the Node hub and the Cloudflare Durable Object; the authority decides all of it.
//
//   GL-40       a single-shot 40 mm launcher (bought at a gun store). The client says where it aimed (a point); the
//               authority clamps it to the weapon's range, stops it at the first building in the way, flies the shell
//               for real (about 45 m/s) and sets off the blast itself: damage falls off over 7 m, to players of the
//               other side (and the shooter, standing too close), police officers and cruisers. Firing one is a
//               serious offence: heat.
//   storefronts fictional storefronts at real Midtown corners. A blast nearby wears one down: damaged (glass out,
//               scorched), then on fire. A fire burns for two minutes and then the place is gutted (ruined). Fire
//               spreads to a neighbouring storefront now and then, and hurts anyone standing in it.
//   fire dept.  a fire starts, the nearest firehouse sends a rescue engine along the street grid, lights and siren;
//               at the scene its roof cannon puts the fire out in a few seconds. What burned stays damaged or ruined.
//   rebuild     a Hero standing at a damaged or ruined storefront (not on fire) can rebuild it: a few seconds on site,
//               paid by the city. A Destroyer whose blast ruined one is paid by the other side. Both a few times a day.
//
// The client sends only an aim point (x, z) or a storefront id. Damage, fire, payouts and states are the authority's.
import { AVE_T, ST_S, fromGrid, nextWaypoint } from '../vehicles/grid.ts';
import { pay } from './econ.ts';
import { hurtUnit } from './cops.ts';
import { scarAt } from './scars.ts';

const AV: Record<number, number> = { 12: 0, 11: 1, 10: 2, 9: 3, 8: 4, 7: 5, 6: 6 };
const X = (st: number, ave: number) => {
  const g = fromGrid(ST_S[st - 30], AVE_T[AV[ave]]);
  return { x: Math.round(g.x * 10) / 10, z: Math.round(g.z * 10) / 10 };
};
const ord = (n: number) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');

export const HAVOC = {
  range: 95, // m: the furthest a shell flies
  shellSpd: 45, // m/s
  blastR: 7, // m: damage to people and cars
  blastDmg: 120, // at the centre (falls off to nothing at blastR)
  selfK: 0.6, // the shooter takes this share standing in their own blast
  unitDmg: 150, // a cruiser at the centre
  siteR: 18, // m: a blast this close to a storefront's corner hurts it
  siteDmg: 70,
  siteHp: 100,
  hitAt: 75, // hp at or below: damaged
  fireAt: 35, // at or below: catches fire
  burnFor: 120, // s: a fire left alone guts the place
  burnHurt: 8, // hp a second to anyone within burnR of a fire
  burnR: 5,
  spreadEvery: 30, // s: a fire tries to jump this often
  spreadP: 0.3,
  spreadR: 80,
  engineSpd: 16, // m/s
  sprayR: 22, // m: the engine stops this close and sprays
  sprayFor: 10, // s to put a fire out
  buildR: 12,
  buildFor: 12, // s on site to rebuild
  buildPay: 150,
  wreckPay: 80,
  payDay: 12, // paid rebuilds or wrecks a day
  offence: 3, // heat for firing a launcher in the city
};

/** Fictional storefronts at real Midtown intersections (street grid from src/vehicles/grid.ts). */
const site = (id: string, name: string, st: number, ave: number) => ({ id, name, where: `${ave}th Ave & W ${ord(st)} St`, ...X(st, ave) });
export const HSITES = [
  site('hs9_42', 'Port Diner', 42, 9),
  site('hs10_45', 'Clinton Hardware', 45, 10),
  site('hs8_50', 'Fiftieth Street Laundromat', 50, 8),
  site('hs7_47', 'Duffy Souvenirs', 47, 7),
  site('hs11_47', 'Westside Tire Shop', 47, 11),
  site('hs6_40', 'Library Newsstand', 40, 6),
  site('hs9_36', 'Garment Pawn & Loan', 36, 9),
  site('hs8_33', 'Penn Electronics', 33, 8),
  site('hs10_49', 'Hell\'s Kitchen Florist', 49, 10),
  site('hs7_54', 'Seventh Avenue Pharmacy Annex', 54, 7),
  site('hs6_55', 'Sixth Avenue Cafe', 55, 6),
  site('hs9_57', 'Columbus Wine & Spirits', 57, 9),
  site('hs11_39', 'Lincoln Tunnel Auto Glass', 39, 11),
  site('hs12_44', 'Pier Bait & Tackle', 44, 12),
];
/** W6: high-rises at real Midtown corners (fictional names; the client sets the tallest building on the block alight).
 *  They take a lot more to set on fire, burn twice as long and take longer to rebuild. */
const tower = (id: string, name: string, st: number, ave: number) => ({ id, name, where: `${ave}th Ave & W ${ord(st)} St`, tower: true as const, ...X(st, ave) });
export const TOWERS = [
  tower('tw6_47', 'Calder Tower', 47, 6),
  tower('tw7_52', 'Meridian Plaza', 52, 7),
  tower('tw6_42', 'Bryant Exchange Building', 42, 6),
  tower('tw8_45', 'Westway Tower', 45, 8),
  tower('tw7_38', 'Garment Center Tower', 38, 7),
  tower('tw9_52', 'Ninth Avenue Heights', 52, 9),
  tower('tw10_42', 'Hudson View Residences', 42, 10),
];
export type Place = { id: string; name: string; where: string; x: number; z: number; tower?: true };
/** Every place that can burn: storefronts and high-rises. */
export const PLACES: Place[] = [...HSITES, ...TOWERS];
export const placeOf = (id: string) => PLACES.find((o) => o.id === id);
/** W6: what a high-rise and the arson both take; how the city's devastation turns into a Destroyer takeover. */
export const RUIN = {
  towerHp: 300,
  towerBurn: 240, // s a high-rise burns before it is gutted
  towerSpray: 25, // s for an engine to put it out
  towerBuild: 30, // s on site to rebuild one
  towerPay: 400,
  towerR: 30, // m: a blast this close to the foot of a high-rise hurts it
  towerK: 0.8, // share of a storefront's blast damage
  torchFor: 4, // s on site to set a place on fire
  torchR: 12, // m (a high-rise: 18)
  torchCool: 20, // s between two fires set by one player
  torchHeat: 2,
  weightTower: 3, // a high-rise counts as much as three storefronts towards the devastation
  driftAt: 30, // % devastation from which the Destroyers gain ground
  driftEvery: 30, // s
  fallAt: 90, // %: the city falls to the Destroyers
  standAt: 50, // %: below this a fallen city stands again
};
export const maxHp = (q: Place) => (q.tower ? RUIN.towerHp : HAVOC.siteHp);
/** How wrecked the city is, 0..100 (storefronts and high-rises, by state). */
export function devastation(s: any) {
  const h: HavocState | undefined = s.havoc;
  if (!h) return 0;
  const V: Record<SiteSt, number> = { ok: 0, hit: 0.35, fire: 0.8, ruin: 1 };
  let sum = 0,
    all = 0;
  for (const q of PLACES) {
    const w = q.tower ? RUIN.weightTower : 1;
    all += w;
    const st = h.sites[q.id];
    if (st) sum += w * V[st.st];
  }
  return all ? Math.round((sum / all) * 1000) / 10 : 0;
}
/** Firehouses (fictional companies at real corners). */
export const FIREHOUSES = [
  { id: 'fh10_48', name: 'Engine Co. 9 / Ladder 4', where: '10th Ave & W 48th St', ...X(48, 10) },
  { id: 'fh7_37', name: 'Engine Co. 22', where: '7th Ave & W 37th St', ...X(37, 7) },
  { id: 'fh6_52', name: 'Rescue Co. 3', where: '6th Ave & W 52nd St', ...X(52, 6) },
];

export type SiteSt = 'ok' | 'hit' | 'fire' | 'ruin';
export type HSite = { hp: number; st: SiteSt; t: number; fireT?: number; spreadT?: number; by?: string; out?: number };
export type Shell = { id: string; x0: number; z0: number; x: number; z: number; t0: number; t1: number; by: string; side: 'h' | 'v'; k?: BlastKind };
/** W5: what each explosive does: blast radius and damage to people, cars and storefronts; how far and fast it flies. */
export type BlastKind = 'gl' | 'rpg' | 'frag';
export const BLAST: Record<BlastKind, { r: number; dmg: number; unit: number; site: number; siteR: number; range: number; spd: number }> = {
  gl: { r: 7, dmg: 120, unit: 150, site: 70, siteR: 18, range: 95, spd: 45 },
  rpg: { r: 10, dmg: 190, unit: 280, site: 135, siteR: 24, range: 150, spd: 80 },
  frag: { r: 6, dmg: 105, unit: 80, site: 30, siteR: 12, range: 30, spd: 15 },
};
/** a thrown grenade bursts on its fuse, never sooner */
export const FUSE = 2.4;
export type Engine = { id: string; x: number; z: number; hd: number; st: 'go' | 'spray' | 'back'; site: string; fh: string; until?: number };
export type HavocState = { sites: Record<string, HSite>; shells: Shell[]; engines: Record<string, Engine> };

type Host = {
  s: any;
  rng: () => number;
  id(p: string): string;
  ev(k: string, m: string, o?: any): void;
  damage(t: any, dmg: number, by: string, zone?: any): number;
  officerDown(o: any, a: any): void;
  addHeat(p: any, n: number): void;
  recordCrime(p: any, id: string, points: number, x: number, z: number, publicReport: boolean): boolean;
  walls?: { clear(ax: number, az: number, bx: number, bz: number, slack?: number): boolean } | null;
};
type R = { ok: boolean; why?: string; a?: any };
const d2 = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
const day = (now: number) => Math.floor(now / 86400);

export function havocOf(s: any): HavocState {
  if (!s.havoc) s.havoc = { sites: {}, shells: [], engines: {} };
  const h: HavocState = s.havoc;
  for (const q of PLACES) if (!h.sites[q.id]) h.sites[q.id] = { hp: maxHp(q), st: 'ok', t: 0 };
  return h;
}
/** Paid a few times a day (numbers in stats, so they persist with the account). */
function payOnce(A: Host, p: any, amt: number, k: string, d: string) {
  const st = p.stats;
  const today = day(A.s.now);
  if (st.hvD !== today) ((st.hvD = today), (st.hvN = 0));
  if ((st.hvN || 0) >= HAVOC.payDay) return 0;
  st.hvN = (st.hvN || 0) + 1;
  pay(A, p, amt, 'c', k, d);
  return amt;
}

/** A launcher round leaves (rules.ts shoot already took the round and checked the weapon and fire rate). */
export function launch(A: Host, p: any, ax: number, az: number, ry: number, kind: BlastKind = 'gl'): R {
  const s = A.s;
  const h = havocOf(s);
  const B = BLAST[kind] || BLAST.gl;
  // where it goes: the aim point, or straight ahead, never past the range
  let dx = Number(ax) - p.x,
    dz = Number(az) - p.z;
  if (!Number.isFinite(dx) || !Number.isFinite(dz) || Math.hypot(dx, dz) < 1) {
    const yaw = Number.isFinite(ry) ? ry : p.ry || 0;
    dx = Math.sin(yaw) * B.range;
    dz = Math.cos(yaw) * B.range;
  }
  let d = Math.hypot(dx, dz);
  if (d > B.range) ((dx *= B.range / d), (dz *= B.range / d), (d = B.range));
  // the first building in the way stops it (2 m steps along the line)
  if (A.walls)
    for (let f = 2; f < d; f += 2) {
      const k = f / d;
      if (!A.walls.clear(p.x, p.z, p.x + dx * k, p.z + dz * k, 0)) {
        const k0 = Math.max(0.02, (f - 1.5) / d); // bursts against the wall
        dx *= k0;
        dz *= k0;
        d = Math.hypot(dx, dz);
        break;
      }
    }
  const fly = Math.max(0.1, d / B.spd);
  const sh: Shell = { id: A.id('sh'), x0: p.x, z0: p.z, x: p.x + dx, z: p.z + dz, t0: s.now, t1: s.now + (kind === 'frag' ? Math.max(FUSE, fly) : fly), by: p.id, side: p.side, ...(kind !== 'gl' ? { k: kind } : {}) };
  h.shells.push(sh);
  // Firing alone does not prove who or what was harmed; actual damage is scored at impact.
  return { ok: true, a: { shell: sh.id, k: kind, x: Math.round(sh.x * 10) / 10, z: Math.round(sh.z * 10) / 10, t: Math.round((sh.t1 - s.now) * 100) / 100 } };
}
/** W5: throw a frag grenade (one of those carried): it arcs to the aim point (at most 30 m) and bursts on its fuse. */
export function throwFrag(A: Host, p: any, ax: number, az: number, ry: number): R {
  const s = A.s;
  if (p.st !== 'ACTIVE') return { ok: false, why: 'You are not able to act.' };
  if (p.veh) return { ok: false, why: 'Not from a car.' };
  // solo bots carry two each, without buying them
  const n = Math.max(0, Math.floor(p.bot && p.stats.frag === undefined ? 2 : Number(p.stats.frag) || 0));
  if (!n) return { ok: false, why: 'No grenades. Gun stores sell them.' };
  if (s.now - (p.thrAt || -1e9) < 1.1) return { ok: false, why: 'too fast' };
  p.thrAt = s.now;
  p.stats.frag = n - 1;
  const r = launch(A, p, ax, az, ry, 'frag');
  return { ok: true, a: { ...r.a, frag: n - 1 } };
}

function burst(A: Host, sh: Shell) {
  const s = A.s;
  const B = BLAST[sh.k || 'gl'] || BLAST.gl;
  const by = s.players[sh.by];
  const f = (dd: number, r: number) => Math.max(0, 1 - dd / r);
  let hurt = 0;
  // people: the other side, and the shooter if they stood in it
  for (const t of Object.values<any>(s.players)) {
    if (t.st !== 'ACTIVE') continue;
    const k = f(d2(t.x, t.z, sh.x, sh.z), B.r);
    if (k <= 0) continue;
    if (t.id === sh.by) A.damage(t, B.dmg * k * HAVOC.selfK, sh.by, 'torso');
    else if (t.side !== sh.side) {
      A.damage(t, B.dmg * k, sh.by, 'torso');
      hurt++;
    }
  }
  // police officers on foot (an incident) and cruisers
  for (const o of Object.values<any>(s.officers || {})) {
    if (o.st === 'down' || o.st === 'gone') continue;
    const k = f(d2(o.x, o.z, sh.x, sh.z), B.r);
    if (k <= 0) continue;
    o.hp -= B.dmg * k;
    hurt++;
    if (o.hp <= 0 && by) A.officerDown(o, by);
  }
  if (by)
    for (const u of Object.values<any>(s.units || {})) {
      if (u.st === 'wreck') continue;
      const k = f(d2(u.x, u.z, sh.x, sh.z), B.r + 2);
      if (k > 0) (hurtUnit(A as any, u, B.unit * k, by), hurt++);
    }
  // storefronts
  const h = havocOf(s);
  for (const q of PLACES) {
    const R0 = q.tower ? RUIN.towerR : B.siteR;
    const dd = d2(q.x, q.z, sh.x, sh.z);
    if (dd > R0) continue;
    const st = h.sites[q.id];
    if (st.st === 'ruin') continue;
    const before = st.hp;
    st.hp = Math.max(0, st.hp - B.site * (q.tower ? RUIN.towerK : 1) * (1 - (dd / R0) * 0.6));
    if (by && st.hp < before) A.recordCrime(by, `impact:${sh.id}:${q.id}`, (before - st.hp) / maxHp(q) * (q.tower ? 90 : 35), q.x, q.z, true);
    st.by = sh.by;
    setState(A, q, st);
  }
  // W6: the street keeps the crater
  scarAt(s, sh.x, sh.z, 'blast');
  A.ev('blast', '', { x: Math.round(sh.x * 10) / 10, z: Math.round(sh.z * 10) / 10, by: sh.by, a: { sh: sh.id, n: hurt, k: sh.k || 'gl' } });
}
/** Move a storefront to the state its condition calls for (never back up: only a rebuild does that). */
function setState(A: Host, q: Place, st: HSite) {
  const s = A.s;
  const k = maxHp(q) / HAVOC.siteHp;
  if (st.st === 'ok' && st.hp <= HAVOC.hitAt * k) ((st.st = 'hit'), (st.t = s.now), A.ev('site', `${q.name} (${q.where}) was hit.`, { x: q.x, z: q.z, a: { id: q.id, st: 'hit' } }));
  if ((st.st === 'ok' || st.st === 'hit') && st.hp <= HAVOC.fireAt * k) ignite(A, q, st);
}
function ignite(A: Host, q: Place, st: HSite) {
  const s = A.s;
  st.st = 'fire';
  st.t = s.now;
  st.fireT = s.now;
  st.spreadT = s.now + HAVOC.spreadEvery;
  st.hp = Math.min(st.hp, HAVOC.fireAt * (maxHp(q) / HAVOC.siteHp));
  A.ev('site', q.tower ? `${q.name} is on fire, floor after floor (${q.where}). The fire department is on its way.` : `Fire at ${q.name}, ${q.where}. The fire department is on its way.`, { x: q.x, z: q.z, a: { id: q.id, st: 'fire' } });
  dispatch(A, q);
}
/** The nearest firehouse sends an engine (one per fire). */
function dispatch(A: Host, q: Place) {
  const h = havocOf(A.s);
  if (Object.values(h.engines).some((e) => e.site === q.id && e.st !== 'back')) return;
  const fh = FIREHOUSES.reduce((a, b) => (d2(b.x, b.z, q.x, q.z) < d2(a.x, a.z, q.x, q.z) ? b : a));
  const e: Engine = { id: A.id('eng'), x: fh.x, z: fh.z, hd: 0, st: 'go', site: q.id, fh: fh.id };
  h.engines[e.id] = e;
}
function drive(e: Engine, tx: number, tz: number, spd: number, dt: number) {
  let left = spd * dt;
  for (let i = 0; i < 4 && left > 1e-3; i++) {
    const w = nextWaypoint(e.x, e.z, tx, tz);
    const d = d2(e.x, e.z, w.x, w.z);
    if (d < 1e-3) break;
    const k = Math.min(1, left / d);
    e.hd = Math.atan2(w.x - e.x, w.z - e.z);
    e.x += (w.x - e.x) * k;
    e.z += (w.z - e.z) * k;
    left -= d * k;
  }
}
/** The fire at a storefront is out: what is left stays damaged or ruined. */
function putOut(A: Host, q: Place, st: HSite, ruined: boolean) {
  const s = A.s;
  st.st = ruined || st.hp <= HAVOC.fireAt * 0.5 * (maxHp(q) / HAVOC.siteHp) ? 'ruin' : 'hit';
  st.t = s.now;
  st.out = s.now;
  delete st.fireT;
  if (st.st === 'ruin') {
    st.hp = 0;
    const by = st.by && s.players[st.by];
    if (by && by.side === 'v') {
      const n = payOnce(A, by, HAVOC.wreckPay, 'havoc', `Wrecked ${q.name}`);
      by.stats.wrecked = (by.stats.wrecked || 0) + 1;
      if (n) A.ev('solo', `${q.name} is gutted. +$${n} from the Destroyers.`, { to: by.id });
    }
    A.ev('site', `${q.name} (${q.where}) is gutted. Heroes can rebuild it.`, { x: q.x, z: q.z, a: { id: q.id, st: 'ruin' } });
    if (by) by.stats.gutted = (by.stats.gutted || 0) + (q.tower ? RUIN.weightTower : 1);
  } else A.ev('site', `The fire at ${q.name} is out.`, { x: q.x, z: q.z, a: { id: q.id, st: 'hit' } });
}

export function tickHavoc(A: Host, dt: number) {
  const s = A.s;
  if (!s.havoc && !HSITES.length) return;
  const h = havocOf(s);
  // shells that have arrived
  if (h.shells.length) {
    const due = h.shells.filter((q) => s.now >= q.t1);
    if (due.length) {
      h.shells = h.shells.filter((q) => s.now < q.t1);
      for (const q of due) burst(A, q);
    }
  }
  // fires: burn, hurt, spread, gut
  for (const q of PLACES) {
    const st = h.sites[q.id];
    if (st.st !== 'fire') continue;
    for (const t of Object.values<any>(s.players))
      if (t.st === 'ACTIVE' && !t.veh && d2(t.x, t.z, q.x, q.z) < HAVOC.burnR) A.damage(t, HAVOC.burnHurt * dt, st.by || 'fire', 'legs');
    if (s.now >= (st.spreadT || 0)) {
      st.spreadT = s.now + HAVOC.spreadEvery;
      if (A.rng() < HAVOC.spreadP) {
        const next = PLACES.filter((o) => o.id !== q.id && (h.sites[o.id].st === 'ok' || h.sites[o.id].st === 'hit') && d2(o.x, o.z, q.x, q.z) < HAVOC.spreadR).sort(
          (a, b) => d2(a.x, a.z, q.x, q.z) - d2(b.x, b.z, q.x, q.z),
        )[0];
        if (next) {
          const ns = h.sites[next.id];
          ns.by = st.by;
          ns.hp = Math.min(ns.hp, HAVOC.fireAt * (maxHp(next) / HAVOC.siteHp));
          ignite(A, next, ns);
        }
      }
    }
    if (s.now - (st.fireT || s.now) >= (q.tower ? RUIN.towerBurn : HAVOC.burnFor)) putOut(A, q, st, true);
  }
  // fire engines: drive there, spray, drive home
  for (const e of Object.values(h.engines)) {
    const q = placeOf(e.site)!;
    const st = h.sites[e.site];
    if (!q || !st) {
      delete h.engines[e.id];
      continue;
    }
    if (e.st === 'go') {
      if (st.st !== 'fire') e.st = 'back';
      else if (d2(e.x, e.z, q.x, q.z) <= HAVOC.sprayR) ((e.st = 'spray'), (e.until = s.now + (q.tower ? RUIN.towerSpray : HAVOC.sprayFor)));
      else drive(e, q.x, q.z, HAVOC.engineSpd, dt);
    } else if (e.st === 'spray') {
      if (st.st !== 'fire') e.st = 'back';
      else if (s.now >= (e.until || 0)) {
        putOut(A, q, st, false);
        e.st = 'back';
      }
    } else {
      const fh = FIREHOUSES.find((f) => f.id === e.fh)!;
      if (d2(e.x, e.z, fh.x, fh.z) < 4) delete h.engines[e.id];
      else drive(e, fh.x, fh.z, HAVOC.engineSpd * 0.7, dt);
    }
  }
  // rebuilds in progress
  for (const p of Object.values<any>(s.players)) {
    if (!p.build) continue;
    const q = placeOf(p.build.id);
    const st = q && h.sites[q.id];
    if (!q || !st || p.st !== 'ACTIVE' || p.veh || d2(p.x, p.z, q.x, q.z) > HAVOC.buildR + (q.tower ? 8 : 2) || st.st === 'fire' || st.st === 'ok') {
      if (q && p.st === 'ACTIVE') A.ev('solo', 'Rebuild stopped: stay at the storefront.', { to: p.id });
      delete p.build;
      continue;
    }
    if (s.now - p.build.t >= (q.tower ? RUIN.towerBuild : HAVOC.buildFor)) {
      delete p.build;
      st.st = 'ok';
      st.hp = maxHp(q);
      st.t = s.now;
      delete st.by;
      p.stats.rebuilt = (p.stats.rebuilt || 0) + 1;
      const n = payOnce(A, p, q.tower ? RUIN.towerPay : HAVOC.buildPay, 'havoc', `Rebuilt ${q.name}`);
      A.ev('site', `${p.name} rebuilt ${q.name}.`, { x: q.x, z: q.z, a: { id: q.id, st: 'ok' } });
      A.ev('solo', n ? `${q.name} is open again. +$${n} from the city.` : `${q.name} is open again. (The city pays for ${HAVOC.payDay} rebuilds a day.)`, { to: p.id });
    }
  }
  tickRuin(A, dt);
}

/** W6: Destroyers setting places on fire (a few seconds on site), and what the devastation does to the city. */
function tickRuin(A: Host, dt: number) {
  const s = A.s;
  const h = havocOf(s);
  for (const p of Object.values<any>(s.players)) {
    if (!p.torch) continue;
    const q = placeOf(p.torch.id);
    const st = q && h.sites[q.id];
    if (!q || !st || p.st !== 'ACTIVE' || p.veh || d2(p.x, p.z, q.x, q.z) > (q.tower ? 18 : RUIN.torchR) + 2 || st.st === 'fire' || st.st === 'ruin') {
      if (q && p.st === 'ACTIVE' && st && st.st !== 'fire') A.ev('solo', 'Stopped: stay at the building.', { to: p.id });
      delete p.torch;
      continue;
    }
    if (s.now - p.torch.t >= RUIN.torchFor) {
      delete p.torch;
      p.torchAt = s.now;
      st.by = p.id;
      ignite(A, q, st);
      A.recordCrime(p, `arson:${q.id}:${s.now}`, q.tower ? 70 : 25, q.x, q.z, true);
      p.stats.torched = (p.stats.torched || 0) + 1;
      scarAt(s, q.x, q.z, 'blast');
    }
  }
  const c = s.city;
  if (!c) return;
  const w = devastation(s);
  c.wreck = w;
  // the Destroyers gain ground while the city burns
  if (w >= RUIN.driftAt) {
    c.wreckT = (c.wreckT || 0) + dt;
    if (c.wreckT >= RUIN.driftEvery) {
      c.wreckT = 0;
      c.control = Math.max(-100, c.control - Math.floor(w / RUIN.driftAt));
    }
  } else c.wreckT = 0;
  // the city hears when it gets worse, and when it falls
  const lvl = w >= 75 ? 3 : w >= 50 ? 2 : w >= 25 ? 1 : 0;
  if (lvl > (c.wreckLvl || 0)) A.ev('wreck', ['', 'A quarter of the city is damaged. Heroes: rebuild.', 'Half the city is in ruins. The Destroyers are winning the streets.', 'The city is burning. Three quarters of it is in ruins.'][lvl], { a: { w, lvl } });
  c.wreckLvl = lvl;
  if (!c.fallen && w >= RUIN.fallAt) {
    c.fallen = s.now;
    c.control = -100;
    A.ev('wreck', 'The city has fallen. The Destroyers hold it, until the Heroes rebuild.', { a: { w, fall: 1 } });
  } else if (c.fallen && w < RUIN.standAt) {
    delete c.fallen;
    A.ev('wreck', 'The city stands again. The Heroes rebuilt it.', { a: { w, stand: 1 } });
  }
}

/** Commands: build (a Hero starts rebuilding a storefront or a high-rise), burn (a Destroyer sets one on fire). */
export function havocCmd(A: Host, p: any, c: { k?: string; id?: string }): R {
  const s = A.s;
  if (p.st !== 'ACTIVE') return { ok: false, why: 'You cannot do that now.' };
  const h = havocOf(s);
  if (c.k === 'burn') {
    const q = placeOf(String(c.id || ''));
    if (!q) return { ok: false, why: 'Nothing to burn there.' };
    if (p.side !== 'v') return { ok: false, why: 'Heroes do not burn the city.' };
    if (p.veh) return { ok: false, why: 'Get out of the car first.' };
    if (d2(p.x, p.z, q.x, q.z) > (q.tower ? 18 : RUIN.torchR)) return { ok: false, why: `Go to ${q.name} first.` };
    const st = h.sites[q.id];
    if (st.st === 'fire') return { ok: false, why: 'It is already burning.' };
    if (st.st === 'ruin') return { ok: false, why: 'Nothing left to burn.' };
    if (s.now - (p.torchAt || -1e9) < RUIN.torchCool) return { ok: false, why: `Wait ${Math.ceil(RUIN.torchCool - (s.now - p.torchAt))} s.` };
    if (p.torch) return { ok: false, why: 'Already at it.' };
    p.torch = { id: q.id, t: s.now };
    return { ok: true, a: { id: q.id, need: RUIN.torchFor } };
  }
  if (c.k === 'build') {
    const q = placeOf(String(c.id || ''));
    if (!q) return { ok: false, why: 'Nothing to rebuild there.' };
    if (p.side !== 'h') return { ok: false, why: 'Only Heroes rebuild the city.' };
    if (p.veh) return { ok: false, why: 'Get out of the car first.' };
    if (d2(p.x, p.z, q.x, q.z) > HAVOC.buildR + (q.tower ? 6 : 0)) return { ok: false, why: `Go to ${q.name} first.` };
    const st = h.sites[q.id];
    if (st.st === 'ok') return { ok: false, why: 'It is in one piece.' };
    if (st.st === 'fire') return { ok: false, why: 'It is on fire. Wait for the fire department.' };
    p.build = { id: q.id, t: s.now };
    return { ok: true, a: { id: q.id, need: q.tower ? RUIN.towerBuild : HAVOC.buildFor } };
  }
  return { ok: false, why: 'bad command' };
}

/** What every client sees: the storefronts that are not intact, shells in flight, engines on the road. */
export function havocView(s: any) {
  const h: HavocState | undefined = s.havoc;
  if (!h) return null;
  const sites: Record<string, { st: SiteSt; hp: number; t: number; fireT?: number }> = {};
  for (const [id, st] of Object.entries(h.sites)) if (st.st !== 'ok') sites[id] = { st: st.st, hp: Math.round(st.hp), t: st.t, ...(st.fireT ? { fireT: st.fireT } : {}) };
  return {
    sites,
    shells: h.shells.map((q) => ({ id: q.id, x0: q.x0, z0: q.z0, x: q.x, z: q.z, t0: q.t0, t1: q.t1, by: q.by, ...(q.k ? { k: q.k } : {}) })),
    engines: Object.values(h.engines).map((e) => ({ id: e.id, x: Math.round(e.x * 10) / 10, z: Math.round(e.z * 10) / 10, hd: Math.round(e.hd * 100) / 100, st: e.st, site: e.site })),
  };
}
