// Weapon HUD (N15): the shooting interface, drawn in ABADDON's own look.
//
// - Weapon slots are round icon buttons with the weapon's silhouette and its key (1-4 on a keyboard).
// - The ammo panel is an angled glass card: silhouette of the weapon in hand, the round count big, the reserve small,
//   a pip for every round in the magazine (a bar for big magazines), the name, and the armour worn.
// - Reloading replaces the pips with a progress bar; an empty magazine turns the count red and says how to reload.
// - The reticle is shaped by the weapon class (ticks, a spread ring for the shotgun), opens with spread, turns red over
//   a target the aim assist would pick, and flashes an X on a hit (red on a kill).
// The HUD only shows state the game already has (kit, ammo, reload, armour durability); nothing here is decorative.
import './gunhud.css';

/** Side silhouettes, pointing right, in a 64 x 24 box (original drawings). */
export const WICON: Record<string, string> = {
  fists:
    'M22 8a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v8a5 5 0 0 1-5 5H27a5 5 0 0 1-5-5zM27 5v6h1V5zM32 5v6h1V5zM37 5v6h1V5zM22 12h9v2h-9z',
  knife: 'M6 10h14V7h2v3h30l8 2-8 2H22v3h-2v-3H6z',
  bat: 'M4 10h56a1.5 1.5 0 0 1 0 3H23v8h-4v-8H4a1.5 1.5 0 0 1 0-3z',
  pistol: 'M16 6h30v5h-6v2h-8l-1 3h-3l-1-3h-2l-4 8h-7l3-10z',
  smg: 'M14 8h30v1h10v2H44v2H34l1 9h-4l-1-9h-4l-1 7h-5l1-7H14zM5 9h9v2H7v2H5z',
  rifle: 'M2 9l12-2h26v1h12v1h10v2H52v1H40v1h-4l2 8h-4l-3-8h-4l-1 6h-5l1-6h-8L2 15zM18 5h16v2H18z',
  shotgun: 'M2 10l12-2h48v2h-6v2h-8v2H38v-2h-8v1h-6l-1 6h-5l1-6h-5L2 15z',
  sniper:
    'M2 10l12-1h20v1h29v2H34v1h-4v4h-4v-4h-2l-1 6h-5l1-6h-5L2 15zM17 4h18v3H17zM21 7h2v2h-2zM29 7h2v2h-2zM45 12h2l-3 8h-1.5zM46 12h2l3 8h-1.5z',
  launcher: 'M4 9h10l2-2h24v1h18v7H40v1h-8l1 6h-5l-1-6h-6l-2 4h-5l2-4H4zM18 4h8v3h-8zM44 16h10v3H44z',
};
/** Armour pieces, 16 x 16. */
const AICON: Record<string, string> = {
  head: 'M3 10a5 5 0 0 1 10 0v1H3zM2 11h12v2H2z',
  vest: 'M4 2h2l2 2 2-2h2l2 3v9H2V5z',
  suit: 'M5 2h6l4 3-2 3-2-1v7H5V7L3 8 1 5z',
  hands: 'M4 7V3h1.6v4h.8V2h1.6v5h.8V3h1.6v5h.8V5h1.6v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z',
  legs: 'M5 1h6v7l-1 7H6L5 8z',
  feet: 'M4 1h5v8l5 2v3H2v-3l2-1z',
};
const LOAD_ICON = 'M5 4V2h6v2h3v10H2V4zM6 4h4V3H6zM2 8h12v1H2z';
const svg = (d: string, w = 64, h = 24) => `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}" fill-rule="evenodd"/></svg>`;

export type GunHudState = {
  /** -1 fists, 0 melee, 1 sidearm, 2 primary */
  sel: number;
  /** weapon id per slot (melee, sidearm, primary) */
  slots: string[];
  names: Record<string, string>;
  cls: Record<string, string>;
  /** weapon in hand ('' = fists) */
  id: string;
  name: string;
  mag: number; // magazine size (0 = melee)
  m: number; // rounds in the magazine
  r: number; // reserve
  rel: number; // reload progress 0..1 (0 = not reloading)
  armor: { slot: string; name: string; p: number }[];
  load: { ok: boolean; label: string; armory: boolean };
  touch: boolean;
};

