// The Strip: drag races for stakes on 12th Avenue, W 32nd to W 40th Street (the straight stretch of the real avenue,
// both carriageways, about 50 m across). The City War authority (rules.ts) calls in here; nothing in the client
// awards anything.
//
//   open    a player stopped at the start line, at the wheel, puts up a stake (credits, in-game only) and picks 0-3 bots
//   join    other players (Heroes and Destroyers alike) match the stake while the lobby is open
//   count   three seconds of lights; anyone who rolls forward before green is disqualified and loses the stake
//   race    the authority follows every racer: players from their validated positions, bots on curves measured in the
//           game's own physics (src/vehicles/strip-times.ts) slowed or sped by a skill factor
//   done    the first across the line takes the whole pot. A bot's win keeps the pot for the house. If nobody finishes,
//           every racer who was not disqualified gets their stake back.
//
// Stakes are taken when a player opens or joins (escrow in the race), so they cannot be spent twice. A player's
// progress that beats their car class's measured curve by more than the upgrades allow is disqualified: the server's
// speed cap alone would let a client report impossible acceleration. The house matches each bot's stake, so winning
// against bots creates credits: a daily cap per player limits that.
import { STRIP_TIMES } from '../vehicles/strip-times.ts';
import { ST_S, fromGrid, toGrid } from '../vehicles/grid.ts';

const DX = 25; // metres between the curve's samples
/** The course, in grid coordinates (s north along the avenue, t across town). */
export const STRIP = {
  name: 'The Strip',
  where: '12th Ave, W 32nd St to W 40th St',
  s0: ST_S[2] + 25, // the start line, just north of W 32nd St
  len: 600, // to the finish line, short of W 40th St
  // 12th Ave is divided here: a raised median (t -749 to -741) between a narrow southbound roadbed (t -760 to -750)
  // and the northbound one (t -740 to -724, measured on the district's road surface from W 32nd to W 40th St).
  // The race runs uptown on the northbound roadbed, four 2.8 m lanes: the west one clears the signal and lamp poles on
  // the median curb (t -738 to -739) by a metre, the east one the east curb (t -725.5).
  tc: -731.5, // the centre line of the race lanes
  lanes: [-735.7, -732.9, -730.1, -727.3], // four lanes across, west to east
  kerbs: [-740.3, -725.3], // the roadbed's kerbs (median side, east side)
  half: 9, // the corridor: further than this from the centre line is off the strip (the median counts as on it)
  stakes: [100, 250, 500, 1000, 2500],
  maxRacers: 4,
  lobby: 20, // seconds the lobby waits for players before the lights
  count: 3, // seconds of lights
  maxT: 60, // a racer not across the line by then did not finish
  offFor: 1.5, // seconds off the corridor before it is a DNF
  enterR: 40, // metres from the start line to open or join
  cool: 20, // seconds after a race before the same player can open another
  houseDay: 15000, // the most a player can take from the house (bot stakes) in a UTC day
  slack: 1.12, // a player may beat their class curve by this much in time (engine upgrades: +5% top speed each)
  showDone: 12, // seconds the result stays up
};
export const STRIP_START = fromGrid(STRIP.s0, STRIP.tc);
export const STRIP_FINISH = fromGrid(STRIP.s0 + STRIP.len, STRIP.tc);
export const laneXZ = (i: number, d = 0) => fromGrid(STRIP.s0 + d, STRIP.lanes[i] ?? STRIP.tc);
/** Heading (yaw, the game's convention atan2(dx, dz)) of a car pointing up the strip. */
export const STRIP_HD = (() => {
  const a = fromGrid(0, 0),
    b = fromGrid(1, 0);
  return Math.atan2(b.x - a.x, b.z - a.z);
})();

export type Racer = {
  id: string;
  name: string;
  side: 'h' | 'v';
  cls: string;
  lane: number;
  bot?: boolean;
  st: 'in' | 'run' | 'fin' | 'dq' | 'dnf';
  d: number; // metres covered
  t?: number; // finishing time (s)
  why?: string;
  k?: number; // bots: time factor on the class curve (1 = driven perfectly, more is slower)
  react?: number; // bots: seconds to get off the line
  off?: number; // players: seconds off the corridor so far
  d0?: number; // players: where they were when the lights started
  color?: number;
};
export type StripRace = {
  id: string;
  st: 'lobby' | 'count' | 'race' | 'done';
  host: string;
  stake: number;
  pot: number;
  house: number; // credits the house put in for its bots
  t: number; // when the lobby opened
  go: number; // green light (count, race)
  end?: number;
  racers: Racer[];
  win?: string; // the winner's racer id
  paid?: number;
};

