// Driving HUD: speed (km/h), gear and engine speed while at the wheel; on foot, the "F · Get in" prompt on keyboards
// (touch screens get a Get in button from ui/controls.ts) and short messages ("Slow down to get out").
import { isTouch } from '../core/util';
import { S } from '../core/state';
import { DRIVE, driving } from './drive';
import { forwardSpeed } from './sim';

let hud: HTMLElement, spd: HTMLElement, gear: HTMLElement, rpm: HTMLElement, prompt: HTMLElement;
function build() {
  hud = document.createElement('div');
  hud.id = 'vehHud';
  hud.hidden = true;
  hud.innerHTML = '<div><div class="vr"><i></i></div><div class="vs">0</div></div><div class="vu">km/h</div><div class="vg">1</div>';
  spd = hud.querySelector('.vs')!;
  gear = hud.querySelector('.vg')!;
  rpm = hud.querySelector('.vr i')!;
  prompt = document.createElement('div');
  prompt.id = 'vehPrompt';
  prompt.hidden = true;
  document.body.append(hud, prompt);
}
let lastS = -1,
  lastG = '',
  lastP = '';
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
  }
  // prompt: a message first, else how to get in (keyboard players)
  let p = '';
  if (DRIVE.msgT > 0) p = DRIVE.msg;
  else if (!isTouch && S.mode === 'play' && DRIVE.phase === 'foot' && DRIVE.near && !DRIVE.busy()) p = 'F · ' + DRIVE.near.label;
  else if (!isTouch && on && Math.hypot(DRIVE.car!.st.vx, DRIVE.car!.st.vz) < 0.5 && S.time % 12 < 4) p = 'F get out · V camera · L lights · H horn · Space handbrake';
  if (p !== lastP) {
    lastP = p;
    prompt.textContent = p;
    prompt.hidden = !p;
  }
}
