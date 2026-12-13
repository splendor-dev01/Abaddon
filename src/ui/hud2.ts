// HUD v2: the compact, mobile-first HUD (docs/design/ABADDON_UI_REDESIGN.md).
// Top left: the balance in gold dollars, a slim health bar (with a damage-lag trail) and the skill pip; below them a
// short feed of what just happened, each line fading out on its own. Top centre: the score chip (the old control
// bar, made small) and, under it, the objective as a ticker that shows when it changes and on a tap of the chip.
// Top right: minimap, Clip and one Menu button that holds World, Wardrobe, Settings, Recruit, Chat and Map.
// It only shows state the game already has (balance from the authority's view, health from the player); every
// control opens something real. The older panels it replaces are hidden by `body.hud2`, not deleted: their code still
// runs and Settings → "Classic HUD" brings them back.
import { S, player } from '../core/state';

export const HX = {
  cash: null as number | null, // from the City War view (server-authoritative balance)
  wanted: false,
  objective: '',
  kind: '',
  on: localStorage.getItem('abaddon.hud') !== 'classic',
};
const $ = (id: string) => document.getElementById(id) as HTMLElement;
let built = false;
let shownCash = 0,
  fromCash = 0,
  toCash = 0,
  cashT = 1,
  lagHp = 1,
  lagHold = 0,
  objKey = '',
  objT = 0;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Money amounts in any message become dollars: "240 credits" -> "$240". */
export function dollars(s: string) {
  return String(s).replace(/(\d[\d,]*)\s+credits?\b/g, (_, n) => '$' + n);
}
const fmt = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

export function buildHud2() {
  if (built) return;
  built = true;
  document.body.classList.toggle('hud2', HX.on);
  const hud = $('hud');
  const tl = document.createElement('div');
  tl.className = 'hx-tl';
  tl.innerHTML =
    `<div class="hx-cash" id="hxCash" hidden><b id="hxCashN">$0</b><i id="hxDelta" aria-hidden="true"></i></div>` +
    `<div class="hx-vit"><div class="hx-hp" role="meter" aria-label="Health" id="hxHpM"><i class="lag" id="hxHpLag"></i><i id="hxHp"></i></div>` +
    `<span class="hx-sk" id="hxSk" title="Skill (E)"></span></div>` +
    `<div class="hx-want" id="hxWant" hidden>Wanted</div>` +
    `<ul class="hx-feed" id="hxFeed" aria-live="polite"></ul>`;
  hud.appendChild(tl);
  const obj = document.createElement('div');
  obj.className = 'hx-obj';
  obj.id = 'hxObj';
  obj.innerHTML = `<small id="hxObjK"></small><span id="hxObjT"></span>`;
  hud.appendChild(obj);
  // the score chip is the old control bar: a tap shows the objective again
  const ctl = hud.querySelector('.ctl') as HTMLElement;
  ctl?.addEventListener('click', () => showObj(true));
  // menu: the old button row becomes the menu sheet
  const btns = hud.querySelector('.mm .btns') as HTMLElement;
  const menu = $('hxMenu');
  btns.classList.add('hx-sheet');
  btns.setAttribute('role', 'menu');
  const extra = (id: string, label: string, fn: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sbtn';
    b.id = id;
    b.textContent = label;
    b.addEventListener('click', fn);
    btns.appendChild(b);
  };
  extra('hxChat', 'Chat & feed', () => document.body.classList.toggle('hx-chat'));
  extra('hxBig', 'Map', () => $('mini').classList.toggle('big'));
  const close = () => {
    btns.classList.remove('open');
    menu.setAttribute('aria-expanded', 'false');
  };
  menu.addEventListener('click', (e) => {
    e.stopPropagation();
    const o = !btns.classList.contains('open');
    btns.classList.toggle('open', o);
    menu.setAttribute('aria-expanded', String(o));
  });
  btns.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button')) close();
  });
  document.addEventListener('pointerdown', (e) => {
    if (!(e.target as HTMLElement).closest('.mm')) close();
  });
}

export function setHudClassic(classic: boolean) {
  HX.on = !classic;
  localStorage.setItem('abaddon.hud', classic ? 'classic' : 'v2');
  document.body.classList.toggle('hud2', HX.on);
}

/** A line in the short feed: it slides in and fades out by itself. */
export function hxFeed(text: string, side = '') {
  const ul = document.getElementById('hxFeed');
  if (!ul) return;
  const li = document.createElement('li');
  li.className = side === 'h' || side === 'v' ? side : '';
  li.textContent = dollars(text);
  ul.appendChild(li);
  while (ul.children.length > 3) ul.firstElementChild!.remove();
  setTimeout(() => li.remove(), 5600);
}

function showObj(force = false) {
  const t = HX.objective;
  if (!t) return;
  $('hxObjK').textContent = HX.kind || 'Objective';
  $('hxObjT').textContent = t;
  const o = $('hxObj');
  o.classList.remove('show');
  void o.offsetWidth; // restart the slide-in
  o.classList.add('show');
  objT = force ? 5 : 6.5;
}

export function updHud2(dt: number) {
  if (!built || !HX.on || S.mode !== 'play') return;
  // balance: counts up or down to the new value; a gain or a loss floats next to it
  if (HX.cash != null) {
    const c = $('hxCash');
    if (c.hidden) {
      c.hidden = false;
      shownCash = fromCash = toCash = HX.cash;
      $('hxCashN').textContent = fmt(HX.cash);
    }
    if (HX.cash !== toCash) {
      const d = HX.cash - toCash;
      fromCash = shownCash;
      toCash = HX.cash;
      cashT = reduce ? 1 : 0;
      const dl = $('hxDelta');
      dl.textContent = (d > 0 ? '+' : '−') + fmt(Math.abs(d));
      dl.className = d > 0 ? 'up' : 'down';
      void dl.offsetWidth;
      dl.classList.add('go');
      c.classList.remove('bump');
      void c.offsetWidth;
      c.classList.add('bump');
    }
    if (cashT < 1) {
      cashT = Math.min(1, cashT + dt / 0.7);
      const e = 1 - Math.pow(1 - cashT, 3);
      shownCash = fromCash + (toCash - fromCash) * e;
      $('hxCashN').textContent = fmt(shownCash);
    }
  }
  // health, with a trail that catches up a moment after a hit
  if (player) {
    const f = Math.max(0, Math.min(1, player.hp / player.max));
    if (f < lagHp) {
      if ((lagHold -= dt) <= 0) lagHp = Math.max(f, lagHp - dt * 0.9);
    } else {
      lagHp = f;
      lagHold = 0.45;
    }
    $('hxHp').style.transform = `scaleX(${f})`;
    $('hxHpLag').style.transform = `scaleX(${lagHp})`;
    const m = $('hxHpM');
    m.className = 'hx-hp' + (f <= 0.25 ? ' low' : f <= 0.5 ? ' mid' : '');
    m.setAttribute('aria-valuenow', String(Math.round(f * 100)));
    const sk = $('hxSk');
    const ready = !(player.skillCd > 0);
    sk.classList.toggle('ready', ready);
    sk.style.setProperty('--p', String(ready ? 1 : 1 - Math.min(1, player.skillCd / 7)));
  }
  $('hxWant').hidden = !HX.wanted;
  // objective ticker: shows when the objective changes, then gets out of the way
  const key = HX.kind + '|' + HX.objective;
  if (key !== objKey) {
    objKey = key;
    showObj();
  }
  if (objT > 0 && (objT -= dt) <= 0) $('hxObj').classList.remove('show');
}
