// The police on the road are people in cars, not forces of nature (shared by the page, the Node hub and the Worker).
//
//  - A cruiser can be beaten: shot at or rammed, it loses condition; wrecked, it stops, smokes, catches fire and blows
//    up a few seconds later like any other car (the same fuse and blast as a player's car). The officers in it are
//    out of the chase. The authority decides every point of damage: a ram counts only near the unit, at the speed the
//    authority has seen the rammer drive; a shot goes through the authority's own gun rules (rules.ts shoot).
//  - A chase does not last for ever: after 30 to 60 seconds without a bust the police call it off and the suspect is
//    free (their heat, description and roadblocks are cleared, and for a little while nothing new sticks).
//  - Cruisers keep their distance: on a chase each one holds its own place behind the suspect, and two cruisers are
//    never drawn inside each other, or inside the suspect's car.
import type { Player, Result, Unit } from './rules.ts';

export const COPS = {
  unitHp: 120,
  ramMin: 4, // m/s: slower than this a nudge does nothing
  ramK: 3.2, // condition per m/s above ramMin
  ramMax: 60,
  ramR: 8, // a ram counts this close to the unit (car centres)
  ramGap: 0.4,
  fuse: 5, // wrecked to explosion (CFG.burnFuse)
  wreckFor: 45, // a burnt-out cruiser is towed away after this long
  replaceAfter: 12, // a wrecked unit's replacement leaves the precinct this much later
  chaseMin: 30, // a chase is called off after chaseMin + up to chaseVar seconds
  chaseVar: 30,
  calmFor: 30, // after a chase is called off, nothing new raises the heat for this long
  gap: 7, // cruisers keep at least this far apart (car centres)
  behind: 5, // a chasing cruiser holds this far behind the suspect (inside the bust radius), the next ones further back
};
type Auth = {
  s: any;
  rng: () => number;
  ev: (k: string, m: string, o?: any) => void;
  addHeat: (p: Player, n: number) => void;
  damage: (t: Player, dmg: number, by: string, zone?: any) => number;
  leaveCar: (p: Player) => void;
  kit: (p: Player) => { spd: number };
};
const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

