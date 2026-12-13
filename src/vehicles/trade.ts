// V5 in the game: the dealer, garages, the chop shop and the impound counter (a panel of what can be done there),
// driving jobs, events, and markers in the street for where to go. Every action is a command to the City War
// authority (rules.ts V5), which checks the place, the car and the credits and answers; this file never awards anything.
import { MISSION } from '../ui/minimap';
import * as T from 'three';
import { scene } from '../core/renderer';
import { S, player } from '../core/state';
import { isTouch } from '../core/util';
import { keys } from '../combat/player';
import { CFG, CHOP, DEALER, EVENTS, GARAGES, IMPOUND, MODS, PRICES, REP_NEED } from '../conflict/rules';
import { DRIVE, FREE, applyMods, dropCar, placeCar } from './drive';
import { applyLook } from './look';
import { SR, openShowroom, showroomResult } from '../showroom/showroom';
import { CLASSES } from './specs';
import { colourName } from './hud';

/** What the authority says about this player's cars, job and event (citywar.ts sets it from the view). */
export const TRADE = {
  me: null as any,
  board: {} as Record<string, { name: string; time: number; score: number }[]>,
  /** the panel: what it is showing, or '' when closed */
  open: '' as '' | 'place' | 'jobs',
  /** the place the player is at, if any */
  at: '' as '' | 'dealer' | 'chop' | 'impound' | 'garage',
  garageName: '',
  /** an event start the player is stopped at, in a car */
  start: null as null | (typeof EVENTS)[number],
  /** V6: the armoured convoy, if one is on the road */
  convoy: null as any,
};
const send = (c: any) => DRIVE.send && DRIVE.send(c);

