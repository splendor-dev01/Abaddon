// Things to buy (N6): fictional stores at real Midtown intersections, every price in dollars and every sale decided by
// the authority (in the page, in Node and in the Cloudflare Durable Object).
//
//   gun store     a full ammunition refill for the guns carried, armour repaired to new; standing in one counts as an
//                 armory (change the loadout there).
//   bodega        coffee, a hot dog, an energy drink (health, short cooldown) and a scratch ticket: the authority's own
//                 random number, paying back less than it costs on average, a few a day. In-game money only.
//   clothing      designer colourways: one-tap looks added to the wardrobe. The colour pickers stay free.
//   antiquities   W8: the Dawnstone (relic.ts), for Heroes: raised, it restores that part of the city.
//   realty        apartments. Owning one gives a home: walk in to rest (full health, ammunition and armour, once every
//                 few minutes), change the loadout, and lie low there until the police lose interest.
//
// The client sends only which store and which item (ids). Where the player is, what they own, what they pay and what
// they get are the authority's. Owned things live in stats.shop so they travel with the account (server/hub.ts cleans
// them with cleanShop on load).
import { AVE_T, ST_S, fromGrid } from '../vehicles/grid.ts';
import { charge, pay } from './econ.ts';
import { RELIC, relicCanBuy } from './relic.ts';

const AV: Record<number, number> = { 12: 0, 11: 1, 10: 2, 9: 3, 8: 4, 7: 5, 6: 6 };
const X = (st: number, ave: number) => {
  const g = fromGrid(ST_S[st - 30], AVE_T[AV[ave]]);
  return { x: Math.round(g.x * 10) / 10, z: Math.round(g.z * 10) / 10 };
};
const ord = (n: number) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');

export const STORE = {
  r: 14, // metres from the corner: the shop is on it
  ammo: 60,
  armor: 90,
  snackCool: 20, // seconds between snacks
  tixCost: 5,
  tixDay: 10, // tickets a day
  restCool: 300, // seconds between rests at home
  lowR: 120, // metres: no police unit this close, and none saw the player for lowSeen seconds, to lie low
  lowSeen: 15,
};

export type StoreKind = 'gun' | 'bodega' | 'clothes' | 'realty' | 'relic';
const S = (id: string, kind: StoreKind, name: string, st: number, ave: number) => ({
  id,
  kind,
  name,
  where: `${ave}th Ave & W ${ord(st)} St`,
  ...X(st, ave),
});
/** Fictional businesses at real intersections (street grid from src/vehicles/grid.ts). */
export const STORES = [
  S('gun9_37', 'gun', 'Hudson Sporting Arms', 37, 9),
  S('gun7_51', 'gun', 'Midtown Range & Supply', 51, 7),
  S('gun11_45', 'gun', 'Westside Outfitters', 45, 11),
  S('bod10_46', 'bodega', 'Rosa\'s Deli & Grocery', 46, 10),
  S('bod9_41', 'bodega', 'Ocho Corner Market', 41, 9),
  S('bod6_51', 'bodega', 'Sixth Avenue Bodega', 51, 6),
  S('bod9_53', 'bodega', 'Ninth & 53 Grocery', 53, 9),
  S('clo6_49', 'clothes', 'Concrete & Thread', 49, 6),
  S('clo8_46', 'clothes', 'Kitchen Supply Co. Apparel', 46, 8),
  S('rea7_45', 'realty', 'Garment Row Realty', 45, 7),
  S('rel8_40', 'relic', 'Wexley & Thorne Antiquities', 40, 8),
];

