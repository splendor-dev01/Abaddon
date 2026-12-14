// W5: the grenade button beside the weapon slots (key M), with the number carried. The authority counts the
// grenades (bought at gun stores, kept with progress), flies each one and bursts it on its fuse.
import { S } from '../core/state';
import { cwToast } from '../conflict/cwui';
import { throwGrenade } from '../conflict/gunplay';

const ICON =
  '<svg viewBox="0 0 24 24"><ellipse cx="11" cy="14.5" rx="6" ry="7" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M6.5 12h9M6.5 16.5h9M11 7.5v14" stroke="currentColor" stroke-width="1.1" opacity=".7"/><rect x="8.5" y="4.5" width="5" height="3" rx=".8" fill="currentColor"/><path d="M13.5 5.5c3 0 4.5 1.5 4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="16.5" cy="3.6" r="1.6" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>';
let bar: HTMLElement | null = null,
  b: HTMLButtonElement | null = null;
let n = 0;
function build() {
  if (bar) return true;
  const root = document.getElementById('gunHud');
  if (!root) return false;
  bar = document.createElement('div');
  bar.id = 'fragBar';
  b = document.createElement('button');
  b.type = 'button';
  b.className = 'sh-b';
  b.title = 'Throw a frag grenade (M)';
  b.innerHTML = `${ICON}<b></b><em>M</em>`;
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    press();
  });
  bar.appendChild(b);
  root.prepend(bar);
  addEventListener('keydown', (e) => {
    if (S.mode !== 'play' || e.repeat || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (e.code === 'KeyM') press();
  });
  return true;
}
function press() {
  if (n <= 0) return cwToast('No grenades. Gun stores sell them.');
  const why = throwGrenade();
  if (why === null) return;
  if (why) cwToast(why);
  else if (b) (b.classList.remove('thr'), void b.offsetWidth, b.classList.add('thr'));
}
/** citywar.ts, every frame: the grenades this player carries (the authority's count). */
export function updFragUi(me: any) {
  if (!build() || !bar || !b) return;
  n = Math.max(0, Math.floor(Number(me && me.frag) || 0));
  bar.hidden = n <= 0 || S.mode !== 'play' || !me || me.st !== 'ACTIVE';
  (b.querySelector('b') as HTMLElement).textContent = '×' + n;
}
/** citywar.ts: the authority refused a throw (online, where the answer comes later). */
export function fragResult(c: any, r: any) {
  if (c.t === 'throw' && r && !r.ok && r.why && r.why !== 'too fast') cwToast(r.why);
}