let panel: HTMLElement, body: HTMLElement, title: HTMLElement, line: HTMLElement;
function ui() {
  if (panel) return;
  panel = document.createElement('div');
  panel.id = 'vehMenu';
  panel.hidden = true;
  panel.innerHTML = '<div class="vmh"><b></b><button class="vmx" aria-label="Close">×</button></div><div class="vmb"></div>';
  title = panel.querySelector('b')!;
  body = panel.querySelector('.vmb')!;
  panel.querySelector('.vmx')!.addEventListener('click', () => closeMenu());
  line = document.createElement('div');
  line.id = 'vehJob';
  line.hidden = true;
  document.body.append(panel, line);
  // Esc closes the panel (the settings and wardrobe close the same way)
  addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && TRADE.open) closeMenu();
  });
}
export function closeMenu() {
  TRADE.open = '';
  if (panel) panel.hidden = true;
}
function btn(label: string, sub: string, on: (() => void) | null) {
  const b = document.createElement('button');
  b.className = 'vmi';
  b.innerHTML = `<span>${label}</span><small>${sub}</small>`;
  if (on) b.addEventListener('click', on);
  else b.disabled = true;
  body.append(b);
}
function head(t: string) {
  const h = document.createElement('div');
  h.className = 'vms';
  h.textContent = t;
  body.append(h);
}
const PAINTS = [0x141414, 0xeeeeee, 0xb8bcc2, 0x1d2a4a, 0xb01818, 0x1d4d2b, 0x2a5bd7, 0x5a3d26];
let paint = 0;
/** Fill the panel for where the player is (or the jobs list). */
export function openMenu(kind: 'place' | 'jobs') {
  ui();
  if (document.pointerLockElement) document.exitPointerLock();
  TRADE.open = kind;
  panel.hidden = false;
  render();
}
function render() {
  const me = TRADE.me;
  if (!me || !TRADE.open) return;
  body.innerHTML = '';
  const cash = me.cash || 0,
    rep = (me.stats && me.stats.rep) || 0;
  const car = me.car; // the car being driven (the authority's view of it)
  const mine = car && car.own === me.id;
  if (TRADE.open === 'jobs') {
    title.textContent = `Driving jobs · reputation ${rep}`;
    if (me.job) {
      head(`${jobName(me.job.k)}: ${me.job.st === 'pickup' ? 'go to ' + me.job.from : 'take it to ' + me.job.to}`);
      btn('Drop this job', 'reputation −1', () => (send({ t: 'quit' }), closeMenu()));
      return;
    }
    btn('Taxi fare', car && car.cls === 'taxi' ? 'pick up a passenger, drive them across Midtown' : 'needs a taxi', car && car.cls === 'taxi' ? () => (send({ t: 'job', k: 'taxi' }), closeMenu()) : null);
    btn('Parcel delivery', car ? 'pick up and deliver; damage cuts the pay' : 'needs a car', car ? () => (send({ t: 'job', k: 'delivery' }), closeMenu()) : null);
    btn('Car recovery', 'bring an abandoned stolen car to a garage', () => (send({ t: 'job', k: 'recovery' }), closeMenu()));
    // jobs and events need a car: choose one in the showroom (the garage, or the dealer if there is none yet)
    if (!car) {
      const n = (me.garage || []).length;
      btn(n ? 'Choose a car' : 'Get a car', n ? `your garage: ${n} car${n > 1 ? 's' : ''}, brought to the street beside you` : `browse the dealer; buy at ${DEALER.where}`, () => (closeMenu(), openShowroom(n ? 'garage' : 'dealer')));
    }
    head('Events (drive to the start line and stop)');
    for (const e of EVENTS) {
      const b = (TRADE.board[e.id] || [])[0];
      const pb = me.best && me.best[e.id];
      btn(e.name, `${e.from} · par ${e.par} s${pb ? ` · your best ${pb.toFixed(1)} s` : ''}${b ? ` · record ${b.name} ${e.k === 'drift' ? b.score + ' pts' : b.time.toFixed(1) + ' s'}` : ''}`, null);
    }
    return;
  }
  const at = TRADE.at;
  if (at === 'dealer') {
    title.textContent = `${DEALER.name} · ${cash} credits · reputation ${rep}`;
    if (car && mine) {
      btn('Sell this car', 'the dealer pays half the list price, less for damage', () => send({ t: 'sell' }));
      if (!car.ins) btn('Insure it', `${Math.round(PRICES[car.cls] * CFG.insureK)} credits: impound release free, repairs half price`, () => send({ t: 'insure' }));
    } else if (!car) {
      head(`New cars · paint: ${colourName(PAINTS[paint])}`);
      btn('Change the paint', 'cycle the colour', () => ((paint = (paint + 1) % PAINTS.length), render()));
      for (const cls of Object.keys(PRICES)) {
        const need = REP_NEED[cls] || 0;
        const can = cash >= PRICES[cls] && rep >= need && (me.garage || []).length < CFG.ownedMax;
        btn(`${CLASSES[cls].name}`, `${PRICES[cls]} credits${need ? ` · reputation ${need}` : ''}`, can ? () => send({ t: 'buy', cls, color: PAINTS[paint] }) : null);
      }
    } else head('Get out of that car to buy one; only your own car can be sold here.');
  } else if (at === 'garage') {
    title.textContent = `${TRADE.garageName} · ${cash} credits`;
    if (car && mine) {
      for (const k of Object.keys(MODS)) {
        const lv = (car.mods && car.mods[k]) || 0;
        const name = k === 'eng' ? 'Engine' : k === 'tyre' ? 'Tyres' : 'Armour';
        const what = k === 'eng' ? '+8% power, +5% top speed' : k === 'tyre' ? '+5% grip' : '−18% crash damage';
        btn(`${name} ${lv}/${MODS[k].length}`, lv < MODS[k].length ? `${MODS[k][lv]} credits · ${what}` : 'fully upgraded', lv < MODS[k].length ? () => send({ t: 'mod', k }) : null);
      }
      if (!car.ins) btn('Insure it', `${Math.round(PRICES[car.cls] * CFG.insureK)} credits`, () => send({ t: 'insure' }));
    } else if (car) head('Repairs and resprays for any car (R / P); upgrades are for cars you own.');
  } else if (at === 'chop') {
    title.textContent = CHOP.name;
    btn('Break it up for parts', car && car.stolen && !car.own ? `about ${Math.round((PRICES[car.cls] || 1000) * CFG.chopK * (0.4 + (0.6 * car.cond) / 100))} credits · no police around` : 'only cars with no owner asking after them', car && car.stolen && !car.own ? () => send({ t: 'chop' }) : null);
  } else if (at === 'impound') {
    title.textContent = IMPOUND.name;
    const held = (me.garage || []).filter((o: any) => o.impound);
    if (!held.length) head('None of your cars is here.');
    for (const o of held) btn(`${CLASSES[o.cls].name} ${o.plate}`, o.ins ? 'insured: free' : `${CFG.impoundFee} credits`, () => send({ t: 'release', id: o.id }));
  }
  // own cars: have one brought here (dealer, garages)
  if ((at === 'dealer' || at === 'garage') && !car && (me.garage || []).length) {
    head('Your cars');
    for (const o of me.garage) {
      const where = o.impound ? 'impounded' : o.here ? `in the street, ${Math.round(Math.hypot(o.x - player.x, o.z - player.z))} m away` : 'not in this city yet';
      btn(`${CLASSES[o.cls].name} ${o.plate}${o.ins ? ' · insured' : ''}`, `${where} · bring it here: ${CFG.fetchFee} credits`, o.impound ? null : () => send({ t: 'fetch', id: o.id }));
    }
  }
}
const jobName = (k: string) => (k === 'taxi' ? 'Taxi fare' : k === 'delivery' ? 'Delivery' : 'Car recovery');

