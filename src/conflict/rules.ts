// ABADDON City War: the rules. One authority owns every important world-state change: faction membership, incidents
// and their objectives, health, incapacitation, arrests, prison sentences, bribes, escapes, rewards and city control.
// Clients only send intents (commands); the authority checks each against its own state and positions and answers
// with the new state. The same code runs in the page for solo play (with bots) and in server/citywar-server.ts for
// shared multiplayer, so the rules cannot drift apart. It has no DOM and no three.js; its only import is a type.
import type { Walls } from './walls.ts';

export type Side = 'h' | 'v';
export type PState = 'ACTIVE' | 'DOWNED' | 'ARRESTED' | 'IMPRISONED';
export type IncStatus = 'CREATED' | 'ACTIVE' | 'ESCALATING' | 'RESOLVING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
/** Story stage of an incident, shown to players. */
export type IncStage = 'crime' | 'police' | 'standoff' | 'heroes' | 'escape' | 'resolved';
export type CityStatus = 'HERO_CONTROLLED' | 'DESTROYER_CONTROLLED' | 'CONTESTED' | 'UNDER_ATTACK' | 'RECOVERING';

/** Balancing. All times in seconds, distances in metres, money in ABADDON credits (in-game only, never real money). */
/** Bumped when the rules change in a way worth checking on a live server (shown in /status). */
export const RULES_VERSION = 3;

export const CFG = {
  sentence: 240, // 4 minutes behind bars
  heroDown: 8, // heroes recover at their base after this
  downTime: 30, // an incapacitated Destroyer who is not arrested gets back up after this
  recoverHp: 0.35,
  arrestRange: 2.6,
  arrestHold: 1.6,
  transport: 4, // arrested -> in prison
  maxDmg: 45,
  hitRange: 4.6,
  hitGap: 0.22,
  maxSpeed: 15,
  /** Players enter the city at a random clear street spot within this many metres of their team's base. */
  spawnR: 150,
  /**
   * When opponents are in the city, a player enters (or comes back) this far from one of them: close enough to reach
   * on foot within about a minute (250 m in a straight line is about 300 m along the streets: a minute's run at
   * 5.2 m/s, 35 s sprinting), not so close that the fight starts on arrival.
   */
  spawnNear: [50, 250] as [number, number],
  wallSlack: 0.3, // server: how deep (m) a reported position may be inside a footprint (rounding)
  wallCut: 0.8, // server: how deep the straight line between two reports may cut a building corner
  facingCos: 0.17, // server: melee target within about 80 degrees of the attacker's facing
  workRange: 6,
  pickRange: 2.4,
  extractRange: 10,
  holdRange: 14,
  incidentLimit: 420, // the operation fails for the Destroyers after 7 minutes
  maxIncidents: 2,
  siteCooldown: 90,
  call911: 5, // a civilian calls it in
  policeSpeed: 25, // driving with sirens, about 90 km/h
  policeDelay: 6,
  heroAlertAfterPolice: 20,
  extractHold: 8, // loading the van
  officerHp: 60,
  officerRange: 32,
  officerCool: 1.15,
  officerHit: 0.42,
  officerDmg: 7,
  officerSpeed: 4,
  startCash: 300,
  arrestReward: 120,
  bribeBase: 140,
  bribePerSec: 1,
  bribeChance: 0.62,
  bribePenalty: 60,
  bribeLock: 120,
  backdoorOpen: 45,
  digTime: 28,
  digRange: 1.6,
  toolRange: 1.4,
  guardFov: 0.62, // cos of half-angle (about 52 degrees)
  guardSight: 9,
  caughtPenalty: 90,
  escapeLock: 90,
  tunnelOpen: 30,
  distractTime: 15,
  distractCool: 60,
  wanted: 120,
  sideLock: 600,
  recovering: 60,
  balanceSlack: 3,
};

export const INCIDENT_TYPES = {
  store_robbery: { title: 'Store robbery', obj: 'loot', work: 30, reward: 350, police: 4, severity: 1, control: 10 },
  bank_robbery: { title: 'Bank robbery', obj: 'loot', work: 55, reward: 900, police: 7, severity: 3, control: 25 },
  gem_theft: { title: 'High-value theft', obj: 'loot', work: 40, reward: 650, police: 5, severity: 2, control: 18 },
  takeover: { title: 'Building takeover', obj: 'hold', work: 75, reward: 600, police: 6, severity: 2, control: 22 },
} as const;
export type IncType = keyof typeof INCIDENT_TYPES;

/**
 * Incident sites at real Midtown corners (positions in the game frame of public/data/nyc-midtown.json, door = the
 * sidewalk in front of the storefront). The businesses are fictional. `types` lists which incidents the site supports.
 */
export const SITES = [
  { id: 'bodega44', name: 'Corner bodega', where: '9th Ave & W 44th St', x: -1232.4, z: 2418.5, ax: -1241, az: 2405, types: ['store_robbery'] as IncType[], extract: 'x1' },
  { id: 'bank42', name: 'Midtown Mercantile Bank', where: '7th Ave & W 42nd St', x: -822.8, z: 2808.4, ax: -842, az: 2814, types: ['bank_robbery'] as IncType[], extract: 'x1' },
  { id: 'gems47', name: 'Forty-Seventh Gem Exchange', where: 'W 47th St & 6th Ave', x: -391, z: 2594, ax: -407, az: 2594, types: ['gem_theft'] as IncType[], extract: 'x2' },
  { id: 'plaza41', name: 'Transit plaza', where: '8th Ave & W 41st St', x: -1137, z: 2754.1, ax: -1122, az: 2755, types: ['takeover'] as IncType[], extract: '' },
];
export const EXTRACTS = {
  x1: { name: 'Getaway van, 10th Ave & W 39th St', x: -1694, z: 2626.7 },
  x2: { name: 'Getaway van, 11th Ave & W 52nd St', x: -1403.9, z: 1599.6 },
};
/** Police dispatch: the Midtown North precinct block, W 54th St & 8th Ave. */
export const PRECINCT = { x: -633, z: 1846.7 };

/* ---------------------------------------------------------------- prison layout (local metres, origin = hall centre)
   Cell block hall x -15..15, z -6..6; six cells along the north wall (z 6..10); the yard south of the hall
   (x -15..15, z -30..-6); the guard office and back door at the west end; a loose drain in the yard's far corner. */
export const PRISON = {
  cells: [-12.5, -7.5, -2.5, 2.5, 7.5, 12.5].map((x) => ({ x, z: 8 })),
  guardPost: { x: -13, z: 0 }, // the guard who can be bribed, by the office door
  backdoor: { x: -16.5, z: 0 },
  exit: { x: -26, z: 0 }, // end of the back corridor
  tunnel: { x: 12.5, z: -28 },
  tunnelExit: { x: 12.5, z: -28 }, // crawling into the opened drain
  distract: { x: -8, z: -14 }, // a weight bench: starting a fight there pulls the guards over
  tools: [
    { x: 13.5, z: 3.5 },
    { x: -9, z: -24 },
    { x: 4, z: -9 },
    { x: -12.5, z: 9 },
  ],
  release: { x: 0, z: 0 },
};
/** Guard patrols: closed loops walked at constant speed. Position is a function of time, so every client draws them
 * where the authority checks them. */
