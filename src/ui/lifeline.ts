import { gameAudioOutput } from '../share/audio-bus';
// W3: buy your way back into a fight. Two controls beside the health bar (one tap each, also keys U and Y):
//   Refill: health back to full on the spot, priced by what is missing, with a cooldown.
//   Spare life: held (up to CFG.lifeMax); at 0 health the authority spends it and you get back up.
// The authority decides everything (rules.ts refill / buyLife / damage); this file only shows prices, the cooldown
// and the lives held, sends the request, and plays the get-back-up moment when a 'life' event arrives.
import * as T from 'three';
import { CFG, refillPrice } from '../conflict/rules';
import { CW } from '../conflict/citywar';
import { cwToast } from '../conflict/cwui';
import { S } from '../core/state';
import { scene } from '../core/renderer';
import { sfxCtx } from '../combat/guns';

const send = (c: any) => {
  if (CW.on && CW.link) CW.link.send(c);
};
let box: HTMLElement | null = null,
  rf: HTMLButtonElement,
  lv: HTMLButtonElement;
let coolLeft = 0,
  lastRefAt = NaN;
export const LIFE = { price: 0, lives: 0, cool: 0, shown: false };

function build() {
  if (box) return;
  box = document.createElement('div');
  box.id = 'hxLife';
  box.innerHTML =
    `<button type="button" id="hxRefill" class="lf-rf" title="Refill health (U)"><i class="lf-cd"></i><span class="lf-ic">+</span><b id="hxRefP">$0</b></button>` +
    `<button type="button" id="hxLives" class="lf-lv" title="Buy a spare life (Y)"><span class="lf-ht">♥</span><b id="hxLivN">0</b><small id="hxLivP"></small></button>`;
  const vit = document.querySelector('.hx-vit');
  if (vit) vit.appendChild(box);
  else {
    box.classList.add('float');
    document.body.appendChild(box);
  }
  rf = box.querySelector('#hxRefill') as HTMLButtonElement;
  lv = box.querySelector('#hxLives') as HTMLButtonElement;
  const stop = (e: Event) => e.stopPropagation();
  for (const b of [rf, lv]) {
    b.addEventListener('pointerdown', stop);
    b.addEventListener('touchstart', stop, { passive: true });
  }
  rf.addEventListener('click', () => send({ t: 'life', k: 'refill' }));
  lv.addEventListener('click', () => send({ t: 'life', k: 'buy' }));
  addEventListener('keydown', (e) => {
    if (S.mode !== 'play' || e.repeat || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (e.code === 'KeyU') send({ t: 'life', k: 'refill' });
    else if (e.code === 'KeyY') send({ t: 'life', k: 'buy' });
  });
}

/** citywar.ts, every view and every frame: this player's health, cash, lives and refill clock. */
export function updLifeline(v: any, me: any, dt: number) {
  build();
  if (!box || !me) return;
  const on = S.mode === 'play' && me.st === 'ACTIVE';
  box.hidden = !on;
  if (!on) return;
  if (me.refAt !== lastRefAt) {
    lastRefAt = me.refAt;
    coolLeft = Math.max(0, CFG.refillCool - (v.now - (me.refAt ?? -1e9)));
  } else coolLeft = Math.max(0, coolLeft - dt);
  const hurt = me.hp < me.max - 0.5;
  const price = refillPrice(me.hp, me.max);
  const f = me.hp / me.max;
  LIFE.price = price;
  LIFE.lives = me.lives || 0;
  LIFE.cool = coolLeft;
  rf.hidden = !hurt;
  (box.querySelector('#hxRefP') as HTMLElement).textContent = coolLeft > 0 ? Math.ceil(coolLeft) + 's' : '$' + price;
  rf.style.setProperty('--p', String(coolLeft > 0 ? 1 - coolLeft / CFG.refillCool : 1));
  rf.classList.toggle('cool', coolLeft > 0);
  rf.classList.toggle('poor', (me.cash || 0) < price);
  rf.classList.toggle('urgent', hurt && f <= 0.35 && coolLeft <= 0);
  const n = me.lives || 0;
  (box.querySelector('#hxLivN') as HTMLElement).textContent = String(n);
  (box.querySelector('#hxLivP') as HTMLElement).textContent = n < CFG.lifeMax ? '+$' + CFG.lifeCost : '';
  // the spare-life chip only when it means something: you hold lives, or you are badly hurt and could buy one
  lv.hidden = !(n > 0 || f <= 0.5);
  lv.classList.toggle('full', n >= CFG.lifeMax);
  lv.classList.toggle('none', n === 0);
  lv.classList.toggle('poor', n < CFG.lifeMax && (me.cash || 0) < CFG.lifeCost);
  LIFE.shown = true;
}

/** citywar.ts: results of the 'life' commands. */
export function lifeResult(c: any, r: any) {
  if (!r) return;
  if (!r.ok) return cwToast(r.why || 'Not now.');
  const a = r.a || {};
  if (c.k === 'refill') {
    cwToast(`Health refilled: +${a.got} for $${a.price}.`);
    healChime(false);
    flash('refill');
  } else {
    cwToast(`Spare life bought (${a.lives}/${CFG.lifeMax}). At 0 health you get back up.`);
    healChime(true);
    lv.classList.remove('got');
    void lv.offsetWidth;
    lv.classList.add('got');
  }
}

/* ---------------------------------------------------------------- the get-back-up moment */
type Burst = { g: T.Group; t: number; ring: T.Mesh; col: T.Mesh; x: number; z: number };
const bursts: Burst[] = [];
const ringGeo = new T.RingGeometry(0.55, 0.75, 48);
const colGeo = new T.CylinderGeometry(0.75, 0.75, 3.2, 32, 1, true);
/** citywar.ts: a 'life' event. Everyone near sees the burst; the player who got back up also gets the screen moment. */
export function lifeEvent(e: any, mine: boolean) {
  const x = e.x,
    z = e.z;
  if (Number.isFinite(x) && Number.isFinite(z)) {
    const g = new T.Group();
    const rm = new T.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.95, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending });
    const ring = new T.Mesh(ringGeo, rm);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    const cm = new T.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.26, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending });
    const col = new T.Mesh(colGeo, cm);
    col.position.y = 1.6;
    g.add(ring, col);
    g.position.set(x, 0, z);
    scene.add(g);
    bursts.push({ g, t: 0, ring, col, x, z });
  }
  if (mine) {
    flash('life');
    healChime(true);
    const left = e.a && Number.isFinite(e.a.left) ? e.a.left : 0;
    cwToast(left ? `Spare life used: back up. ${left} left.` : 'Spare life used: back up. You have none left; buy another before the next one.');
  }
}
/** main loop: the bursts rise and fade over 1.4 s. */
export function updLifeFx(dt: number) {
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i];
    b.t += dt;
    const k = b.t / 1.4;
    const s = 1 + k * 3.2;
    b.ring.scale.set(s, s, 1);
    (b.ring.material as T.MeshBasicMaterial).opacity = Math.max(0, 0.95 * (1 - k));
    b.col.scale.set(1 - k * 0.6, 1 + k * 0.8, 1 - k * 0.6);
    (b.col.material as T.MeshBasicMaterial).opacity = Math.max(0, 0.26 * (1 - k) * Math.min(1, b.t * 6));
    if (k >= 1) {
      scene.remove(b.g);
      (b.ring.material as T.Material).dispose();
      (b.col.material as T.Material).dispose();
      bursts.splice(i, 1);
    }
  }
}
let fl: HTMLElement | null = null;
function flash(kind: 'life' | 'refill') {
  if (!fl) {
    fl = document.createElement('div');
    fl.id = 'lifeFlash';
    fl.innerHTML = '<b></b>';
    document.body.appendChild(fl);
  }
  fl.className = '';
  (fl.firstChild as HTMLElement).textContent = kind === 'life' ? 'BACK UP' : '';
  void fl.offsetWidth;
  fl.className = 'go ' + kind;
}
/** A rising two-note chime (a bigger one for a life): synthesized with the Web Audio API. */
function healChime(big: boolean) {
  const c = sfxCtx();
  if (!c) return;
  const t0 = c.currentTime + 0.01;
  const notes = big ? [523.25, 659.25, 783.99, 1046.5] : [659.25, 987.77];
  notes.forEach((f, i) => {
    const o = c.createOscillator(),
      g = c.createGain();
    o.type = 'triangle';
    o.frequency.value = f;
    const t = t0 + i * 0.085;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(big ? 0.16 : 0.12, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + (big ? 0.9 : 0.5));
    o.connect(g).connect(gameAudioOutput(c));
    o.start(t);
    o.stop(t + 1);
  });
}
