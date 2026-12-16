import { gameAudioOutput } from '../share/audio-bus';
// W9 on screen: a broke Hero's "Ask for help" button, and the people who walk up and hand over money. The authority
// (donate.ts) decides who may ask, how many people give and how much; this only shows it. Each 'give' event sends one
// passer-by (from the Hero's crowd if there is one, otherwise the nearest person on the street) over to the Hero:
// they walk up, hold out the money, the Hero's cash pops up by that amount with a coin sound, and they walk back.
import * as T from 'three';
import { camera } from '../core/renderer';
import { S, player } from '../core/state';
import { FIGHTERS } from '../combat/fighters';
import { sfxCtx } from '../combat/guns';
import { FAN_HOOK, PEDS } from '../crowds/peds';
import { pushOut } from '../world/collision';
import { groundAt } from '../world/district';
import { cwToast } from '../conflict/cwui';
import { feedLine } from './hud';
import { DRIVE } from '../vehicles/drive';

const send = (c: any) => DRIVE.send && DRIVE.send(c);
let btn: HTMLButtonElement | null = null;
let mine: any = null;
function build() {
  if (btn) return;
  btn = document.createElement('button');
  btn.id = 'donateBtn';
  btn.hidden = true;
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!mine) return;
    if (mine.on) send({ t: 'donate', k: 'stop' });
    else if (mine.why) cwToast(mine.why);
    else send({ t: 'donate', k: 'ask' });
  });
  document.body.appendChild(btn);
}
/** citywar.ts, every view: show the button to a broke Hero (or while people are giving). */
export function updDonateUi(me: any) {
  build();
  const d = me && me.dnv;
  mine = d || null;
  // shown while it is possible, or while it is going on; a Hero with money never sees it
  const show = !!d && S.mode === 'play' && (d.on || d.why === '' || /Destroyer|fighting|while ago/.test(d.why));
  btn!.hidden = !show;
  if (!show) return;
  const html = d.on
    ? `<b>People are giving</b><em>$${d.on.sum}</em>`
    : d.why
      ? `<b>Ask for help</b><em>${/Destroyer/.test(d.why) ? 'not with a Destroyer near' : /fighting/.test(d.why) ? 'not during a fight' : 'later'}</em>`
      : `<b>Broke? Ask for help</b><em>people on the street will give</em>`;
  if (btn!.innerHTML !== html) btn!.innerHTML = html;
  btn!.className = d.on ? 'on' : d.why ? 'off' : '';
}
export function donateResult(c: any, r: any) {
  if (!r.ok && r.why) cwToast(r.why);
}

