import { gameAudioOutput } from '../share/audio-bus';
// ABADDON's vehicle showroom: one screen for every place a player looks at, picks, buys or changes cars (the dealer,
// their garage, the impound lot, a garage's paint shop, choosing a car before an event). The car is a real 3D model
// on a gold turntable (stage.ts); the figures are measured from the driving physics (catalog.ts); every action is a
// command to the authority (src/conflict/rules.ts buy, use, paint, release, mod, insure, sell), which checks the
// place, the money and the ownership and answers. The client never decides what anyone owns or pays.
import { S, player } from '../core/state';
import { isTouch } from '../core/util';
import { keys } from '../combat/player';
import { sfxCtx } from '../combat/guns';
import { DRIVE } from '../vehicles/drive';
import { TRADE } from '../vehicles/trade';
import { CFG, DEALER, IMPOUND, MODS, RIMS, CALIPERS, TINTS, FINISHES, cleanLook, type Look } from '../conflict/rules';
import { RIM_SWATCH, CAL_SWATCH, TINT_SWATCH, applyLook } from '../vehicles/look';
import { BY_ID, CATEGORIES, MODELS, PAINT, STATS, bar, paintName, type Category, type Model } from './catalog';
import { STAGE, buildStage, disposeStage, dropShowCar, loadShowModel, modelReady, renderStage, showCar, tickStage, type ShowCar } from './stage';

type Tab = 'dealer' | 'garage';
type Item = { key: string; m: Model; own?: any; color: number; look: Look };
const DEFAULT_PAINT: Record<string, number> = { compact: 0xe8b623, sedan: 0x1d2a4a, suv: 0x4b5058, van: 0xe9eaec, sports: 0x9a1218, muscle: 0x1d4d2b, taxi: 0xe8b623, police: 0xe9ecef };

export const SR = {
  open: false,
  tab: 'dealer' as Tab,
  cat: 'All' as 'All' | Category,
  sort: 'price' as 'price' | 'topKmh' | 't100',
  items: [] as Item[],
  idx: 0,
  /** the car on the turntable, and the one leaving it */
  car: null as ShowCar | null,
  carKey: '',
  out: null as null | { c: ShowCar; dir: number; t: number },
  inT: 1,
  inDir: 0,
  /** turntable angle, auto-rotation and manual turning */
  spin: 0.15,
  spinV: 0,
  idleT: 0,
  hold: 0, // a camera view holds the angle for a while
  tSpin: null as number | null,
  /** paint and wheels being previewed, per item */
  preview: {} as Record<string, { color: number; look: Look }>,
  sheet: '' as '' | 'paint' | 'more',
  cmp: null as null | { name: string; r: any },
  pending: null as null | { t: string; key: string; at: number },
  confirmKey: '',
  confirmUntil: 0,
  reveal: 0, // seconds left of the new-car reveal
  hp: 0,
  drag: null as null | { id: number; x0: number; y0: number; x: number; t0: number; mode: 'spin' | 'swipe' | '?'; moved: number },
  pinch: null as null | { d0: number; dist0: number },
  slideX: 0, // the car following a finger while swiping (m)
  lastTap: 0,
  msg: '',
  msgT: 0,
  view: 'auto' as 'auto' | 'front' | 'side' | 'rear' | 'wheel',
};
(window as any).__SR = SR;

/* ---------------------------------------------------------------- the list being browsed */
const me = () => TRADE.me;
const atDealer = () => TRADE.at === 'dealer';
function build(keepKey = '') {
  const p = me();
  let items: Item[] = [];
  if (SR.tab === 'garage') {
    for (const o of (p && p.garage) || []) {
      const m = BY_ID[o.cls];
      if (m) items.push({ key: o.id, m, own: o, color: o.color, look: cleanLook(o.look) });
    }
    // the car in use first, then the newest
    const ac = p && p.activeCar;
    items.sort((a, b) => (b.key === ac ? 1 : 0) - (a.key === ac ? 1 : 0) || (b.own.got || 0) - (a.own.got || 0));
  } else {
    let ms = MODELS.filter((m) => SR.cat === 'All' || m.cat === SR.cat);
    const v = (m: Model) => (SR.sort === 'price' ? (m.price ?? 1e9) : SR.sort === 'topKmh' ? -m.rating.topKmh : m.rating.t100);
    ms = ms.slice().sort((a, b) => v(a) - v(b));
    items = ms.map((m) => ({ key: 'm:' + m.id, m, color: DEFAULT_PAINT[m.id] ?? 0x1d2a4a, look: {} }));
  }
  SR.items = items;
  const k = keepKey || SR.carKey;
  const i = items.findIndex((q) => q.key === k);
  SR.idx = i >= 0 ? i : Math.min(SR.idx, Math.max(0, items.length - 1));
}
const cur = () => SR.items[SR.idx] || null;
const look = (it: Item) => SR.preview[it.key] || { color: it.color, look: it.look };