/** Damage to a cruiser (from a shot or a ram the authority accepted). Returns its condition after. */
export function hurtUnit(A: Auth, u: Unit, dmg: number, by: Player): number {
  if (u.st === 'wreck') return 0;
  u.hp = Math.max(0, (u.hp ?? COPS.unitHp) - dmg);
  if (u.hp <= 0) wreck(A, u, by);
  return u.hp;
}
function wreck(A: Auth, u: Unit, by: Player) {
  const s = A.s;
  u.st = 'wreck';
  u.burnAt = s.now + COPS.fuse;
  u.gone = s.now + COPS.wreckFor;
  // the next car for this suspect takes a while to come out
  const p = s.players[u.tgt];
  if (p) p.copCool = s.now + COPS.replaceAfter;
  by.copCool = Math.max(by.copCool || 0, s.now + COPS.replaceAfter);
  A.ev('burn', `${by.name} wrecked a police car. It's on fire!`, {
    x: u.x,
    z: u.z,
    by: by.id,
    a: { vid: 'u:' + u.id, at: u.burnAt },
  });
}
/** A driver rams a cruiser: the authority's own speed for them, near the unit, once per crash. */
export function ramUnit(A: Auth, p: Player, uid: string, speed: number): Result {
  const s = A.s;
  const u: Unit | undefined = s.units && s.units[uid];
  if (p.st !== 'ACTIVE' || !p.veh) return { ok: false, why: 'not driving' };
  if (!u || u.st === 'wreck') return { ok: false, why: 'invalid target' };
  if (!Number.isFinite(speed) || speed <= 0) return { ok: false, why: 'bad impact' };
  if (dist(p.x, p.z, u.x, u.z) > COPS.ramR) return { ok: false, why: 'out of range' };
  if (s.now - (p.lastRam || -99) < COPS.ramGap) return { ok: false, why: 'too fast' };
  p.lastRam = s.now;
  const v = Math.min(speed, A.kit(p).spd * 1.25 + 4);
  const dmg = Math.min(COPS.ramMax, Math.max(0, v - COPS.ramMin) * COPS.ramK);
  if (dmg <= 0) return { ok: true, a: { hp: u.hp ?? COPS.unitHp } };
  // ramming the police is an offence in itself
  A.addHeat(p, 1);
  const hp = hurtUnit(A, u, dmg, p);
  return { ok: true, a: { hp: Math.round(hp), dmg: Math.round(dmg) } };
}
/** The chase clock: started with the first car sent, the police give up when it runs out. */
export function chaseClock(A: Auth, p: Player) {
  const s = A.s;
  if (!p.chaseAt) {
    p.chaseAt = s.now;
    p.chaseFor = COPS.chaseMin + A.rng() * COPS.chaseVar;
  }
  if (s.now - p.chaseAt < (p.chaseFor || COPS.chaseMin)) return false;
  giveUp(A, p);
  return true;
}
export function giveUp(A: Auth, p: Player) {
  const s = A.s;
  p.heat = 0;
  p.heatAt = s.now;
  p.desc = undefined;
  p.bustT = 0;
  p.chaseAt = 0;
  p.calmUntil = s.now + COPS.calmFor;
  p.wantedUntil = Math.min(p.wantedUntil, s.now);
  for (const u of Object.values<Unit>(s.units || {}))
    if (u.tgt === p.id && u.st === 'pursuit') ((u.st = 'patrol'), (u.tgt = ''));
  for (const [k, b] of Object.entries<any>(s.blocks || {})) if (b.tgt === p.id) delete s.blocks[k];
  A.ev('free', 'The police called off the chase. You lost them: you are free.', { to: p.id });
}
/** Where a chasing cruiser drives: its own place in the line behind the suspect (k = its rank among the cars on them). */
export function chaseSpot(p: Player, k: number) {
  const hd = p.hd || 0,
    back = COPS.behind + k * COPS.gap;
  return { x: p.x - Math.sin(hd) * back, z: p.z - Math.cos(hd) * back };
}
/** After the units moved: keep them apart, burn the wrecks, tow them away. */
export function tickCops(A: Auth) {
  const s = A.s;
  const units: Record<string, Unit> = s.units || {};
  const all = Object.values(units);
  // wrecks: the fuse, the blast (the same as a player's car: rules.ts tickBurn), then the tow truck
  for (const u of all) {
    if (u.st !== 'wreck') continue;
    if (u.burnAt && s.now >= u.burnAt && !u.blown) {
      u.blown = true;
      for (const p of Object.values<Player>(s.players)) {
        if (p.st !== 'ACTIVE') continue;
        const d = dist(p.x, p.z, u.x, u.z);
        if (d > 7) continue;
        const dmg = Math.round(45 * (1 - d / 7));
        if (dmg > 0) A.damage(p, dmg, '', 'torso');
      }
      A.ev('boom', 'A police car exploded.', { x: u.x, z: u.z, a: { vid: 'u:' + u.id } });
    }
    if (s.now >= (u.gone || 0)) delete units[u.id];
  }
  // out of the suspect's car (run again after each separation pass so it always has the last word)
  const offSuspect = () => {
    for (const u of all) {
      if (!units[u.id] || u.st !== 'pursuit') continue;
      const p: Player | undefined = s.players[u.tgt];
      if (!p || !p.veh) continue;
      const d = dist(u.x, u.z, p.x, p.z);
      if (d < 5.5 && d > 1e-3) {
        u.x = p.x + ((u.x - p.x) / d) * 5.5;
        u.z = p.z + ((u.z - p.z) / d) * 5.5;
      }
    }
  };
  offSuspect();
  // never inside each other: the one behind (or the later one) gives way
  const live = all.filter((u) => units[u.id]);
  // (a few passes: three cars sent out of the precinct at once start on the same spot)
  for (let it = 0; it < 10; it++) {
    for (let i = 0; i < live.length; i++)
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i],
          b = live[j];
        const d = dist(a.x, a.z, b.x, b.z);
        if (d >= COPS.gap) continue;
        // a wreck does not move; two moving cars each give way half (a line of them settles instead of jamming)
        const mv = b.st === 'wreck' ? a : b,
          st = mv === a ? b : a;
        if (mv.st === 'wreck') continue;
        const both = st.st !== 'wreck';
        const push = COPS.gap - d + 0.01;
        if (d > 1e-3) {
          const ux = (mv.x - st.x) / d,
            uz = (mv.z - st.z) / d,
            k = both ? push / 2 : push;
          mv.x += ux * k;
          mv.z += uz * k;
          if (both) {
            st.x -= ux * k;
            st.z -= uz * k;
          }
        } else {
          // on the same spot: line up behind, each one a different way so they do not land together again
          const hd = (mv.hd || 0) + j * 0.9;
          mv.x -= Math.sin(hd) * push;
          mv.z -= Math.cos(hd) * push;
        }
      }
    offSuspect();
  }
}
