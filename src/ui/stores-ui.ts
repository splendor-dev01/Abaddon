// The stores in the game (rules and prices in src/conflict/stores.ts; the authority decides every sale, this only
// shows): a store sign on the sidewalk corner of each store and each apartment, pins on the map, the card that opens
// when the player walks up, the Activities rows, and the bought colourways in the wardrobe (menu.ts reads OWN_LOOKS).
import * as T from 'three';
import { scene } from '../core/renderer';
import { S, player } from '../core/state';
import { DIST, groundAt } from '../world/district';
import { RELIC } from '../conflict/relic';
import { FRAG, HOMES, LOOKS, SNACKS, STORE, STORES, TIX_TABLE, W_PRICED, homePrice, type StoreKind } from '../conflict/stores';
import { WEAPONS, ARMORS } from '../conflict/arms';
import { DRIVE } from '../vehicles/drive';
import { MINI_EXTRA } from './minimap';
import { addPosts, type Post } from '../world/posts';
import { SOLOV, sidewalkCorner } from './solo-ui';
import { openLoadout } from '../conflict/gunplay';

const send = (c: any) => DRIVE.send && DRIVE.send(c);
const now = () => SOLOV.now + (performance.now() / 1000 - SOLOV.at);
const fmt = (n: number) => n.toLocaleString('en-US');
const esc = (s: string) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
type Rec = { guns?: string[]; looks: string[]; homes: string[]; tix: { d: number; n: number }; rest: number; snack: number };
export const shopRec = (): Rec =>
  (SOLOV.me && SOLOV.me.stats && SOLOV.me.stats.shop) || { looks: [], homes: [], tix: { d: 0, n: 0 }, rest: -1e9, snack: -1e9 };
/** Colourways this player bought (the wardrobe lists them with the faction presets). */
export const OWN_LOOKS = () => LOOKS.filter((l) => shopRec().looks.includes(l.id));
const myHome = () => {
  const r = shopRec();
  let best: (typeof HOMES)[number] | null = null;
  for (const h of HOMES) if (r.homes.includes(h.id) && (!best || h.price > best.price)) best = h;
  return best;
};

/* ---------------------------------------------------------------- signs on the street */
const KIND: Record<StoreKind | 'home', { word: string; bg: string; fg: string; edge: string }> = {
  gun: { word: 'ARMS & AMMO', bg: '#1b1f1a', fg: '#f1efe6', edge: '#c8a24a' },
  bodega: { word: 'DELI · GROCERY', bg: '#7a1d1d', fg: '#fff5dc', edge: '#ffd34d' },
  clothes: { word: 'APPAREL', bg: '#f0ede6', fg: '#1d1d22', edge: '#1d1d22' },
  realty: { word: 'REALTY', bg: '#13284a', fg: '#ffffff', edge: '#d9b36a' },
  relic: { word: 'ANTIQUITIES', bg: '#241a10', fg: '#f6e7c4', edge: '#e8c46a' },
  home: { word: 'APARTMENT', bg: '#1d1a14', fg: '#ffe7a8', edge: '#d9b36a' },
};
function signTex(kind: StoreKind | 'home', title: string, line: string) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const g = c.getContext('2d')!;
  const k = KIND[kind];
  g.fillStyle = k.bg;
  g.fillRect(0, 0, 256, 320);
  g.strokeStyle = k.edge;
  g.lineWidth = 8;
  g.strokeRect(8, 8, 240, 304);
  g.textAlign = 'center';
  g.fillStyle = k.edge;
  g.font = '900 26px Impact, "Arial Black", sans-serif';
  g.fillText(k.word, 128, 56);
  g.fillStyle = k.fg;
  g.font = '800 22px system-ui, sans-serif';
  let ln = '',
    y = 118;
  for (const w of title.split(' ')) {
    if (g.measureText(ln + ' ' + w).width > 210 && ln) {
      g.fillText(ln, 128, y);
      y += 28;
      ln = w;
    } else ln = ln ? ln + ' ' + w : w;
  }
  g.fillText(ln, 128, y);
  g.font = '700 19px system-ui, sans-serif';
  g.fillText(line, 128, 272);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