let root: HTMLElement, slotsEl: HTMLElement, card: HTMLElement, iconEl: HTMLElement, magEl: HTMLElement, resEl: HTMLElement;
let nameEl: HTMLElement, pipsEl: HTMLElement, relEl: HTMLElement, relBar: HTMLElement, hintEl: HTMLElement, armEl: HTMLElement;
let loadBtn: HTMLButtonElement, loadT: HTMLElement, controlsEl: HTMLElement;
let xh: HTMLElement, xhMark: HTMLElement;

function el(tag: string, cls: string, parent: HTMLElement, id = ''): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (id) e.id = id;
  parent.appendChild(e);
  return e;
}

/** Build the HUD once; slot taps and the loadout button call back into the game. */
export function buildGunHud(onSlot: (s: number) => void, onLoadout: () => void) {
  root = el('div', 'wh', document.body, 'gunHud');
  root.hidden = true;
  slotsEl = el('div', 'wh-slots', root, 'ghSlots');
  slotsEl.addEventListener('pointerdown', (e) => {
    const b = (e.target as HTMLElement).closest('[data-s]') as HTMLElement;
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    onSlot(Number(b.dataset.s));
  });
  loadBtn = el('button', 'wh-load', slotsEl, 'ghLoad') as HTMLButtonElement;
  loadBtn.type = 'button';
  loadBtn.innerHTML = svg(LOAD_ICON, 16, 16);
  loadT = el('b', '', loadBtn);
  loadBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  loadBtn.addEventListener('click', (e) => {
    e.preventDefault();
    onLoadout();
  });
  controlsEl = el('div', 'wh-controls', root, 'ghControls');
  controlsEl.setAttribute('aria-label', 'Weapon controls');
  card = el('div', 'wh-card', root);
  iconEl = el('div', 'wh-icon', card);
  const ammo = el('div', 'wh-ammo', card);
  magEl = el('b', '', ammo, 'ghMag');
  resEl = el('span', '', ammo, 'ghRes');
  nameEl = el('div', 'wh-name', card, 'ghName');
  pipsEl = el('div', 'wh-pips', card);
  relEl = el('div', 'wh-rel', card, 'ghRel');
  el('span', '', relEl).textContent = 'Reloading';
  relBar = el('i', '', relEl);
  hintEl = el('div', 'wh-hint', card);
  armEl = el('div', 'wh-arm', card, 'ghArmor');

  xh = el('div', 'rt', document.body, 'xhair');
  xh.hidden = true;
  for (let i = 0; i < 4; i++) el('i', 'rt-t', xh);
  el('b', 'rt-dot', xh);
  el('u', 'rt-ring', xh);
  xhMark = el('s', 'rt-x', xh);
  for (let i = 0; i < 4; i++) el('i', '', xhMark);
}

let slotKey = '',
  pipKey = '',
  iconKey = '',
  armKey = '';
const KEY_OF: Record<number, string> = { 0: '1', 1: '2', 2: '3', [-1]: '4' };

