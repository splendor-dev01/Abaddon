// P4: one place to find everything there is to do. An "Activities" button sits under the minimap on phones and PCs
// (Tab or I on a keyboard). Its sheet lists jobs, the car shop, the nearest robbery target (Destroyers) or crime to stop
// (Heroes), food and first aid, garages. Picking a place puts the blue pin on the map; nothing here awards anything:
// every purchase and heal is a command the authority checks (src/conflict/rules.ts eat, medkit, buy, job).
import { CFG, DEALER, FOOD, GARAGES, SITES, dailyFor, isOver, refillPrice } from '../conflict/rules';
import { CW } from '../conflict/citywar';
import { cwToast } from '../conflict/cwui';
import { player, S } from '../core/state';
import { isTouch } from '../core/util';
import { MISSION } from './minimap';
import { TRADE, closeMenu, openMenu } from '../vehicles/trade';
import { toggleShowroom } from '../showroom/showroom';
import { DRIVE, driving } from '../vehicles/drive';
import { addClose, hxFeed } from './hud2';
import { STRIP_PIN, SV } from '../vehicles/strip-ui';
import { STRIP } from '../conflict/strip';
import { soloRows } from './solo-ui';
import { storeRows } from './stores-ui';
import { havocRows } from './havoc-ui';
import { recommendNext } from './next-action';
import { RANKS, rankOf, xpFor, xpOf } from '../conflict/solo';
import { playRows } from './play-ui';
import { shieldRows } from './shield-ui';

let sheet: HTMLElement | null = null;
let btn: HTMLButtonElement | null = null;
/** A place the player asked to be shown (pinned on the map until reached or replaced). */
export const ACT = { pin: null as null | { x: number; z: number; label: string; k: string } };