type Sign = { id: string; kind: StoreKind | 'home'; x: number; z: number; mesh: T.Mesh; key: string };
const SIGNS: Sign[] = [];
/** Places with no sidewalk corner found: left off the map, the card and the Activities sheet. */
const OFF = new Set<string>();
const on = (q: { id: string }) => !OFF.has(q.id);
let built = false;
const frame = new T.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.5, metalness: 0.6 });
function buildSigns() {
  if (built || !DIST.gi) return;
  built = true;
  const solid: Post[] = [];
  const geo = new T.BoxGeometry(0.7, 0.96, 0.06);
  const place = (id: string, kind: StoreKind | 'home', x: number, z: number) => {
    const c = sidewalkCorner(x, z, STORE.r - 2);
    if (!c) return void OFF.add(id);
    // nudge clear of a solo board or box on the same corner
    const m = new T.Mesh(geo, frame);
    m.position.set(c.x, groundAt(c.x, c.z) + 0.52, c.z);
    m.rotation.set(-0.12, Math.atan2(x - c.x, z - c.z), 0, 'YXZ');
    m.castShadow = true;
    scene.add(m);
    SIGNS.push({ id, kind, x: c.x, z: c.z, mesh: m, key: '' });
    solid.push({ x: c.x, z: c.z, r: 0.36 });
  };
  for (const s of STORES) place(s.id, s.kind, s.x, s.z);
  for (const h of HOMES) place(h.id, 'home', h.x, h.z);
  addPosts('stores', solid);
}
function updSigns() {
  const rec = shopRec();
  for (const sg of SIGNS) {
    let title = '',
      line = '';
    if (sg.kind === 'home') {
      const h = HOMES.find((q) => q.id === sg.id)!;
      const own = rec.homes.includes(h.id);
      title = h.name.split(',')[0] + (own ? ' · YOURS' : '');
      line = own ? 'Walk in to rest' : `For sale · $${fmt(h.price)}`;
    } else {
      const st = STORES.find((q) => q.id === sg.id)!;
      title = st.name;
      line = st.kind === 'gun' ? 'Ammo · Repairs · Loadouts' : st.kind === 'bodega' ? 'Coffee · Hot dogs · Tickets' : st.kind === 'clothes' ? 'New colourways' : st.kind === 'relic' ? 'Rare & ancient objects' : 'Apartments for sale';
    }
    const key = title + line;
    if (key === sg.key) continue;
    sg.key = key;
    const face = new T.MeshStandardMaterial({ map: signTex(sg.kind, title, line), roughness: 0.65 });
    const old = sg.mesh.material as any;
    sg.mesh.material = [frame, frame, frame, frame, face, face];
    if (Array.isArray(old)) for (const m of old) if (m !== frame) (m.map?.dispose(), m.dispose());
  }
}

/* ---------------------------------------------------------------- the map */
const PIN: Record<StoreKind | 'home', string> = { gun: '#e0b44a', bodega: '#ff6a5a', clothes: '#f2f2f2', realty: '#6aa8ff', relic: '#ffe39a', home: '#ffd36a' };
function drawMap(ctx: CanvasRenderingContext2D, sc: number, big: boolean) {
  const r0 = (big ? 4.2 : 4.6) / sc;
  const rec = shopRec();
  ctx.lineWidth = 1.6 / sc;
  for (const s of STORES.filter(on)) {
    // a small square in the store's colour
    ctx.fillStyle = PIN[s.kind];
    ctx.fillRect(s.x - r0 * 0.75, s.z - r0 * 0.75, r0 * 1.5, r0 * 1.5);
  }
  for (const h of HOMES.filter(on)) {
    const own = rec.homes.includes(h.id);
    if (!own && !big) continue; // listings only on the big map; a home always
    ctx.beginPath();
    ctx.moveTo(h.x, h.z - r0 * 1.2);
    ctx.lineTo(h.x + r0, h.z);
    ctx.lineTo(h.x - r0, h.z);
    ctx.closePath();
    ctx.fillStyle = own ? PIN.home : 'rgba(255,211,106,.45)';
    ctx.fill();
    ctx.fillRect(h.x - r0 * 0.7, h.z, r0 * 1.4, r0 * 0.9);
  }
}