/** The authority's answers to the trade commands. */
export function tradeResult(c: any, r: any): string {
  if (!r) return '';
  showroomResult(c, r);
  if (c.t === 'use' && r.ok && r.a) {
    const a = r.a;
    for (const g of a.gone || []) dropCar(g);
    if (!a.here) dropCar(a.vid);
    placeCar(a.cls, a.x, a.z, a.hd || 0, a.color, a.vid, a.plate, a.look);
    if (TRADE.me) TRADE.me.activeCar = a.vid;
    return a.here ? `Your ${CLASSES[a.cls]?.name || 'car'} is right here, plate ${a.plate}.` : `Your ${CLASSES[a.cls]?.name || 'car'} is waiting at the kerb beside you (${a.fee} credits).`;
  }
  if (c.t === 'paint' && r.ok && r.a) {
    const a = r.a;
    const car = DRIVE.car && DRIVE.car.vid === a.vid ? DRIVE.car : FREE.find((q) => q.vid === a.vid);
    if (car) {
      applyLook(car.mats as any, a.look, a.color, false);
      car.look = a.look;
    }
    return '';
  }
  if (c.t === 'use' || c.t === 'paint') return r.ok ? '' : SR.open ? '' : r.why || '';
  if (!r.ok) return r.why || '';
  const a = r.a || {};
  if ((c.t === 'buy' || c.t === 'fetch' || c.t === 'release') && a.vid) {
    placeCar(a.cls, a.x, a.z, a.hd || 0, a.color, a.vid, a.plate, a.look);
    if (TRADE.open) render();
    return c.t === 'buy' ? `Bought for ${a.price} credits: it is on the lot, plate ${a.plate}.` : c.t === 'fetch' ? 'Your car is here.' : a.fee ? `Released for ${a.fee} credits.` : 'Released (insured).';
  }
  if ((c.t === 'sell' || c.t === 'chop') && a.gone) {
    dropCar(a.gone);
    closeMenu();
    return `${c.t === 'sell' ? 'Sold' : 'Broken up'} for ${a.got} credits.`;
  }
  if (c.t === 'insure') return `Insured for ${a.price} credits.`;
  if (c.t === 'mod') return `Fitted for ${a.price} credits.`;
  return '';
}

