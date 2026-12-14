// Life inside the Midtown Detention Center: the other inmates and the fights.
//
// Fourteen inmates (people the game runs, not players) keep the prison's day: chow in the mess hall, then the yard
// (basketball, the weight bench and the pull-up bar, standing around talking, the bleachers, pacing, shadow-boxing),
// then the dayroom (cards, the TV, the payphones), round and round. Like the guards' patrols, where each inmate is and
// what they are doing is a function of the authority's clock, so every client draws the same prison without any of it
// going over the network, and the authority can check a punch against where the inmate really is.
//
// Fights. A prisoner can punch anyone in there: another inmate or a guard. An inmate who is hit always fights back,
// and the nearest friend joins in; they chase the one who hit them and swing until they are knocked down or the
// player is. A guard who is hit answers with the baton and the sentence grows. Everything that does damage happens
// here, in the authority: the client only asks (`hit` with `to` = 'inm:<n>' or 'grd:<n>') and draws what comes back
// (state in view.prison.inm, the blows in view.prison.blows). A player knocked out inside wakes up in their cell.
//
// Two inmates also settle a score in the yard every other day (a scripted fight nobody needs to start).
import type { Player, Result } from './rules.ts';

export const YARD = {
  /** Local bounds of the whole compound (cell block, mess hall and dayroom, back corridor, yard). */
  bounds: { x0: -27, x1: 45.6, z0: -29.6, z1: 10.5 },
  messTables: [
    { x: 20.5, z: 3 },
    { x: 26.5, z: 3 },
    { x: 20.5, z: -2 },
    { x: 26.5, z: -2 },
  ],
  counter: { x0: 18, x1: 30, z0: 8.3, z1: 9.1 },
  cardTables: [
    { x: 36, z: -2 },
    { x: 36, z: 5 },
  ],
  tv: { x: 45.4, z: 1.5 },
  phones: [
    { x: 39.5, z: 10.2 },
    { x: 41.7, z: 10.2 },
  ],
  court: { x0: 31, x1: 44.5, z0: -25, z1: -11 },
  hoop: { x: 45.2, z: -18 },
  bleachers: { x0: 19, x1: 29, z: -28.2 },
  pullup: { x: -12, z: -27.6 },
  doors: { cm: { x: 16, z: 0 }, cy: { x: 0, z: -6 }, my: { x: 29.5, z: -6 } },
};
export const CYCLE = 240; // one prison "day": chow, yard, dayroom
const PHASES = [
  { k: 'meal', at: 0 },
  { k: 'yard', at: 80 },
  { k: 'day', at: 170 },
] as const;
export const INMATE_NAMES = ['Big Lou', 'Tico', 'Rook', 'Deshawn', 'Mikey Two', 'Sal', 'Professor', 'Juju', 'Spider', 'Nate', 'Ox', 'Benny', 'Kofi', 'Rizzo'];
export const INMATE_N = INMATE_NAMES.length;

export type Act = 'eat' | 'line' | 'serve' | 'ball' | 'lift' | 'talk' | 'cheer' | 'pace' | 'box' | 'cards' | 'tv' | 'phone' | 'walk' | 'fight' | 'down';
type Spot = { x: number; z: number; yaw: number; act: Act };

