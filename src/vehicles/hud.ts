// Driving HUD: speed (km/h), gear and engine speed while at the wheel; on foot, the "F · Get in" prompt on keyboards
// (touch screens get a Get in button from ui/controls.ts) and short messages ("Slow down to get out").
import { isTouch } from '../core/util';
import { S } from '../core/state';
import { BRK, DRIVE, driving } from './drive';
import { forwardSpeed } from './sim';
import { CLASSES } from './specs';
import { CFG } from '../conflict/rules';
import { DRIFT, SIG } from './fx';

let brk: HTMLElement, brkM: HTMLElement, brkZ: HTMLElement, brkT: HTMLElement, heat: HTMLElement, plate: HTMLElement;
let hud: HTMLElement, spd: HTMLElement, gear: HTMLElement, rpm: HTMLElement, prompt: HTMLElement, cond: HTMLElement, condI: HTMLElement, drift: HTMLElement, ind: HTMLElement;
function build() {
  hud = document.createElement('div');
  hud.id = 'vehHud';
  hud.hidden = true;
  hud.innerHTML =
    '<div><div class="vr"><i></i></div><div class="vs">0</div></div><div class="vu">km/h</div><div class="vg">1</div>' +
    '<div class="vc" title="Condition"><b>Condition</b><span><i></i></span></div><div class="vi"><i class="l">◀</i><i class="r">▶</i></div>';
  spd = hud.querySelector('.vs')!;
  gear = hud.querySelector('.vg')!;
  rpm = hud.querySelector('.vr i')!;
  cond = hud.querySelector('.vc')!;
  condI = hud.querySelector('.vc span i')!;
  ind = hud.querySelector('.vi')!;
  drift = document.createElement('div');
  drift.id = 'vehDrift';
  drift.hidden = true;
  prompt = document.createElement('div');
  prompt.id = 'vehPrompt';
  prompt.hidden = true;
  // V3: the break-in timing bar, police attention, the plate of the car being driven
  brk = document.createElement('div');
  brk.id = 'vehBrk';
  brk.hidden = true;
  brk.innerHTML = '<div class="bt"></div><div class="bb"><i class="bz"></i><i class="bm"></i></div><div class="bh"></div>';
  brkM = brk.querySelector('.bm')!;
  brkZ = brk.querySelector('.bz')!;
  brkT = brk.querySelector('.bt')!;
  heat = document.createElement('div');
  heat.id = 'vehHeat';
  heat.hidden = true;
  plate = document.createElement('div');
  plate.className = 'vp';
  hud.append(plate);
  document.body.append(hud, prompt, drift, brk, heat);
}
let lastS = -1,
  lastG = '',
  lastP = '',
  lastC = -1,
  lastD = '',
  lastI = -1;