/* ---------------------------------------------------------------- the card */
let card: HTMLElement | null = null;
let shown = '';
let dismissed = '';
let lastHtml = '';
let lastTix: { won: number; t: number } | null = null;
function ui() {
  if (card) return;
  card = document.createElement('div');
  card.id = 'shopCard';
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Store');
  document.body.append(card);
  card.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
    if (!b || b.disabled) return;
    const a = b.dataset.a || '',
      id = b.dataset.id || '',
      item = b.dataset.item || '';
    if (a === 'x') {
      dismissed = shown;
      card!.hidden = true;
    } else if (a === 'loadout') openLoadout();
    else send({ t: 'shop', k: a, id, item });
  });
  MINI_EXTRA.push(drawMap);
}
const near = (x: number, z: number, r: number) => player && Math.hypot(player.x - x, player.z - z) < r;
function which(): string {
  if (!player || !SOLOV.me || DRIVE.phase !== 'foot' || SOLOV.me.st !== 'ACTIVE') return '';
  for (const s of STORES) if (on(s) && near(s.x, s.z, STORE.r - 1.5)) return 's:' + s.id;
  for (const h of HOMES) if (on(h) && near(h.x, h.z, STORE.r - 1.5)) return 'h:' + h.id;
  return '';
}
const btn = (a: string, label: string, dis: boolean, id = '', item = '', cls = 'go') =>
  `<button class="${cls}" data-a="${a}" data-id="${id}" data-item="${item}"${dis ? ' disabled' : ''}>${label}</button>`;