type P = {
  id: string;
  name: string;
  side: 'h' | 'v';
  st: string;
  cash: number;
  x: number;
  z: number;
  heat?: number;
  run?: unknown;
  stats: any;
  stripAt?: number;
  stripDay?: { d: number; net: number };
};
/** What strip.ts needs from the authority (rules.ts Authority implements it). */
export type StripHost = {
  s: {
    now: number;
    strip?: StripRace | null;
    players: Record<string, any>;
    board?: Record<string, { name: string; time: number; score: number }[]>;
  };
  rng: () => number;
  id(p: string): string;
  ev(k: string, m: string, o?: any): void;
  carOf(p: any): { cls: string; color?: number; mods?: Record<string, number> } | null;
  stopped(p: any): boolean;
  rep(p: any, n: number): void;
};
type R = { ok: boolean; why?: string; a?: any };

/** Seconds a class takes, flat out from a standstill, to cover d metres (interpolated between the measured marks). */
export function curveTime(cls: string, d: number) {
  const c = STRIP_TIMES[cls] || STRIP_TIMES.sedan;
  const f = Math.max(0, d) / DX,
    i = Math.min(c.length - 2, Math.floor(f));
  return c[i] + (c[i + 1] - c[i]) * Math.min(1.5, f - i);
}
/** Metres a class covers in t seconds flat out from a standstill. */
export function curveDist(cls: string, t: number) {
  const c = STRIP_TIMES[cls] || STRIP_TIMES.sedan;
  if (t <= 0) return 0;
  for (let i = 1; i < c.length; i++) if (c[i] >= t) return (i - 1 + (t - c[i - 1]) / (c[i] - c[i - 1])) * DX;
  const n = c.length - 1; // past the measured end: hold the last pace
  return n * DX + ((t - c[n]) * DX) / (c[n] - c[n - 1]);
}
/** Where a position is on the strip: metres from the start line, and metres off the centre line. */
export function onStrip(x: number, z: number) {
  const g = toGrid(x, z);
  return { d: g.s - STRIP.s0, off: Math.abs(g.t - STRIP.tc) };
}

const BOT_NAMES = {
  h: ['Sentinel Ruiz', 'Warden Okafor', 'Beacon Lindqvist', 'Aegis Park', 'Vanguard Mensah', 'Halo Duarte'],
  v: ['Ash Kovac', 'Hex Moreau', 'Rook Adeyemi', 'Cinder Vale', 'Wraith Tanaka', 'Ruin Castellanos'],
};
const BOT_CARS = ['sedan', 'compact', 'suv', 'muscle', 'sports', 'police'];
const today = (now: number) => Math.floor(now / 86400);

function canEnter(A: StripHost, p: P): string {
  const s = A.s;
  if (p.st !== 'ACTIVE') return 'You are not able to race now.';
  if (!A.carOf(p)) return 'The Strip is for cars: get behind the wheel.';
  const o = onStrip(p.x, p.z);
  if (Math.hypot(o.d, o.off) > STRIP.enterR) return `Drive to the start line: ${STRIP.where}.`;
  if (!A.stopped(p)) return 'Stop at the line first.';
  if ((p.heat || 0) > 0) return 'Not with the police looking for you.';
  if (p.run) return 'Finish your event first.';
  if (s.now - (p.stripAt || -1e9) < STRIP.cool)
    return `Catch your breath: ${Math.ceil(STRIP.cool - (s.now - (p.stripAt || 0)))} s.`;
  return '';
}
function racerFor(A: StripHost, p: P, lane: number): Racer {
  const c = A.carOf(p)!;
  return { id: p.id, name: p.name, side: p.side, cls: c.cls, lane, st: 'in', d: 0, off: 0, color: c.color };
}