export const GUARD_PATHS = [
  { speed: 1.25, pts: [[-12, -2], [12, -2], [12, 2], [-12, 2]] },
  { speed: 1.4, pts: [[-13, -9], [13, -9], [13, -22], [-13, -22]] },
  { speed: 1.1, pts: [[6, -26], [-12, -26], [-12, -12], [6, -12]] },
];
export function guardAt(i: number, t: number, distractUntil = 0, distractStart = 0) {
  const g = GUARD_PATHS[i];
  if (distractUntil > t && i > 0) {
    // guards 2 and 3 walk to the disturbance and stay there, facing it
    const p = PRISON.distract,
      k = Math.min(1, (t - distractStart) / 4);
    const b = pathPos(g, distractStart);
    const tx = p.x + (i === 1 ? 1.5 : -1.5),
      tz = p.z + 1;
    return { x: b.x + (tx - b.x) * k, z: b.z + (tz - b.z) * k, dx: p.x - tx, dz: p.z - tz };
  }
  return pathPos(g, t);
}
function pathPos(g, t) {
  const pts = g.pts;
  let total = 0;
  const seg = [];
  for (let k = 0; k < pts.length; k++) {
    const a = pts[k],
      b = pts[(k + 1) % pts.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    seg.push(l);
    total += l;
  }
  let s = (t * g.speed) % total;
  for (let k = 0; k < pts.length; k++) {
    if (s <= seg[k]) {
      const a = pts[k],
        b = pts[(k + 1) % pts.length],
        f = s / seg[k];
      return { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, dx: b[0] - a[0], dz: b[1] - a[1] };
    }
    s -= seg[k];
  }
  return { x: pts[0][0], z: pts[0][1], dx: 1, dz: 0 };
}
export function guardSees(i: number, t: number, x: number, z: number, du = 0, ds = 0) {
  const g = guardAt(i, t, du, ds);
  const vx = x - g.x,
    vz = z - g.z,
    d = Math.hypot(vx, vz);
  if (d > CFG.guardSight) return false;
  if (d < 1.2) return true;
  const fl = Math.hypot(g.dx, g.dz) || 1;
  return (vx * g.dx + vz * g.dz) / (d * fl) > CFG.guardFov;
}

/* ---------------------------------------------------------------- state */
export type Stats = { captures: number; arrested: number; escapes: number; won: number; lost: number; bribes: number; incidents: number };
export type Player = {
  id: string;
  name: string;
  side: Side;
  bot: boolean;
  /** Body the player picked (0 man, 1 woman): cosmetic, so others draw the right character. */
  gd?: number;
  online: boolean;
  st: PState;
  hp: number;
  max: number;
  x: number;
  z: number;
  pt: number; // time of the last accepted position
  cash: number;
  downAt: number;
  downBy: string;
  arrestBy: string;
  arrestStart: number;
  arrestAt: number;
  sentenceEnd: number;
  cell: number;
  px: number; // position inside the prison (local)
  pz: number;
  hasTool: boolean;
  tool: number; // which tool spot holds this prisoner's tool
  backdoorUntil: number;
  bribeLock: number;
  bribes: number[]; // times of recent bribe attempts
  escapeLock: number;
  wantedUntil: number;
  sideLock: number;
  lastHit: number;
  lastHurt: number;
  inc: string;
  carrying: boolean;
  lastN: number;
  tele: number; // bumped when the authority moves the player (respawn, release, escape)
  stats: Stats;
  ry?: number; // facing (yaw) the client last reported; forward is (sin ry, cos ry)
  atk?: number; // the client's latest attack (count * 8 + kind), so other players see the swing; no game effect
  lastSelfHurt?: number;
};
export type Officer = {
  id: string;
  inc: string;
  x: number;
  z: number;
  hp: number;
  st: 'enroute' | 'post' | 'arrest' | 'down' | 'gone';
  px: number;
  pz: number;
  tgt: string;
  cool: number;
  arrT: number;
  car: number;
};
export type Incident = {
  id: string;
  type: IncType;
  site: string;
  st: IncStatus;
  stage: IncStage;
  by: string[];
  heroes: string[];
  started: number;
  called: number; // when the 911 call came in (0 = not yet)
  eta: number; // police arrival time
  arrived: number;
  alerted: number; // when the Heroes were alerted
  prog: number;
  loot: { carrier: string; x: number; z: number; state: 'inside' | 'carried' | 'dropped' | 'secured' | 'escaped' };
  units: number;
  backup: boolean;
  winner: '' | Side;
  ended: number;
  reason: string;
  severity: number;
  load?: number;
};
export type GameEvent = { n: number; t: number; k: string; m: string; side?: Side | ''; to?: string; inc?: string; a?: any };
export type City = {
  id: string;
  name: string;
  control: number; // -100 (Destroyers) .. 100 (Heroes)
  status: CityStatus;
  lastEnd: number;
  history: { inc: string; type: IncType; site: string; winner: Side; at: number; reason: string }[];
  totals: { heroWins: number; destroyerWins: number; arrests: number; escapes: number };
};
export type WorldState = {
  v: 1;
  now: number;
  seq: number;
  nextId: number;
  city: City;
  players: Record<string, Player>;
  incidents: Record<string, Incident>;
  officers: Record<string, Officer>;
  prison: { tunnel: number; tunnelOpenUntil: number; distractUntil: number; distractStart: number; distractCool: number; toolsTaken: number[] };
  siteCool: Record<string, number>;
  events: GameEvent[];
};
export type Cmd =
  | { t: 'join'; name: string; side: Side; bot?: boolean; gd?: number; n?: number }
  | { t: 'pos'; x: number; z: number; ry?: number; a?: number; n?: number }
  | { t: 'hurt'; dmg: number; n?: number }
  | { t: 'start'; site: string; n?: number }
  | { t: 'hit'; to: string; dmg: number; k?: string; ry?: number; n?: number }
  | { t: 'arrest'; to: string; n?: number }
  | { t: 'bribe'; n?: number }
  | { t: 'dig'; n?: number }
  | { t: 'distract'; n?: number }
  | { t: 'leave'; n?: number };
export type Result = { ok: boolean; why?: string; a?: any };

const newStats = (): Stats => ({ captures: 0, arrested: 0, escapes: 0, won: 0, lost: 0, bribes: 0, incidents: 0 });
const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

export class Authority {
  s: WorldState;
  /** Building footprints (src/conflict/walls.ts). Set on the server: movement and hits through walls are refused,
   *  positions must stay in the district, and melee hits must be in front of the attacker. Solo play leaves it null. */
  walls: Walls | null = null;
  rng: () => number;
  bases: Record<Side, { x: number; z: number }>;
  constructor(bases: Record<Side, { x: number; z: number }>, saved?: WorldState | null, now = Date.now() / 1000, rng = Math.random) {
    this.bases = bases;
    this.rng = rng;
    this.s =
      saved && saved.v === 1
        ? saved
        : {
            v: 1,
            now,
            seq: 0,
            nextId: 1,
            city: {
              id: 'manhattan',
              name: 'Manhattan',
              control: 40,
              status: 'HERO_CONTROLLED',
              lastEnd: 0,
              history: [],
              totals: { heroWins: 0, destroyerWins: 0, arrests: 0, escapes: 0 },
            },
            players: {},
            incidents: {},
            officers: {},
            prison: { tunnel: 0, tunnelOpenUntil: 0, distractUntil: 0, distractStart: 0, distractCool: 0, toolsTaken: [] },
            siteCool: {},
            events: [],
          };
    this.s.now = Math.max(this.s.now, now);
  }
  id(p: string) {
    return p + this.s.nextId++;
  }
  ev(k: string, m: string, o: Partial<GameEvent> = {}) {
    const e = { n: ++this.s.seq, t: this.s.now, k, m, ...o };
    this.s.events.push(e);
    if (this.s.events.length > 80) this.s.events.splice(0, this.s.events.length - 80);
    return e;
  }
  /** Players of a side that count for balance: humans who are online. */
  humans(side: Side) {
    return Object.values(this.s.players).filter((p) => p.side === side && !p.bot && p.online).length;
  }

  /* ---------------------------------------------------------------- commands */
  cmd(pid: string, c: Cmd): Result {
    const s = this.s;
    const p = s.players[pid];
    if (c.t === 'join') return this.join(pid, c);
    if (!p) return { ok: false, why: 'not joined' };
    // duplicate or replayed commands are ignored
    if (typeof c.n === 'number') {
      if (c.n <= p.lastN) return { ok: false, why: 'duplicate' };
      p.lastN = c.n;
    }
    switch (c.t) {
      case 'pos':
        return this.pos(p, c.x, c.z, c.ry, c.a);
      case 'hurt':
        return this.selfHurt(p, c.dmg);
      case 'start':
        return this.start(p, c.site);
      case 'hit':
        return this.hit(p, c.to, c.dmg, c.k, c.ry);
      case 'arrest':
        return this.arrest(p, c.to);
      case 'bribe':
        return this.bribe(p);
      case 'dig':
        return this.dig(p);
      case 'distract':
        return this.distract(p);
      case 'leave':
        p.online = false;
        return { ok: true };
    }
    return { ok: false, why: 'unknown command' };
  }
  join(pid: string, c: { name: string; side: Side; bot?: boolean; gd?: number }): Result {
    const s = this.s;
    if (c.side !== 'h' && c.side !== 'v') return { ok: false, why: 'bad side' };
    const name = String(c.name || 'Player').replace(/[^\w .\-']/g, '').slice(0, 18) || 'Player';
    let p = s.players[pid];
    const gd = c.gd === 0 || c.gd === 1 ? c.gd : undefined;
    if (p) {
      p.online = true;
      p.name = name;
      if (gd !== undefined) p.gd = gd;
      if (p.side !== c.side) {
        // switching sides cannot be used to dodge a sentence or an active operation
        if (p.st !== 'ACTIVE') return { ok: false, why: 'You cannot change sides while down or in custody.', a: { side: p.side } };
        if (p.inc) return { ok: false, why: 'You cannot change sides during an operation you are part of.', a: { side: p.side } };
        if (s.now < p.sideLock)
          return { ok: false, why: `You changed sides recently. You can switch again in ${Math.ceil(p.sideLock - s.now)} s.`, a: { side: p.side } };
        if (!p.bot && this.humans(c.side) >= this.humans(p.side) - 1 + CFG.balanceSlack)
          return { ok: false, why: 'That side is full. Join the other side to keep the teams fair.', a: { side: p.side } };
        p.side = c.side;
        p.sideLock = s.now + CFG.sideLock;
        this.place(p, this.spawnPoint(p.side, p.id), 0);
      }
      return { ok: true, a: { side: p.side } };
    }
    if (!c.bot && this.humans(c.side) >= this.humans(c.side === 'h' ? 'v' : 'h') + CFG.balanceSlack)
      return { ok: false, why: 'That side is full. Join the other side to keep the teams fair.' };
    p = s.players[pid] = {
      id: pid,
      name,
      side: c.side,
      bot: !!c.bot,
      ...(gd !== undefined ? { gd } : {}),
      online: true,
      st: 'ACTIVE',
      hp: 140,
      max: 140,
      ...this.spawnPoint(c.side),
      pt: s.now,
      cash: CFG.startCash,
      downAt: 0,
      downBy: '',
      arrestBy: '',
      arrestStart: 0,
      arrestAt: 0,
      sentenceEnd: 0,
      cell: 0,
      px: 0,
      pz: 0,
      hasTool: false,
      tool: -1,
      backdoorUntil: 0,
      bribeLock: 0,
      bribes: [],
      escapeLock: 0,
      wantedUntil: 0,
      sideLock: 0,
      lastHit: 0,
      lastHurt: 0,
      inc: '',
      carrying: false,
      lastN: -1,
      tele: 0,
      stats: newStats(),
    };
    if (c.bot) p.max = p.hp = 70;
    return { ok: true, a: { side: p.side, created: true } };
  }
  /**
   * Where a player enters the city: a random clear spot on the street within SPAWN_R of their team's base, so people who
   * join together are spread out (and never stand inside each other). With the building footprints (server), the spot
   * is outside every building with room around it; without them (solo), a few metres around the base.
   */
  spawnPoint(side: Side, self = ''): { x: number; z: number } {
    const b = this.bases[side],
      w = this.walls;
    const clear = (x: number, z: number) =>
      w!.inDistrict(x, z, 0) &&
      w!.depth(x, z) <= 0 && w!.depth(x + 1.5, z) <= 0 && w!.depth(x - 1.5, z) <= 0 && w!.depth(x, z + 1.5) <= 0 && w!.depth(x, z - 1.5) <= 0;
    // near the opponents: a random clear spot within a minute of one of them (real players first, then bots)
    const foes = Object.values(this.s.players).filter((q) => q.id !== self && q.side !== side && q.online && q.st === 'ACTIVE');
    const real = foes.filter((q) => !q.bot);
    const pool = real.length ? real : foes;
    if (w && pool.length) {
      const [r0, r1] = CFG.spawnNear;
      const others = Object.values(this.s.players).filter((q) => q.id !== self && q.online && q.st === 'ACTIVE');
      for (let i = 0; i < 160; i++) {
        const t = pool[Math.floor(this.rng() * pool.length)];
        const a = this.rng() * Math.PI * 2,
          r = r0 + this.rng() * (r1 - r0);
        const x = t.x + Math.cos(a) * r,
          z = t.z + Math.sin(a) * r;
        if (!clear(x, z)) continue;
        if (foes.some((q) => dist(q.x, q.z, x, z) < r0)) continue; // not on top of another opponent either
        if (others.some((q) => dist(q.x, q.z, x, z) < 3)) continue;
        return { x, z };
      }
    }
    if (w)
      for (let i = 0; i < 80; i++) {
        const a = this.rng() * Math.PI * 2,
          r = 10 + this.rng() * (CFG.spawnR - 10);
        const x = b.x + Math.cos(a) * r,
          z = b.z + Math.sin(a) * r;
        if (!w.inDistrict(x, z, 0)) continue;
        if (w.depth(x, z) > 0 || w.depth(x + 1.5, z) > 0 || w.depth(x - 1.5, z) > 0 || w.depth(x, z + 1.5) > 0 || w.depth(x, z - 1.5) > 0) continue;
        return { x, z };
      }
    return { x: b.x + (this.rng() - 0.5) * 8, z: b.z + (this.rng() - 0.5) * 8 };
  }
  place(p: Player, at: { x: number; z: number }, jitter = 6) {
    p.x = at.x + (this.rng() - 0.5) * jitter;
    p.z = at.z + (this.rng() - 0.5) * jitter;
    p.pt = this.s.now;
    p.tele++;
  }
  pos(p: Player, x: number, z: number, ry?: number, a?: number): Result {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return { ok: false, why: 'bad position' };
    const s = this.s;
    // purely visual (which move the player is swinging); damage still goes through hit()
    if (p.st === 'ACTIVE' && Number.isInteger(a) && a >= 0 && a < 1e8) p.atk = a;
    if (p.st === 'IMPRISONED') {
      // inside the prison, local coordinates; the walls are the bounds
      const dt = Math.max(0.05, s.now - p.pt);
      const back = { ok: false, why: 'rejected', a: { x: p.px, z: p.pz } };
      if (x < -27 || x > 15.6 || z < -29.6 || z > 10.5 || dist(x, z, p.px, p.pz) > CFG.maxSpeed * dt + 2) return back;
      // the back corridor (west of the office door) is only open after a successful bribe
      if (x < -15.5 && (s.now >= p.backdoorUntil || Math.abs(z) > 1.8)) return { ...back, why: 'The back door is locked.' };
      p.px = x;
      p.pz = z;
      p.pt = s.now;
      return { ok: true };
    }
    if (p.st !== 'ACTIVE') return { ok: false, why: 'not active' };
    const dt = Math.max(0.05, s.now - p.pt);
    const back = { ok: false, why: 'rejected', a: { x: p.x, z: p.z, tele: p.tele } };
    // too fast: refuse and tell the client where the authority has them
    if (dist(x, z, p.x, p.z) > CFG.maxSpeed * dt + 3) return back;
    const w = this.walls;
    if (w) {
      // inside a building, through a wall, or out of the district: refused the same way
      if (!w.inDistrict(x, z, 70)) return { ...back, why: 'out of bounds' };
      if (w.depth(x, z) > CFG.wallSlack || !w.clear(p.x, p.z, x, z, CFG.wallCut)) return { ...back, why: 'blocked' };
    }
    if (Number.isFinite(ry)) p.ry = ry;
    p.x = x;
    p.z = z;
    p.pt = s.now;
    return { ok: true };
  }
  start(p: Player, siteId: string): Result {
    const s = this.s;
    const site = SITES.find((q) => q.id === siteId);
    if (!site) return { ok: false, why: 'unknown site' };
    if (p.side !== 'v') return { ok: false, why: 'Only Destroyers start incidents.' };
    if (p.st !== 'ACTIVE') return { ok: false, why: 'You are not able to act.' };
    if (dist(p.x, p.z, site.x, site.z) > CFG.workRange + 4) return { ok: false, why: 'Get to the storefront first.' };
    const live = Object.values(s.incidents).filter((i) => !isOver(i));
    if (live.some((i) => i.site === site.id)) return this.joinIncident(p, live.find((i) => i.site === site.id));
    if (live.length >= CFG.maxIncidents) return { ok: false, why: 'The city is already on alert. Join an active operation.' };
    if ((s.siteCool[site.id] || 0) > s.now) return { ok: false, why: `This place is still crawling with police. Try again in ${Math.ceil(s.siteCool[site.id] - s.now)} s.` };
    const type = site.types[0];
    const T = INCIDENT_TYPES[type];
    const inc: Incident = {
      id: this.id('inc'),
      type,
      site: site.id,
      st: 'ACTIVE',
      stage: 'crime',
      by: [p.id],
      heroes: [],
      started: s.now,
      called: 0,
      eta: 0,
      arrived: 0,
      alerted: 0,
      prog: 0,
      loot: { carrier: '', x: site.x, z: site.z, state: 'inside' },
      units: T.police,
      backup: false,
      winner: '',
      ended: 0,
      reason: '',
      severity: T.severity,
    };
    s.incidents[inc.id] = inc;
    p.inc = inc.id;
    p.stats.incidents++;
    this.ev('incident', `${T.title} at the ${site.name}, ${site.where}. Emergency calls are coming in.`, { inc: inc.id, side: 'v' });
    this.updCity();
    return { ok: true, a: { inc: inc.id } };
  }
  joinIncident(p: Player, inc: Incident): Result {
    if (!inc.by.includes(p.id)) {
      inc.by.push(p.id);
      p.inc = inc.id;
      p.stats.incidents++;
    }
    return { ok: true, a: { inc: inc.id, joined: true } };
  }
  /** A hit claimed by an attacker. The authority checks the attacker, the target, the range and the rate. */
  /** On the server: is the target visible (no building between) and, for a melee hit, in front of the attacker? */
  sightOk(a: Player, x: number, z: number, k?: string, ry?: number): string {
    const w = this.walls;
    if (!w) return '';
    if (!w.clear(a.x, a.z, x, z, CFG.wallSlack)) return 'no line of sight';
    if (k === 's') return ''; // the spin attack hits all around
    const yaw = Number.isFinite(ry) ? ry : a.ry;
    if (!Number.isFinite(yaw)) return 'facing unknown';
    const dx = x - a.x,
      dz = z - a.z,
      d = Math.hypot(dx, dz);
    // within 1 m anything counts (the two positions are a few hundred ms apart)
    if (d > 1 && (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / d < CFG.facingCos) return 'not facing the target';
    return '';
  }
  /**
   * A blow the authority cannot see (a passer-by in the player's own street crowd fighting back) reported by the
   * player against themselves. It can only ever hurt the sender: capped and rate-limited.
   */
  selfHurt(p: Player, dmg: number): Result {
    if (p.st !== 'ACTIVE') return { ok: false, why: 'not active' };
    if (!(dmg > 0)) return { ok: false, why: 'bad damage' };
    if (this.s.now - (p.lastSelfHurt || -99) < 0.5) return { ok: false, why: 'too fast' };
    p.lastSelfHurt = this.s.now;
    this.damage(p, Math.min(10, dmg), '');
    return { ok: true, a: { hp: p.hp } };
  }
  hit(a: Player, to: string, dmg: number, k?: string, ry?: number): Result {
    const s = this.s;
    if (a.st !== 'ACTIVE') return { ok: false, why: 'not active' };
    if (!(dmg > 0)) return { ok: false, why: 'bad damage' };
    if (s.now - a.lastHit < CFG.hitGap) return { ok: false, why: 'too fast' };
    dmg = Math.min(dmg, CFG.maxDmg);
    const o = s.officers[to];
    if (o) {
      if (a.side !== 'v' || o.st === 'down' || o.st === 'gone' || s.now < ((o as any).eta || 0)) return { ok: false, why: 'invalid target' };
      if (dist(a.x, a.z, o.x, o.z) > CFG.hitRange) return { ok: false, why: 'out of range' };
      const why = this.sightOk(a, o.x, o.z, k, ry);
      if (why) return { ok: false, why };
      a.lastHit = s.now;
      o.hp -= dmg;
      if (o.hp <= 0) this.officerDown(o, a);
      return { ok: true, a: { hp: Math.max(0, o.hp) } };
    }
    const t = s.players[to];
    if (!t || t.side === a.side || t.st !== 'ACTIVE') return { ok: false, why: 'invalid target' };
    if (dist(a.x, a.z, t.x, t.z) > CFG.hitRange) return { ok: false, why: 'out of range' };
    const why = this.sightOk(a, t.x, t.z, k, ry);
    if (why) return { ok: false, why };
    a.lastHit = s.now;
    this.damage(t, dmg, a.id);
    return { ok: true, a: { hp: t.hp } };
  }
  damage(t: Player, dmg: number, by: string) {
    const s = this.s;
    t.hp = Math.max(0, t.hp - dmg);
    t.lastHurt = s.now;
    if (t.hp > 0) return;
    t.st = 'DOWNED';
    t.downAt = s.now;
    t.downBy = by;
    t.arrestBy = '';
    const who = s.players[by] ? s.players[by].name : s.officers[by] ? 'Police' : 'Someone';
    if (t.carrying) this.dropLoot(t);
    this.ev('down', t.side === 'v' ? `${t.name} is down. Arrest them before they get up!` : `${t.name} is down.`, {
      to: t.id,
      side: t.side,
      a: { by: who },
    });
  }
  officerDown(o: Officer, a: Player) {
    o.st = 'down';
    o.hp = 0;
    const inc = this.s.incidents[o.inc];
    this.ev('officer', `${a.name} took down a police officer.`, { inc: o.inc, side: 'v' });
    if (inc && !isOver(inc)) {
      const up = Object.values(this.s.officers).filter((q) => q.inc === inc.id && q.st !== 'down' && q.st !== 'gone').length;
      if (up === 0) {
        inc.st = 'ESCALATING';
        if (!inc.alerted) this.alertHeroes(inc, 'Police overwhelmed');
        else this.ev('overwhelmed', 'The police line has fallen. Heroes, hold them off!', { inc: inc.id, side: 'h' });
      } else if (!inc.backup && up <= inc.units / 2 && inc.severity >= 2) {
        inc.backup = true;
        this.dispatch(inc, 3, 12);
        this.ev('backup', 'Officers down. Backup units are on the way.', { inc: inc.id });
      }
    }
  }
  arrest(a: Player, to: string): Result {
    const s = this.s;
    const t = s.players[to];
    if (a.side !== 'h') return { ok: false, why: 'Only Heroes can arrest.' };
    if (a.st !== 'ACTIVE') return { ok: false, why: 'not active' };
    if (!t || t.side !== 'v' || t.st !== 'DOWNED') return { ok: false, why: 'They are not incapacitated.' };
    if (dist(a.x, a.z, t.x, t.z) > CFG.arrestRange) return { ok: false, why: 'Get closer to make the arrest.' };
    if (t.arrestBy && t.arrestBy !== a.id && s.now - t.arrestStart < CFG.arrestHold + 1) return { ok: false, why: 'Already being arrested.' };
    // pressing again while already holding keeps the hold going (it does not restart it)
    if (t.arrestBy === a.id) return { ok: true, a: { hold: CFG.arrestHold, left: Math.max(0, CFG.arrestHold - (s.now - t.arrestStart)) } };
    t.arrestBy = a.id;
    t.arrestStart = s.now;
    return { ok: true, a: { hold: CFG.arrestHold } };
  }
  completeArrest(t: Player, byName: string, by: string) {
    const s = this.s;
    t.st = 'ARRESTED';
    t.arrestAt = s.now;
    t.carrying = false;
    t.stats.arrested++;
    s.city.totals.arrests++;
    const a = s.players[by];
    if (a) {
      a.stats.captures++;
      a.cash += CFG.arrestReward;
    }
    const inc = s.incidents[t.inc];
    if (inc && a && !inc.heroes.includes(a.id)) inc.heroes.push(a.id);
    this.ev('arrest', `${t.name} was arrested by ${byName} and is being taken to the Midtown Detention Center.`, { to: t.id, side: 'h' });
  }
  bribe(p: Player): Result {
    const s = this.s;
    if (p.st !== 'IMPRISONED') return { ok: false, why: 'You are not in prison.' };
    if (dist(p.px, p.pz, PRISON.guardPost.x, PRISON.guardPost.z) > 3) return { ok: false, why: 'Talk to the guard by the office door.' };
    if (s.now < p.bribeLock) return { ok: false, why: `The guard won't talk to you. Wait ${Math.ceil(p.bribeLock - s.now)} s.` };
    if (s.now < p.backdoorUntil) return { ok: false, why: 'The back door is already open.' };
    const price = this.bribePrice(p);
    if (p.cash < price) return { ok: false, why: `You need ${price} credits. You have ${p.cash}.` };
    p.bribes = p.bribes.filter((t) => s.now - t < 1800);
    const chance = Math.max(0.15, CFG.bribeChance - 0.15 * p.bribes.length);
    p.bribes.push(s.now);
    p.stats.bribes++;
    if (this.rng() < chance) {
      p.cash -= price;
      p.backdoorUntil = s.now + CFG.backdoorOpen;
      this.ev('bribe', `The guard pockets ${price} credits and unlocks the back door. You have ${CFG.backdoorOpen} seconds.`, { to: p.id });
      return { ok: true, a: { success: true, price } };
    }
    const lost = Math.round(price / 2);
    p.cash -= lost;
    p.sentenceEnd += CFG.bribePenalty;
    p.bribeLock = s.now + CFG.bribeLock;
    this.ev('bribe', `The guard keeps ${lost} credits and reports you. Your sentence grows by ${CFG.bribePenalty} s.`, { to: p.id });
    return { ok: true, a: { success: false, lost } };
  }
  bribePrice(p: Player) {
    return Math.round(CFG.bribeBase + Math.max(0, p.sentenceEnd - this.s.now) * CFG.bribePerSec);
  }
  /** One second-long dig action at the loose drain; progress is shared by every prisoner who digs. */
  dig(p: Player): Result {
    const s = this.s,
      P = s.prison;
    if (p.st !== 'IMPRISONED') return { ok: false, why: 'You are not in prison.' };
    if (s.now < p.escapeLock) return { ok: false, why: `The guards are watching you. Wait ${Math.ceil(p.escapeLock - s.now)} s.` };
    if (!p.hasTool) return { ok: false, why: 'You need something to dig with. Search the prison.' };
    if (dist(p.px, p.pz, PRISON.tunnel.x, PRISON.tunnel.z) > CFG.digRange + 0.6) return { ok: false, why: 'Dig at the loose drain in the yard corner.' };
    if (P.tunnelOpenUntil > s.now) return { ok: true, a: { open: true } };
    for (let i = 0; i < GUARD_PATHS.length; i++)
      if (guardSees(i, s.now, p.px, p.pz, P.distractUntil, P.distractStart)) {
        p.sentenceEnd += CFG.caughtPenalty;
        p.escapeLock = s.now + CFG.escapeLock;
        p.hasTool = false;
        P.tunnel = Math.max(0, P.tunnel - 0.35);
        this.ev('caught', `A guard caught ${p.name} digging. Tool confiscated, ${CFG.caughtPenalty} s added.`, { to: p.id, side: 'v' });
        return { ok: true, a: { caught: true } };
      }
    P.tunnel = Math.min(1, P.tunnel + 1 / CFG.digTime);
    if (P.tunnel >= 1) {
      P.tunnelOpenUntil = s.now + CFG.tunnelOpen;
      P.tunnel = 0;
      this.ev('tunnel', `The drain gives way. The tunnel is open for ${CFG.tunnelOpen} seconds!`, { side: 'v' });
    }
    return { ok: true, a: { tunnel: P.tunnel } };
  }
  distract(p: Player): Result {
    const s = this.s,
      P = s.prison;
    if (p.st !== 'IMPRISONED') return { ok: false, why: 'You are not in prison.' };
    if (dist(p.px, p.pz, PRISON.distract.x, PRISON.distract.z) > 2.5) return { ok: false, why: 'Start trouble at the weight bench.' };
    if (P.distractCool > s.now) return { ok: false, why: `The yard is too tense. Wait ${Math.ceil(P.distractCool - s.now)} s.` };
    P.distractStart = s.now;
    P.distractUntil = s.now + CFG.distractTime;
    P.distractCool = s.now + CFG.distractCool;
    p.sentenceEnd += 20;
    this.ev('distract', `${p.name} starts a fight at the weight bench. The yard guards rush over.`, { side: 'v' });
    return { ok: true };
  }

  /* ---------------------------------------------------------------- simulation */
  tick(now: number) {
    const s = this.s;
    const dt = Math.min(1, Math.max(0, now - s.now));
    s.now = now;
    for (const p of Object.values(s.players)) this.tickPlayer(p);
    for (const inc of Object.values(s.incidents)) this.tickIncident(inc, dt);
    for (const o of Object.values(s.officers)) this.tickOfficer(o, dt);
    this.updCity();
    // forget finished incidents and their officers after two minutes (the city history keeps the outcome)
    for (const inc of Object.values(s.incidents))
      if (isOver(inc) && now - inc.ended > 120) {
        delete s.incidents[inc.id];
        for (const o of Object.values(s.officers)) if (o.inc === inc.id) delete s.officers[o.id];
      }
  }
  tickPlayer(p: Player) {
    const s = this.s;
    if (p.st === 'DOWNED') {
      if (p.arrestBy) {
        const a = s.players[p.arrestBy];
        if (!a || a.st !== 'ACTIVE' || dist(a.x, a.z, p.x, p.z) > CFG.arrestRange + 0.6) p.arrestBy = '';
        else if (s.now - p.arrestStart >= CFG.arrestHold) return this.completeArrest(p, a.name, a.id);
      }
      const t = p.side === 'h' ? CFG.heroDown : CFG.downTime;
      if (s.now - p.downAt >= t) {
        p.st = 'ACTIVE';
        if (p.side === 'h') {
          p.hp = p.max;
          this.place(p, this.spawnPoint('h', p.id), 0);
        } else {
          p.hp = Math.round(p.max * CFG.recoverHp);
          this.ev('recover', `${p.name} got back up and slipped away.`, { to: p.id, side: 'v' });
        }
      }
    } else if (p.st === 'ARRESTED') {
      if (s.now - p.arrestAt >= CFG.transport) {
        p.st = 'IMPRISONED';
        p.sentenceEnd = s.now + CFG.sentence;
        const used = new Set(Object.values(s.players).filter((q) => q.st === 'IMPRISONED' && q !== p).map((q) => q.cell));
        p.cell = [0, 1, 2, 3, 4, 5].find((c) => !used.has(c)) ?? 0;
        p.px = PRISON.cells[p.cell].x;
        p.pz = PRISON.cells[p.cell].z - 0.5;
        p.pt = s.now;
        p.hasTool = false;
        p.tool = Math.floor(this.rng() * PRISON.tools.length);
        p.backdoorUntil = 0;
        p.inc = '';
        p.tele++;
        this.ev('jailed', `${p.name} is behind bars for ${Math.round(CFG.sentence / 60)} minutes.`, { to: p.id, side: 'v' });
      }
    } else if (p.st === 'IMPRISONED') {
      if (!p.hasTool && p.tool >= 0) {
        const tp = PRISON.tools[p.tool];
        if (dist(p.px, p.pz, tp.x, tp.z) < CFG.toolRange) {
          p.hasTool = true;
          this.ev('tool', 'You found a bent steel bar. It could pry open the loose drain in the yard.', { to: p.id });
        }
      }
      if (s.now >= p.sentenceEnd) return this.release(p, 'served', 'has served their sentence and is released.');
      if (s.now < p.backdoorUntil && dist(p.px, p.pz, PRISON.exit.x, PRISON.exit.z) < 2.2)
        return this.release(p, 'bribe', 'slipped out through the back door. Someone was paid off.');
      if (s.prison.tunnelOpenUntil > s.now && dist(p.px, p.pz, PRISON.tunnelExit.x, PRISON.tunnelExit.z) < 2)
        return this.release(p, 'tunnel', 'broke out through a tunnel under the yard!');
    }
  }
  release(p: Player, how: 'served' | 'bribe' | 'tunnel', msg: string) {
    const s = this.s;
    p.st = 'ACTIVE';
    p.hp = p.max;
    p.hasTool = false;
    p.backdoorUntil = 0;
    if (how !== 'served') {
      p.wantedUntil = s.now + CFG.wanted;
      p.stats.escapes++;
      s.city.totals.escapes++;
    }
    this.place(p, this.spawnPoint(p.side, p.id), 0);
    this.ev(how === 'served' ? 'released' : 'escaped', `${p.name} ${msg}`, { to: p.id, side: how === 'served' ? '' : 'v' });
  }
  dispatch(inc: Incident, n: number, extraDelay = 0) {
    const s = this.s;
    const site = SITES.find((q) => q.id === inc.site);
    const d = dist(PRECINCT.x, PRECINCT.z, site.ax, site.az);
    const eta = s.now + CFG.policeDelay + extraDelay + d / CFG.policeSpeed;
    if (!inc.eta) inc.eta = eta;
    // officers take posts on the street in front of the site, in a half ring facing it
    const base = Object.values(s.officers).filter((o) => o.inc === inc.id).length;
    for (let k = 0; k < n; k++) {
      const a = ((base + k) / Math.max(1, inc.units + 3)) * Math.PI * 2;
      const r = 17 + (k % 2) * 4;
      const o: Officer = {
        id: this.id('cop'),
        inc: inc.id,
        x: site.ax,
        z: site.az,
        hp: CFG.officerHp,
        st: 'enroute',
        px: site.ax + Math.cos(a) * r,
        pz: site.az + Math.sin(a) * r,
        tgt: '',
        cool: eta + 2 + this.rng(),
        arrT: 0,
        car: Math.floor((base + k) / 2),
      };
      (o as any).eta = eta;
      s.officers[o.id] = o;
    }
  }
  alertHeroes(inc: Incident, why: string) {
    inc.alerted = this.s.now;
    if (inc.stage !== 'escape') inc.stage = 'heroes';
    const site = SITES.find((q) => q.id === inc.site);
    this.ev('alert', `${why}: ${INCIDENT_TYPES[inc.type].title.toLowerCase()} at ${site.where}. Heroes, respond!`, { inc: inc.id, side: 'h' });
  }
  tickIncident(inc: Incident, dt: number) {
    const s = this.s;
    if (isOver(inc)) return;
    const T = INCIDENT_TYPES[inc.type];
    const site = SITES.find((q) => q.id === inc.site);
    // 911 call, then dispatch
    if (!inc.called && s.now - inc.started >= CFG.call911) {
      inc.called = s.now;
      inc.stage = inc.stage === 'crime' ? 'police' : inc.stage;
      this.dispatch(inc, inc.units);
      this.ev('dispatch', `911: ${T.title.toLowerCase()} reported at ${site.where}. ${inc.units} officers dispatched from Midtown North.`, { inc: inc.id });
    }
    if (inc.eta && !inc.arrived && s.now >= inc.eta) {
      inc.arrived = s.now;
      if (inc.stage === 'police') inc.stage = 'standoff';
      this.ev('police', 'Police have arrived and are setting up a perimeter.', { inc: inc.id });
    }
    if (inc.arrived && !inc.alerted && (s.now - inc.arrived >= CFG.heroAlertAfterPolice || inc.severity >= 3))
      this.alertHeroes(inc, inc.severity >= 3 ? 'Major incident' : 'Standoff');
    // participants: Destroyers near the site join the operation
    const vs = Object.values(s.players).filter((p) => p.side === 'v' && p.st === 'ACTIVE');
    for (const p of vs) if (!inc.by.includes(p.id) && !p.inc && dist(p.x, p.z, site.x, site.z) < 40) this.joinIncident(p, inc);
    const hs = Object.values(s.players).filter((p) => p.side === 'h' && p.st === 'ACTIVE');
    for (const p of hs) if (!inc.heroes.includes(p.id) && dist(p.x, p.z, site.x, site.z) < 80) inc.heroes.push(p.id);
    // objective
    if (T.obj === 'loot') {
      const L = inc.loot;
      if (L.state === 'inside') {
        const workers = vs.filter((p) => dist(p.x, p.z, site.x, site.z) < CFG.workRange && s.now - p.lastHurt > 1.2);
        if (workers.length) inc.prog = Math.min(1, inc.prog + (dt / T.work) * Math.min(2, workers.length));
        if (inc.prog >= 1) {
          const c = workers[0];
          L.state = 'carried';
          L.carrier = c.id;
          c.carrying = true;
          inc.stage = 'escape';
          inc.st = 'RESOLVING';
          const x = EXTRACTS[site.extract];
          this.ev('loot', `${c.name} has the loot! Destroyers: get it to the ${x.name}. Heroes: stop them!`, { inc: inc.id });
          if (!inc.alerted) this.alertHeroes(inc, 'Getaway in progress');
        }
      } else if (L.state === 'carried') {
        const c = s.players[L.carrier];
        if (!c || c.st !== 'ACTIVE' || !c.carrying) {
          if (c) this.dropLoot(c);
          else L.state = 'dropped';
        } else {
          L.x = c.x;
          L.z = c.z;
          const x = EXTRACTS[site.extract];
          if (c.side === 'v' && dist(c.x, c.z, x.x, x.z) < CFG.extractRange) inc.load = (inc.load || 0) + dt;
          else inc.load = 0;
          if (c.side === 'v' && inc.load >= CFG.extractHold) {
            L.state = 'escaped';
            c.carrying = false;
            return this.end(inc, 'v', `${c.name} reached the getaway van with the loot.`);
          }
          if (c.side === 'h' && dist(c.x, c.z, site.x, site.z) < CFG.workRange) {
            L.state = 'secured';
            c.carrying = false;
            return this.end(inc, 'h', `${c.name} recovered the stolen goods and returned them.`);
          }
        }
      } else if (L.state === 'dropped') {
        const all = Object.values(s.players).filter((p) => p.st === 'ACTIVE' && !p.carrying);
        const g = all.find((p) => dist(p.x, p.z, L.x, L.z) < CFG.pickRange);
        if (g) {
          L.state = 'carried';
          L.carrier = g.id;
          g.carrying = true;
          this.ev('loot', g.side === 'h' ? `${g.name} recovered the loot. Return it to the ${site.name}!` : `${g.name} grabbed the loot!`, { inc: inc.id });
        }
      }
    } else {
      // hold: Destroyers inside the zone with no Hero contesting it
      const inV = vs.filter((p) => dist(p.x, p.z, site.x, site.z) < CFG.holdRange).length;
      const inH = hs.filter((p) => dist(p.x, p.z, site.x, site.z) < CFG.holdRange).length;
      if (inV && !inH) inc.prog = Math.min(1, inc.prog + dt / T.work);
      else if (inH && !inV) inc.prog = Math.max(0, inc.prog - dt / 30);
      if (inc.prog >= 1) return this.end(inc, 'v', 'The Destroyers held the plaza and took it over.');
    }
    // failure for the Destroyers: time ran out, or everyone involved is in custody
    if (s.now - inc.started > CFG.incidentLimit) return this.end(inc, 'h', 'The operation ran out of time.');
    const free = inc.by.filter((id) => {
      const p = s.players[id];
      return p && (p.st === 'ACTIVE' || p.st === 'DOWNED') && p.online;
    });
    if (s.now - inc.started > 10 && !free.length) return this.end(inc, 'h', 'Every Destroyer in the operation is in custody.');
  }
  dropLoot(c: Player) {
    const inc = Object.values(this.s.incidents).find((i) => i.loot.carrier === c.id && !isOver(i));
    c.carrying = false;
    if (!inc) return;
    inc.loot.state = 'dropped';
    inc.loot.carrier = '';
    inc.loot.x = c.x;
    inc.loot.z = c.z;
    this.ev('loot', `${c.name} dropped the loot!`, { inc: inc.id });
  }
  end(inc: Incident, winner: Side, reason: string) {
    const s = this.s;
    inc.st = winner === 'v' ? 'COMPLETED' : 'FAILED';
    inc.stage = 'resolved';
    inc.winner = winner;
    inc.ended = s.now;
    inc.reason = reason;
    s.siteCool[inc.site] = s.now + CFG.siteCooldown;
    const T = INCIDENT_TYPES[inc.type];
    // rewards and stats
    for (const id of inc.by) {
      const p = s.players[id];
      if (!p) continue;
      if (winner === 'v') {
        p.stats.won++;
        if (p.st === 'ACTIVE') p.cash += T.reward;
      } else p.stats.lost++;
      if (p.inc === inc.id) p.inc = '';
      p.carrying = false;
    }
    for (const id of inc.heroes) {
      const p = s.players[id];
      if (!p) continue;
      if (winner === 'h') {
        p.stats.won++;
        p.cash += Math.round(T.reward * 0.6);
      } else p.stats.lost++;
    }
    s.city.control = Math.max(-100, Math.min(100, s.city.control + (winner === 'h' ? 1 : -1) * T.control));
    if (winner === 'h') s.city.totals.heroWins++;
    else s.city.totals.destroyerWins++;
    s.city.lastEnd = s.now;
    s.city.history.unshift({ inc: inc.id, type: inc.type, site: inc.site, winner, at: s.now, reason });
    s.city.history.length = Math.min(s.city.history.length, 20);
    for (const o of Object.values(s.officers)) if (o.inc === inc.id && o.st !== 'down') o.st = 'gone';
    this.ev('outcome', (winner === 'h' ? 'Heroes stopped it. ' : 'The Destroyers got away with it. ') + reason, { inc: inc.id, side: winner });
    this.updCity();
  }
  tickOfficer(o: Officer, dt: number) {
    const s = this.s;
    if (o.st === 'down' || o.st === 'gone') return;
    const eta = (o as any).eta || 0;
    if (s.now < eta) return; // still driving
    const inc = s.incidents[o.inc];
    const step = (tx: number, tz: number, spd: number) => {
      const d = dist(o.x, o.z, tx, tz);
      if (d < 0.3) return true;
      const k = Math.min(1, (spd * dt) / d);
      o.x += (tx - o.x) * k;
      o.z += (tz - o.z) * k;
      return d < 0.6;
    };
    // arrest an incapacitated Destroyer nearby
    const downed = Object.values(s.players).find(
      (p) => p.side === 'v' && p.st === 'DOWNED' && dist(p.x, p.z, o.x, o.z) < 26 && (!p.arrestBy || p.arrestBy === o.id),
    );
    if (downed) {
      o.st = 'arrest';
      if (step(downed.x, downed.z, CFG.officerSpeed) || dist(o.x, o.z, downed.x, downed.z) < 1.4) {
        if (downed.arrestBy !== o.id) {
          downed.arrestBy = o.id;
          downed.arrestStart = s.now;
        }
        o.arrT += dt;
        if (o.arrT >= 2.5) {
          o.arrT = 0;
          this.completeArrest(downed, 'the police', '');
          o.st = 'post';
        }
      }
      return;
    }
    o.arrT = 0;
    o.st = 'post';
    step(o.px, o.pz, CFG.officerSpeed);
    if (!inc || isOver(inc)) return;
    // open fire on the nearest active Destroyer in range
    if (s.now < o.cool) return;
    let best: Player = null,
      bd = CFG.officerRange;
    for (const p of Object.values(s.players)) {
      if (p.side !== 'v' || p.st !== 'ACTIVE') continue;
      const d = dist(p.x, p.z, o.x, o.z);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    o.cool = s.now + CFG.officerCool * (0.8 + this.rng() * 0.5);
    if (!best) return;
    o.tgt = best.id;
    const hit = this.rng() < CFG.officerHit * (1 - bd / (CFG.officerRange * 1.6));
    this.ev('shot', '', { to: best.id, inc: o.inc, a: { from: o.id, hit, x: o.x, z: o.z } });
    if (hit) this.damage(best, CFG.officerDmg, o.id);
  }
  updCity() {
    const c = this.s.city,
      now = this.s.now;
    const live = Object.values(this.s.incidents).some((i) => !isOver(i));
    c.status = live
      ? 'UNDER_ATTACK'
      : c.lastEnd && now - c.lastEnd < CFG.recovering
        ? 'RECOVERING'
        : c.control >= 30
          ? 'HERO_CONTROLLED'
          : c.control <= -30
            ? 'DESTROYER_CONTROLLED'
            : 'CONTESTED';
  }
  /** What a client needs: everything except other players' private details. */
  view(forId?: string) {
    const s = this.s;
    const players: Record<string, any> = {};
    // players who left are kept by the authority (sentences keep running) but not sent to everyone else, unless a live
    // operation still names them or they are still serving a sentence: the update stays small however many people have
    // ever played
    const named = new Set<string>();
    for (const inc of Object.values(s.incidents))
      if (!isOver(inc)) {
        for (const id of inc.by) named.add(id);
        if (inc.loot.carrier) named.add(inc.loot.carrier);
      }
    for (const p of Object.values(s.players)) {
      const own = p.id === forId;
      const serving = p.st === 'IMPRISONED' && p.sentenceEnd > s.now;
      if (!p.online && !p.bot && !own && !serving && !named.has(p.id)) continue;
      players[p.id] = {
        id: p.id,
        name: p.name,
        side: p.side,
        ...(p.gd === 0 || p.gd === 1 ? { gd: p.gd } : {}),
        bot: p.bot,
        online: p.online,
        st: p.st,
        hp: p.hp,
        max: p.max,
        x: p.x,
        z: p.z,
        px: p.px,
        pz: p.pz,
        cell: p.cell,
        carrying: p.carrying,
        wanted: p.wantedUntil > s.now,
        downAt: p.downAt,
        arrestBy: p.arrestBy,
        tele: p.tele,
        atk: p.atk || 0,
        ry: p.ry,
        stats: p.stats,
        ...(own || p.bot
          ? {
              cash: p.cash,
              sentenceEnd: p.sentenceEnd,
              hasTool: p.hasTool,
              tool: p.tool,
              backdoorUntil: p.backdoorUntil,
              bribeLock: p.bribeLock,
              escapeLock: p.escapeLock,
              sideLock: p.sideLock,
              bribePrice: p.st === 'IMPRISONED' ? this.bribePrice(p) : 0,
              inc: p.inc,
            }
          : {}),
      };
    }
    return { now: s.now, seq: s.seq, city: s.city, incidents: s.incidents, officers: s.officers, prison: s.prison, siteCool: s.siteCool, players, events: s.events };
  }
  /** Saved state: everything, players' command counters reset (a reconnecting client starts counting again). */
  save(): WorldState {
    const c = JSON.parse(JSON.stringify(this.s)) as WorldState;
    for (const p of Object.values(c.players)) p.lastN = -1;
    return c;
  }
}
export function isOver(i: Incident) {
  return i.st === 'COMPLETED' || i.st === 'FAILED' || i.st === 'CANCELLED';
}
export type View = ReturnType<Authority['view']>;
