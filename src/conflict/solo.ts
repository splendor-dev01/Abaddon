// Things to do alone, when nobody is around to fight or race: five activities the authority runs and pays for.
//
//   tags        Destroyers spray their mark on the signal boxes at Midtown corners; Heroes scrub them clean. Every box
//               belongs to one side or none, and stays that way for everyone (a slow tug of war that needs nobody
//               online). Spraying or scrubbing takes a few seconds standing at the box.
//   cameras     speed traps on the long avenues. Passing one in a car clocks the speed from the authority's own accepted
//               positions (never a number the client sends); personal bests and a top five for each camera.
//   landmarks   real Midtown landmarks, found by going there. A first visit pays; finding them all pays a bonus.
//   businesses  fictional corner shops a player can buy with credits. Each fills a small safe by the hour; the safe
//               is capped, so it is collected by going back in person.
//   rank        experience counted from what the authority already decided (jobs done, operations won, races, tags,
//               landmarks, ...), never sent by a client. Each new rank pays once.
//
// The client only ever says which box, camera, landmark or shop (an id) and what to do; where the player is, how fast
// they went and what it pays are the authority's. Credits are in-game only.
// No DOM, no three.js: runs in the page (solo), in Node and in the Cloudflare Durable Object.
import { PLACES } from './places.ts';
import { charge, pay } from './econ.ts';

const P = (id: string) => {
  const p = PLACES.find((q) => q.id === id);
  if (!p) throw new Error('solo: no corner ' + id);
  return p;
};
/** The middle of a block: halfway between two real corners. */
const mid = (a: string, b: string) => {
  const p = P(a),
    q = P(b);
  return { x: Math.round(((p.x + q.x) / 2) * 10) / 10, z: Math.round(((p.z + q.z) / 2) * 10) / 10 };
};
const at = (id: string) => {
  const p = P(id);
  return { x: p.x, z: p.z };
};

export const SOLO = {
  tagR: 16, // metres from the corner's centre: the box is on one of its four sidewalk corners
  tagTime: 3, // seconds of spraying or scrubbing
  tagPay: 25,
  tagDay: 20, // paid tags a day
  tagLock: 180, // seconds a box holds after it changes (no flipping it straight back)
  tagAgain: 1200, // seconds before the same player is paid for the same box again
  camR: 14, // metres: passing within this of a camera clocks the car
  camMin: 40, // km/h: slower than this is not worth a photo
  camAgain: 30, // seconds before the same camera clocks the same player again
  camPb: 40, // pays for a new personal best (at least camMin)
  camRec: 150, // pays for a new record at that camera
  markR: 35,
  markPay: 100,
  markAll: 1500,
  bizR: 12,
  bizCap: 6, // hours of takings a safe holds
};

/** Signal boxes at Midtown corners (real intersections from the district's street data). */
export const TAG_SPOTS = (
  [
    ['10th_34', 'W 34th St & 10th Ave'],
    ['8th_36', 'W 36th St & 8th Ave'],
    ['6th_37', 'W 37th St & 6th Ave'],
    ['9th_39', 'W 39th St & 9th Ave'],
    ['11th_41', 'W 41st St & 11th Ave'],
    ['7th_40', 'W 40th St & 7th Ave'],
    ['5th_39', 'W 39th St & 5th Ave'],
    ['10th_44', 'W 44th St & 10th Ave'],
    ['8th_43', 'W 43rd St & 8th Ave'],
    ['madison_45', 'E 45th St & Madison Ave'],
    ['9th_47', 'W 47th St & 9th Ave'],
    ['11th_48', 'W 48th St & 11th Ave'],
    ['7th_49', 'W 49th St & 7th Ave'],
    ['6th_47', 'W 47th St & 6th Ave'],
    ['10th_51', 'W 51st St & 10th Ave'],
    ['8th_52', 'W 52nd St & 8th Ave'],
    ['5th_52', 'W 52nd St & 5th Ave'],
    ['12th_54', 'W 54th St & 12th Ave'],
    ['9th_55', 'W 55th St & 9th Ave'],
    ['7th_56', 'W 56th St & 7th Ave'],
    ['11th_57', 'W 57th St & 11th Ave'],
    ['6th_58', 'W 58th St & 6th Ave'],
  ] as const
).map(([id, name]) => ({ id, name, ...at(id) }));

