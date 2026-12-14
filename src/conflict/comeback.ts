// The come-back loop (N16): short plays a player can start with one tap, stars for how well they went, an unlock ladder
// the stars climb, and three featured plays a day (the same for everyone, from the day's number).
//
//   play        a 3 to 6 minute run at one existing activity (a driving event, the speed cameras, the signal boxes,
//               landmarks, jobs). The authority starts the clock, measures the result from what it already decided
//               (its own event times and drift score, its own camera speeds, its own stat counts) and ends it.
//   stars       1 to 3 per play, from thresholds on that measure. Each activity keeps today's best stars: playing it
//               again only adds the stars you did not have today, so the same run cannot be claimed twice.
//   ladder      lifetime stars unlock real things: cash, wardrobe colourways, a title, a discount on homes, the GL-40.
//               Granted once, by the authority, and kept in stats.cb (server/hub.ts restores it through cleanCb).
//   featured    three activities a day pay double for their stars. Nothing is lost by missing a day.
//
// The client only says "play" (optionally which one) or "quit". Everything measured or paid is the authority's.
// No DOM, no three.js: runs in the page (solo), in Node and in the Cloudflare Durable Object.
import { EVENTS } from './rules.ts';
import { CAMERAS, LANDMARKS, TAG_SPOTS, soloOf } from './solo.ts';
import { pay } from './econ.ts';
import { shopOf } from './stores.ts';

export const CB = {
  starPay: 60, // dollars for each new star (doubled on a featured play)
  featMult: 2,
  gunInstead: 1250, // the GL-40 rung, for someone who already owns one
};

type Kind = 'ev' | 'cam' | 'stat';
export type PlayDef = {
  id: string;
  name: string;
  /** what to do, shown on the card */
  how: string;
  kind: Kind;
  /** seconds the play lasts */
  secs: number;
  /** for 'ev': the driving event; for 'stat': the authority's stat that is counted */
  ev?: string;
  stat?: string;
  /** the measure needed for 1, 2 and 3 stars (for timed events: filled from the event's par and gold) */
  need?: [number, number, number];
  /** a side that cannot play it */
  not?: 'h' | 'v';
  unit: string;
  car?: boolean;
};

export const PLAYS: PlayDef[] = [
  { id: 'ev:tt11', name: '11th Avenue sprint', how: 'Drive to the start line on 11th Ave & W 34th St, stop, and run the sprint.', kind: 'ev', ev: 'tt11', secs: 300, unit: 's', car: true },
  { id: 'ev:loop', name: "Hell's Kitchen loop", how: 'Drive to 8th Ave & W 42nd St, stop at the line, and lap the loop.', kind: 'ev', ev: 'loop', secs: 360, unit: 's', car: true },
  { id: 'ev:drift', name: 'Theatre District drift', how: 'Stop at 9th Ave & W 44th St, then slide through the course.', kind: 'ev', ev: 'drift', secs: 300, need: [300, 800, 1600], unit: 'pts', car: true },
  { id: 'cam', name: 'Speed trap', how: 'Get a car and blow through any speed camera on the avenues as fast as you dare.', kind: 'cam', secs: 240, need: [80, 110, 140], unit: 'km/h', car: true },
  { id: 'tags', name: 'Box run', how: 'Spray your mark on the signal boxes at Midtown corners.', kind: 'stat', stat: 'tags', secs: 300, need: [1, 2, 3], unit: 'boxes', not: 'h' },
  { id: 'scrub', name: 'Clean sweep', how: 'Scrub the Destroyers’ marks off the signal boxes.', kind: 'stat', stat: 'tags', secs: 300, need: [1, 2, 3], unit: 'boxes', not: 'v' },
  { id: 'marks', name: 'Landmark hunt', how: 'Find Midtown landmarks you have not visited yet.', kind: 'stat', stat: 'marks', secs: 360, need: [1, 2, 3], unit: 'found' },
  { id: 'jobs', name: 'Rush shift', how: 'Take jobs from the phone (Activities › Jobs) and finish as many as you can.', kind: 'stat', stat: 'jobs', secs: 360, need: [1, 2, 3], unit: 'jobs' },
];
/** The pool the day's featured plays come from (tags and scrub are one slot: each side gets its own). */
const POOL = ['ev:tt11', 'ev:loop', 'ev:drift', 'cam', 'tags', 'marks', 'jobs'];

