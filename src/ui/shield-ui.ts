// W4: the shield buttons, beside the weapon slots (keys Q for the gun shield, Z for the combat shield), the buy rows in
// Activities, and the 'ouch' event (an attacker hurt by a combat shield). The authority decides everything; the
// buttons show what it says: owned or not, up (time left), recharging (time to ready) or ready.
import { SHIELDS } from '../conflict/shields';
import { CW } from '../conflict/citywar';
import { cwToast } from '../conflict/cwui';
import { S, player } from '../core/state';
import { FIGHTERS } from '../combat/fighters';
import { shieldClang, ouch } from '../combat/shields-fx';

const send = (c: any) => {
  if (CW.on && CW.link) CW.link.send(c);
};
const ICON = {
  // a riot shield: tall panel with a viewport
  g: '<svg viewBox="0 0 24 24"><path d="M6 2.5h12a1 1 0 0 1 1 1V18c0 1.8-3 3.5-7 3.5S5 19.8 5 18V3.5a1 1 0 0 1 1-1Z" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="8" y="5.5" width="8" height="3" rx="1" fill="currentColor"/><path d="M8 13h8" stroke="currentColor" stroke-width="1.6"/></svg>',
  // a round shield with a boss
  c: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="12" cy="12" r="2" fill="currentColor"/></svg>',
};
let bar: HTMLElement | null = null;
const btn: Record<string, HTMLButtonElement> = {};
let clock = { up: 0, rd: 0, on: '', at: 0, now: 0 };
let own = '';

function build() {
  if (bar) return true;
  const root = document.getElementById('gunHud');
  if (!root) return false;
  bar = document.createElement('div');
  bar.id = 'shBar';
  for (const w of ['g', 'c'] as const) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sh-b';
    b.dataset.w = w;
    b.title = `${SHIELDS[w].name} (${w === 'g' ? 'Q' : 'Z'})`;
    b.innerHTML = `<i class="sh-ring"></i>${ICON[w]}<b></b><em>${w === 'g' ? 'Q' : 'Z'}</em>`;
    b.hidden = true;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      press(w);
    });
    bar.appendChild(b);
    btn[w] = b;
  }
  root.prepend(bar);
  addEventListener('keydown', (e) => {
    if (S.mode !== 'play' || e.repeat || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (e.code === 'KeyQ') press('g');
    else if (e.code === 'KeyZ') press('c');
  });
  return true;
}
function press(w: 'g' | 'c') {
  if (!own.includes(w)) return cwToast(`You do not have a ${SHIELDS[w].name.toLowerCase()}. Buy one in Activities.`);
  const left = clock.up - nowA();
  send({ t: 'shield', k: clock.on === w && left > 0 ? 'down' : 'up', w });
}
const nowA = () => clock.now + (performance.now() / 1000 - clock.at);

/** citywar.ts, every frame: what the authority says about this player's shields. */
export function updShieldUi(v: any, me: any) {
  if (!build() || !bar) return;
  const d = me && me.shd;
  own = d ? d.own || '' : '';
  if (d) clock = { up: d.up || 0, rd: d.rd || 0, on: d.on || '', at: performance.now() / 1000, now: v.now };
  bar.hidden = !own || S.mode !== 'play' || !me || me.st !== 'ACTIVE';
  if (bar.hidden) return;
  const now = v.now;
  for (const w of ['g', 'c'] as const) {
    const b = btn[w];
    b.hidden = !own.includes(w);
    if (b.hidden) continue;
    const up = clock.on === w && now < clock.up;
    const cool = !up && now < clock.rd;
    const p = up ? (clock.up - now) / SHIELDS[w].up : cool ? 1 - (clock.rd - now) / (clock.rd - (clock.up || now) || 1) : 1;
    b.classList.toggle('up', up);
    b.classList.toggle('cool', cool);
    b.style.setProperty('--p', String(Math.max(0, Math.min(1, p))));
    (b.querySelector('b') as HTMLElement).textContent = up ? Math.ceil(clock.up - now) + 's' : cool ? Math.ceil(clock.rd - now) + 's' : '';
  }
}
/** Activities: rows to buy the shields not owned yet. */
export function shieldRows(row: (t: string, s: string, fn: () => void, cls?: string) => void, head: (t: string) => void, me: any) {
  const o = (me && me.shd && me.shd.own) || '';
  const missing = (['g', 'c'] as const).filter((w) => !o.includes(w));
  if (!missing.length) return;
  head('Shields');
  for (const w of missing) {
    const d = SHIELDS[w];
    const what = w === 'g' ? 'stops bullets from the front; they glance off' : 'stops punches and kicks; the attacker hurts their hand';
    row(`Buy the ${d.name.toLowerCase()}`, `$${d.cost.toLocaleString('en-US')} · ${what} · up ${d.up} s, recharge ${d.cool} s`, () => send({ t: 'shield', k: 'buy', w }), 'act-go');
  }
}
/** citywar.ts: results of the shield commands. */
export function shieldResult(c: any, r: any) {
  if (!r) return;
  if (!r.ok) return void (r.why && cwToast(r.why));
  if (c.k === 'buy') cwToast(`${SHIELDS[c.w as 'g' | 'c'].name} bought. Raise it with ${c.w === 'g' ? 'Q' : 'Z'} or its button by your weapons.`);
}
/** citywar.ts: someone hit a raised combat shield (the authority's word). Draw it unless it was drawn already. */
export function ouchEvent(e: any, me: string) {
  const a = e.a || {};
  const fight = (id: string) => (id === me ? player : FIGHTERS.find((f: any) => f.cw === id));
  const att = fight(a.id),
    tg = fight(a.on);
  if (!att) return;
  if ((att.ouchT || 0) > 1.2) return; // shown already (one's own strike, or the solo bots' predicted one)
  if (tg) shieldClang(att, tg, !!a.foot);
  else ouch(att, !!a.foot);
}