/** Speed cameras, mid-block on long straight avenues. */
export const CAMERAS = [
  { id: 'c10', name: '10th Ave, W 45th to 46th St', ...mid('10th_45', '10th_46') },
  { id: 'c8', name: '8th Ave, W 50th to 51st St', ...mid('8th_50', '8th_51') },
  { id: 'c6', name: '6th Ave, W 38th to 39th St', ...mid('6th_38', '6th_39') },
  { id: 'c11', name: '11th Ave, W 52nd to 53rd St', ...mid('11th_52', '11th_53') },
  { id: 'c12', name: '12th Ave, W 48th to 49th St', ...mid('12th_48', '12th_49') },
  { id: 'c7', name: '7th Ave, W 54th to 55th St', ...mid('7th_54', '7th_55') },
  { id: 'c9', name: '9th Ave, W 36th to 37th St', ...mid('9th_36', '9th_37') },
  { id: 'c5', name: '5th Ave, W 47th to 48th St', ...mid('5th_47', '5th_48') },
];

/** Real Midtown landmarks, placed at the corner or block they stand on (the district's own street data). */
export const LANDMARKS = [
  { id: 'times', name: 'Times Square', note: 'Where Broadway crosses 7th Ave, W 42nd to 47th St.', ...at('7th_45') },
  {
    id: 'bryant',
    name: 'Bryant Park',
    note: 'Between 5th and 6th Ave, W 40th to 42nd St.',
    ...mid('5th_41', '6th_41'),
  },
  {
    id: 'nypl',
    name: 'New York Public Library',
    note: 'The Stephen A. Schwarzman Building, 5th Ave at W 41st St.',
    ...at('5th_41'),
  },
  { id: 'esb', name: 'Empire State Building', note: '5th Ave, W 33rd to 34th St.', ...at('5th_34') },
  { id: 'herald', name: 'Herald Square', note: 'Where Broadway crosses 6th Ave at W 34th St.', ...at('6th_34') },
  {
    id: 'rock',
    name: 'Rockefeller Center',
    note: 'Between 5th and 6th Ave, W 48th to 51st St.',
    ...mid('5th_49', '6th_49'),
  },
  { id: 'radio', name: 'Radio City Music Hall', note: '6th Ave at W 50th St.', ...at('6th_50') },
  { id: 'stpat', name: "St. Patrick's Cathedral", note: '5th Ave, E 50th to 51st St.', ...at('5th_51') },
  { id: 'moma', name: 'Museum of Modern Art', note: 'W 53rd St, between 5th and 6th Ave.', ...mid('5th_53', '6th_53') },
  { id: 'carnegie', name: 'Carnegie Hall', note: '7th Ave at W 57th St.', ...at('7th_57') },
  {
    id: 'columbus',
    name: 'Columbus Circle',
    note: 'Where 8th Ave, Broadway and Central Park South meet at W 59th St.',
    ...at('8th_59'),
  },
  { id: 'gap', name: 'Grand Army Plaza', note: '5th Ave at W 59th St, the corner of Central Park.', ...at('5th_59') },
  { id: 'port', name: 'Port Authority Bus Terminal', note: '8th Ave, W 40th to 42nd St.', ...at('8th_41') },
  {
    id: 'gct',
    name: 'Grand Central (Madison Ave side)',
    note: 'Madison Ave at E 42nd St, a block west of the terminal.',
    ...at('madison_42'),
  },
  { id: 'javits', name: 'Javits Center', note: '11th Ave, W 34th to 40th St.', ...at('11th_37') },
  { id: 'intrepid', name: 'Intrepid Museum', note: 'Pier 86, 12th Ave at W 46th St.', ...at('12th_46') },
  { id: 'rowrest', name: 'Restaurant Row', note: 'W 46th St, between 8th and 9th Ave.', ...mid('8th_46', '9th_46') },
];

/** Fictional corner businesses (made-up names; no real shop). Price, takings per hour. */
export const SHOPS = [
  { id: 'b_laund', name: 'Kitchen Suds Laundromat', price: 2500, hr: 90, ...at('9th_48') },
  { id: 'b_deli', name: 'Twelve Corners Deli', price: 4000, hr: 140, ...at('10th_42') },
  { id: 'b_pizza', name: 'Slice of Hell Pizza', price: 6000, hr: 210, ...at('8th_45') },
  { id: 'b_tailor', name: 'Garment Row Alterations', price: 3200, hr: 115, ...at('7th_38') },
  { id: 'b_glass', name: 'Westside Auto Glass', price: 8000, hr: 280, ...at('11th_50') },
  { id: 'b_shoes', name: 'Fifth Ave Shoe Repair', price: 5000, hr: 175, ...at('5th_45') },
];