export const SNACKS = [
  { id: 'coffee', name: 'Coffee', price: 4, hp: 12 },
  { id: 'hotdog', name: 'Hot dog', price: 6, hp: 25 },
  { id: 'energy', name: 'Energy drink', price: 5, hp: 18 },
];
/** Scratch ticket prizes: [chance, dollars]. Expected return 0.2*4 + 0.06*10 + 0.02*25 + 0.002*500 = $2.90 of $5. */
export const TIX_TABLE: [number, number][] = [
  [0.002, 500],
  [0.02, 25],
  [0.06, 10],
  [0.2, 4],
];
/** Designer colourways (original palettes): suit, accent, glow. */
export const LOOKS = [
  { id: 'slate', name: 'Slate Commuter', price: 250, su: '#3d434c', ac: '#c9ced6', gl: '#7fb2ff' },
  { id: 'harbor', name: 'Harbor Night', price: 400, su: '#14233a', ac: '#d9b36a', gl: '#56d1ff' },
  { id: 'ember', name: 'Ember Block', price: 400, su: '#2a1414', ac: '#e0563a', gl: '#ff9a3d' },
  { id: 'olive', name: 'Olive Drill', price: 600, su: '#3b4128', ac: '#b9a57a', gl: '#d6ff6a' },
  { id: 'chalk', name: 'Chalk Line', price: 900, su: '#e6e2d9', ac: '#24262b', gl: '#9b7bff' },
  { id: 'violet', name: 'After Hours', price: 1500, su: '#1b1228', ac: '#8f63ff', gl: '#e2c2ff' },
  // star rewards (N16, comeback.ts): not for sale, unlocked by the stars a player earns
  { id: 'graphite', name: 'Graphite', price: 0, star: 6, su: '#2b2d31', ac: '#8a8f98', gl: '#cfd6e2' },
  { id: 'goldleaf', name: 'Gold Leaf', price: 0, star: 21, su: '#1d1a14', ac: '#c9a24a', gl: '#ffe08a' },
  { id: 'chrome', name: 'Midnight Chrome', price: 0, star: 75, su: '#0f1420', ac: '#b8c2d4', gl: '#8fd0ff' },
];
/** N16: the home discount star reward. */
export const homeDisc = (p: any) => (p?.stats?.cb && Array.isArray(p.stats.cb.u) && p.stats.cb.u.includes('home10') ? 0.9 : 1);
export const homePrice = (p: any, h: { price: number }) => Math.round(h.price * homeDisc(p));
/** Apartments: a home at a real address. One home at a time is used (the best owned). */
export const HOMES = [
  { id: 'studio', name: 'Studio, W 43rd St', price: 12000, ...X(43, 10), where: '10th Ave & W 43rd St' },
  { id: 'loft', name: 'Loft, W 35th St', price: 45000, ...X(35, 7), where: '7th Ave & W 35th St' },
  { id: 'pent', name: 'Penthouse, W 56th St', price: 150000, ...X(56, 6), where: '6th Ave & W 56th St' },
];

export type ShopRec = { guns: string[]; looks: string[]; homes: string[]; tix: { d: number; n: number }; rest: number; snack: number };
type R = { ok: boolean; why?: string; a?: any };

const d2 = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
const day = (now: number) => Math.floor(now / 86400);

export function shopOf(p: any): ShopRec {
  const st = p.stats;
  if (!st.shop || typeof st.shop !== 'object') st.shop = cleanShop(null);
  return st.shop as ShopRec;
}
/** An account's saved record: only known ids and finite numbers (timers do not survive a reload: they are clocks). */
export function cleanShop(o: any): ShopRec {
  const out: ShopRec = { guns: [], looks: [], homes: [], tix: { d: 0, n: 0 }, rest: -1e9, snack: -1e9 };
  if (!o || typeof o !== 'object') return out;
  if (Array.isArray(o.looks)) for (const id of o.looks) if (LOOKS.some((l) => l.id === id) && !out.looks.includes(id)) out.looks.push(id);
  if (Array.isArray(o.guns)) for (const id of o.guns) if (W_PRICED.includes(id) && !out.guns.includes(id)) out.guns.push(id);
  if (Array.isArray(o.homes)) for (const id of o.homes) if (HOMES.some((l) => l.id === id) && !out.homes.includes(id)) out.homes.push(id);
  if (o.tix && typeof o.tix === 'object') {
    const d = Number(o.tix.d),
      n = Number(o.tix.n);
    if (Number.isFinite(d) && Number.isFinite(n) && n >= 0) out.tix = { d: Math.floor(d), n: Math.min(STORE.tixDay, Math.floor(n)) };
  }
  return out;
}
/** The home a player uses: the most expensive one they own. */
export function homeOf(p: any) {
  const rec = p.stats && p.stats.shop;
  if (!rec || !rec.homes || !rec.homes.length) return null;
  let best: (typeof HOMES)[number] | null = null;
  for (const h of HOMES) if (rec.homes.includes(h.id) && (!best || h.price > best.price)) best = h;
  return best;
}
/** Weapons sold at gun stores (a price in arms.ts); owned once bought. */
export const W_PRICED = ['gl', 'rpg', 'lmg'];
/** W5: frag grenades, sold at gun stores; carried up to FRAG.max (kept with progress). */
export const FRAG = { price: 250, max: 4 };
export const ownsGun = (p: any, id: string) => !!(p.stats && p.stats.shop && Array.isArray(p.stats.shop.guns) && p.stats.shop.guns.includes(id));
/** Standing in a gun store or at home counts as an armory (rules.ts atArmory). */
export function atStoreArmory(p: any) {
  if (STORES.some((s) => s.kind === 'gun' && d2(p.x, p.z, s.x, s.z) <= STORE.r)) return true;
  const h = homeOf(p);
  return !!h && d2(p.x, p.z, h.x, h.z) <= STORE.r;
}

