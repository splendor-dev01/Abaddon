// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { shieldClang, shieldFace } from './shields-fx';
import { S, shake } from '../core/state';
import { $, HERO, VILL } from '../core/util';
import { hitPeds, lastFight } from '../crowds/peds';
import { TS, inDist } from '../data/nyc';
import { netHit } from '../net/multiplayer';
import { feedLine } from '../ui/hud';
import { pushOut } from '../world/collision';
import { MON_R } from '../world/coreMarker';
import { onLand } from '../world/land';
import { FAULT_C, bloodBurst, bloodPool, flashHurt, popup, ring, sparkBurst } from './effects';
import { FIGHTERS } from './fighters';
import { blowSound, impactFlash, swingSound } from './meleefx';
/* attacks */
export const ATK = {
  p1: { dur: 0.36, hit: 0.13, dmg: 12, rng: 2.1, arc: 0.35, kn: 3.4, lunge: 2.6 },
  p2: { dur: 0.36, hit: 0.13, dmg: 12, rng: 2.1, arc: 0.35, kn: 3.4, lunge: 2.6 },
  k: { dur: 0.52, hit: 0.2, dmg: 20, rng: 2.4, arc: 0.3, kn: 7, lunge: 3.6 },
  s: { dur: 0.64, hit: 0.26, dmg: 18, rad: 7.5, kn: 10, lunge: 0 },
  b1: { dur: 0.66, hit: 0.36, dmg: 7, rng: 2.1, arc: 0.3, kn: 2.6, lunge: 1.4 },
  b2: { dur: 0.74, hit: 0.4, dmg: 10, rng: 2.3, arc: 0.3, kn: 4.4, lunge: 2 },
  // close-range strikes: an elbow (short, hard, inside a punch's reach) and a headbutt (closest, hardest)
  e: { dur: 0.44, hit: 0.17, dmg: 16, rng: 1.75, arc: 0.4, kn: 4.2, lunge: 2.0 },
  h: { dur: 0.52, hit: 0.24, dmg: 22, rng: 1.45, arc: 0.5, kn: 5.2, lunge: 2.4 },
  // W2: the hook, third blow of the chain (jab, cross, hook, roundhouse): the arm bent at ninety degrees, the hips and
  // shoulders whipping it round into the side of the head
  hk: { dur: 0.42, hit: 0.17, dmg: 15, rng: 2.0, arc: 0.4, kn: 4.6, lunge: 2.2 },
};
export const ACODE = { p1: 1, p2: 2, k: 3, s: 4, b1: 1, b2: 3, e: 5, h: 6, hk: 7 },
  KFROM = [null, 'p1', 'p2', 'k', 's', 'e', 'h', 'hk'];