/* ---------------------------------------------------------------- the car on the stage */
let wantKey = '';
async function stageCar(dir = 0) {
  const it = cur();
  if (!it || !STAGE.table) return;
  const key = it.key + '|' + look(it).color + '|' + JSON.stringify(look(it).look);
  if (SR.carKey === it.key && SR.car && !dir) return;
  wantKey = it.key;
  if (!modelReady(it.m.spec)) {
    note('Loading the ' + it.m.spec.name + '…', 30);
    await loadShowModel(it.m.spec).catch(() => null);
    note('', 0);
    if (!SR.open || wantKey !== it.key || !STAGE.table) return;
  }
  if (SR.car) {
    if (dir) SR.out = { c: SR.car, dir, t: 0 };
    else dropShowCar(SR.car);
  }
  const pv = look(it);
  const c = showCar(it.m.spec, pv.color, pv.look);
  STAGE.table.add(c.root);
  SR.car = c;
  SR.carKey = it.key;
  SR.inT = dir ? 0 : 1;
  SR.inDir = dir;
  SR.slideX = 0;
  // the camera stands back far enough for the whole car
  STAGE.tDist = Math.max(8.2, c.len * 1.75 + 0.5);
  STAGE.focusY = Math.min(1.05, 0.2 + c.h * 0.42);
  void key;
  // the neighbours' models next (only those)
  for (const d of [-1, 1]) {
    const n = SR.items[(SR.idx + d + SR.items.length) % SR.items.length];
    if (n && !modelReady(n.m.spec)) loadShowModel(n.m.spec).catch(() => null);
  }
}
function go(d: number) {
  if (SR.items.length < 2 || SR.out) return;
  SR.idx = (SR.idx + d + SR.items.length) % SR.items.length;
  SR.sheet = SR.sheet === 'more' ? '' : SR.sheet;
  SR.confirmKey = '';
  click(0.6);
  stageCar(d);
  render();
}

/* ---------------------------------------------------------------- open / close */
let ui: HTMLElement | null = null;
const $ = (s: string) => ui!.querySelector(s) as HTMLElement;
export function openShowroom(tab?: Tab) {
  if (SR.open) return;
  if (S.mode !== 'play' || !player || player.inPrison) return;
  SR.open = true;
  S.showroom = true;
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock();
  SR.tab = tab || (atDealer() || !((me() && me().garage) || []).length ? 'dealer' : 'garage');
  SR.sheet = '';
  SR.cmp = null;
  SR.preview = {};
  SR.hp = player.hp;
  buildStage();
  STAGE.camYaw = STAGE.tYaw = 0.78;
  STAGE.camPitch = 0.05;
  STAGE.tPitch = 0.2;
  STAGE.camDist = 14;
  SR.spin = 0.15;
  SR.spinV = 0;
  mount();
  build();
  stageCar();
  render();
  ui!.hidden = false;
  document.body.classList.add('sr-open');
  requestAnimationFrame(() => ui && ui.classList.add('on'));
}
export function closeShowroom() {
  if (!SR.open) return;
  SR.open = false;
  S.showroom = false;
  for (const k in keys) keys[k] = false;
  if (SR.car) dropShowCar(SR.car);
  if (SR.out) dropShowCar(SR.out.c);
  SR.car = SR.out = null;
  SR.carKey = '';
  disposeStage();
  document.body.classList.remove('sr-open');
  if (ui) {
    ui.classList.remove('on');
    ui.hidden = true;
  }
}
export function toggleShowroom(tab?: Tab) {
  if (SR.open) closeShowroom();
  else openShowroom(tab);
}