/** What stores.ts needs from the authority. */
export type StoreHost = {
  s: { now: number; units?: Record<string, { x: number; z: number; st?: string }> };
  rng: () => number;
  ev(k: string, m: string, o?: any): void;
  clearThreat(p: any): void;
  kit(p: any): any;
};

/** Refill every carried gun's reserve to a full loadout's; returns rounds added. */
function refill(A: StoreHost, p: any, W: Record<string, any>) {
  const k = A.kit(p);
  let n = 0;
  for (const id of k.w) {
    if (!id || !W[id] || !W[id].mag) continue;
    const a = (k.ammo[id] = k.ammo[id] || { m: 0, r: 0 });
    const want = W[id].mag + W[id].reserve - a.m;
    if (want > a.r) {
      n += want - a.r;
      a.r = want;
    }
  }
  return n;
}
/** Repair every worn armour piece to new; returns durability added. */
function mend(A: StoreHost, p: any, AR: Record<string, any>) {
  const k = A.kit(p);
  let n = 0;
  for (const id of k.lo.a) {
    if (!AR[id]) continue;
    const cur = k.worn[id] || 0;
    if (cur < AR[id].dur) {
      n += AR[id].dur - cur;
      k.worn[id] = AR[id].dur;
    }
  }
  return n;
}

/**
 * Commands. c.k: 'ammo' | 'armor' | 'snack' (c.item) | 'tix' | 'look' (c.item) | 'home' (c.item) | 'rest' | 'low'.
 * c.id is the store (not needed at home). W and AR are the weapon and armour tables (passed in to keep this module
 * free of arms.ts, which the client also bundles).
 */