export function drawGunHud(show: boolean, s: GunHudState | null) {
  root.hidden = !show || !s;
  if (root.hidden || !s) return;
  root.classList.toggle('touch', s.touch);
  // slots: melee, sidearm, primary, fists (keys 1-4)
  const sk = s.slots.join(',') + '|' + s.sel;
  if (sk !== slotKey) {
    slotKey = sk;
    const order = [0, 1, 2, -1].filter((i) => i < 0 || s.slots[i]);
    const html = order
      .map((i) => {
        const id = i < 0 ? '' : s.slots[i];
        const ic = WICON[id] || WICON[s.cls[id]] || WICON.fists;
        const nm = i < 0 ? 'Fists' : s.names[id];
        return `<button type="button" data-s="${i}" class="wh-slot${i === s.sel ? ' on' : ''}" title="${nm}" aria-label="${nm}">${svg(ic)}<em>${KEY_OF[i]}</em></button>`;
      })
      .join('');
    // keep the loadout button (last child) in place
    slotsEl.querySelectorAll('.wh-slot').forEach((b) => b.remove());
    loadBtn.insertAdjacentHTML('beforebegin', html);
  }
  // the weapon in hand
  const cls = s.id ? s.cls[s.id] : 'fists';
  const ik = s.id || 'fists';
  if (ik !== iconKey) {
    iconKey = ik;
    iconEl.innerHTML = svg(WICON[s.id] || WICON[cls] || WICON.fists);
    card.classList.remove('swap');
    void card.offsetWidth; // restart the swap animation
    card.classList.add('swap');
  }
  nameEl.textContent = s.name;
  const gun = s.mag > 0;
  controlsEl.hidden = s.touch;
  controlsEl.textContent = gun
    ? '1–4 switch  ·  Left click / J fire  ·  Right click aim  ·  R reload  ·  B loadout'
    : '1–4 switch  ·  Left click / J strike  ·  Right click / K kick  ·  B loadout';
  card.classList.toggle('melee', !gun);
  if (gun) {
    magEl.textContent = String(s.m);
    resEl.textContent = '/' + s.r;
  } else {
    magEl.textContent = '';
    resEl.textContent = '';
  }
  const low = gun && s.m > 0 && s.m <= Math.ceil(s.mag * 0.25);
  const empty = gun && s.m === 0;
  card.classList.toggle('low', low);
  card.classList.toggle('empty', empty);
  // one pip per round (up to 30), else a bar
  const pk = gun ? s.mag + ':' + s.m : '';
  if (pk !== pipKey) {
    pipKey = pk;
    if (!gun) {
      pipsEl.innerHTML = '';
      pipsEl.classList.remove('bar');
    }
    else if (s.mag <= 30) {
      let h = '';
      for (let i = 0; i < s.mag; i++) h += `<i class="${i < s.m ? 'f' : ''}"></i>`;
      pipsEl.innerHTML = h;
      pipsEl.classList.remove('bar');
    } else {
      pipsEl.innerHTML = `<i class="f" style="width:${Math.round((100 * s.m) / s.mag)}%"></i>`;
      pipsEl.classList.add('bar');
    }
  }
  const rel = s.rel > 0;
  card.classList.toggle('reloading', rel);
  relBar.style.width = Math.round(s.rel * 100) + '%';
  hintEl.textContent = empty && !rel ? (s.r > 0 ? (s.touch ? 'Tap reload' : 'R  reload') : 'No ammo') : '';
  // armour: one icon per piece worn, its durability as a bar under it
  const ak = s.armor.map((a) => a.slot + Math.round(a.p * 20)).join(',');
  if (ak !== armKey) {
    armKey = ak;
    armEl.innerHTML = s.armor
      .map(
        (a) =>
          `<span title="${a.name} ${Math.round(a.p * 100)}%" class="${a.p <= 0 ? 'gone' : a.p < 0.3 ? 'weak' : ''}">${svg(AICON[a.slot] || AICON.vest, 16, 16)}<i style="width:${Math.round(a.p * 100)}%"></i></span>`,
      )
      .join('');
  }
  loadBtn.disabled = !s.load.ok;
  loadBtn.classList.toggle('armory', s.load.armory);
  loadBtn.title = s.load.armory ? 'Loadout (armory)' : 'Loadout';
  loadT.textContent = s.load.label;
}

/** The reticle: class shape, spread (px from the centre), target under it, hit and kill flashes. */
export function drawReticle(show: boolean, cls: string, gap: number, onTarget: boolean, hit: boolean, kill: boolean, ads: boolean) {
  xh.hidden = !show;
  if (!show) return;
  xh.dataset.c = cls;
  xh.style.setProperty('--gap', gap.toFixed(1) + 'px');
  xh.classList.toggle('tgt', onTarget);
  xh.classList.toggle('ads', ads);
  xhMark.className = 'rt-x' + (kill ? ' kill' : hit ? ' hit' : '');
}