export function startAttack(f, k, visualOnly?) {
  // W4: still hurting from a combat shield: no new blow
  if (!visualOnly && (f.ouchT || 0) > 0) return;
  const d = ATK[k];
  Object.assign(lastFight, { x: f.x, z: f.z, t: S.time });
  f.atk = { k, t: 0, done: !!visualOnly, d };
  if (k !== 's') swingSound(k, f.x, f.z);
  if (!visualOnly && d.lunge) {
    f.vx += Math.sin(f.yaw) * d.lunge;
    f.vz += Math.cos(f.yaw) * d.lunge;
  }
  f.seq++;
}
/** City War hooks (set by src/conflict/citywar.ts): hits between registered fighters go to the authority. */
export const CW_HOOK = {
  on: () => false,
  hit: null as null | ((att, tg, dmg: number) => boolean),
  slide: null as null | ((f, dx: number, dz: number) => boolean),
  /** a blow from someone the authority does not know (a passer-by fighting back) against our own player */
  hurt: null as null | ((f, dmg: number) => void),
};
export function hostile(a, b) {
  if (b === a || !b.active || b.dead > 0 || b.type === 'civ') return false;
  // inside the prison a prisoner can swing at anyone: the other inmates and the guards (the authority answers back)
  if (a.inPrison && a.type === 'player') return (b.side === 'i' || b.side === 'g') && !!b.cw;
  // inmates and guards never pick fights on their own (their blows are the authority's)
  if (a.side === 'i' || b.side === 'i') return false;
  // police fight only the Destroyers; prison guards fight no one
  if (a.side === 'g' || b.side === 'g') return false;
  if (b.side === 'p') return a.side === 'v';
  if (a.side === 'p') return b.side === 'v';
  return b.side !== a.side;
}
export function resolveAttack(f) {
  const a = f.atk,
    d = a.d;
  let any = false;
  if (a.k === 's') {
    ring(f.x, f.z, d.rad, f.side === 'h' ? HERO : VILL);
    shake(0.35);
    sparkBurst(f.x, 1, f.z, f.side === 'h' ? HERO : VILL, 30, 7);
    for (const g of FIGHTERS) {
      if (!hostile(f, g)) continue;
      const dx = g.x - f.x,
        dz = g.z - f.z,
        dist = Math.hypot(dx, dz);
      if (dist < d.rad) {
        hit(f, g, d.dmg, dx / (dist || 1), dz / (dist || 1), d.kn, true);
        any = true;
      }
    }
    // people on the street are hurt by the player's own blows only (each player's crowd is their own)
    if (f.type === 'player') hitPeds(f, d.dmg * 0.8, d.rad * 0.5, -1, d.kn, true);
    return;
  }
  const fx = Math.sin(f.yaw),
    fz = Math.cos(f.yaw);
  let n = 0;
  for (const g of FIGHTERS) {
    if (!hostile(f, g)) continue;
    const dx = g.x - f.x,
      dz = g.z - f.z,
      dist = Math.hypot(dx, dz);
    if (dist > d.rng + 0.4 || dist < 0.001) continue;
    if ((dx * fx + dz * fz) / dist < d.arc) continue;
    hit(f, g, d.dmg, dx / dist, dz / dist, d.kn, a.k === 'k' || a.k === 'h');
    n++;
    if (n >= 3) break;
  }
  if (f.type === 'player' && n < 3) hitPeds(f, d.dmg, d.rng + 0.4, d.arc, d.kn, a.k === 'k' || a.k === 'h');
}
export function hit(att, tg, dmg, kx, kz, kn, strong) {
  if (tg.inv > 0) {
    if (tg.type === 'player') popup(tg.x, 2.2, tg.z, 'Dodged', FAULT_C);
    return;
  }
  const mine = att.type === 'player' || tg.type === 'player';
  // W4: a raised combat shield facing the attacker takes the blow: a clang, and the attacker's hand (or foot) pays.
  // The authority decides it (rules.hit -> shields.ts); this is the same rule, shown at once.
  if (shieldFace(tg, att.x, att.z, 'c')) {
    const ak0 = att.atk ? att.atk.k : 'p1';
    if (CW_HOOK.hit && CW_HOOK.on() && att.cw && tg.cw) CW_HOOK.hit(att, tg, dmg);
    shieldClang(att, tg, ak0 === 'k' || ak0 === 's');
    if (mine) S.hitstop = Math.max(S.hitstop, 0.09);
    return;
  }
  // W2: what struck them and from where, so the body answers the blow (pose.ts), and the sound and flash of contact
  const ak = att.atk ? att.atk.k : 'p1';
  tg.hitK = ak;
  tg.hitX = kx;
  tg.hitZ = kz;
  blowSound(ak, strong, tg.x, tg.z);
  impactFlash(tg.x - kx * 0.25, (tg.y || 0) + (ak === 'k' || ak === 'b2' ? 1.15 : 1.6), tg.z - kz * 0.25, strong);
  const cw = !!(CW_HOOK.hit && CW_HOOK.on() && att.cw && tg.cw);
  if (cw && !CW_HOOK.hit(att, tg, dmg)) return;
  if (tg.type === 'remote' && !cw) {
    netHit(tg, dmg, kx, kz);
    tg.hurt = 0.25;
    tg.kbx = kx * kn;
    tg.kbz = kz * kn;
    bloodBurst(tg.x, 1.45, tg.z, kx, kz, strong ? 10 : 5);
    popup(tg.x, 2.3, tg.z, String(dmg), '#ffffff');
    if (att.type === 'player') S.hitstop = 0.05;
    return;
  }
  tg.hp -= dmg;
  tg.combat = 4;
  tg.vx += kx * kn;
  tg.vz += kz * kn;
  // a real blow: a puff of dust/sweat and, on hard hits, blood
  sparkBurst(tg.x, 1.4, tg.z, '#d9d2c4', strong ? 6 : 4, 3);
  bloodBurst(tg.x, 1.45, tg.z, kx, kz, strong ? 10 : 4);
  // W2: hard blows leave blood on the street where the fight was
  if (strong && Math.random() < 0.45) bloodPool(tg.x + kx * 0.6, 0, tg.z + kz * 0.6, 0.22 + Math.random() * 0.18, 150);
  if (tg.hurtImm <= 0) {
    tg.hurt = strong ? 0.34 : 0.22;
    tg.hurtMax = tg.hurt;
    tg.hitS = ak === 'hk' ? 1 : -1;
    tg.hurtImm = 0.55;
    if ((tg.atk && tg.type !== 'player') || strong) tg.atk = null;
  }
  if (mine) {
    // the impact freezes the frame for a moment: longer for the heavy blows (the fight reads as weight, not floaty)
    S.hitstop = Math.max(S.hitstop, strong ? 0.11 : ak === 'hk' || ak === 'p2' ? 0.065 : 0.05);
    if (att.type === 'player') shake(strong ? 0.16 : 0.07);
  }
  if (tg.type === 'player') {
    shake(0.25);
    flashHurt();
    popup(tg.x, 2.3, tg.z, '-' + dmg, '#ff6b5a');
  } else if (att.type === 'player') {
    popup(tg.x, 2.3, tg.z, String(dmg), '#ffffff');
  }
  if (tg.hp <= 0) {
    tg.hp = 0;
    // in City War the authority decides who is down (and announces it)
    if (!cw) kill(att, tg);
  }
}
export function kill(att, tg) {
  tg.dead = 1;
  tg.deadT = 0;
  tg.atk = null;
  tg.respawn = tg.type === 'player' ? 4 : 5 + Math.random() * 3;
  if (att.type === 'player') {
    S.kills++;
  }
  if (tg.type === 'player') {
    S.deaths++;
    $('downMsg').hidden = false;
  }
  feedLine((att.name || 'Someone') + ' downed ' + (tg.name || 'a fighter'), att.side);
}

export function slide(f, dx, dz) {
  if (CW_HOOK.slide && CW_HOOK.slide(f, dx, dz)) return;
  const ox = f.x,
    oz = f.z;
  f.x += dx;
  f.z += dz;
  pushOut(f, 0.42);
  const mx = f.x - TS.x,
    mz = f.z - TS.z,
    md = Math.hypot(mx, mz);
  if (md < MON_R + 0.42 && md > 1e-3) {
    f.x = TS.x + (mx / md) * (MON_R + 0.42);
    f.z = TS.z + (mz / md) * (MON_R + 0.42);
  }
  if (!inDist(f.x, f.z, 60) || (f.type === 'player' && !onLand(f.x, f.z))) {
    f.x = ox;
    f.z = oz;
  }
}