/* ---------------------------------------------------------------- the people who give */
type Giver = { p: any; to: any; amt: number; t: number; done: boolean };
const GIVERS: Giver[] = [];
const who = (id: string) => ((player as any)?.cw === id ? player : FIGHTERS.find((f: any) => f.cw === id || f.netId === id)) as any;
function pickGiver(f: any) {
  let best: any = null,
    bd = 14; // close enough to walk over before the next one gives
  for (const p of PEDS as any[]) {
    if (p.give || p.hid || p.deadT > 0 || p.panic > 0 || p.wound || p.fight) continue;
    // someone already round the Hero (W7's crowd) first
    const d = Math.hypot(p.x - f.x, p.z - f.z) - (p.fan ? 20 : 0);
    if (d < bd) ((bd = d), (best = p));
  }
  return best;
}
/** citywar.ts: donate events. */
export function donateEvent(e: any) {
  const a = e.a || {};
  const f = who(e.by);
  const mineEv = f === player;
  if (a.st === 'give') {
    if (!f) return;
    const p = pickGiver(f);
    if (p) {
      if (p.fan) p.fan = null;
      p.give = { ph: Math.random() * 6.3, hand: 0 };
      p.free = true;
      p.fight = null;
      p.fleeT = 0;
      GIVERS.push({ p, to: f, amt: a.amt, t: 0, done: false });
    } else if (mineEv) pop(f, a.amt); // nobody in sight to walk over: the money still arrives
    return;
  }
  if (a.st === 'ask' && mineEv) feedLine('You ask the people on the street for help. Stay where you are.', 'h');
  if (a.st === 'done' && mineEv && e.m) feedLine(e.m + ' The city has your back.', 'h');
  if (a.st === 'scare') {
    for (const g of GIVERS) if (g.to === f) release(g, true);
    if (mineEv) cwToast(e.m);
  }
}
function release(g: Giver, run = false) {
  g.done = true;
  const p = g.p;
  p.give = null;
  p.free = true; // back to the sidewalk (peds.ts)
  if (run) {
    p.fleeT = 3 + Math.random() * 2;
    p.fx = g.to.x;
    p.fz = g.to.z;
  }
}
/** main.ts, every frame: givers walk up, hand it over, walk off. */
export function updDonate(dt: number) {
  if (!hooked && FAN_HOOK.pose) hook();
  for (let i = GIVERS.length - 1; i >= 0; i--) {
    const g = GIVERS[i];
    const p = g.p,
      f = g.to;
    if (g.done || !p.give || p.deadT > 0) {
      if (!g.done) release(g);
      GIVERS.splice(i, 1);
      continue;
    }
    g.t += dt;
    // a spot just in front of the Hero
    const a = (f.yaw || 0) + (i % 2 ? 0.5 : -0.5);
    const tx = f.x + Math.sin(a) * 1.25,
      tz = f.z + Math.cos(a) * 1.25;
    const dx = tx - p.x,
      dz = tz - p.z,
      d = Math.hypot(dx, dz);
    if (d > 0.25 && !p.give.at) {
      const sp = Math.min(d > 6 ? 3.2 : 1.9, d * 2);
      p.x += (dx / d) * sp * dt;
      p.z += (dz / d) * sp * dt;
      pushOut(p, 0.35);
      p.cv = sp;
      p.yaw = Math.atan2(dx, dz);
      if (g.t > 14) (f === player && pop(f, g.amt), release(g)); // could not get through: it still counts
      continue;
    }
    // there: hold the money out, then it is taken
    if (!p.give.at) p.give.at = g.t;
    p.cv = 0;
    p.yaw = Math.atan2(f.x - p.x, f.z - p.z);
    const k = g.t - p.give.at;
    p.give.hand = Math.min(1, k * 3);
    if (k > 0.8 && !p.give.paid) {
      p.give.paid = 1;
      if (f === player) pop(f, g.amt);
      coin(f);
    }
    if (k > 1.5) release(g);
  }
}
// the hand held out (FAN_HOOK carries the pose so peds.ts stays unaware of this file). Installed on the first frame:
// at load time peds.ts may not have run yet (this file is reached through an import cycle).
let hooked = false;
function hook() {
  hooked = true;
  const prev = FAN_HOOK.pose;
  FAN_HOOK.pose = (p: any, h: any, side: T.Vector3) => {
    if (p.give) {
      if (p.give.hand > 0 && p.cv < 0.6) {
        h.addWorldRot('RightArm', side, -1.25 * p.give.hand);
        h.addWorldRot('RightForeArm', side, -0.35 * p.give.hand);
        h.addWorldRot('Spine', side, 0.08 * p.give.hand);
      }
      return;
    }
    prev && prev(p, h, side);
  };
}

/* ---------------------------------------------------------------- +$ over the Hero, and the coin */
const _v = new T.Vector3();
function pop(f: any, amt: number) {
  _v.set(f.x, groundAt(f.x, f.z) + 2.2, f.z).project(camera);
  const el = document.createElement('div');
  el.className = 'giftPop';
  el.textContent = `+$${amt}`;
  const on = _v.z < 1 && Math.abs(_v.x) < 1 && Math.abs(_v.y) < 1;
  el.style.left = (on ? (_v.x * 0.5 + 0.5) * innerWidth : innerWidth / 2).toFixed(0) + 'px';
  el.style.top = (on ? (-_v.y * 0.5 + 0.5) * innerHeight : innerHeight * 0.4).toFixed(0) + 'px';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1600);
}
function coin(f: any) {
  const c = sfxCtx();
  if (!c || !player) return;
  const dist = Math.hypot(f.x - player.x, f.z - player.z);
  if (dist > 40) return;
  const g0 = 0.16 * (1 - dist / 40);
  const t = c.currentTime;
  for (const [fq, at] of [
    [1568, 0],
    [2093, 0.07],
  ]) {
    const o = c.createOscillator(),
      g = c.createGain();
    o.type = 'triangle';
    o.frequency.value = fq;
    g.gain.setValueAtTime(0, t + at);
    g.gain.linearRampToValueAtTime(g0, t + at + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, t + at + 0.35);
    o.connect(g).connect(gameAudioOutput(c));
    o.start(t + at);
    o.stop(t + at + 0.4);
  }
}
export const DONATE_DEBUG = { GIVERS };