/* ---------------------------------------------------------------- what the main button does */
type Act = { label: string; sub?: string; on?: () => void; kind?: 'buy' | 'use' | 'ghost' };
function action(it: Item): Act {
  const p = me();
  if (!p) return { label: 'Not connected', sub: 'The City War link is not ready' };
  const cash = p.cash || 0,
    rep = (p.stats && p.stats.rep) || 0;
  if (SR.pending) return { label: 'One moment…' };
  if (SR.tab === 'dealer') {
    const m = it.m;
    if (m.price === null) return { label: 'Not for sale', sub: m.note };
    if (!atDealer()) return { label: `${m.price.toLocaleString()} cr`, sub: `Buy it at ${DEALER.name}, ${DEALER.where}` };
    if (rep < m.rep) return { label: 'Locked', sub: `The dealer wants a driving reputation of ${m.rep}. Yours is ${rep}.` };
    if ((p.garage || []).length >= CFG.ownedMax) return { label: 'Garage full', sub: `You own ${CFG.ownedMax} cars. Sell one first.` };
    if (p.car) return { label: 'Get out first', sub: 'Step out of the car to buy one' };
    if (cash < m.price) return { label: `${m.price.toLocaleString()} cr`, sub: `You have ${cash.toLocaleString()} cr: ${(m.price - cash).toLocaleString()} short` };
    // what the button says is what it does: the confirm state ends only when the frame clears it (and redraws)
    if (SR.confirmKey === it.key)
      return { label: `Confirm · ${m.price.toLocaleString()} cr`, sub: `${paintName(look(it).color)}, ${FINISHES[look(it).look.fin || 0].toLowerCase()}`, kind: 'buy', on: () => buy(it) };
    return { label: `Buy · ${m.price.toLocaleString()} cr`, sub: `You have ${cash.toLocaleString()} cr`, kind: 'buy', on: () => ((SR.confirmKey = it.key), (SR.confirmUntil = performance.now() + 5000), click(1), render()) };
  }
  const o = it.own;
  if (!o) return { label: '' };
  if (o.impound) {
    if (TRADE.at === 'impound') return { label: o.ins ? 'Release · free' : `Release · ${CFG.impoundFee} cr`, sub: o.ins ? 'Insured' : `You have ${cash} cr`, kind: 'use', on: () => cmd({ t: 'release', id: o.id }, it.key) };
    return { label: 'Impounded', sub: `Collect it at ${IMPOUND.name}, ${IMPOUND.where}` };
  }
  if (p.car && p.car.id === o.id) return { label: 'Driving it', sub: 'This is the car you are in' };
  const d = o.here ? Math.hypot(o.x - player.x, o.z - player.z) : Infinity;
  if (o.driven) return { label: 'In use', sub: 'Someone is in it' };
  if (d < CFG.useR) return { label: 'Drive', sub: `Parked ${Math.round(d)} m from you`, kind: 'use', on: () => (setActiveLocal(o.id), closeShowroom()) };
  if ((p.heat || 0) > 0) return { label: 'Not while wanted', sub: 'Lose the police first' };
  if (p.car) return { label: 'Get out first', sub: 'Step out of this car to change cars' };
  return { label: 'Use vehicle', sub: `Brought to the street beside you · ${CFG.fetchFee} cr`, kind: 'use', on: () => cmd({ t: 'use', id: o.id }, it.key) };
}
function setActiveLocal(id: string) {
  if (me()) me().activeCar = id;
}
function buy(it: Item) {
  const pv = look(it);
  cmd({ t: 'buy', cls: it.m.id, color: pv.color, look: pv.look }, it.key);
}
function cmd(c: any, key: string) {
  if (SR.pending || !DRIVE.send) return;
  SR.pending = { t: c.t, key, at: performance.now() };
  SR.confirmKey = '';
  DRIVE.send(c);
  render();
}
/** The authority's answer (trade.ts tradeResult hands it over before placing cars in the street). */
export function showroomResult(c: any, r: any) {
  if (!SR.open || !SR.pending || SR.pending.t !== c.t) return;
  SR.pending = null;
  if (!r || !r.ok) {
    note((r && r.why) || 'That did not go through.', 5);
    click(0.2);
    render();
    return;
  }
  const a = r.a || {};
  if (c.t === 'buy') {
    // it is theirs now: over to the garage, the new car on the turntable, a short reveal
    SR.tab = 'garage';
    if (me()) {
      me().garage = [...(me().garage || []), { id: a.vid, cls: c.cls, color: a.color, plate: a.plate, ins: false, mods: {}, look: a.look, km: 0, got: Date.now(), here: true, x: a.x, z: a.z }];
      me().cash = a.cash;
      me().activeCar = a.vid;
    }
    build(a.vid);
    SR.preview = {};
    stageCar(1);
    SR.reveal = 2.6;
    chime();
  } else if (c.t === 'use' || c.t === 'release') {
    setActiveLocal(a.vid);
    STAGE.glow = 1;
    chime(0.5);
    setTimeout(() => {
      closeShowroom();
    }, 650);
  } else if (c.t === 'paint') {
    const it = cur();
    if (it && it.own) {
      it.own.color = a.color;
      it.own.look = a.look;
      it.color = a.color;
      it.look = a.look;
      delete SR.preview[it.key];
    }
    SR.sheet = '';
    STAGE.glow = 0.8;
    chime(0.4);
    note(`Painted ${paintName(a.color).toLowerCase()} for ${a.price} cr.`, 4);
  } else if (c.t === 'mod' || c.t === 'insure' || c.t === 'sell') {
    note(c.t === 'sell' ? `Sold for ${a.got} cr.` : `Done · ${a.price} cr.`, 4);
    if (c.t === 'sell') {
      build();
      stageCar(1);
    }
  }
  render();
}