/** Open a race: stake from the list, 0-3 bots. The stake is taken now. */
export function stripOpen(A: StripHost, p: P, stake: unknown, bots: unknown): R {
  const s = A.s;
  if (s.strip && s.strip.st !== 'done')
    return { ok: false, why: 'A race is already lined up: join it, or wait for it to finish.' };
  const why = canEnter(A, p);
  if (why) return { ok: false, why };
  const n = Number(stake),
    b = Math.round(Number(bots));
  if (!STRIP.stakes.includes(n)) return { ok: false, why: 'Pick a stake from the list.' };
  if (!(b >= 0 && b <= STRIP.maxRacers - 1)) return { ok: false, why: 'Up to three bots.' };
  if (p.cash < n) return { ok: false, why: `The stake is ${n} credits. You have ${p.cash}.` };
  // the house's money: a daily cap on what a player can win from it
  const day = today(s.now);
  if (!p.stripDay || p.stripDay.d !== day) p.stripDay = { d: day, net: 0 };
  if (b > 0 && p.stripDay.net + n * b > STRIP.houseDay)
    return { ok: false, why: `The bookie has paid you enough for today. Race other players, or come back tomorrow.` };
  p.cash -= n;
  const r: StripRace = {
    id: A.id('strip'),
    st: 'lobby',
    host: p.id,
    stake: n,
    pot: n,
    house: 0,
    t: s.now,
    go: 0,
    racers: [racerFor(A, p, 0)],
  };
  // bots: Heroes and Destroyers off the street, in cars near the host's, as good as the host has been doing
  const host = A.carOf(p)!;
  const won = (p.stats.stripBot || 0) as number;
  for (let i = 0; i < b; i++) {
    const side: 'h' | 'v' = A.rng() < 0.5 ? 'h' : 'v';
    const names = BOT_NAMES[side].filter((q) => !r.racers.some((o) => o.name === q));
    // the pace is set from the host's own class (skill decides, not the car): about 8% off a perfect run to start
    // with, 1% less per net win against bots, never better than 1% off. The bot may drive another car for variety,
    // but only one quick enough to hold that pace; its own curve is slowed to match.
    const k = Math.max(1.01, Math.min(1.12, 1.08 - 0.01 * won + (A.rng() - 0.5) * 0.04));
    const pace = curveTime(host.cls, STRIP.len) * k;
    const can = BOT_CARS.filter((c) => curveTime(c, STRIP.len) <= pace);
    const cls = A.rng() < 0.5 || !can.length ? host.cls : can[Math.floor(A.rng() * can.length)];
    const kk = Math.max(1, pace / curveTime(cls, STRIP.len));
    r.racers.push({
      id: 'bot' + i,
      bot: true,
      name: names[Math.floor(A.rng() * names.length)] || 'Racer',
      side,
      cls,
      lane: i + 1,
      st: 'in',
      d: 0,
      k: kk,
      react: 0.25 + A.rng() * 0.35,
      color: Math.floor(A.rng() * 0xffffff),
    });
    r.pot += n;
    r.house += n;
  }
  s.strip = r;
  p.stripAt = s.now;
  A.ev(
    'strip',
    `${p.name} lined up on The Strip for ${n} credits${b ? ` against ${b} bot${b > 1 ? 's' : ''}` : ''}. ${b ? '' : 'Anyone with a car can join.'}`.trim(),
    { x: STRIP_START.x, z: STRIP_START.z, by: p.id },
  );
  return { ok: true, a: { id: r.id } };
}
/** Join the open lobby by matching its stake. */
export function stripJoin(A: StripHost, p: P): R {
  const r = A.s.strip;
  if (!r || r.st !== 'lobby') return { ok: false, why: 'No race is waiting.' };
  if (r.racers.some((q) => q.id === p.id)) return { ok: false, why: 'You are already lined up.' };
  const why = canEnter(A, p);
  if (why) return { ok: false, why };
  if (p.cash < r.stake) return { ok: false, why: `The stake is ${r.stake} credits. You have ${p.cash}.` };
  // a full grid: a player takes a bot's place (the house takes its stake back)
  if (r.racers.length >= STRIP.maxRacers) {
    const bi = r.racers.map((q) => !!q.bot).lastIndexOf(true);
    if (bi < 0) return { ok: false, why: 'The grid is full.' };
    r.racers.splice(bi, 1);
    r.pot -= r.stake;
    r.house -= r.stake;
  }
  const used = new Set(r.racers.map((q) => q.lane));
  const lane = [0, 1, 2, 3].find((l) => !used.has(l)) ?? 0;
  p.cash -= r.stake;
  r.pot += r.stake;
  r.racers.push(racerFor(A, p, lane));
  p.stripAt = A.s.now;
  return { ok: true, a: { lane } };
}
/** Leave the lobby before the lights: the stake comes back. The host leaving calls the race off. */
export function stripLeave(A: StripHost, p: P): R {
  const r = A.s.strip;
  if (!r || r.st !== 'lobby') return { ok: false, why: 'Too late to back out now.' };
  const i = r.racers.findIndex((q) => q.id === p.id);
  if (i < 0) return { ok: false, why: 'You are not in this race.' };
  if (p.id === r.host) return cancel(A, r, `${p.name} called the race off. Stakes returned.`);
  r.racers.splice(i, 1);
  r.pot -= r.stake;
  p.cash += r.stake;
  return { ok: true };
}
/** The host starts the lights early (at least two racers). */
export function stripGo(A: StripHost, p: P): R {
  const r = A.s.strip;
  if (!r || r.st !== 'lobby' || r.host !== p.id)
    return { ok: false, why: 'Only the player who lined the race up can start it.' };
  if (r.racers.length < 2) return { ok: false, why: 'Nobody to race yet: add bots, or wait for someone to join.' };
  lights(A, r);
  return { ok: true };
}
function cancel(A: StripHost, r: StripRace, msg: string): R {
  for (const q of r.racers) if (!q.bot && A.s.players[q.id]) A.s.players[q.id].cash += r.stake;
  r.st = 'done';
  r.end = A.s.now;
  r.pot = 0;
  for (const q of r.racers) if (!q.bot) A.ev('strip', msg, { to: q.id });
  return { ok: true };
}
function lights(A: StripHost, r: StripRace) {
  const s = A.s;
  // anyone who has wandered off, or left their car, is out before the lights and gets their stake back
  for (const q of [...r.racers]) {
    if (q.bot) continue;
    const p = s.players[q.id];
    const o = p ? onStrip(p.x, p.z) : null;
    if (!p || p.st !== 'ACTIVE' || !A.carOf(p) || !o || Math.hypot(o.d, o.off) > STRIP.enterR + 10) {
      r.racers.splice(r.racers.indexOf(q), 1);
      r.pot -= r.stake;
      if (p) {
        p.cash += r.stake;
        A.ev('strip', 'You left the line: you are out of the race, stake returned.', { to: p.id });
      }
    } else {
      q.d0 = o.d;
      q.cls = A.carOf(p)!.cls; // the car they are actually in now
    }
  }
  if (r.racers.length < 2 || !r.racers.some((q) => !q.bot)) {
    cancel(A, r, 'Not enough racers: stakes returned.');
    return;
  }
  r.st = 'count';
  r.go = s.now + STRIP.count;
}