export type Rung = { at: number; k: 'cash' | 'look' | 'title' | 'disc' | 'gun'; id: string; n?: number; name: string };
/** The unlock ladder: lifetime stars. Every rung does something real elsewhere in the game. */
export const LADDER: Rung[] = [
  { at: 3, k: 'cash', id: 'c3', n: 250, name: '$250 bonus' },
  { at: 6, k: 'look', id: 'graphite', name: 'Graphite colourway' },
  { at: 10, k: 'title', id: 'regular', name: 'Title: Midtown Regular' },
  { at: 15, k: 'cash', id: 'c15', n: 750, name: '$750 bonus' },
  { at: 21, k: 'look', id: 'goldleaf', name: 'Gold Leaf colourway' },
  { at: 30, k: 'disc', id: 'home10', name: '10% off any home' },
  { at: 42, k: 'gun', id: 'gl', name: 'GL-40 launcher' },
  { at: 56, k: 'title', id: 'headliner', name: 'Title: Headliner' },
  { at: 75, k: 'look', id: 'chrome', name: 'Midnight Chrome colourway' },
  { at: 100, k: 'cash', id: 'c100', n: 5000, name: '$5,000 bonus' },
];
export const TITLES: Record<string, string> = { regular: 'Midtown Regular', headliner: 'Headliner' };

/** What a player keeps (inside stats, so it travels with the account). */
export type CbRec = {
  d: number; // the day today's stars belong to
  s: Record<string, number>; // today's best stars per play
  pb: Record<string, number>; // all-time best measure per play
  u: string[]; // ladder rungs granted
  t: string; // the title shown ('' = none)
  n: number; // plays finished
};
/** A play in progress (on the player, not saved: a reload ends it). */
export type PlayRun = { id: string; t0: number; until: number; base: number; m: number; feat: boolean };

type R = { ok: boolean; why?: string; a?: any };
const dayOf = (t: number) => Math.floor(t / 86400);
const d2 = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

export function cbOf(p: any): CbRec {
  const st = p.stats;
  if (!st.cb || typeof st.cb !== 'object') st.cb = cleanCb(null);
  return st.cb as CbRec;
}
/** An account's saved record: only known ids and finite numbers. */
export function cleanCb(o: any): CbRec {
  const out: CbRec = { d: 0, s: {}, pb: {}, u: [], t: '', n: 0 };
  if (!o || typeof o !== 'object') return out;
  const d = Number(o.d);
  if (Number.isFinite(d) && d > 0) out.d = Math.floor(d);
  for (const q of PLAYS) {
    const s = Number(o.s?.[q.id]);
    if (Number.isFinite(s) && s >= 1 && s <= 3) out.s[q.id] = Math.floor(s);
    const b = Number(o.pb?.[q.id]);
    if (Number.isFinite(b) && b > 0 && b < 1e6) out.pb[q.id] = Math.round(b * 100) / 100;
  }
  if (Array.isArray(o.u)) for (const id of o.u) if (LADDER.some((r) => r.id === id) && !out.u.includes(id)) out.u.push(id);
  if (typeof o.t === 'string' && out.u.includes(o.t) && TITLES[o.t]) out.t = o.t;
  const n = Number(o.n);
  if (Number.isFinite(n) && n > 0) out.n = Math.floor(n);
  return out;
}

/** The day's three featured plays: the same for everyone, different the next day. */
export function featuredFor(day: number): string[] {
  const out: string[] = [];
  let h = ((day + 7919) * 2246822519) >>> 0;
  while (out.length < 3) {
    h = (Math.imul(h ^ (h >>> 15), 2654435761) + 374761393) >>> 0;
    const id = POOL[h % POOL.length];
    if (!out.includes(id)) out.push(id);
  }
  return out;
}
/** A featured slot as the side sees it (Heroes scrub where Destroyers tag). */
export const sideId = (id: string, side: string) => (id === 'tags' && side === 'h' ? 'scrub' : id);
export const playDef = (id: string) => PLAYS.find((q) => q.id === id);

/** Star thresholds for a play: timed events use the event's own par and gold. */
export function needOf(q: PlayDef): { need: [number, number, number]; lower: boolean } {
  if (q.kind === 'ev' && !q.need) {
    const e = EVENTS.find((o) => o.id === q.ev)!;
    // 1 star for finishing at all (inside twice par, the event's own limit), 2 at par, 3 at gold
    return { need: [e.par * 2, e.par, e.gold], lower: true };
  }
  return { need: q.need!, lower: false };
}
export function starsFor(q: PlayDef, m: number): number {
  const { need, lower } = needOf(q);
  if (!(m > 0)) return 0;
  let n = 0;
  for (let k = 0; k < 3; k++) if (lower ? m <= need[k] : m >= need[k]) n = k + 1;
  return n;
}