/* ---------------------------------------------------------------- the interface (built once, filled on change) */
const ICON = {
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  paint: '<svg viewBox="0 0 24 24"><path d="M4 15c0-5 4-11 8-11s8 6 8 11a8 8 0 01-16 0z"/><circle cx="9" cy="14" r="1.4"/><circle cx="14" cy="10" r="1.4"/><circle cx="15" cy="15.5" r="1.4"/></svg>',
  cmp: '<svg viewBox="0 0 24 24"><path d="M5 19V9M10 19V5M15 19v-7M20 19v-11"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1018 0 9 9 0 10-18 0M12 3v4M12 17v4M3 12h4M17 12h4"/></svg>',
};
function mount() {
  if (ui) return;
  ui = document.createElement('div');
  ui.id = 'showroom';
  ui.hidden = true;
  ui.innerHTML = `
  <div class="srTouch"></div>
  <header class="srTop">
    <div class="srWhere"><b></b><span></span></div>
    <nav class="srTabs" role="tablist"><button data-tab="dealer">Dealership</button><button data-tab="garage">My garage</button></nav>
    <div class="srCash"></div>
    <button class="srX" aria-label="Close">${ICON.close}</button>
  </header>
  <div class="srCats"></div>
  <div class="srName"><small class="srBrand"></small><h2></h2><div class="srMeta"></div><div class="srBadges"></div></div>
  <aside class="srSpecs"></aside>
  <button class="srNav srPrev" aria-label="Previous car"><i>${ICON.prev}</i><span></span></button>
  <button class="srNav srNext" aria-label="Next car"><span></span><i>${ICON.next}</i></button>
  <div class="srNote" aria-live="polite"></div>
  <div class="srViews"></div>
  <footer class="srBottom">
    <div class="srDots"></div>
    <div class="srBar">
      <button class="srTool" data-sheet="paint">${ICON.paint}<span>Paint &amp; wheels</span></button>
      <button class="srTool" data-cmp>${ICON.cmp}<span>Compare</span></button>
      <button class="srMain"><b></b><small></small></button>
      <button class="srTool srMoreB" data-sheet="more">${ICON.more}<span>More</span></button>
    </div>
    <div class="srHint"></div>
  </footer>
  <section class="srSheet" hidden></section>
  <div class="srReveal" hidden><small>New in your garage</small><b></b></div>`;
  document.body.append(ui);
  $('.srX').onclick = () => closeShowroom();
  ui.querySelectorAll<HTMLElement>('.srTabs button').forEach((b) => (b.onclick = () => setTab(b.dataset.tab as Tab)));
  $('.srPrev').onclick = () => go(-1);
  $('.srNext').onclick = () => go(1);
  $('.srMain').onclick = () => {
    const it = cur();
    const a = it && action(it);
    if (a && a.on) a.on();
  };
  ui.querySelectorAll<HTMLElement>('[data-sheet]').forEach((b) => (b.onclick = () => ((SR.sheet = SR.sheet === b.dataset.sheet ? '' : (b.dataset.sheet as any)), click(0.4), render())));
  ($('[data-cmp]') as HTMLElement).onclick = () => {
    const it = cur();
    if (!it) return;
    SR.cmp = SR.cmp && SR.cmp.name === it.m.spec.name ? null : { name: it.m.spec.name, r: it.m.rating };
    click(0.4);
    render();
  };
  $('.srReveal').onclick = () => (SR.reveal = Math.min(SR.reveal, 0.3));
  gestures($('.srTouch'));
}
function setTab(t: Tab) {
  if (SR.tab === t) return;
  SR.tab = t;
  SR.sheet = '';
  SR.idx = 0;
  build();
  stageCar(t === 'garage' ? 1 : -1);
  click(0.5);
  render();
}
function note(m: string, secs: number) {
  SR.msg = m;
  SR.msgT = secs;
  if (ui) {
    const n = $('.srNote');
    n.textContent = m;
    n.classList.toggle('on', !!m);
  }
}
function chips<T>(opts: { v: T; label: string; sw?: number }[], val: T, on: (v: T) => void, cls = '') {
  const w = document.createElement('div');
  w.className = 'srChips ' + cls;
  for (const o of opts) {
    const b = document.createElement('button');
    b.className = o.v === val ? 'on' : '';
    if (o.sw !== undefined) {
      b.classList.add('sw');
      b.style.setProperty('--sw', '#' + o.sw.toString(16).padStart(6, '0'));
      b.title = o.label;
      b.setAttribute('aria-label', o.label);
    } else b.textContent = o.label;
    b.onclick = () => on(o.v);
    w.append(b);
  }
  return w;
}
function render() {
  if (!ui || !SR.open) return;
  const p = me();
  const it = cur();
  const cash = (p && p.cash) || 0;
  ui.classList.toggle('touch', isTouch);
  $('.srWhere b').textContent = SR.tab === 'dealer' ? DEALER.name : 'My garage';
  const owned = ((p && p.garage) || []) as any[];
  const models = new Set(owned.map((o) => o.cls)).size;
  const km = owned.reduce((a, o) => a + (o.km || 0), 0);
  $('.srWhere span').textContent =
    SR.tab === 'dealer'
      ? atDealer()
        ? DEALER.where
        : `Browsing · buy in person at ${DEALER.where}`
      : `${owned.length} of ${CFG.ownedMax} spaces · ${models} of ${MODELS.filter((m) => m.price !== null).length} models collected${km ? ` · ${km.toFixed(1)} km driven` : ''}`;
  $('.srCash').innerHTML = `<i></i>${cash.toLocaleString()} <small>cr</small>`;
  ui.querySelectorAll<HTMLElement>('.srTabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === SR.tab));
  // categories and sort (dealer only)
  const cats = $('.srCats');
  cats.innerHTML = '';
  if (SR.tab === 'dealer') {
    const present = new Set(MODELS.map((m) => m.cat));
    cats.append(
      chips(
        [{ v: 'All' as any, label: 'All' }, ...CATEGORIES.filter((c) => present.has(c)).map((c) => ({ v: c as any, label: c }))],
        SR.cat,
        (v) => ((SR.cat = v), build(), stageCar(1), render()),
      ),
      chips(
        [
          { v: 'price', label: 'Price' },
          { v: 'topKmh', label: 'Top speed' },
          { v: 't100', label: '0–100' },
        ],
        SR.sort,
        (v: any) => ((SR.sort = v), build(), render()),
        'srSort',
      ),
    );
  }
  if (!it) {
    $('.srName h2').textContent = SR.tab === 'garage' ? 'No cars yet' : 'Nothing here';
    $('.srBrand').textContent = '';
    $('.srMeta').textContent = SR.tab === 'garage' ? `Buy one at ${DEALER.name}, ${DEALER.where}.` : '';
    $('.srBadges').innerHTML = '';
    $('.srSpecs').innerHTML = '';
    $('.srMain b').textContent = SR.tab === 'garage' ? 'Browse the dealership' : '';
    $('.srMain small').textContent = '';
    ($('.srMain') as HTMLButtonElement).onclick = () => setTab('dealer');
    ($('.srMain') as HTMLButtonElement).disabled = SR.tab !== 'garage';
    $('.srDots').innerHTML = '';
    return;
  }
  ($('.srMain') as HTMLButtonElement).onclick = () => {
    const a = cur() && action(cur()!);
    if (a && a.on) a.on();
  };
  const m = it.m,
    pv = look(it);
  $('.srBrand').textContent = m.brand;
  $('.srName h2').textContent = m.model;
  $('.srMeta').textContent = `${m.cat} · ${m.drive} · ${m.kg.toLocaleString()} kg · ${m.nm} N·m`;
  const badges: string[] = [];
  const ac = p && p.activeCar;
  if (it.own) {
    badges.push(it.key === ac ? '<em class="gold">In use</em>' : '<em>Owned</em>');
    badges.push(`<em>${it.own.plate}</em>`);
    if (it.own.ins) badges.push('<em>Insured</em>');
    if (it.own.impound) badges.push('<em class="warn">Impounded</em>');
    if ((it.own.cond ?? 100) < 100) badges.push(`<em class="warn">Condition ${it.own.cond}%</em>`);
    const mods = it.own.mods || {};
    const ml = ['eng', 'tyre', 'arm'].filter((k) => mods[k]).map((k) => `${k === 'eng' ? 'Engine' : k === 'tyre' ? 'Tyres' : 'Armour'} ${mods[k]}`);
    if (ml.length) badges.push(`<em>${ml.join(' · ')}</em>`);
    if (it.own.km) badges.push(`<em>${it.own.km.toFixed(1)} km</em>`);
  } else {
    const n = owned.filter((o) => o.cls === m.id).length;
    if (n) badges.push(`<em class="gold">Owned × ${n}</em>`);
    if (m.price === null) badges.push('<em class="warn">Not for sale</em>');
    else if (m.rep && ((p && p.stats && p.stats.rep) || 0) < m.rep) badges.push(`<em class="warn">Reputation ${m.rep}</em>`);
  }
  badges.push(`<em class="paint"><i style="--sw:#${pv.color.toString(16).padStart(6, '0')}"></i>${paintName(pv.color)} · ${FINISHES[pv.look.fin || 0]}</em>`);
  $('.srBadges').innerHTML = badges.join('');
  // the figures
  const rows = STATS.map((s) => {
    const v = m.rating[s.k];
    const c = SR.cmp && SR.cmp.name !== m.spec.name ? SR.cmp.r[s.k] : null;
    return `<div class="srStat"><span>${s.label}</span><b>${s.fmt(v)}<small> ${s.unit}</small>${c !== null ? `<small class="cmpv"> vs ${s.fmt(c)}</small>` : ''}</b>
      <i><u style="width:${(bar(s.k, v) * 100).toFixed(1)}%"></u>${c !== null ? `<s style="width:${(bar(s.k, c) * 100).toFixed(1)}%"></s>` : ''}</i></div>`;
  }).join('');
  const price = m.price !== null ? `<div class="srPrice"><span>${it.own ? 'List price' : 'Price'}</span><b>${m.price.toLocaleString()}<small> cr</small></b></div>` : '';
  $('.srSpecs').innerHTML =
    (SR.cmp && SR.cmp.name !== m.spec.name ? `<div class="srCmpH"><u></u>${m.spec.name} <s></s>${SR.cmp.name}</div>` : SR.cmp ? '<div class="srCmpH">Swipe to a second car to compare</div>' : '') +
    rows +
    price +
    '<div class="srFoot">Measured in the game’s driving model, stock car, dry road</div>';
  // neighbours at the edges
  const n = SR.items.length;
  const prev = SR.items[(SR.idx - 1 + n) % n],
    next = SR.items[(SR.idx + 1) % n];
  $('.srPrev span').textContent = n > 1 ? prev.m.spec.name : '';
  $('.srNext span').textContent = n > 1 ? next.m.spec.name : '';
  ($('.srPrev') as HTMLElement).hidden = ($('.srNext') as HTMLElement).hidden = n < 2;
  $('.srDots').innerHTML = SR.items.map((q, i) => `<i class="${i === SR.idx ? 'on' : ''}" title="${q.m.spec.name}"></i>`).join('');
  // the main button
  const a = action(it);
  const mb = $('.srMain') as HTMLButtonElement;
  mb.className = 'srMain' + (a.kind ? ' ' + a.kind : '') + (SR.confirmKey === it.key ? ' confirm' : '');
  mb.disabled = !a.on;
  $('.srMain b').textContent = a.label;
  $('.srMain small').textContent = a.sub || '';
  ($('[data-cmp]') as HTMLElement).classList.toggle('on', !!SR.cmp);
  ($('[data-sheet="paint"]') as HTMLElement).classList.toggle('on', SR.sheet === 'paint');
  const more = moreActions(it);
  ($('.srMoreB') as HTMLElement).hidden = !more.length;
  $('.srHint').textContent = isTouch ? 'Swipe for the next car · drag the car to turn it · pinch to zoom' : 'Swipe or ← → for the next car · drag the car to turn it · scroll to zoom';
  // camera views
  const vw = $('.srViews');
  vw.innerHTML = '';
  vw.append(
    chips(
      [
        { v: 'auto', label: '360°' },
        { v: 'front', label: 'Front' },
        { v: 'side', label: 'Side' },
        { v: 'rear', label: 'Rear' },
        { v: 'wheel', label: 'Wheel' },
      ],
      SR.view,
      (v: any) => setView(v),
    ),
  );
  renderSheet(it, more);
}
function moreActions(it: Item) {
  const out: Act[] = [];
  const p = me();
  if (!p || !it.own) return out;
  const inIt = p.car && p.car.id === it.own.id;
  const atGarage = TRADE.at === 'garage';
  if (inIt && atGarage)
    for (const k of Object.keys(MODS)) {
      const lv = (it.own.mods && it.own.mods[k]) || 0;
      const name = k === 'eng' ? 'Engine' : k === 'tyre' ? 'Tyres' : 'Armour';
      const what = k === 'eng' ? '+8% power, +5% top speed' : k === 'tyre' ? '+5% grip' : '−18% crash damage';
      out.push(lv < MODS[k].length ? { label: `${name} ${lv + 1}/${MODS[k].length} · ${MODS[k][lv]} cr`, sub: what, on: () => cmd({ t: 'mod', k }, it.key) } : { label: `${name} ${lv}/${MODS[k].length}`, sub: 'fully upgraded' });
    }
  if (inIt && (atGarage || atDealer()) && !it.own.ins) out.push({ label: `Insure · ${Math.round((it.m.price || 1000) * CFG.insureK)} cr`, sub: 'impound release free, repairs half price', on: () => cmd({ t: 'insure' }, it.key) });
  if (inIt && atDealer()) out.push({ label: 'Sell to the dealer', sub: 'half the list price, less for damage', on: () => cmd({ t: 'sell' }, it.key) });
  return out;
}
function renderSheet(it: Item, more: Act[]) {
  const sh = $('.srSheet');
  sh.hidden = !SR.sheet;
  ui!.classList.toggle('sheet', !!SR.sheet);
  if (!SR.sheet) return;
  sh.innerHTML = '';
  const head = (t: string) => {
    const h = document.createElement('h4');
    h.textContent = t;
    sh.append(h);
  };
  if (SR.sheet === 'more') {
    head(it.m.spec.name);
    if (!more.length) {
      const pp = document.createElement('p');
      pp.textContent = 'Drive this car into a garage for upgrades and insurance, or to the dealer to sell it.';
      sh.append(pp);
    }
    for (const a of more) {
      const b = document.createElement('button');
      b.className = 'srRow';
      b.innerHTML = `<b>${a.label}</b><small>${a.sub || ''}</small>`;
      b.disabled = !a.on || !!SR.pending;
      if (a.on) b.onclick = a.on;
      sh.append(b);
    }
    return;
  }
  const pv = look(it);
  const set = (c: number | null, l: Partial<Look>) => {
    SR.preview[it.key] = { color: c ?? pv.color, look: cleanLook({ ...pv.look, ...l }) };
    if (SR.car) applyLook(SR.car.mats, SR.preview[it.key].look, SR.preview[it.key].color, it.m.id === 'police');
    click(0.3);
    render();
  };
  if (it.m.id === 'police') {
    head('Police livery');
    const pp = document.createElement('p');
    pp.textContent = 'Service cars keep their livery and stock wheels.';
    sh.append(pp);
    return;
  }
  head(`Paint · ${paintName(pv.color)}`);
  sh.append(chips(PAINT.map(([c, n]) => ({ v: c, label: n, sw: c })), pv.color, (v) => set(v, {}), 'paint'));
  head('Finish');
  sh.append(chips(FINISHES.map((n, i) => ({ v: i, label: n })), pv.look.fin || 0, (v) => set(null, { fin: v })));
  head(`Rims · ${RIMS[pv.look.rim || 0]}`);
  sh.append(chips(RIMS.map((n, i) => ({ v: i, label: n, sw: RIM_SWATCH[i] })), pv.look.rim || 0, (v) => set(null, { rim: v })));
  head(`Brake calipers · ${CALIPERS[pv.look.cal || 0]}`);
  sh.append(chips(CALIPERS.map((n, i) => ({ v: i, label: n, sw: CAL_SWATCH[i] })), pv.look.cal || 0, (v) => set(null, { cal: v })));
  head(`Windows · ${TINTS[pv.look.tint || 0]}`);
  sh.append(chips(TINTS.map((n, i) => ({ v: i, label: n, sw: TINT_SWATCH[i] })), pv.look.tint || 0, (v) => set(null, { tint: v })));
  const f = document.createElement('div');
  f.className = 'srSheetFoot';
  const changed = !!SR.preview[it.key] && (SR.preview[it.key].color !== it.color || JSON.stringify(SR.preview[it.key].look) !== JSON.stringify(cleanLook(it.look)));
  if (SR.tab === 'dealer') f.textContent = 'Paint and wheels come with the car: included in the price.';
  else {
    const can = TRADE.at === 'garage' || atDealer();
    const b = document.createElement('button');
    b.className = 'srApply';
    b.textContent = can ? `Apply · ${CFG.respray} cr` : 'Preview only';
    b.disabled = !can || !changed || !!SR.pending;
    b.onclick = () => cmd({ t: 'paint', id: it.own.id, color: pv.color, look: pv.look }, it.key);
    const s = document.createElement('small');
    s.textContent = can ? 'Paint, finish, rims, calipers and tint in one job' : 'Repaint at any garage or at the dealer';
    const r = document.createElement('button');
    r.className = 'srReset';
    r.textContent = 'Reset';
    r.disabled = !changed;
    r.onclick = () => {
      delete SR.preview[it.key];
      if (SR.car) applyLook(SR.car.mats, it.look, it.color, false);
      render();
    };
    f.append(b, r, s);
  }
  sh.append(f);
}

/* ---------------------------------------------------------------- camera views */
function setView(v: 'auto' | 'front' | 'side' | 'rear' | 'wheel') {
  SR.view = v;
  const base = STAGE.tYaw; // the camera's side of the car
  STAGE.tPitch = 0.2;
  STAGE.focusY = SR.car ? Math.min(1.05, 0.2 + SR.car.h * 0.42) : 0.75;
  STAGE.tDist = SR.car ? Math.max(8.2, SR.car.len * 1.75 + 0.5) : 9.5;
  if (v === 'auto') {
    SR.tSpin = null;
    SR.hold = 0;
  } else {
    // the turntable turns the car to the camera: front (+Z of the model) towards the camera's yaw
    const want = v === 'front' ? base : v === 'rear' ? base + Math.PI : v === 'side' ? base - Math.PI / 2 : base - Math.PI / 2 + 0.35;
    // the shortest way round
    let d = (want - SR.spin) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    SR.tSpin = SR.spin + d;
    SR.hold = 8;
    if (v === 'wheel' && SR.car) {
      STAGE.tDist = Math.max(4.2, SR.car.len * 0.9);
      STAGE.tPitch = 0.06;
      STAGE.focusY = 0.45;
    }
  }
  click(0.4);
  render();
}

/* ---------------------------------------------------------------- gestures: turning the car vs. changing car */
function gestures(el: HTMLElement) {
  const pts = new Map<number, { x: number; y: number }>();
  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      SR.pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y), dist0: STAGE.tDist };
      SR.drag = null;
      return;
    }
    const w = el.clientWidth,
      h = el.clientHeight;
    // the car is in the middle of the screen: a drag that starts on it turns it; a drag that starts beside it (or
    // below it) moves along the line of cars. A fast flick anywhere moves along the line too.
    const onCar = Math.abs(e.clientX - w / 2) < w * (w > h ? 0.27 : 0.4) && e.clientY > h * 0.22 && e.clientY < h * 0.78;
    SR.drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, t0: performance.now(), mode: onCar ? 'spin' : 'swipe', moved: 0 };
    SR.spinV = 0;
  });
  el.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (SR.pinch && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      zoomTo(SR.pinch.dist0 * (SR.pinch.d0 / Math.max(20, d)));
      return;
    }
    const d = SR.drag;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    d.x = e.clientX;
    d.moved += Math.abs(dx);
    if (d.mode === 'spin') {
      // one screen width turns the car a little over half a turn
      const k = (Math.PI * 1.2) / Math.max(320, el.clientWidth);
      SR.spin += dx * k;
      SR.spinV = (dx * k) / (1 / 60);
      SR.idleT = 0;
      SR.tSpin = null;
      SR.view = 'auto';
    } else {
      SR.slideX = ((e.clientX - d.x0) / Math.max(320, el.clientWidth)) * 9;
    }
  });
  const up = (e: PointerEvent) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) SR.pinch = null;
    const d = SR.drag;
    if (!d || d.id !== e.pointerId) return;
    SR.drag = null;
    const dt = performance.now() - d.t0,
      dx = e.clientX - d.x0,
      dy = e.clientY - d.y0;
    const flick = dt < 300 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.8;
    const far = d.mode === 'swipe' && Math.abs(dx) > el.clientWidth * 0.18;
    if (flick || far) {
      if (d.mode === 'spin') SR.spinV = 0; // that was a swipe, not a turn: no spin left over
      SR.slideX = 0;
      go(dx < 0 ? 1 : -1);
      return;
    }
    SR.slideX = 0;
    // a tap: a double tap puts the camera back
    if (d.moved < 8 && dt < 300) {
      const now = performance.now();
      if (now - SR.lastTap < 320) setView('auto'), zoomTo(SR.car ? Math.max(8.2, SR.car.len * 1.75 + 0.5) : 9.5);
      SR.lastTap = now;
      if (SR.sheet) ((SR.sheet = ''), render());
    }
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoomTo(STAGE.tDist * (1 + Math.sign(e.deltaY) * 0.08));
    },
    { passive: false },
  );
}
function zoomTo(d: number) {
  const len = SR.car ? SR.car.len : 4.5;
  STAGE.tDist = Math.max(len * 0.95 + 1.2, Math.min(len * 3 + 3, d));
}
addEventListener('keydown', (e) => {
  if (!SR.open) return;
  const k = e.code;
  if (k === 'Escape') SR.sheet ? ((SR.sheet = ''), render()) : closeShowroom();
  else if (k === 'ArrowLeft' || k === 'KeyA') go(-1);
  else if (k === 'ArrowRight' || k === 'KeyD') go(1);
  else if (k === 'Equal' || k === 'NumpadAdd') zoomTo(STAGE.tDist * 0.9);
  else if (k === 'Minus' || k === 'NumpadSubtract') zoomTo(STAGE.tDist * 1.1);
  else if (k === 'Enter' && document.activeElement?.tagName !== 'BUTTON') {
    const it = cur();
    const a = it && action(it);
    if (a && a.on) a.on();
  } else if (k === 'KeyP') ((SR.sheet = SR.sheet === 'paint' ? '' : 'paint'), render());
  else if (k === 'Digit1') setView('auto');
  else if (k === 'Digit2') setView('front');
  else if (k === 'Digit3') setView('side');
  else if (k === 'Digit4') setView('rear');
  else if (k === 'Digit5') setView('wheel');
  else return;
  e.preventDefault();
});