export function updVehHud() {
  if (!hud) build();
  const on = S.mode === 'play' && driving() && DRIVE.phase === 'drive';
  if (hud.hidden === on) hud.hidden = !on;
  if (on) {
    const c = DRIVE.car!;
    const kmh = Math.round(Math.abs(forwardSpeed(c.st)) * 3.6);
    if (kmh !== lastS) spd.textContent = String((lastS = kmh));
    const g = c.st.gear < 0 ? 'R' : kmh < 1 && c.st.gear === 1 ? 'N' : String(c.st.gear);
    if (g !== lastG) gear.textContent = lastG = g;
    rpm.style.width = Math.min(100, (c.st.rpm / c.spec.redline) * 100).toFixed(0) + '%';
    const cv = Math.round(c.cond);
    if (cv !== lastC) {
      lastC = cv;
      condI.style.width = cv + '%';
      cond.className = 'vc' + (cv < 25 ? ' bad' : cv < 60 ? ' warn' : '');
      cond.title = `Condition ${cv}%`;
    }
    const blink = S.time % 0.75 < 0.4 ? SIG.ind : 0;
    if (blink !== lastI) {
      lastI = blink;
      ind.className = 'vi' + (blink === 1 || blink === 3 ? ' L' : '') + (blink === 2 || blink === 3 ? ' R' : '');
    }
  }
  // break-in
  const bOn = !!BRK.slot && S.mode === 'play';
  if (brk.hidden === bOn) brk.hidden = !bOn;
  if (bOn) {
    brkM.style.left = (BRK.x * 100).toFixed(1) + '%';
    brkZ.style.left = (BRK.zone[0] * 100).toFixed(1) + '%';
    brkZ.style.width = ((BRK.zone[1] - BRK.zone[0]) * 100).toFixed(1) + '%';
    brk.className = BRK.flash > 0 ? 'good' : BRK.flash < 0 ? 'bad' : '';
    const pins = '●'.repeat(BRK.hits) + '○'.repeat(Math.max(0, BRK.need - BRK.hits));
    brkT.textContent = BRK.done
      ? `Nearly there… ${Math.max(0, BRK.wait - BRK.t).toFixed(1)} s`
      : `${isTouch ? 'Tap the car button' : 'Press F'} with the marker in the green · ${pins}${BRK.noise ? ' · noise ' + BRK.noise : ''}`;
    (brk.querySelector('.bh') as HTMLElement).textContent = BRK.spec ? BRK.spec.name : '';
  }
  // police attention
  const h = S.mode === 'play' ? DRIVE.heat : 0;
  if (heat.hidden === h > 0) heat.hidden = !(h > 0);
  if (h > 0) {
    const d = DRIVE.desc;
    let t = 'Police attention ' + '★'.repeat(h) + '☆'.repeat(5 - h) + (DRIVE.inSight ? ' · in sight' : ' · searching');
    if (d) {
      const what = d.foot ? 'on foot' : `${d.color === -2 ? 'resprayed' : colourName(d.color)} ${CLASSES[d.cls] ? CLASSES[d.cls].name : d.cls}${d.plate ? ', ' + d.plate : ''}`;
      t += `\nWanted: ${what}. Last seen ${d.where || 'in Midtown'}${d.dir ? ', heading ' + d.dir : ''}.`;
    }
    if (heat.textContent !== t) heat.textContent = t;
  }
  if (on) {
    const c = DRIVE.car!;
    const pt = c.plate ? c.plate + (c.stolen ? ' · stolen' : '') : '';
    if (plate.textContent !== pt) plate.textContent = pt;
  }
  // drift: the running score while sliding, then the result for a moment
  let d = '';
  if (on && DRIFT.pts >= 1) d = `<b>Drift</b> ${Math.round(DRIFT.pts).toLocaleString()} <i>×${DRIFT.mult}</i>`;
  else if (DRIFT.lastT > 0 && DRIFT.last > 0) d = DRIFT.lost ? `<b>Drift lost</b> <s>${DRIFT.last.toLocaleString()}</s>` : `<b>Drift</b> +${DRIFT.last.toLocaleString()}${DRIFT.last >= DRIFT.best ? ' <i>best</i>' : ''}`;
  if (d !== lastD) {
    lastD = d;
    drift.innerHTML = d;
    drift.hidden = !d;
  }
  // prompt: a message first, else how to get in (keyboard players)
  let p = '';
  if (DRIVE.msgT > 0) p = DRIVE.msg;
  else if (on && DRIVE.garage)
    p =
      DRIVE.garage.name +
      ': ' +
      (DRIVE.garage.price ? (isTouch ? '' : 'R · ') + `repair about ${DRIVE.garage.price} credits · ` : '') +
      (isTouch ? '' : 'P · ') +
      `respray ${CFG.respray} credits`;
  else if (!isTouch && S.mode === 'play' && DRIVE.phase === 'foot' && DRIVE.near && !DRIVE.busy()) p = 'F · ' + DRIVE.near.label;
  else if (!isTouch && on && keysHintLeft() && Math.hypot(DRIVE.car!.st.vx, DRIVE.car!.st.vz) < 0.5 && S.time % 12 < 4) p = 'F get out · V camera · L lights · H horn · Space handbrake · Q/E indicators · X hazards' + (DRIVE.car!.spec.id === 'police' ? ' · G siren' : '');
  if (p !== lastP) {
    lastP = p;
    prompt.textContent = p;
    prompt.hidden = !p;
  }
}

/** The driving keys are shown during the first three drives only (then they are known; Settings lists them). */
let drivesCounted = false;
function keysHintLeft() {
  try {
    const n = +(localStorage.getItem('abaddon.drivehints') || 0);
    if (!drivesCounted) {
      drivesCounted = true;
      localStorage.setItem('abaddon.drivehints', String(n + 1));
    }
    return n < 3;
  } catch (e) {
    return true;
  }
}
/** A witness's word for a paint colour (the nearest of the common ones). */
const COLOURS: [string, number][] = [
  ['black', 0x141414], ['white', 0xeeeeee], ['silver', 0xb8bcc2], ['grey', 0x6e7a86], ['dark blue', 0x1d2a4a], ['blue', 0x2a5bd7],
  ['red', 0xb01818], ['dark red', 0x5a1010], ['green', 0x1d4d2b], ['yellow', 0xf2b705], ['brown', 0x5a3d26], ['beige', 0xcab89a],
];
export function colourName(c: number) {
  if (c < 0) return '';
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  let best = '', bd = 1e9;
  for (const [n, k] of COLOURS) {
    const d = (r - ((k >> 16) & 255)) ** 2 + (g - ((k >> 8) & 255)) ** 2 + (b - (k & 255)) ** 2;
    if (d < bd) (bd = d), (best = n);
  }
  return best;
}