/** Rank names, one per rank from 1. */
export const RANKS = [
  'Newcomer',
  'Local',
  'Regular',
  'Known Face',
  'Street Smart',
  'Hustler',
  'Fixer',
  'Operator',
  'Block Captain',
  'Shot Caller',
  'Lieutenant',
  'Enforcer',
  'Commander',
  'Veteran',
  'Elite',
  'Icon',
  'Legend',
  'Myth',
  'Titan',
  'Midtown Royalty',
];
/** Experience each authority-kept stat is worth. */
export const XP_FROM: Record<string, number> = {
  won: 120,
  captures: 60,
  escapes: 40,
  jobs: 50,
  races: 30,
  stripWon: 60,
  tags: 15,
  marks: 80,
  camPb: 20,
  bizBought: 150,
  meals: 5,
  kitsUsed: 5,
};
/** Experience needed for a rank (rank 1 at 0, then 100, 300, 600, ...). */
export const xpFor = (r: number) => (100 * (r - 1) * r) / 2;
export function xpOf(stats: Record<string, any>) {
  let x = 0;
  for (const k in XP_FROM) x += (Number(stats?.[k]) || 0) * XP_FROM[k];
  return x;
}
export function rankOf(xp: number) {
  let r = 1;
  while (r < RANKS.length && xp >= xpFor(r + 1)) r++;
  return r;
}

/** What a player keeps (inside stats, so it travels with the account). */
export type SoloRec = {
  mk: string[]; // landmarks found
  cam: Record<string, number>; // best km/h per camera
  biz: Record<string, number>; // owned shop -> when its safe was last emptied (wall-clock seconds)
};
export type TagState = Record<string, { side: 'h' | 'v'; by: string; t: number }>;
type R = { ok: boolean; why?: string; a?: any };
/** What solo.ts needs from the authority (rules.ts Authority implements it). */
export type SoloHost = {
  s: {
    now: number;
    players: Record<string, any>;
    tags?: TagState;
    board?: Record<string, { name: string; time: number; score: number }[]>;
  };
  ev(k: string, m: string, o?: any): void;
  stopped(p: any): boolean;
};

const d2 = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
const day = (now: number) => Math.floor(now / 86400);
/** A player's record, created on first use and cleaned of anything unknown. */
export function soloOf(p: any): SoloRec {
  const st = p.stats;
  if (!st.solo || typeof st.solo !== 'object') st.solo = { mk: [], cam: {}, biz: {} };
  return st.solo as SoloRec;
}
/** An account's saved record (server/hub.ts): only known ids and finite numbers. */
export function cleanSolo(o: any): SoloRec {
  const out: SoloRec = { mk: [], cam: {}, biz: {} };
  if (!o || typeof o !== 'object') return out;
  if (Array.isArray(o.mk))
    for (const id of o.mk) if (LANDMARKS.some((l) => l.id === id) && !out.mk.includes(id)) out.mk.push(id);
  if (o.cam && typeof o.cam === 'object')
    for (const c of CAMERAS) {
      const v = Number(o.cam[c.id]);
      if (Number.isFinite(v) && v > 0 && v < 400) out.cam[c.id] = Math.round(v);
    }
  if (o.biz && typeof o.biz === 'object')
    for (const b of SHOPS) {
      const v = Number(o.biz[b.id]);
      if (Number.isFinite(v) && v > 0) out.biz[b.id] = v;
    }
  return out;
}
const bump = (p: any, k: string, n = 1) => (p.stats[k] = (p.stats[k] || 0) + n);

/** Credits sitting in a shop's safe now. */
export function safeOf(b: (typeof SHOPS)[number], since: number, now: number) {
  const h = Math.max(0, Math.min(SOLO.bizCap, (now - since) / 3600));
  return Math.floor(b.hr * h);
}