function short(me: any) {
  const k = me.kit;
  if (!k) return false;
  return k.w.some((id: string) => id && WEAPONS[id] && WEAPONS[id].mag && (k.ammo[id]?.r ?? 0) + (k.ammo[id]?.m ?? 0) < WEAPONS[id].mag + WEAPONS[id].reserve);
}
function worn(me: any) {
  const k = me.kit;
  if (!k) return false;
  return k.lo.a.some((id: string) => ARMORS[id] && (k.worn[id] || 0) < ARMORS[id].dur);
}
function render() {
  const w = which();
  if (w !== shown) shown = w;
  if (!w || w === dismissed) {
    card!.hidden = true;
    if (!w) dismissed = '';
    return;
  }
  card!.hidden = false;
  const me = SOLOV.me;
  const cash = me.cash || 0;
  const rec = shopRec();
  const [k, id] = w.split(':');
  const t = now();
  let html = '';
  if (k === 'h') {
    const h = HOMES.find((q) => q.id === id)!;
    const own = rec.homes.includes(id);
    const home = myHome();
    if (own && home && home.id === id) {
      const wait = Math.max(0, Math.ceil(STORE.restCool - (t - rec.rest)));
      const heat = me.heat || 0;
      html =
        `<div class="sh"><b>HOME</b><small>${esc(h.name)}</small><button data-a="x" aria-label="Close">×</button></div>` +
        `<p class="sl">Your place. Rest to get back to full health with your ammunition and armour restored.</p>` +
        btn('rest', wait ? `Rest · in ${wait} s` : 'Rest', !!wait) +
        btn('loadout', 'Change loadout', false, '', '', 'go alt') +
        (heat ? btn('low', `Lie low · wanted level ${heat}`, false, '', '', 'go alt') + `<p class="fine">Works once no police unit is on the block and nobody has seen you for ${STORE.lowSeen} s.</p>` : '');
    } else if (own) {
      html =
        `<div class="sh"><b>YOURS</b><small>${esc(h.name)}</small><button data-a="x" aria-label="Close">×</button></div>` +
        `<p class="sl">You own this one, but you live at ${esc(home ? home.name : '')} (your best place). Rest there.</p>`;
    } else {
      html =
        `<div class="sh"><b>FOR SALE</b><small>${esc(h.name)}</small><button data-a="x" aria-label="Close">×</button></div>` +
        `<p class="sl">Listed at <b>$${fmt(h.price)}</b>. Buy it at the realty office (${esc(STORES.find((s) => s.kind === 'realty')!.where)}).</p>`;
    }
  } else {
    const st = STORES.find((q) => q.id === id)!;
    const head = `<div class="sh"><b>${st.kind === 'gun' ? 'ARMS' : st.kind === 'bodega' ? 'BODEGA' : st.kind === 'clothes' ? 'APPAREL' : st.kind === 'relic' ? 'ANTIQUITIES' : 'REALTY'}</b><small>${esc(st.name)}</small><button data-a="x" aria-label="Close">×</button></div>`;
    let body = '';
    if (st.kind === 'gun') {
      const sh = short(me),
        wo = worn(me);
      body =
        `<div class="rows">` +
        `<div class="it"><span>Ammunition<small>${sh ? 'Every gun you carry back to a full load' : 'You carry a full load'}</small></span>${btn('ammo', `$${STORE.ammo}`, !sh || cash < STORE.ammo, id)}</div>` +
        `<div class="it"><span>Armour repair<small>${!me.kit || !me.kit.lo.a.length ? 'You are not wearing armour' : wo ? 'Every piece you wear back to new' : 'Your armour is like new'}</small></span>${btn('armor', `$${STORE.armor}`, !wo || cash < STORE.armor, id)}</div>` +
        W_PRICED.map((g) => {
          const w = WEAPONS[g],
            own = (rec.guns || []).includes(g);
          return `<div class="it"><span>${esc(w.name)}<small>${own ? 'Yours: choose it in your loadout' : esc(w.blurb)}</small></span>${own ? btn('loadout', 'Owned', false, '', '', 'go alt') : btn('gun', `$${fmt(w.price)}`, cash < w.price, id, g)}</div>`;
        }).join('') +
        (() => {
          const n = Math.max(0, Math.floor(Number(me.frag) || 0));
          return `<div class="it"><span>Frag grenade<small>${n}/${FRAG.max} carried · throw with M (or the grenade button) · bursts 2.4 s after it leaves your hand</small></span>${btn('frag', `$${fmt(FRAG.price)}`, n >= FRAG.max || cash < FRAG.price, id)}</div>`;
        })() +
        `</div>` +
        btn('loadout', 'Change loadout', false, '', '', 'go alt');
    } else if (st.kind === 'bodega') {
      const full = me.hp >= me.max;
      const cool = Math.max(0, Math.ceil(STORE.snackCool - (t - rec.snack)));
      const today = Math.floor(t / 86400);
      const left = STORE.tixDay - (rec.tix.d === today ? rec.tix.n : 0);
      body =
        `<div class="rows">` +
        SNACKS.map((q) => `<div class="it"><span>${q.name}<small>+${q.hp} health</small></span>${btn('snack', `$${q.price}`, full || !!cool || cash < q.price, id, q.id)}</div>`).join('') +
        `<div class="it"><span>Scratch ticket<small>Top prize $${fmt(TIX_TABLE[0][1])} · ${left} left today</small></span>${btn('tix', `$${STORE.tixCost}`, left <= 0 || cash < STORE.tixCost, id)}</div>` +
        `</div>` +
        (lastTix && performance.now() / 1000 - lastTix.t < 6 ? `<div class="pot">${lastTix.won ? `You win <b>$${fmt(lastTix.won)}</b>` : 'No luck this time'}</div>` : '') +
        `<p class="fine">${full ? 'Your health is full. ' : cool ? `Next snack in ${cool} s. ` : ''}Tickets pay back less than they cost on average. In-game money only.</p>`;
    } else if (st.kind === 'relic') {
      const n = Math.max(0, Math.floor(Number(me.relic) || 0));
      const hero = me.side === 'h';
      body =
        `<div class="rows"><div class="it"><span>The Dawnstone<small>An ancient carved stone that glows when it is raised. Hold it up for ${RELIC.chant} s without moving or being knocked down and everything within ${RELIC.r} m is restored: storefronts and high-rises mended, fires out, the scars of the fighting gone, and the Heroes gain ground. Used up when raised.</small></span>` +
        (n >= RELIC.max ? '<em>Carried</em>' : btn('relic', `$${fmt(RELIC.price)}`, !hero || cash < RELIC.price, id)) +
        `</div></div>` +
        `<p class="fine">${hero ? (n ? 'Raise it with U or the stone button by the weapon slots.' : `You carry up to ${RELIC.max}.`) : 'The dealer only sells it to Heroes.'}</p>`;
    } else if (st.kind === 'clothes') {
      body =
        `<div class="rows">` +
        LOOKS.map((l) => {
          const own = rec.looks.includes(l.id);
          // N16: star rewards are shown, never sold
          if (l.star) return `<div class="it"><span><i class="sw" style="background:${l.su}"></i><i class="sw" style="background:${l.ac}"></i><i class="sw" style="background:${l.gl}"></i>${esc(l.name)}<small>${own ? 'In your wardrobe' : `Star reward: unlocks at ${l.star} \u2605`}</small></span><em>${own ? 'Owned' : 'Not for sale'}</em></div>`;
          return `<div class="it"><span><i class="sw" style="background:${l.su}"></i><i class="sw" style="background:${l.ac}"></i><i class="sw" style="background:${l.gl}"></i>${esc(l.name)}<small>${own ? 'In your wardrobe' : 'Suit, accent and glow'}</small></span>${own ? '<em>Owned</em>' : btn('look', `$${fmt(l.price)}`, cash < l.price, id, l.id)}</div>`;
        }).join('') +
        `</div><p class="fine">Bought looks are one tap in the Wardrobe (Esc menu) for the armour sets. The colour pickers there stay free.</p>`;
    } else {
      body =
        `<div class="rows">` +
        HOMES.map((h) => {
          const own = rec.homes.includes(h.id);
          const pr = homePrice(SOLOV.me, h);
          return `<div class="it"><span>${esc(h.name)}<small>${esc(h.where)}${pr < h.price ? ` · star discount, was $${fmt(h.price)}` : ''}</small></span>${own ? '<em>Yours</em>' : btn('home', `$${fmt(pr)}`, cash < pr, id, h.id)}</div>`;
        }).join('') +
        `</div><p class="fine">A home: rest there (full health, ammunition and armour), change your loadout and lie low when the police are after you. You live in the best place you own.</p>`;
    }
    html = head + body + `<p class="fine">A made-up business. You have $${fmt(cash)}.</p>`;
  }
  if (html !== lastHtml) {
    card!.innerHTML = html;
    lastHtml = html;
  }
}
/** citywar.ts: the authority's answer to a shop command (the money and the item come with the next view). */
export function shopResult(c: any, r: any) {
  if (!r.ok) return r.why || '';
  if (c.k === 'tix') lastTix = { won: r.a.won, t: performance.now() / 1000 };
  return '';
}