/* ---------------------------------------------------------------- sounds: small, quiet, made on the spot */
function click(v = 1) {
  const c = sfxCtx();
  if (!c) return;
  const t = c.currentTime;
  const o = c.createOscillator(),
    g = c.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(1800, t);
  o.frequency.exponentialRampToValueAtTime(700, t + 0.05);
  g.gain.setValueAtTime(0.05 * v, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  o.connect(g).connect(gameAudioOutput(c));
  o.start(t);
  o.stop(t + 0.08);
}
function chime(v = 1) {
  const c = sfxCtx();
  if (!c) return;
  const t = c.currentTime;
  [523.25, 783.99, 1046.5].forEach((f, i) => {
    const o = c.createOscillator(),
      g = c.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    const s = t + i * 0.09;
    g.gain.setValueAtTime(0, s);
    g.gain.linearRampToValueAtTime(0.06 * v, s + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, s + 1.1);
    o.connect(g).connect(gameAudioOutput(c));
    o.start(s);
    o.stop(s + 1.2);
  });
}

/* ---------------------------------------------------------------- per frame */
const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
let renderT = 0;
export function updShowroom(dt: number) {
  if (!SR.open) return;
  // attacked, arrested, knocked down or the game left play: out of the showroom at once
  if (!player || S.mode !== 'play' || player.inPrison || player.dead > 0 || player.hp < SR.hp - 0.5) {
    closeShowroom();
    return;
  }
  SR.hp = player.hp;
  if (SR.msgT > 0 && (SR.msgT -= dt) <= 0) note('', 0);
  if (SR.pending && performance.now() - SR.pending.at > 8000) {
    SR.pending = null;
    note('No answer from the server. Nothing was charged; try again.', 5);
    render();
  }
  if (SR.confirmKey && performance.now() > SR.confirmUntil) ((SR.confirmKey = ''), render());
  // the turntable: a slow, steady turn (one turn in 40 s); a drag turns it by hand and it coasts to a stop; after a
  // few quiet seconds the slow turn comes back
  if (SR.drag && SR.drag.mode === 'spin') SR.idleT = 0;
  else if (SR.tSpin !== null) {
    SR.spin += (SR.tSpin - SR.spin) * (1 - Math.exp(-dt * 4));
    if ((SR.hold -= dt) <= 0) ((SR.tSpin = null), (SR.view = 'auto'), render());
  } else {
    SR.spin += SR.spinV * dt;
    SR.spinV *= Math.exp(-dt * 3.5);
    SR.idleT += dt;
    const auto = (Math.PI * 2) / 40;
    const k = Math.min(1, Math.max(0, (SR.idleT - 2.5) / 1.5));
    if (Math.abs(SR.spinV) < 0.05) SR.spin += auto * k * dt;
  }
  // the car arriving and the one leaving: along the camera's right, eased
  const rx = Math.cos(STAGE.camYaw),
    rz = -Math.sin(STAGE.camYaw);
  if (SR.out) {
    SR.out.t += dt / 0.55;
    const k = ease(SR.out.t);
    const off = -SR.out.dir * 9 * k;
    // the leaving car is no longer on the turntable's spin: put it in the room's frame
    if (SR.out.c.root.parent !== STAGE.scene && STAGE.scene) {
      SR.out.c.root.rotation.y = SR.spin;
      STAGE.scene.add(SR.out.c.root);
    }
    SR.out.c.root.position.set(rx * off, 0, rz * off);
    SR.out.c.root.scale.setScalar(1 - 0.08 * k);
    if (SR.out.t >= 1) {
      dropShowCar(SR.out.c);
      SR.out = null;
    }
  }
  if (SR.car) {
    SR.inT = Math.min(1, SR.inT + dt / 0.6);
    const k = ease(SR.inT);
    const off = SR.inDir * 9 * (1 - k) + SR.slideX;
    // the turntable turns; this offset is in the room's frame, so undo the turn for the car's local position
    const c = Math.cos(-SR.spin),
      s = Math.sin(-SR.spin);
    const wx = rx * off,
      wz = rz * off;
    SR.car.root.position.set(wx * c + wz * s, 0, -wx * s + wz * c);
    SR.car.root.scale.setScalar(0.92 + 0.08 * k);
  }
  // the reveal of a new car: the room dims, the turntable lights up, the camera comes round low and close
  if (SR.reveal > 0) {
    SR.reveal -= dt;
    const t = 2.6 - SR.reveal;
    STAGE.dim = Math.min(1, t * 2) * Math.min(1, Math.max(0, SR.reveal) * 1.5);
    STAGE.glow = Math.min(1, Math.max(0, t - 0.4) * 2) * Math.min(1, Math.max(0, SR.reveal) * 1.2);
    if (t < 0.1) {
      STAGE.camDist = 5.5;
      STAGE.camPitch = 0.02;
      STAGE.camYaw = STAGE.tYaw - 0.9;
    }
    const rv = $('.srReveal');
    rv.hidden = SR.reveal <= 0;
    ui!.classList.toggle('revealing', SR.reveal > 0);
    if (SR.reveal > 0) rv.querySelector('b')!.textContent = cur() ? cur()!.m.spec.name : '';
  } else {
    STAGE.dim *= Math.exp(-dt * 3);
    STAGE.glow *= Math.exp(-dt * 2);
  }
  tickStage(dt, SR.spin);
  // the money, the place and what is owned can change underneath (the authority's view): refresh now and then
  if ((renderT -= dt) <= 0) {
    renderT = 0.5;
    if (SR.tab === 'garage') {
      const k = SR.carKey;
      const before = SR.items.map((q) => q.key + (q.own && q.own.impound)).join();
      build(k);
      if (SR.items.map((q) => q.key + (q.own && q.own.impound)).join() !== before && cur() && cur()!.key !== k) stageCar(1);
    }
    render();
  }
}
export function renderShowroom() {
  renderStage();
}