const facing = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);
/** Seats on a mess table's benches: three a side, facing the table. */
function benchSeat(t: number, n: number): Spot {
  const tb = YARD.messTables[t];
  const north = n < 3;
  const x = tb.x + ((n % 3) - 1) * 1.0;
  const z = tb.z + (north ? 0.78 : -0.78);
  return { x, z, yaw: north ? Math.PI : 0, act: 'eat' };
}
function roundSeat(t: number, n: number, act: Act): Spot {
  const c = YARD.cardTables[t];
  const a = (n / 4) * Math.PI * 2 + 0.4;
  const x = c.x + Math.sin(a) * 0.95,
    z = c.z + Math.cos(a) * 0.95;
  return { x, z, yaw: facing(x, z, c.x, c.z), act };
}
// where each inmate goes in each part of the day (index = inmate)
const MEAL: Spot[] = [
  benchSeat(0, 0),
  benchSeat(0, 1),
  benchSeat(0, 4),
  benchSeat(1, 0),
  benchSeat(1, 3),
  benchSeat(1, 5),
  benchSeat(2, 1),
  benchSeat(2, 2),
  benchSeat(2, 3),
  benchSeat(3, 4),
  { x: 22, z: 7.5, yaw: 0, act: 'line' },
  { x: 23.1, z: 7.6, yaw: 0, act: 'line' },
  { x: 25, z: 9.8, yaw: Math.PI, act: 'serve' },
  benchSeat(3, 0),
];
const talkAt = (k: number): Spot => {
  const c = { x: 6, z: -19 },
    a = (k / 3) * Math.PI * 2;
  const x = c.x + Math.sin(a) * 0.9,
    z = c.z + Math.cos(a) * 0.9;
  return { x, z, yaw: facing(x, z, c.x, c.z), act: 'talk' };
};
const YARDS: Spot[] = [
  { x: 36, z: -16, yaw: Math.PI / 2, act: 'ball' },
  { x: 38, z: -20, yaw: Math.PI / 2, act: 'ball' },
  { x: 41, z: -14, yaw: Math.PI / 2, act: 'ball' },
  { x: 40, z: -22, yaw: Math.PI / 2, act: 'ball' },
  { x: -8, z: -13.1, yaw: Math.PI, act: 'lift' },
  { x: YARD.pullup.x, z: YARD.pullup.z + 0.4, yaw: Math.PI, act: 'lift' },
  talkAt(0),
  talkAt(1),
  talkAt(2),
  { x: 23, z: YARD.bleachers.z + 0.5, yaw: 0.7, act: 'cheer' },
  { x: 25.5, z: YARD.bleachers.z + 0.5, yaw: 0.8, act: 'cheer' },
  { x: -14, z: -9, yaw: Math.PI / 2, act: 'pace' },
  { x: 12, z: -9, yaw: Math.PI / 2, act: 'pace' },
  { x: 12, z: -24, yaw: 0, act: 'box' },
];
const DAY: Spot[] = [
  roundSeat(0, 0, 'cards'),
  roundSeat(0, 1, 'cards'),
  roundSeat(0, 2, 'cards'),
  roundSeat(0, 3, 'cards'),
  roundSeat(1, 0, 'cards'),
  roundSeat(1, 1, 'cards'),
  roundSeat(1, 2, 'cards'),
  { x: 41, z: 0.6, yaw: Math.PI / 2, act: 'tv' },
  { x: 41, z: 2.4, yaw: Math.PI / 2, act: 'tv' },
  { x: 42.6, z: 1.5, yaw: Math.PI / 2, act: 'tv' },
  { x: 39.4, z: 1.5, yaw: Math.PI / 2, act: 'tv' },
  { x: YARD.phones[0].x, z: 9.65, yaw: 0, act: 'phone' },
  { x: YARD.phones[1].x, z: 9.65, yaw: 0, act: 'phone' },
  { x: 38.2, z: 1.2, yaw: Math.PI / 2 + 0.6, act: 'talk' },
];
const BY_PHASE = { meal: MEAL, yard: YARDS, day: DAY };