/* ---------------------------------------------------------------- per frame */
let tm = 0;
export function updStores(_dt: number) {
  if (S.mode !== 'play' || !player) {
    if (card) card.hidden = true;
    return;
  }
  ui();
  buildSigns();
  (S as any).ownLooks = OWN_LOOKS();
  if ((tm -= _dt) > 0) return;
  tm = 0.25;
  updSigns();
  render();
}

/* ---------------------------------------------------------------- the Activities sheet */
export function storeRows(
  row: (label: string, sub: string, on: (() => void) | null, cls?: string) => void,
  pin: (x: number, z: number, label: string, k: string) => void,
  dist: (x: number, z: number) => number,
  fmtD: (m: number) => string,
) {
  if (!SOLOV.me) return;
  const nearest = (kind: StoreKind) =>
    STORES.filter((s) => s.kind === kind && on(s)).reduce<(typeof STORES)[number] | null>((a, q) => (!a || dist(q.x, q.z) < dist(a.x, a.z) ? q : a), null);
  const rec = shopRec();
  const home = myHome();
  if (home && on(home)) row(`Home: ${home.name}`, `${fmtD(dist(home.x, home.z))} · rest, change loadout, lie low`, () => pin(home.x, home.z, 'Home', 'home'), 'act-go');
  const lines: [StoreKind, string, string][] = [
    ['gun', 'Gun store', `ammunition $${STORE.ammo} · armour repair $${STORE.armor} · GL-40 $${fmt(WEAPONS.gl.price)} · RK-9 rocket $${fmt(WEAPONS.rpg.price)} · HX-60 machine gun $${fmt(WEAPONS.lmg.price)} · grenades $${FRAG.price} · loadouts`],
    ['bodega', 'Bodega', `snacks from $${Math.min(...SNACKS.map((q) => q.price))} · scratch tickets $${STORE.tixCost}`],
    ['clothes', 'Clothing store', `${LOOKS.filter((l) => !l.star && !rec.looks.includes(l.id)).length} new looks from $${fmt(Math.min(...LOOKS.filter((l) => !l.star).map((l) => l.price)))}`],
    ['relic', 'Antiquities dealer', `the Dawnstone $${fmt(RELIC.price)}: restores the city round you${SOLOV.me.relic ? ' · you carry one' : ''}`],
    ['realty', 'Realty office', `apartments from $${fmt(HOMES[0].price)}${rec.homes.length ? ` · you own ${rec.homes.length}` : ''}`],
  ];
  for (const [kind, label, sub] of lines) {
    const s = nearest(kind);
    if (s) row(label, `${s.name} · ${fmtD(dist(s.x, s.z))} · ${sub}`, () => pin(s.x, s.z, s.name, 'shop'), 'act-go');
  }
}
/** For checks in the browser (window.__fl.STORES). */
export const STORES_DEBUG = { SIGNS, OFF, shopRec };