/** Commands: tag (start spraying or scrubbing a box), buy (a shop), collect (its safe). */
export function soloCmd(A: SoloHost, p: any, c: { k?: string; id?: string }): R {
  const s = A.s;
  if (p.st !== 'ACTIVE') return { ok: false, why: 'You cannot do that now.' };
  const id = String(c.id || '');
  if (c.k === 'tag') {
    const spot = TAG_SPOTS.find((t) => t.id === id);
    if (!spot) return { ok: false, why: 'No box there.' };
    if (p.veh) return { ok: false, why: 'Get out of the car first.' };
    if (d2(p.x, p.z, spot.x, spot.z) > SOLO.tagR) return { ok: false, why: 'Walk up to the box first.' };
    const cur = s.tags?.[id];
    if (cur && cur.side === p.side)
      return { ok: false, why: p.side === 'v' ? 'That box already carries your mark.' : 'That box is already clean.' };
    if (cur && s.now - cur.t < SOLO.tagLock)
      return { ok: false, why: `Fresh paint: wait ${Math.ceil(SOLO.tagLock - (s.now - cur.t))} s.` };
    if (!cur && p.side === 'h') return { ok: false, why: 'That box is clean. Nothing to scrub.' };
    p.spray = { id, t: s.now };
    return { ok: true, a: { id, need: SOLO.tagTime } };
  }
  if (c.k === 'buy' || c.k === 'collect') {
    const b = SHOPS.find((q) => q.id === id);
    if (!b) return { ok: false, why: 'No such shop.' };
    if (p.veh) return { ok: false, why: 'Park and walk in.' };
    if (d2(p.x, p.z, b.x, b.z) > SOLO.bizR) return { ok: false, why: `Go to ${b.name} first.` };
    const rec = soloOf(p);
    if (c.k === 'buy') {
      if (rec.biz[id]) return { ok: false, why: 'It is already yours.' };
      if (p.cash < b.price) return { ok: false, why: `It costs $${b.price}.` };
      charge(A, p, b.price, 'biz', `Bought ${b.name}`);
      rec.biz[id] = s.now;
      bump(p, 'bizBought');
      A.ev('solo', `${p.name} bought ${b.name}.`, { x: b.x, z: b.z, by: p.id });
      return { ok: true, a: { id } };
    }
    if (!rec.biz[id]) return { ok: false, why: 'That shop is not yours.' };
    const n = safeOf(b, rec.biz[id], s.now);
    if (n < 1) return { ok: false, why: 'The safe is empty. Come back later.' };
    rec.biz[id] = s.now;
    pay(A, p, n, 'c', 'biz', `Takings from ${b.name}`);
    A.ev('solo', `You emptied the safe at ${b.name}: +$${n}.`, { to: p.id, x: b.x, z: b.z });
    return { ok: true, a: { id, n } };
  }
  return { ok: false, why: 'bad command' };
}

/** After every accepted move (rules.ts pos): speed cameras. spd is the authority's own speed (m/s). */
export function soloMove(A: SoloHost, p: any, ox: number, oz: number, x: number, z: number, spd: number) {
  if (!p.veh || spd <= 0) return;
  const s = A.s;
  for (const c of CAMERAS) {
    // the closest point of this move's path to the camera
    const vx = x - ox,
      vz = z - oz,
      L = vx * vx + vz * vz;
    const u = L > 0 ? Math.max(0, Math.min(1, ((c.x - ox) * vx + (c.z - oz) * vz) / L)) : 0;
    if (d2(ox + vx * u, oz + vz * u, c.x, c.z) > SOLO.camR) continue;
    p.camT = p.camT || {};
    if (s.now - (p.camT[c.id] || -1e9) < SOLO.camAgain) continue;
    p.camT[c.id] = s.now;
    const kmh = Math.round(spd * 3.6);
    if (kmh < SOLO.camMin) continue;
    // N16: a Speed trap play keeps the fastest camera reading of the run (comeback.ts scores it)
    if (p.play && p.play.id === 'cam') p.play.m = Math.max(p.play.m || 0, kmh);
    const rec = soloOf(p);
    const pb = rec.cam[c.id] || 0;
    const key = 'cam:' + c.id;
    s.board = s.board || {};
    const list = (s.board[key] = s.board[key] || []);
    const record = !list.length || kmh > list[0].score;
    let paid = 0;
    if (kmh > pb) {
      rec.cam[c.id] = kmh;
      bump(p, 'camPb');
      paid = record ? SOLO.camRec : SOLO.camPb;
      pay(A, p, paid, 'b', 'cam', `Speed camera: ${kmh} km/h`);
      const i = list.findIndex((e) => e.name === p.name);
      if (i >= 0) list.splice(i, 1);
      list.push({ name: p.name, time: s.now, score: kmh });
      list.sort((a, b) => b.score - a.score);
      list.length = Math.min(list.length, 5);
    }
    A.ev(
      'cam',
      `${c.name}: clocked at ${kmh} km/h${kmh > pb ? (record ? '. A new record for this camera!' : '. A personal best.') : ` (your best ${pb})`}${paid ? ` +$${paid} to your bank.` : ''}`,
      {
        to: p.id,
        x: c.x,
        z: c.z,
      },
    );
    if (record && kmh > pb)
      A.ev('solo', `${p.name} set the speed record on ${c.name}: ${kmh} km/h.`, { x: c.x, z: c.z, by: p.id });
  }
}