/* ---------------------------------------------------------------- walking between rooms */
const zone = (x: number, z: number) => (z < -6 ? 'Y' : x > 16 ? 'M' : 'C');
function route(a: { x: number; z: number }, b: { x: number; z: number }) {
  const za = zone(a.x, a.z),
    zb = zone(b.x, b.z);
  if (za === zb) return [a, b];
  const D = YARD.doors;
  const via = (d: { x: number; z: number }, ax: number, az: number) => [
    { x: d.x - ax, z: d.z - az },
    { x: d.x + ax, z: d.z + az },
  ];
  const key = [za, zb].sort().join('');
  let door: { x: number; z: number }[];
  if (key === 'CM') door = via(D.cm, 1, 0);
  else if (key === 'CY') door = via(D.cy, 0, 1);
  else door = via(D.my, 0, 1);
  // pass through the doorway in the direction of travel
  const first = door[0],
    second = door[1];
  const d1 = Math.hypot(first.x - a.x, first.z - a.z),
    d2 = Math.hypot(second.x - a.x, second.z - a.z);
  return d1 <= d2 ? [a, first, second, b] : [a, second, first, b];
}
function along(pts: { x: number; z: number }[], d: number) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    if (d <= l) {
      const f = l > 0 ? d / l : 1;
      return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, yaw: facing(a.x, a.z, b.x, b.z), done: false };
    }
    d -= l;
  }
  const e = pts[pts.length - 1];
  return { x: e.x, z: e.z, yaw: 0, done: true };
}
const pathLen = (pts: { x: number; z: number }[]) => pts.slice(1).reduce((s, b, i) => s + Math.hypot(b.x - pts[i].x, b.z - pts[i].z), 0);
const WALK = 1.35;
// a small deterministic hash for per-inmate variety (no shared random state: client and authority must agree)
const hash = (a: number, b: number) => {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Where inmate i is at time t, and what they are doing, from the schedule alone. */
export function inmateAt(i: number, t: number): { x: number; z: number; yaw: number; act: Act } {
  const cyc = Math.floor(t / CYCLE),
    u = t - cyc * CYCLE;
  let pi = PHASES.length - 1;
  while (pi > 0 && u < PHASES[pi].at) pi--;
  const ph = PHASES[pi];
  const prev = PHASES[(pi + PHASES.length - 1) % PHASES.length];
  const to = BY_PHASE[ph.k][i],
    from = BY_PHASE[prev.k][i];
  // set off a few seconds apart, not all at once
  const into = u - ph.at - hash(i, cyc * 3 + pi) * 6;
  const prevCyc = pi === 0 ? cyc - 1 : cyc;
  if (into < 0) return { ...activity(from, i, t, prevCyc), act: from.act === 'pace' || from.act === 'ball' ? 'walk' : from.act };
  // leave from wherever the last activity left them (a pacer mid-line, a player on the court)
  const tDep = cyc * CYCLE + ph.at + hash(i, cyc * 3 + pi) * 6;
  const start = activity(from, i, tDep, prevCyc);
  const pts = route(start, to);
  const L = pathLen(pts);
  if (into * WALK < L) {
    const p = along(pts, into * WALK);
    return { x: p.x, z: p.z, yaw: p.yaw, act: 'walk' };
  }
  // the scripted yard fight, every other day: two of the talkers square off
  if (ph.k === 'yard' && cyc % 2 === 1 && (i === 6 || i === 7)) {
    const ft = u - ph.at;
    if (ft > 35 && ft < 52) {
      const c = { x: 6, z: -19 };
      const x = c.x + (i === 6 ? -0.6 : 0.6),
        z = c.z;
      return { x, z, yaw: i === 6 ? Math.PI / 2 : -Math.PI / 2, act: 'fight' };
    }
  }
  const act = activity(to, i, t, cyc);
  // a pacer or a player falls into their rhythm over a few seconds rather than appearing mid-stride
  const settle = (into * WALK - L) / WALK / 4;
  if (settle < 1 && (act.x !== to.x || act.z !== to.z)) return { ...act, x: to.x + (act.x - to.x) * settle, z: to.z + (act.z - to.z) * settle };
  return act;
}
/** The moving activities: basketball players run between spots on the court, pacers walk their line. */
function activity(s: Spot, i: number, t: number, cyc: number) {
  if (s.act === 'ball') {
    const C = YARD.court;
    const k = Math.floor(t / 3.2);
    // each player keeps to their part of the half court, cutting to a new spot within a few metres every 3.2 s
    const cx = s.x,
      cz = s.z;
    const pick = (n: number) => ({
      x: Math.max(C.x0 + 1, Math.min(C.x1 - 1, cx + (hash(i * 7 + 1, n) - 0.5) * 7)),
      z: Math.max(C.z0 + 1, Math.min(C.z1 - 1, cz + (hash(i * 7 + 2, n) - 0.5) * 7)),
    });
    const a = pick(k),
      b = pick(k + 1);
    const f = Math.min(1, (t / 3.2 - k) * 1.6);
    const x = a.x + (b.x - a.x) * f,
      z = a.z + (b.z - a.z) * f;
    // running while moving, facing the hoop while standing
    return f < 1 ? { x, z, yaw: facing(a.x, a.z, b.x, b.z), act: 'ball' as Act } : { x, z, yaw: facing(x, z, YARD.hoop.x, YARD.hoop.z), act: 'ball' as Act };
  }
  if (s.act === 'pace') {
    const len = 10,
      sp = 1.1;
    const d = (t * sp + hash(i, cyc) * len * 2) % (len * 2);
    const off = d < len ? d : len * 2 - d;
    return { x: s.x + off, z: s.z, yaw: d < len ? Math.PI / 2 : -Math.PI / 2, act: 'pace' as Act };
  }
  return { x: s.x, z: s.z, yaw: s.yaw, act: s.act };
}

/* ---------------------------------------------------------------- the fights (authority) */
export const YARD_CFG = {
  inmateHp: 70,
  downFor: 14, // an inmate knocked down gets back up after this long
  madFor: 14, // how long an inmate keeps after the one who hit them
  chase: 3.2, // m/s
  reach: 1.35, // an inmate's punch
  punchGap: 1.15,
  punchDmg: [6, 10],
  baton: 12, // a guard's answer
  guardAdd: 20, // seconds added to the sentence for each blow on a guard
  guardAddMax: 120,
  koHp: 0.5, // a knocked-out player wakes in their cell with this share of their health
  hitRange: 2.4,
};
export type InmState = { hp: number; down: number; mad: string; madUntil: number; x: number; z: number; last: number };
export type Blow = { from: string; to: string; t: number };
type Auth = { s: any; rng: () => number; ev: (k: string, m: string, o?: any) => void };

function state(A: Auth) {
  const pr = A.s.prison;
  if (!pr.inm) pr.inm = {};
  if (!pr.blows) pr.blows = [];
  return pr as { inm: Record<string, InmState>; blows: Blow[]; distractUntil: number; distractStart: number; added?: Record<string, number> };
}
/** Where inmate i is now: the schedule, unless they are in a fight or down. */
export function inmatePos(view: { now: number; prison: any }, i: number) {
  const st: InmState | undefined = view.prison && view.prison.inm && view.prison.inm[i];
  if (st && (st.down > view.now || st.madUntil > view.now)) return { x: st.x, z: st.z, yaw: 0, act: (st.down > view.now ? 'down' : 'fight') as Act, st };
  return { ...inmateAt(i, view.now), st };
}
function blow(A: Auth, from: string, to: string) {
  const pr = state(A);
  pr.blows.push({ from, to, t: A.s.now });
  // only the last moment's blows matter to anyone drawing them
  while (pr.blows.length && A.s.now - pr.blows[0].t > 2) pr.blows.shift();
  if (pr.blows.length > 24) pr.blows.splice(0, pr.blows.length - 24);
}
/** Damage to a player inside. At zero they are knocked out and wake up in their cell. */
export function prisonHurt(A: Auth & { s: any }, p: Player, dmg: number, cells: { x: number; z: number }[]) {
  p.hp = Math.max(0, p.hp - dmg);
  p.lastHurt = A.s.now;
  if (p.hp > 0) return;
  p.hp = Math.round(p.max * YARD_CFG.koHp);
  const c = cells[p.cell] || cells[0];
  p.px = c.x;
  p.pz = c.z - 0.5;
  p.pt = A.s.now;
  p.tele++;
  // whoever was after them lets it go
  for (const st of Object.values(state(A).inm)) if (st.mad === p.id) st.madUntil = 0;
  A.ev('ko', 'You were knocked out cold. You wake up on your bunk, aching.', { to: p.id });
}
/**
 * A prisoner punches someone inside: another inmate ('inm:<n>') or a guard ('grd:<n>', n = patrol index, or 'grd:d'
 * for the officer at the office door). Range, pace and damage are the authority's.
 */
export function yardHit(
  A: Auth,
  p: Player,
  to: string,
  dmg: number,
  guardAt: (i: number, t: number, du?: number, ds?: number) => { x: number; z: number },
  guardPost: { x: number; z: number },
  cells: { x: number; z: number }[],
  hitGap: number,
  maxDmg: number,
): Result {
  const s = A.s;
  if (p.st !== 'IMPRISONED') return { ok: false, why: 'not inside' };
  if (!(dmg > 0)) return { ok: false, why: 'bad damage' };
  if (s.now - (p.lastHit || -99) < hitGap) return { ok: false, why: 'too fast' };
  dmg = Math.min(dmg, maxDmg);
  const pr = state(A);
  const [kind, n] = to.split(':');
  if (kind === 'inm') {
    const i = Number(n);
    if (!Number.isInteger(i) || i < 0 || i >= INMATE_N) return { ok: false, why: 'invalid target' };
    const at = inmatePos(s, i);
    if (at.act === 'down') return { ok: false, why: 'already down' };
    if (Math.hypot(at.x - p.px, at.z - p.pz) > YARD_CFG.hitRange) return { ok: false, why: 'out of range' };
    p.lastHit = s.now;
    const st = pr.inm[i] || (pr.inm[i] = { hp: YARD_CFG.inmateHp, down: 0, mad: '', madUntil: 0, x: at.x, z: at.z, last: 0 });
    if (st.down <= s.now && st.hp <= 0) st.hp = YARD_CFG.inmateHp;
    if (st.madUntil <= s.now) {
      st.x = at.x;
      st.z = at.z;
    }
    st.hp -= dmg;
    blow(A, p.id, to);
    if (st.hp <= 0) {
      st.down = s.now + YARD_CFG.downFor;
      st.madUntil = 0;
      A.ev('yard', `You dropped ${INMATE_NAMES[i]}. The yard goes quiet for a second.`, { to: p.id });
      return { ok: true, a: { hp: 0, down: true } };
    }
    // they always fight back, and the nearest friend jumps in
    const fresh = st.madUntil <= s.now;
    st.mad = p.id;
    st.madUntil = s.now + YARD_CFG.madFor;
    if (fresh) {
      let best = -1,
        bd = 4;
      for (let j = 0; j < INMATE_N; j++) {
        if (j === i) continue;
        const q = inmatePos(s, j);
        if (q.act === 'down') continue;
        const d = Math.hypot(q.x - at.x, q.z - at.z);
        if (d < bd) {
          bd = d;
          best = j;
        }
      }
      if (best >= 0) {
        const q = inmatePos(s, best);
        const sj = pr.inm[best] || (pr.inm[best] = { hp: YARD_CFG.inmateHp, down: 0, mad: '', madUntil: 0, x: q.x, z: q.z, last: 0 });
        if (sj.madUntil <= s.now) {
          sj.x = q.x;
          sj.z = q.z;
        }
        sj.mad = p.id;
        sj.madUntil = s.now + YARD_CFG.madFor;
      }
      // a fight draws the guards, like one started at the weight bench
      if (pr.distractUntil <= s.now) {
        pr.distractStart = s.now;
        pr.distractUntil = s.now + 8;
      }
      A.ev('yard', `${INMATE_NAMES[i]} swings back${best >= 0 ? ` and ${INMATE_NAMES[best]} jumps in` : ''}!`, { to: p.id });
    }
    return { ok: true, a: { hp: Math.max(0, st.hp) } };
  }
  if (kind === 'grd') {
    const gp = n === 'd' ? { x: guardPost.x, z: guardPost.z - 0.8 } : guardAt(Number(n), s.now, pr.distractUntil, pr.distractStart);
    if (n !== 'd' && !(Number.isInteger(Number(n)) && Number(n) >= 0 && Number(n) < 3)) return { ok: false, why: 'invalid target' };
    if (Math.hypot(gp.x - p.px, gp.z - p.pz) > YARD_CFG.hitRange) return { ok: false, why: 'out of range' };
    p.lastHit = s.now;
    // the guard answers with the baton at once, and the sentence grows
    blow(A, p.id, to);
    blow(A, to, p.id);
    pr.added = pr.added || {};
    const added = pr.added[p.id] || 0;
    const more = Math.min(YARD_CFG.guardAdd, Math.max(0, YARD_CFG.guardAddMax - added));
    pr.added[p.id] = added + more;
    p.sentenceEnd += more;
    A.ev('yard', more > 0 ? `The guard clubs you back. +${more} s on your sentence.` : 'The guard clubs you back.', { to: p.id });
    prisonHurt(A, p, YARD_CFG.baton, cells);
    return { ok: true, a: { hp: p.hp, added: more } };
  }
  return { ok: false, why: 'invalid target' };
}
/** Per authority tick: angry inmates chase and punch; the knocked-down get up. */
export function tickYard(A: Auth, dt: number, cells: { x: number; z: number }[]) {
  const s = A.s;
  const pr = A.s.prison;
  if (!pr || !pr.inm) return;
  for (const [k, st] of Object.entries<InmState>(pr.inm)) {
    if (st.down > 0 && st.down <= s.now) {
      st.down = 0;
      st.hp = YARD_CFG.inmateHp;
    }
    if (st.madUntil <= s.now) {
      if (st.down <= s.now && st.hp >= YARD_CFG.inmateHp) delete pr.inm[k];
      continue;
    }
    const p: Player | undefined = s.players[st.mad];
    if (!p || p.st !== 'IMPRISONED') {
      st.madUntil = 0;
      continue;
    }
    const dx = p.px - st.x,
      dz = p.pz - st.z,
      d = Math.hypot(dx, dz);
    if (d > YARD_CFG.reach * 0.8) {
      const stp = Math.min(d - YARD_CFG.reach * 0.8, YARD_CFG.chase * dt);
      st.x += (dx / d) * stp;
      st.z += (dz / d) * stp;
    }
    if (d < YARD_CFG.reach + 0.25 && s.now - st.last >= YARD_CFG.punchGap) {
      st.last = s.now;
      const [lo, hi] = YARD_CFG.punchDmg;
      blow(A, 'inm:' + k, p.id);
      prisonHurt(A, p, Math.round(lo + A.rng() * (hi - lo)), cells);
    }
  }
}