/* ---------------------------------------------------------------- markers: a column of light where to go */
// no fog: markers show through the city's haze
const BEAM_MAT = new T.MeshBasicMaterial({ color: 0x7fd3ff, transparent: true, opacity: 0.32, depthWrite: false, blending: T.AdditiveBlending, fog: false });
const BEAM_GEO = new T.CylinderGeometry(2.2, 2.2, 70, 20, 1, true).translate(0, 35, 0);
const beams: T.Mesh[] = [];
function beam(i: number, x: number, z: number, color: number, op: number) {
  let b = beams[i];
  if (!b) {
    b = new T.Mesh(BEAM_GEO, BEAM_MAT.clone());
    b.renderOrder = 3;
    b.frustumCulled = false;
    scene.add(b);
    beams[i] = b;
  }
  b.visible = true;
  b.position.set(x, 0, z);
  (b.material as T.MeshBasicMaterial).color.setHex(color);
  (b.material as T.MeshBasicMaterial).opacity = op;
}

/** From the City War view (citywar.ts). */
export function setTrade(v: any, me: string) {
  const p = v.players && v.players[me];
  TRADE.me = p ? { ...p, id: me } : null;
  TRADE.board = v.board || {};
  TRADE.convoy = v.convoy || null;
  if (p && p.car && DRIVE.car && DRIVE.car.vid === p.car.id) applyMods(DRIVE.car, p.car.mods);
}
let tPrev = false,
  bPrev = false,
  jPrev = false,
  ownT = 0;