/** Every tick: spraying in progress, landmarks found, new ranks. */
export function tickSolo(A: SoloHost) {
  const s = A.s;
  for (const p of Object.values(s.players) as any[]) {
    if (p.bot || !p.online) continue;
    // spraying or scrubbing: stay at the box, on foot, for tagTime
    if (p.spray) {
      const spot = TAG_SPOTS.find((t) => t.id === p.spray.id);
      if (!spot || p.st !== 'ACTIVE' || p.veh || d2(p.x, p.z, spot.x, spot.z) > SOLO.tagR + 2) {
        p.spray = undefined;
        A.ev('solo', 'You stopped before it was done.', { to: p.id });
      } else if (s.now - p.spray.t >= SOLO.tagTime) {
        p.spray = undefined;
        finishTag(A, p, spot);
      }
    }
    if (p.st !== 'ACTIVE') continue;
    // landmarks: found by being there
    const rec = soloOf(p);
    for (const l of LANDMARKS) {
      if (rec.mk.includes(l.id) || d2(p.x, p.z, l.x, l.z) > SOLO.markR) continue;
      rec.mk.push(l.id);
      bump(p, 'marks');
      pay(A, p, SOLO.markPay, 'b', 'mark', `Found ${l.name}`);
      A.ev(
        'mark',
        `Landmark found: ${l.name} (${rec.mk.length}/${LANDMARKS.length}). +$${SOLO.markPay} to your bank.`,
        { to: p.id, x: l.x, z: l.z },
      );
      if (rec.mk.length === LANDMARKS.length) {
        pay(A, p, SOLO.markAll, 'b', 'mark', 'Every Midtown landmark');
        A.ev('solo', `${p.name} has found every Midtown landmark.`, { x: l.x, z: l.z, by: p.id });
        A.ev('mark', `Every landmark in Midtown found! +$${SOLO.markAll} to your bank.`, { to: p.id });
      }
    }
    // rank: from the stats the authority keeps; each new rank pays once
    const r = rankOf(xpOf(p.stats));
    const had = p.stats.rk || 1;
    if (r > had) {
      p.stats.rk = r;
      let n = 0;
      for (let k = had + 1; k <= r; k++) n += 50 * k;
      pay(A, p, n, 'b', 'rank', `Rank ${r}`);
      A.ev('rank', `Rank ${r}: ${RANKS[r - 1]}. +$${n} paid into your bank.`, { to: p.id });
    }
  }
}
function finishTag(A: SoloHost, p: any, spot: (typeof TAG_SPOTS)[number]) {
  const s = A.s;
  s.tags = s.tags || {};
  const cur = s.tags[spot.id];
  if (cur && cur.side === p.side) return;
  if (p.side === 'v') s.tags[spot.id] = { side: 'v', by: p.name, t: s.now };
  else if (cur) s.tags[spot.id] = { side: 'h', by: p.name, t: s.now };
  else return;
  bump(p, 'tags');
  // paid once per box per player in a while, and a few times a day
  p.tagT = p.tagT || {};
  const dd = day(s.now);
  if (!p.tagDay || p.tagDay.d !== dd) p.tagDay = { d: dd, n: 0 };
  let paid = 0;
  if (s.now - (p.tagT[spot.id] || -1e9) >= SOLO.tagAgain && p.tagDay.n < SOLO.tagDay) {
    p.tagT[spot.id] = s.now;
    p.tagDay.n++;
    paid = SOLO.tagPay;
    pay(A, p, paid, 'c', 'tag', p.side === 'v' ? 'Tagged a box' : 'Scrubbed a box');
  }
  const h = Object.values(s.tags).filter((t) => t.side === 'h').length,
    v = Object.values(s.tags).filter((t) => t.side === 'v').length;
  A.ev(
    'tag',
    p.side === 'v'
      ? `${p.name} tagged the box at ${spot.name}. Marked boxes: ${v} of ${TAG_SPOTS.length}.`
      : `${p.name} scrubbed the box at ${spot.name} clean. Marked boxes left: ${v}, clean: ${h}.`,
    { x: spot.x, z: spot.z, by: p.id },
  );
  if (paid) A.ev('solo', `+$${paid}.`, { to: p.id });
}

/** What everyone sees: who holds each box. Each player's own record is in their stats. */
export function tagsView(t?: TagState) {
  const out: Record<string, { side: 'h' | 'v'; by: string; t: number }> = {};
  if (t) for (const k in t) out[k] = t[k];
  return out;
}