/** Every authority tick. */
export function tickStrip(A: StripHost, dt: number) {
  const s = A.s,
    r = s.strip;
  if (!r) return;
  if (r.st === 'done') {
    if (s.now - (r.end || 0) > STRIP.showDone) s.strip = null;
    return;
  }
  if (r.st === 'lobby') {
    if (s.now - r.t >= STRIP.lobby) {
      if (r.racers.length >= 2) lights(A, r);
      else cancel(A, r, 'Nobody joined in time: stake returned.');
    }
    return;
  }
  if (r.st === 'count') {
    for (const q of r.racers) {
      if (q.bot || q.st !== 'in') continue;
      const p = s.players[q.id];
      if (!p || !A.carOf(p)) {
        out(A, r, q, 'dq', 'Left the car before the green light.');
        continue;
      }
      const o = onStrip(p.x, p.z);
      if (o.d - (q.d0 ?? o.d) > 4) out(A, r, q, 'dq', 'False start.');
    }
    if (s.now >= r.go) for (const q of r.racers) if (q.st === 'in') q.st = 'run';
    if (s.now < r.go) return;
    r.st = 'race';
  }
  // the race
  const el = s.now - r.go;
  for (const q of r.racers) {
    if (q.st !== 'run') continue;
    if (q.bot) {
      const d = curveDist(q.cls, (el - (q.react || 0)) / (q.k || 1));
      if (d >= STRIP.len) {
        q.d = STRIP.len;
        q.st = 'fin';
        q.t = Math.round(((q.react || 0) + curveTime(q.cls, STRIP.len) * (q.k || 1)) * 100) / 100;
      } else q.d = Math.max(q.d, d);
      continue;
    }
    const p = s.players[q.id];
    if (!p || !A.carOf(p) || p.st !== 'ACTIVE') {
      out(A, r, q, 'dnf', 'Out of the car.');
      continue;
    }
    const o = onStrip(p.x, p.z);
    const prev = q.d;
    const d = o.d - (q.d0 ?? 0);
    // faster than this class can go, even upgraded and driven perfectly: not a real run
    if (d > 20 && el < curveTime(q.cls, d) / STRIP.slack - 0.3) {
      out(A, r, q, 'dq', 'Faster than that car can go.');
      continue;
    }
    if (o.off > STRIP.half) {
      q.off = (q.off || 0) + dt;
      if (q.off > STRIP.offFor) {
        out(A, r, q, 'dnf', 'Off the strip.');
        continue;
      }
    } else q.off = 0;
    q.d = Math.max(q.d, d);
    if (d >= STRIP.len) {
      // across the line between two ticks: interpolate the moment
      const f = d > prev ? (STRIP.len - prev) / (d - prev) : 1;
      q.t = Math.round((el - dt * (1 - Math.max(0, Math.min(1, f)))) * 100) / 100;
      q.d = STRIP.len;
      q.st = 'fin';
    }
  }
  if (el > STRIP.maxT) for (const q of r.racers) if (q.st === 'run') out(A, r, q, 'dnf', 'Out of time.');
  if (r.racers.every((q) => q.st !== 'run')) settle(A, r);
}
function out(A: StripHost, r: StripRace, q: Racer, st: 'dq' | 'dnf', why: string) {
  q.st = st;
  q.why = why;
  if (!q.bot)
    A.ev('strip', `${why} ${st === 'dq' ? 'Disqualified: the stake stays in the pot.' : 'Did not finish.'}`, {
      to: q.id,
    });
}
function settle(A: StripHost, r: StripRace) {
  const s = A.s;
  const fin = r.racers.filter((q) => q.st === 'fin').sort((a, b) => (a.t ?? 1e9) - (b.t ?? 1e9));
  const w = fin[0];
  r.st = 'done';
  r.end = s.now;
  const humans = r.racers.filter((q) => !q.bot);
  for (const q of humans) {
    const p = s.players[q.id];
    if (!p) continue;
    p.stats.races = (p.stats.races || 0) + 1;
    p.stripAt = s.now;
  }
  // personal times on the board (best five on The Strip)
  for (const q of fin) {
    if (q.bot) continue;
    const board = ((s.board = s.board || {}).strip = s.board.strip || []);
    board.push({ name: q.name, time: q.t!, score: 0 });
    board.sort((a, b) => a.time - b.time);
    board.splice(5);
  }
  if (!w) {
    // nobody across the line: everyone who raced clean gets their stake back
    for (const q of humans) if (q.st !== 'dq' && s.players[q.id]) s.players[q.id].cash += r.stake;
    r.paid = 0;
    for (const q of humans) A.ev('strip', 'Nobody finished. Clean racers get their stake back.', { to: q.id });
    return;
  }
  r.win = w.id;
  const pot = r.pot;
  if (w.bot) {
    r.paid = 0;
    for (const q of humans) {
      const p = s.players[q.id];
      if (p) adjBot(p, -1, r);
      A.ev('strip', `${w.name} (bot) won The Strip in ${w.t!.toFixed(2)} s. The house keeps the ${pot} credit pot.`, {
        to: q.id,
      });
    }
    return;
  }
  const p = s.players[w.id];
  if (p) {
    p.cash += pot;
    r.paid = pot;
    A.rep(p, 3);
    p.stats.stripWon = (p.stats.stripWon || 0) + 1;
    if (r.house > 0) adjBot(p, 1, r);
  }
  for (const q of humans) {
    const me = q.id === w.id;
    A.ev(
      'strip',
      me
        ? `You won The Strip in ${w.t!.toFixed(2)} s: +${pot} credits.`
        : `${w.name} won The Strip in ${w.t!.toFixed(2)} s and took the ${pot} credit pot.`,
      { to: q.id },
    );
  }
  if (humans.length > 1)
    A.ev('strip', `${w.name} won a ${pot} credit race on The Strip.`, {
      x: STRIP_FINISH.x,
      z: STRIP_FINISH.z,
      by: w.id,
    });
}
/** Bot skill follows how a player does against them; the house's losses count against the daily cap. */
function adjBot(p: any, n: number, r: StripRace) {
  p.stats.stripBot = Math.max(0, Math.min(12, (p.stats.stripBot || 0) + n));
  if (n > 0) {
    const day = Math.floor(r.end! / 86400);
    if (!p.stripDay || p.stripDay.d !== day) p.stripDay = { d: day, net: 0 };
    p.stripDay.net += r.house;
  }
}
/** What clients see (every racer's progress, ten times a second while it runs). */
export function stripView(r: StripRace | null | undefined) {
  if (!r) return null;
  return {
    id: r.id,
    st: r.st,
    host: r.host,
    stake: r.stake,
    pot: r.pot,
    t: r.t,
    go: r.go,
    end: r.end,
    win: r.win,
    paid: r.paid,
    racers: r.racers.map((q) => ({
      id: q.id,
      name: q.name,
      side: q.side,
      cls: q.cls,
      lane: q.lane,
      bot: !!q.bot,
      st: q.st,
      d: Math.round(q.d * 10) / 10,
      t: q.t,
      why: q.why,
      color: q.color,
    })),
  };
}