/** Whether a play makes sense for this player right now, and why not. */
export function canPlay(A: any, p: any, q: PlayDef): string {
  if (q.not === p.side) return p.side === 'h' ? 'That one is for Destroyers.' : 'That one is for Heroes.';
  if (q.id === 'scrub' && !Object.values(A.s.tags || {}).some((t: any) => t.side === 'v')) return 'No box carries a Destroyer mark right now.';
  if (q.id === 'tags' && Object.keys(A.s.tags || {}).filter((k) => A.s.tags[k].side === 'v').length >= TAG_SPOTS.length) return 'Every box already carries your mark.';
  if (q.id === 'marks' && LANDMARKS.length - soloOf(p).mk.length < 1) return 'You have found every landmark.';
  return '';
}
/** Where the play's objective is, for the map pin (the authority's places; the client draws the same). */
export function whereOf(A: any, p: any, q: PlayDef): { x: number; z: number; label: string } | null {
  const near = <Q extends { x: number; z: number }>(l: Q[]) => l.reduce<Q | null>((a, o) => (!a || d2(p.x, p.z, o.x, o.z) < d2(p.x, p.z, a.x, a.z) ? o : a), null);
  if (q.kind === 'ev') {
    const e = EVENTS.find((o) => o.id === q.ev)!;
    return { x: e.pts[0].x, z: e.pts[0].z, label: 'Start: ' + e.name };
  }
  if (q.kind === 'cam') {
    const c = near(CAMERAS);
    return c ? { x: c.x, z: c.z, label: 'Speed camera: ' + c.name } : null;
  }
  if (q.id === 'tags' || q.id === 'scrub') {
    const t = A.s.tags || {};
    const b = near(TAG_SPOTS.filter((o) => (q.id === 'tags' ? t[o.id]?.side !== 'v' : t[o.id]?.side === 'v')));
    return b ? { x: b.x, z: b.z, label: 'Signal box: ' + b.name } : null;
  }
  if (q.id === 'marks') {
    const mk = soloOf(p).mk;
    const l = near(LANDMARKS.filter((o) => !mk.includes(o.id)));
    return l ? { x: l.x, z: l.z, label: 'Landmark: ' + l.name } : null;
  }
  return null;
}

/** Commands: go (start a play; no id = the authority picks a featured one), quit. */
export function playCmd(A: any, p: any, c: { k?: string; id?: string; not?: string }): R {
  const s = A.s;
  if (c.k === 'quit') {
    if (!p.play) return { ok: false, why: 'You are not playing anything.' };
    const q = playDef(p.play.id);
    p.play = undefined;
    A.ev('play', `${q ? q.name : 'Play'}: stopped. No harm done.`, { to: p.id, a: { quit: true } });
    return { ok: true };
  }
  if (c.k !== 'go') return { ok: false, why: 'bad command' };
  if (p.bot) return { ok: false, why: 'bots do not play' };
  if (p.st !== 'ACTIVE') return { ok: false, why: 'Get back on the street first.' };
  if (p.play) return { ok: false, why: `You are already playing ${playDef(p.play.id)?.name || 'something'}. Quit it first.` };
  if (p.run) return { ok: false, why: 'Finish the event you are in first.' };
  const rec = cbOf(p);
  const today = dayOf(s.now);
  if (rec.d !== today) ((rec.d = today), (rec.s = {}));
  const feat = featuredFor(today).map((id) => sideId(id, p.side));
  let q: PlayDef | undefined;
  if (c.id) {
    q = playDef(String(c.id));
    if (!q) return { ok: false, why: 'No such play.' };
    const why = canPlay(A, p, q);
    if (why) return { ok: false, why };
  } else {
    // one tap: a featured play not yet at three stars today, then any; never the one just played if there is another
    const ok = (o: PlayDef) => !canPlay(A, p, o) && o.id !== c.not;
    const order = [...feat.map(playDef).filter(Boolean), ...PLAYS] as PlayDef[];
    q = order.find((o) => ok(o) && (rec.s[o.id] || 0) < 3) || order.find(ok) || order.find((o) => !canPlay(A, p, o));
    if (!q) return { ok: false, why: 'Nothing to play right now.' };
  }
  const base = q.kind === 'stat' ? Number(p.stats[q.stat!]) || 0 : 0;
  p.play = { id: q.id, t0: s.now, until: s.now + q.secs, base, m: 0, feat: feat.includes(q.id) } as PlayRun;
  const w = whereOf(A, p, q);
  A.ev('play', `${q.name}: go! ${q.how}`, { to: p.id, a: { start: q.id, where: w } });
  return { ok: true, a: { id: q.id, until: p.play.until, where: w, feat: p.play.feat } };
}