export function updTrade(dt: number) {
  ui();
  const me = TRADE.me;
  for (const b of beams) b.visible = false;
  if (!me || S.mode !== 'play' || !player) {
    MISSION.job = null;
    line.hidden = true;
    return;
  }
  // where am I
  const near = (q: { x: number; z: number }, r: number) => Math.hypot(q.x - player.x, q.z - player.z) < r;
  const g = GARAGES.find((q) => near(q, CFG.repairRange + 6));
  TRADE.at = near(DEALER, CFG.tradeR + 8) ? 'dealer' : near(CHOP, CFG.tradeR + 8) ? 'chop' : near(IMPOUND, CFG.tradeR + 8) ? 'impound' : g ? 'garage' : '';
  TRADE.garageName = g ? g.name : '';
  if (TRADE.open === 'place' && !TRADE.at) closeMenu();
  // an event start: in a car, stopped
  const car = DRIVE.car;
  const still = !!car && Math.hypot(car.st.vx, car.st.vz) < 2;
  TRADE.start = car && still && !me.run ? EVENTS.find((e) => near(e.pts[0], 18)) || null : null;
  // keys: U the place's panel, O jobs and events, Y start an event
  // U: the showroom (dealer, garage, impound: everywhere a car is chosen); the chop shop keeps its own counter
  if (keys.KeyU && !bPrev && !S.showroom) {
    if (TRADE.at === 'chop') TRADE.open === 'place' ? closeMenu() : openMenu('place');
    else {
      if (TRADE.open) closeMenu();
      openShowroom();
    }
  }
  if (keys.KeyO && !jPrev) TRADE.open === 'jobs' ? closeMenu() : openMenu('jobs');
  if (keys.KeyY && !tPrev && TRADE.start) send({ t: 'race', id: TRADE.start.id });
  bPrev = !!keys.KeyU;
  jPrev = !!keys.KeyO;
  tPrev = !!keys.KeyY;
  if (TRADE.open) {
    renderT -= dt;
    if (renderT <= 0) {
      renderT = 0.5;
      render();
    }
  }
  // own cars in the street near the player, and the recovery job's car, are real cars to get into
  if ((ownT -= dt) <= 0) {
    ownT = 1;
    for (const o of me.garage || []) if (o.here && !o.impound && near(o, 150)) placeCar(o.cls, o.x, o.z, o.hd || 0, o.color, o.id, o.plate, o.look);
    if (me.jobCar && near(me.jobCar, 200)) placeCar(me.jobCar.cls, me.jobCar.x, me.jobCar.z, 0, me.jobCar.color, me.jobCar.id);
  }
  // markers and the status line
  let n = 0,
    txt = '';
  const j = me.job,
    r = me.run;
  MISSION.job = null;
  if (j) {
    const tgt = j.st === 'pickup' ? (j.k === 'recovery' && me.jobCar ? me.jobCar : { x: j.px, z: j.pz }) : { x: j.dx, z: j.dz };
    MISSION.job = { x: tgt.x, z: tgt.z, label: j.st === 'pickup' ? j.from : j.to };
    beam(n++, tgt.x, tgt.z, j.st === 'pickup' ? 0xffd36a : 0x7fffa0, 0.35);
    const left = Math.max(0, Math.round(j.until - v0()));
    const d = Math.round(Math.hypot(tgt.x - player.x, tgt.z - player.z));
    txt = `${jobName(j.k)} · ${j.st === 'pickup' ? (j.k === 'taxi' ? 'pick up on ' : j.k === 'delivery' ? 'collect on ' : 'the car is on ') + j.from : (j.k === 'taxi' ? 'drop off on ' : 'deliver to ') + j.to} · ${d} m · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left`;
  } else if (r) {
    const e = EVENTS.find((q) => q.id === r.id)!;
    const cp = e.pts[Math.min(r.i, e.pts.length - 1)];
    beam(n++, cp.x, cp.z, 0xff7a5a, 0.4);
    MISSION.job = { x: cp.x, z: cp.z, label: e.name };
    const t = v0() - r.t0;
    txt = t < 0 ? `${e.name} · ${Math.ceil(-t)}…` : `${e.name} · checkpoint ${r.i}/${e.pts.length - 1} · ${t.toFixed(1)} s (par ${e.par})${e.k === 'drift' ? ` · drift ${Math.round(r.score)}` : ''}`;
  } else if (TRADE.convoy && TRADE.convoy.st !== 'arrived') {
    const cv = TRADE.convoy;
    const d = Math.round(Math.hypot(cv.x - player.x, cv.z - player.z));
    beam(n++, cv.x, cv.z, 0xff4a3a, d < 60 ? 0.12 : 0.3);
    const v = me.side === 'v';
    txt =
      cv.st === 'moving'
        ? `Armoured van · ${d} m · armour ${Math.round(cv.hp)}% · ${v ? 'ram it to a stop' : 'escort it to the bank'}`
        : cv.st === 'stopped'
          ? `Armoured van stopped · ${d} m · ${v ? 'hold it' : 'guard it'}: ${Math.round((cv.crack / CFG.crackTime) * 100)}% open`
          : 'Armoured van cracked';
  } else {
    // event starts within 400 m, dimmer
    for (const e of EVENTS) if (near(e.pts[0], 400)) beam(n++, e.pts[0].x, e.pts[0].z, 0xff7a5a, 0.14);
    if (TRADE.start) txt = `${isTouch ? '' : 'Y · '}Start ${TRADE.start.name} (par ${TRADE.start.par} s)`;
    else if (TRADE.at && !TRADE.open) txt = `${isTouch ? '' : 'U · '}${TRADE.at === 'dealer' ? DEALER.name : TRADE.at === 'chop' ? CHOP.name : TRADE.at === 'impound' ? IMPOUND.name : TRADE.garageName}`;
  }
  line.hidden = !txt;
  if (txt && line.textContent !== txt) line.textContent = txt;
}
let renderT = 0;
/** The authority's clock (the view's now), for job time left and event timing. */
let clockAt = 0,
  clockNow = 0;
export function tradeClock(now: number) {
  clockNow = now;
  clockAt = performance.now() / 1000;
}
const v0 = () => clockNow + (performance.now() / 1000 - clockAt);