const me = () => (CW.on && CW.v && CW.link ? (CW.v.players[CW.link.me] as any) : null);
const d = (x: number, z: number) => (player ? Math.hypot(x - player.x, z - player.z) : 1e9);
const fmt = (m: number) => (m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km');
const send = (c: any) => {
  if (CW.on && CW.link) CW.link.send(c);
  else cwToast('Join the city first.');
};
function nearest<T extends { x: number; z: number }>(list: T[]) {
  let best: T | null = null,
    bd = 1e9;
  for (const q of list) {
    const k = d(q.x, q.z);
    if (k < bd) ((bd = k), (best = q));
  }
  return best ? { q: best, d: bd } : null;
}
function pin(x: number, z: number, label: string, k: string) {
  ACT.pin = { x, z, label, k };
  MISSION.place = { x, z, label };
  cwToast(`${label} is marked on your map (${fmt(d(x, z))}).`);
  close();
}
/** Food or a pharmacy within reach (the authority's own range, a little less so a click never lands just outside). */
export function foodHere(kind: 'food' | 'rx') {
  return FOOD.find((f) => f.kind === kind && d(f.x, f.z) < CFG.foodR - 2) || null;
}
function row(label: string, sub: string, on: (() => void) | null, cls = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'act-i ' + cls;
  b.innerHTML = `<span>${label}</span><small>${sub}</small>`;
  if (on) b.addEventListener('click', on);
  else b.disabled = true;
  sheet!.querySelector('.act-b')!.append(b);
}
function head(t: string) {
  const h = document.createElement('div');
  h.className = 'act-h';
  h.textContent = t;
  sheet!.querySelector('.act-b')!.append(h);
}
function render() {
  if (!sheet) return;
  const body = sheet.querySelector('.act-b')!;
  body.innerHTML = '';
  const m = me();
  const side = m ? m.side : (S as any).side === 'h' ? 'h' : 'v';
  const st = m && m.stats;
  if (m && player && CW.v) {
    head('Your next move');
    const next = recommendNext({ side: m.side, state: m.st, id: m.id, x: player.x, z: player.z,
      now: CW.v.now, sites: SITES, incidents: Object.values(CW.v.incidents || {}),
      siteCool: CW.v.siteCool || {}, maxIncidents: CFG.maxIncidents });
    if (next.site) {
      const site = next.site;
      const label = next.kind === 'target' ? 'Start an operation' : 'Respond to the operation';
      row(label, `${site.name} · ${site.where} · ${fmt(d(site.x, site.z))}. ${next.detail} Select to mark on your map.`,
        () => pin(site.x, site.z, site.name, 'op'), 'act-recommend');
    } else if (next.kind === 'jobs') {
      row('Find a job', next.detail, () => { close(); openMenu('jobs'); }, 'act-recommend');
    } else row('Get back in action', next.detail, null, 'info');
  }
  if (st) {
    head('Your progress');
    const xp = xpOf(st), rank = rankOf(xp);
    const nextRank = rank < RANKS.length ? ` · ${xpFor(rank + 1) - xp} XP to ${RANKS[rank]}` : ' · maximum rank';
    row(`Rank ${rank} · ${RANKS[rank - 1]}`, `${xp} XP${nextRank}. Earn XP through operations, jobs, races and exploration.`, null, 'info');
  }
  if (m) {
    head(`Quick play · \u2605 ${Number(st && st.stars) || 0}`);
    playRows(row);
  }
  if (st && st.dly) {
    head('Today\u2019s contracts');
    for (const c of dailyFor(st.dly.day)) {
      const got = Math.max(0, Math.min(c.need, ((st as any)[c.stat] || 0) - (st.dly.base[c.stat] || 0)));
      const done = st.dly.done.includes(c.k);
      row((done ? '✓ ' : '') + c.label, done ? `Done · +$${c.pay} paid` : `${got}/${c.need} · pays $${c.pay}`, null, done ? 'act-done' : 'info');
    }
  }
  head('Health');
  const hp = m ? `${Math.round(m.hp)}/${m.max}` : '';
  const kits = m ? m.kits || 0 : 0;
  const f = foodHere('food');
  if (f) row(`Eat at the ${f.name.toLowerCase()}`, `+${CFG.mealHp} health · $${CFG.mealCost} · ${hp}`, () => send({ t: 'eat' }), 'act-go');
  else {
    const n = nearest(FOOD.filter((q) => q.kind === 'food'));
    if (n) row('Find food', `${n.q.name}, ${n.q.where} · ${fmt(n.d)} · +${CFG.mealHp} health`, () => pin(n.q.x, n.q.z, n.q.name, 'food'));
  }
  // W3: on the spot, anywhere, even mid-fight (also the buttons by the health bar, keys U and Y)
  if (m && m.hp < m.max) row('Refill health now', `To full, anywhere · $${refillPrice(m.hp, m.max)} · then ${CFG.refillCool} s before the next · ${hp}`, () => send({ t: 'life', k: 'refill' }), 'act-go');
  const lives = m ? m.lives || 0 : 0;
  if (lives < CFG.lifeMax) row(`Buy a spare life (${lives}/${CFG.lifeMax})`, `$${CFG.lifeCost} · at 0 health it gets you back up`, () => send({ t: 'life', k: 'buy' }), 'act-go');
  if (kits > 0) row(`Use a first-aid kit (${kits})`, `+${CFG.kitHp} health, anywhere · ${hp}`, () => send({ t: 'medkit', k: 'use' }), 'act-go');
  const rx = foodHere('rx');
  if (rx) row('Buy a first-aid kit', `$${CFG.kitCost} · carry up to ${CFG.kitMax}`, () => send({ t: 'medkit', k: 'buy' }), 'act-go');
  else {
    const n = nearest(FOOD.filter((q) => q.kind === 'rx'));
    if (n) row('Find a pharmacy', `First-aid kits · ${n.q.where} · ${fmt(n.d)}`, () => pin(n.q.x, n.q.z, 'Pharmacy', 'rx'));
  }
  row('Rest', `Stay out of trouble for ${CFG.restDelay} s: health comes back up to ${Math.round(CFG.restCap * 100)}%`, null, 'info');
  shieldRows(row, head, m);
  head('Make money');
  row('Jobs', 'Deliveries, taxi fares, recoveries, races', () => {
    close();
    openMenu('jobs');
  });
  if (CW.on && CW.v) {
    const live = Object.values(CW.v.incidents || {}).filter((i: any) => !isOver(i)) as any[];
    if (side === 'v') {
      const available = live.length < CFG.maxIncidents
        ? SITES.filter((site) => !live.some((incident) => incident.site === site.id) && (CW.v!.siteCool?.[site.id] || 0) <= CW.v!.now)
        : [];
      const n = m?.st === 'ACTIVE' ? nearest(available) : null;
      if (n) row('Rob a store or bank', `Nearest: ${n.q.name}, ${n.q.where} · ${fmt(n.d)} · ${isTouch ? 'walk up and tap the action button' : 'walk up and press F'}`, () => pin(n.q.x, n.q.z, n.q.name, 'op'));
    } else {
      const sites = live.map((i) => SITES.find((s) => s.id === i.site)).filter(Boolean) as any[];
      const n = nearest(sites);
      if (n) row('Stop a crime in progress', `${n.q.name}, ${n.q.where} · ${fmt(n.d)}`, () => pin(n.q.x, n.q.z, n.q.name, 'op'));
      else row('Stop crime', 'No robbery right now: you will be alerted when one starts', null, 'info');
    }
  }
  head('On your own');
  soloRows(row, pin, d, fmt);
  head('Shopping');
  storeRows(row, pin, d, fmt);
  head('Storefronts');
  havocRows(row, pin, d, fmt);
  head('Cars');
  {
    const r = SV.r;
    const live = r && r.st === 'lobby' ? ` · a $${r.stake} race is waiting now` : r && r.st !== 'done' ? ' · a race is on now' : '';
    const best = TRADE.board && TRADE.board.strip && TRADE.board.strip[0];
    row('The Strip: street races for stakes', `${STRIP.where} · ${fmt(d(STRIP_PIN.x, STRIP_PIN.z))} · against bots, Heroes and Destroyers${live}${best ? ` · record ${best.name} ${best.time.toFixed(2)} s` : ''}`, () => pin(STRIP_PIN.x, STRIP_PIN.z, 'The Strip', 'strip'), 'act-go');
  }
  row('Car shop', 'Browse, buy and paint cars (the showroom)', () => {
    close();
    closeMenu();
    toggleShowroom();
  });
  if (TRADE.me && TRADE.me.garage && TRADE.me.garage.length)
    row('My cars', `${TRADE.me.garage.length} owned · fetch one to the kerb`, () => {
      close();
      openMenu('place');
    });
  row('Car dealer', `${DEALER.name}, ${DEALER.where} · ${fmt(d(DEALER.x, DEALER.z))}`, () => pin(DEALER.x, DEALER.z, DEALER.name, 'dealer'));
  const g = nearest(GARAGES);
  if (g) row('Repair garage', `${g.q.name}, ${g.q.where} · ${fmt(g.d)}`, () => pin(g.q.x, g.q.z, g.q.name, 'garage'));
  if (ACT.pin) row('Clear the map pin', ACT.pin.label, () => clearPin(), 'info');
}
function clearPin() {
  MISSION.place = null;
  ACT.pin = null;
  close();
}
export function openActivities() {
  build();
  if (document.pointerLockElement) document.exitPointerLock();
  render();
  sheet!.hidden = false;
  btn?.setAttribute('aria-expanded', 'true');
}
function close() {
  if (sheet) sheet.hidden = true;
  btn?.setAttribute('aria-expanded', 'false');
}
export const toggleActivities = () => (sheet && !sheet.hidden ? close() : openActivities());
function build() {
  if (sheet) return;
  sheet = document.createElement('div');
  sheet.id = 'actSheet';
  sheet.className = 'act-sheet';
  sheet.hidden = true;
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', 'Activities');
  sheet.innerHTML = '<div class="act-t">Activities</div><div class="act-b"></div>';
  addClose(sheet, close);
  document.body.append(sheet);
}
let refreshT = 0;
let introWait = 5;
let introShown = false;
/** Per frame (main.ts): the button, the sheet's live numbers, the pin cleared on arrival. */
export function updActivities(dt: number) {
  if (!btn) {
    const row = document.getElementById('hxQuick');
    if (!row) return;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'actBtn';
    btn.className = 'sbtn act-btn';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-expanded', 'false');
    btn.title = 'Activities: jobs, robberies, car shop, food and first aid' + (isTouch ? '' : ' (Tab)');
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z" fill="currentColor"/></svg><span>Activities</span>';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleActivities();
    });
    row.append(btn);
    addEventListener('keydown', (e) => {
      if (S.mode !== 'play' || e.repeat) return;
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (e.code === 'Tab' || e.code === 'KeyI') {
        e.preventDefault();
        toggleActivities();
      } else if (e.code === 'Escape' && sheet && !sheet.hidden) close();
    });
  }
  btn.hidden = S.mode !== 'play';
  // One gentle first-session nudge; it never opens a menu or changes the player's map.
  if (!introShown && S.mode === 'play' && me()?.st === 'ACTIVE' && (introWait -= dt) <= 0) {
    introShown = true;
    try {
      if (!localStorage.getItem('abaddon.activities.hint.v1')) {
        hxFeed(isTouch ? 'Tap Activities for your next move and daily contracts.' : 'Open Activities (Tab) for your next move and daily contracts.');
        localStorage.setItem('abaddon.activities.hint.v1', '1');
      }
    } catch { /* Storage can be unavailable in private browsing. */ }
  }
  if (ACT.pin && d(ACT.pin.x, ACT.pin.z) < 18) {
    cwToast(`You are at the ${ACT.pin.label.toLowerCase()}. Open Activities to see what you can do here.`);
    clearPin();
  }
  if (sheet && !sheet.hidden && (refreshT -= dt) <= 0) {
    refreshT = 1;
    if (!sheet.contains(document.activeElement)) render();
  }
  // a glow on the button when something can be done right here (food, a pharmacy, a kit while hurt)
  const m = me();
  const can = !driving() && (!!foodHere('food') || !!foodHere('rx') || (m && m.kits > 0 && m.hp < m.max * 0.6));
  btn.classList.toggle('act-hot', !!can);
  void DRIVE;
}
/** Results of the health commands (citywar.ts onResult). */
export function healResult(c: any, r: any) {
  if (!r) return;
  if (!r.ok) return cwToast(r.why || 'Not now.');
  const a = r.a || {};
  if (c.t === 'eat') cwToast(`+${a.got} health. You have $${a.cash}.`);
  else if (c.k === 'buy') cwToast(`First-aid kit bought (${a.kits}/${CFG.kitMax}). Use it from Activities.`);
  else cwToast(`First aid: +${a.got} health. ${a.kits} kit${a.kits === 1 ? '' : 's'} left.`);
  render();
}