export function shopCmd(A: StoreHost, p: any, c: { k?: string; id?: string; item?: string }, W: Record<string, any>, AR: Record<string, any>): R {
  const s = A.s;
  if (p.st !== 'ACTIVE') return { ok: false, why: 'You cannot do that now.' };
  if (p.veh) return { ok: false, why: 'Park and walk in.' };
  const rec = shopOf(p);
  const k = String(c.k || '');
  if (k === 'rest' || k === 'low') {
    const h = homeOf(p);
    if (!h) return { ok: false, why: 'You need a place of your own: apartments are sold at the realty office.' };
    if (d2(p.x, p.z, h.x, h.z) > STORE.r) return { ok: false, why: `Go home first: ${h.where}.` };
    if (k === 'rest') {
      if (s.now - p.lastHurt < 5) return { ok: false, why: 'Not while you are under fire.' };
      if (s.now - rec.rest < STORE.restCool) return { ok: false, why: `You rested a moment ago. Again in ${Math.ceil(STORE.restCool - (s.now - rec.rest))} s.` };
      rec.rest = s.now;
      const hp = Math.max(0, p.max - p.hp);
      p.hp = p.max;
      const r = refill(A, p, W),
        d = mend(A, p, AR);
      A.ev('heal', `You rest at home: full health${r ? ', ammunition topped up' : ''}${d ? ', armour mended' : ''}.`, { to: p.id });
      return { ok: true, a: { hp: Math.round(hp), rounds: r, dur: Math.round(d) } };
    }
    if (!(p.heat || 0)) return { ok: false, why: 'Nobody is looking for you.' };
    if (s.now - (p.seenAt || -1e9) < STORE.lowSeen) return { ok: false, why: 'The police saw you a moment ago: lose them first.' };
    const near = Object.values(s.units || {}).some((u) => u.st !== 'wreck' && d2(p.x, p.z, u.x, u.z) < STORE.lowR);
    if (near) return { ok: false, why: 'There is a police unit on the block. Wait for it to pass.' };
    A.clearThreat(p);
    A.ev('solo', 'You lie low at home. The police lose interest.', { to: p.id });
    return { ok: true, a: { heat: 0 } };
  }
  const st = STORES.find((q) => q.id === String(c.id || ''));
  if (!st) return { ok: false, why: 'No such store.' };
  if (d2(p.x, p.z, st.x, st.z) > STORE.r) return { ok: false, why: `Go to ${st.name} first (${st.where}).` };
  const need = (n: number) => (p.cash < n ? { ok: false, why: `That is $${n}. You have $${p.cash}.` } : null);
  if (st.kind === 'gun' && k === 'gun') {
    const id = String(c.item || '');
    const w = W[id];
    if (!w || !W_PRICED.includes(id)) return { ok: false, why: 'They do not sell that.' };
    if (!rec.guns) rec.guns = [];
    if (rec.guns.includes(id)) return { ok: false, why: 'You own one already. Put it in your loadout here.' };
    const no = need(w.price);
    if (no) return no;
    charge(A, p, w.price, 'shop', `${w.name} at ${st.name}`);
    rec.guns.push(id);
    A.ev('solo', `${w.name} bought. Choose it in your loadout (primary slot).`, { to: p.id });
    return { ok: true, a: { id } };
  }
  if (st.kind === 'relic' && k === 'relic') {
    const why = relicCanBuy(p);
    if (why) return { ok: false, why };
    const no = need(RELIC.price);
    if (no) return no;
    charge(A, p, RELIC.price, 'shop', `The Dawnstone at ${st.name}`);
    p.stats.relic = Math.max(0, Math.floor(Number(p.stats.relic) || 0)) + 1;
    A.ev('solo', 'The Dawnstone is yours. Raise it (key 5, or the stone button) where the city needs it, and hold still while it glows.', { to: p.id });
    return { ok: true, a: { relic: p.stats.relic } };
  }
  if (st.kind === 'gun' && k === 'frag') {
    const have = Math.max(0, Math.floor(Number(p.stats.frag) || 0));
    if (have >= FRAG.max) return { ok: false, why: `You carry ${FRAG.max} grenades already.` };
    const no = need(FRAG.price);
    if (no) return no;
    charge(A, p, FRAG.price, 'shop', `Frag grenade at ${st.name}`);
    p.stats.frag = have + 1;
    A.ev('solo', `Frag grenade bought (${have + 1}/${FRAG.max}). Throw it with M or the grenade button.`, { to: p.id });
    return { ok: true, a: { frag: have + 1 } };
  }
  if (st.kind === 'gun' && (k === 'ammo' || k === 'armor')) {
    if (k === 'ammo') {
      const k2 = A.kit(p);
      const short = k2.w.some((id: string) => id && W[id] && W[id].mag && (k2.ammo[id]?.r ?? 0) + (k2.ammo[id]?.m ?? 0) < W[id].mag + W[id].reserve);
      if (!short) return { ok: false, why: 'You are carrying a full load already.' };
      const no = need(STORE.ammo);
      if (no) return no;
      charge(A, p, STORE.ammo, 'shop', `Ammunition at ${st.name}`);
      const n = refill(A, p, W);
      A.ev('solo', `Ammunition topped up: +${n} rounds (-$${STORE.ammo}).`, { to: p.id });
      return { ok: true, a: { rounds: n } };
    }
    const k2 = A.kit(p);
    if (!k2.lo.a.length) return { ok: false, why: 'You are not wearing armour. Choose some in your loadout here.' };
    if (!k2.lo.a.some((id: string) => AR[id] && (k2.worn[id] || 0) < AR[id].dur)) return { ok: false, why: 'Your armour is like new.' };
    const no = need(STORE.armor);
    if (no) return no;
    charge(A, p, STORE.armor, 'shop', `Armour repair at ${st.name}`);
    const d = mend(A, p, AR);
    A.ev('solo', `Armour repaired (-$${STORE.armor}).`, { to: p.id });
    return { ok: true, a: { dur: Math.round(d) } };
  }
  if (st.kind === 'bodega' && k === 'snack') {
    const it = SNACKS.find((q) => q.id === c.item);
    if (!it) return { ok: false, why: 'They do not sell that.' };
    if (p.hp >= p.max) return { ok: false, why: 'Your health is full.' };
    if (s.now - rec.snack < STORE.snackCool) return { ok: false, why: `You just had something. Again in ${Math.ceil(STORE.snackCool - (s.now - rec.snack))} s.` };
    if (s.now - p.lastHurt < 3) return { ok: false, why: 'Not while you are under fire.' };
    const no = need(it.price);
    if (no) return no;
    charge(A, p, it.price, 'shop', `${it.name} at ${st.name}`);
    rec.snack = s.now;
    const got = Math.min(it.hp, p.max - p.hp);
    p.hp += got;
    A.ev('heal', `${it.name}: +${Math.round(got)} health.`, { to: p.id });
    return { ok: true, a: { hp: p.hp, got: Math.round(got) } };
  }
  if (st.kind === 'bodega' && k === 'tix') {
    const today = day(s.now);
    if (rec.tix.d !== today) rec.tix = { d: today, n: 0 };
    if (rec.tix.n >= STORE.tixDay) return { ok: false, why: `That is ${STORE.tixDay} tickets today. Come back tomorrow.` };
    const no = need(STORE.tixCost);
    if (no) return no;
    charge(A, p, STORE.tixCost, 'shop', `Scratch ticket at ${st.name}`);
    rec.tix.n++;
    const r = A.rng();
    let won = 0,
      acc = 0;
    for (const [ch, amt] of TIX_TABLE) {
      acc += ch;
      if (r < acc) {
        won = amt;
        break;
      }
    }
    if (won) pay(A, p, won, 'c', 'shop', 'Scratch ticket win');
    p.stats.tix = (p.stats.tix || 0) + 1;
    A.ev('solo', won ? `Scratch ticket: you win $${won}!` : 'Scratch ticket: no luck this time.', { to: p.id });
    return { ok: true, a: { won, left: STORE.tixDay - rec.tix.n } };
  }
  if (st.kind === 'clothes' && k === 'look') {
    const it = LOOKS.find((q) => q.id === c.item);
    if (!it) return { ok: false, why: 'They do not stock that.' };
    if (rec.looks.includes(it.id)) return { ok: false, why: 'You already own that look. It is in your wardrobe.' };
    if (it.star) return { ok: false, why: `That look is not for sale: it unlocks at ${it.star} stars.` };
    const no = need(it.price);
    if (no) return no;
    charge(A, p, it.price, 'shop', `${it.name} at ${st.name}`);
    rec.looks.push(it.id);
    A.ev('solo', `${it.name} is in your wardrobe now.`, { to: p.id });
    return { ok: true, a: { id: it.id } };
  }
  if (st.kind === 'realty' && k === 'home') {
    const it = HOMES.find((q) => q.id === c.item);
    if (!it) return { ok: false, why: 'That listing is gone.' };
    if (rec.homes.includes(it.id)) return { ok: false, why: 'It is already yours.' };
    const price = homePrice(p, it);
    const no = need(price);
    if (no) return no;
    charge(A, p, price, 'home', `Bought ${it.name}${price < it.price ? ' (star discount)' : ''}`);
    rec.homes.push(it.id);
    p.stats.homes = rec.homes.length;
    A.ev('solo', `${p.name} bought a ${it.name.split(',')[0].toLowerCase()} in Midtown.`, { x: it.x, z: it.z, by: p.id });
    return { ok: true, a: { id: it.id } };
  }
  return { ok: false, why: 'They do not sell that here.' };
}

/** What a client sees of its own purchases. */
export function shopView(p: any) {
  const rec = p.stats && p.stats.shop;
  const h = homeOf(p);
  return {
    looks: rec ? rec.looks.slice() : [],
    homes: rec ? rec.homes.slice() : [],
    home: h ? h.id : '',
    tix: rec && rec.tix ? rec.tix : { d: 0, n: 0 },
    rest: rec ? rec.rest : -1e9,
  };
}