/** rules.ts: a driving event was finished (the authority's own time and drift score). */
export function playEvent(A: any, p: any, evId: string, time: number, score: number) {
  const r: PlayRun | undefined = p.play;
  if (!r || r.id !== 'ev:' + evId) return;
  const q = playDef(r.id)!;
  finish(A, p, q, evId === 'drift' ? Math.round(score) : time);
}

/** Every tick: counted plays finish at three stars or when time is up; the rest finish when time is up. */
export function tickPlay(A: any) {
  const s = A.s;
  for (const p of Object.values(s.players) as any[]) {
    const r: PlayRun | undefined = p.play;
    if (!r) continue;
    const q = playDef(r.id);
    if (!q || p.bot || !p.online) {
      p.play = undefined;
      continue;
    }
    if (q.kind === 'stat') r.m = Math.max(0, (Number(p.stats[q.stat!]) || 0) - r.base);
    if (q.kind !== 'ev' && starsFor(q, r.m) >= 3) {
      finish(A, p, q, r.m);
      continue;
    }
    // a driving event still running when time is up gets to finish (the event has its own limit)
    if (s.now >= r.until && !(q.kind === 'ev' && p.run && p.run.id === q.ev)) finish(A, p, q, q.kind === 'ev' ? 0 : r.m);
  }
}

function finish(A: any, p: any, q: PlayDef, m: number) {
  const s = A.s;
  const r: PlayRun = p.play;
  p.play = undefined;
  const rec = cbOf(p);
  const today = dayOf(s.now);
  if (rec.d !== today) ((rec.d = today), (rec.s = {}));
  const stars = starsFor(q, m);
  const had = rec.s[q.id] || 0;
  const fresh = Math.max(0, stars - had);
  if (stars > had) rec.s[q.id] = stars;
  const { lower } = needOf(q);
  const old = rec.pb[q.id];
  const isPb = m > 0 && (old === undefined || (lower ? m < old : m > old));
  if (isPb) rec.pb[q.id] = Math.round(m * 100) / 100;
  rec.n++;
  let paid = 0;
  if (fresh) {
    p.stats.stars = (Number(p.stats.stars) || 0) + fresh;
    paid = fresh * CB.starPay * (r.feat ? CB.featMult : 1);
    pay(A, p, paid, 'c', 'play', `${q.name}: ${fresh} new star${fresh === 1 ? '' : 's'}`);
  }
  const got = climb(A, p);
  const total = Number(p.stats.stars) || 0;
  const next = LADDER.find((g) => !rec.u.includes(g.id));
  const shown = q.unit === 's' ? m.toFixed(2) + ' s' : `${Math.round(m)} ${q.unit}`;
  A.ev(
    'play',
    stars
      ? `${q.name}: ${'★'.repeat(stars)} (${shown})${isPb ? ', a personal best' : ''}${paid ? `. +$${paid}` : ''}.`
      : `${q.name}: time. No stars this run, try again any time.`,
    {
      to: p.id,
      a: { id: q.id, stars, had, fresh, m, pb: rec.pb[q.id] || 0, isPb, paid, feat: r.feat, total, got: got.map((g) => g.name), next: next ? { at: next.at, name: next.name } : null },
    },
  );
}

/** Grants every rung the lifetime stars reach, once each. */
export function climb(A: any, p: any): Rung[] {
  const rec = cbOf(p);
  const total = Number(p.stats.stars) || 0;
  const out: Rung[] = [];
  for (const g of LADDER) {
    if (g.at > total || rec.u.includes(g.id)) continue;
    rec.u.push(g.id);
    out.push(g);
    if (g.k === 'cash') pay(A, p, g.n!, 'b', 'play', `Star reward: ${g.name}`);
    else if (g.k === 'look') {
      const sh = shopOf(p);
      if (!sh.looks.includes(g.id)) sh.looks.push(g.id);
    } else if (g.k === 'title') rec.t = g.id;
    else if (g.k === 'gun') {
      const sh = shopOf(p);
      if (!sh.guns.includes(g.id)) sh.guns.push(g.id);
      else pay(A, p, CB.gunInstead, 'b', 'play', 'Star reward: GL-40 (already owned)');
    }
    A.ev('unlock', `Unlocked with ${g.at} stars: ${g.name}.`, { to: p.id, a: { id: g.id, k: g.k } });
  }
  return out;
}
