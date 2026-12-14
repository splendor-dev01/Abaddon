// Cars the player does not drive but the authority says are there (V4 / V6):
//  - police units on the road (rules.ts tickPolice): cruisers with beacons and a siren when in pursuit,
//  - roadblocks: two or three cruisers parked across the road, beacons on,
//  - other players' cars (the view's players[].car): the class, colour and plate they really drive.
// Each is a real class model (the same as a car the player can drive) moved smoothly towards the latest position the
// authority sent (interpolation with a little extrapolation along the heading, so a 10 Hz feed does not stutter), and
// only near the player (spatial relevance: models within RELEVANT metres, the rest are not built at all). They are
// solid (drive.ts EXTRA) so a roadblock really blocks and a police car can be rammed.
import { applyLook } from './look';
import { STRIP_HD, laneXZ } from '../conflict/strip';
import type { Look } from '../conflict/rules';
import { player, S } from '../core/state';
import { isTouch } from '../core/util';
import { sfxCtx } from '../combat/guns';
import { Car, DRIVE, EXTRA, disposeCar, loadCarModel, makeCar, place, protos } from './drive';
import { CLASSES } from './specs';
import { DANGER } from '../crowds/peds';
import { YIELD } from '../traffic/traffic';

export type PuppetIn = { id: string; cls: string; color: number; x: number; z: number; hd: number; beacons?: boolean; siren?: boolean; parked?: boolean; look?: Look };
type Puppet = { lk?: string; id: string; car: Car; tx: number; tz: number; thd: number; vx: number; vz: number; lastT: number; beacons: boolean; siren: boolean; parked: boolean };
const PUP = new Map<string, Puppet>();
const RELEVANT = isTouch ? 160 : 260;
const MAXN = isTouch ? 6 : 12;

/** The wanted set this frame, from citywar.ts (units, blocks, other players in cars). */
export const PUPPET_IN: PuppetIn[] = [];

const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export function updPuppets(dt: number) {
  if (!player) return;
  const now = S.time;
  // relevance: nearest first, within range, at most MAXN
  const want = PUPPET_IN.filter((q) => Math.hypot(q.x - player.x, q.z - player.z) < RELEVANT)
    .sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z))
    .slice(0, MAXN);
  const ids = new Set(want.map((q) => q.id));
  for (const [id, p] of PUP)
    if (!ids.has(id)) {
      disposeCar(p.car);
      PUP.delete(id);
    }
  for (const q of want) {
    let p = PUP.get(q.id);
    const spec = CLASSES[q.cls] || CLASSES.sedan;
    if (!p) {
      if (!protos[spec.model]) {
        loadCarModel(spec.model);
        continue;
      }
      const car = makeCar(spec, spec.id, q.color >= 0 ? q.color : 0x2a3a5c, q.x, q.z, q.hd, q.look);
      p = { id: q.id, car, tx: q.x, tz: q.z, thd: q.hd, vx: 0, vz: 0, lastT: now, beacons: !!q.beacons, siren: !!q.siren, parked: !!q.parked };
      PUP.set(q.id, p);
    }
    // a new sample: estimate the velocity from the last one
    if (q.x !== p.tx || q.z !== p.tz) {
      const gap = Math.max(0.05, now - p.lastT);
      p.vx = (q.x - p.tx) / gap;
      p.vz = (q.z - p.tz) / gap;
      // a jump (teleport, respawn): no velocity
      if (Math.hypot(p.vx, p.vz) > 70) p.vx = p.vz = 0;
      p.tx = q.x;
      p.tz = q.z;
      p.lastT = now;
    } else if (now - p.lastT > 0.6) p.vx = p.vz = 0;
    p.thd = q.hd;
    // repainted (showroom paint shop): the same car, new paint and wheels
    const lk = JSON.stringify(q.look || {});
    if (q.cls !== 'police' && (p.car.color !== q.color || p.lk !== lk)) {
      p.car.color = q.color;
      p.lk = lk;
      applyLook(p.car.mats, q.look, q.color, false);
    }
    p.beacons = !!q.beacons;
    p.siren = !!q.siren;
    p.parked = !!q.parked;
  }
  // move: towards the extrapolated target (at most 0.4 s ahead), heading eased
  EXTRA.length = 0;
  YIELD.length = 0;
  let sirenD = 1e9;
  for (const p of PUP.values()) {
    const c = p.car,
      s = c.st;
    const ahead = Math.min(0.4, now - p.lastT);
    const gx = p.tx + p.vx * ahead,
      gz = p.tz + p.vz * ahead;
    const k = 1 - Math.exp(-dt * 8);
    const ox = s.x,
      oz = s.z;
    if (Math.hypot(gx - s.x, gz - s.z) > 40) {
      s.x = gx;
      s.z = gz;
    } else {
      s.x += (gx - s.x) * k;
      s.z += (gz - s.z) * k;
    }
    const spd = Math.hypot(s.x - ox, s.z - oz) / Math.max(dt, 1e-3);
    // face the way it is going (or the authority's heading when standing)
    const hd = spd > 1.5 ? Math.atan2(s.x - ox, s.z - oz) : p.thd;
    s.yaw += angDiff(hd, s.yaw) * (1 - Math.exp(-dt * 6));
    s.vx = (s.x - ox) / Math.max(dt, 1e-3);
    s.vz = (s.z - oz) / Math.max(dt, 1e-3);
    // the wheels roll with the ground speed
    for (let i = 0; i < 4; i++) s.spin[i] = (s.spin[i] + (spd * dt) / c.spec.wheelR) % (Math.PI * 2);
    s.steer = 0;
    s.pitch = s.roll = 0;
    place(c);
    beacons(c, p.beacons, now);
    EXTRA.push(c.box);
    if (p.siren) YIELD.push({ x: c.box.x, z: c.box.z });
    if (p.siren) sirenD = Math.min(sirenD, Math.hypot(c.box.x - player.x, c.box.z - player.z));
    // people get out of the way of a car with its lights going
    if (p.siren && spd > 4) DANGER.push({ x: c.box.x, z: c.box.z, r: 10, until: now + 0.5 });
  }
  unitSiren(sirenD);
}
function beacons(c: Car, on: boolean, t: number) {
  const M = c.mats;
  const flash = (ph: number) => ((t * 2.2 + ph) % 1) < 0.5;
  if (M.beacon_R) M.beacon_R.emissiveIntensity = on ? (flash(0) ? 9 : 0.4) : 0.15;
  if (M.beacon_B) M.beacon_B.emissiveIntensity = on ? (flash(0.5) ? 9 : 0.4) : 0.15;
  if (M.head) M.head.emissiveIntensity = 0.35;
}
// one wail for the nearest police car with its siren on, louder as it comes closer (the player's own police car
// has its own siren in fx.ts)
let wail: null | { o: OscillatorNode; g: GainNode; lfo: OscillatorNode } = null;
function unitSiren(d: number) {
  const ctx = sfxCtx();
  if (!ctx) return;
  const vol = d < 220 ? 0.045 * Math.min(1, 25 / Math.max(25, d)) : 0;
  if (vol > 0 && !wail) {
    const o = ctx.createOscillator(),
      g = ctx.createGain(),
      lfo = ctx.createOscillator(),
      lg = ctx.createGain(),
      lp = ctx.createBiquadFilter();
    o.type = 'sawtooth';
    o.frequency.value = 950;
    lfo.frequency.value = 0.31;
    lg.gain.value = 330;
    lfo.connect(lg).connect(o.frequency);
    lp.type = 'lowpass';
    lp.frequency.value = 1900;
    g.gain.value = 0;
    o.connect(lp).connect(g).connect(ctx.destination);
    o.start();
    lfo.start();
    wail = { o, g, lfo };
  }
  if (wail) {
    wail.g.gain.setTargetAtTime(vol, ctx.currentTime, 0.2);
    if (vol === 0) {
      const w = wail;
      wail = null;
      setTimeout(() => {
        try {
          w.o.stop();
          w.lfo.stop();
        } catch {}
      }, 800);
    }
  }
}
/** From the City War view: police units, roadblocks, other players' cars. */
export function setPuppets(v: any, me: string) {
  PUPPET_IN.length = 0;
  for (const u of Object.values<any>(v.units || {}))
    PUPPET_IN.push({ id: 'u:' + u.id, cls: 'police', color: 0xffffff, x: u.x, z: u.z, hd: u.hd || 0, beacons: u.st !== 'patrol', siren: u.st === 'pursuit' });
  // V6: the armoured convoy's van
  if (v.convoy && v.convoy.st !== 'cracked') PUPPET_IN.push({ id: 'c:' + v.convoy.id, cls: 'van', color: 0x3a3f44, x: v.convoy.x, z: v.convoy.z, hd: v.convoy.hd || 0 });
  for (const b of Object.values<any>(v.blocks || {})) {
    // across the road: cars side by side, each turned square to the road
    const sx = Math.cos(b.hd),
      sz = -Math.sin(b.hd);
    for (const [i, o] of [-5.2, 0, 5.2].entries())
      PUPPET_IN.push({ id: 'b:' + b.id + ':' + i, cls: 'police', color: 0xffffff, x: b.x + sx * o, z: b.z + sz * o, hd: b.hd + Math.PI / 2, beacons: true, parked: true });
  }
  for (const [id, p] of Object.entries<any>(v.players || {})) {
    if (id === me || !p.car || p.st !== 'ACTIVE') continue;
    PUPPET_IN.push({ id: 'p:' + id + ':' + p.car.id, cls: p.car.cls, color: p.car.color, look: p.car.look, x: p.x, z: p.z, hd: p.car.hd ?? p.ry ?? 0, beacons: p.car.cls === 'police' && !!p.car.siren });
  }
  // other players' own cars parked in the street (their owner's game has the real, enterable car; the authority
  // refuses anyone else: "Locked")
  for (const c of v.parked || []) if (c.own !== me) PUPPET_IN.push({ id: 'o:' + c.id, cls: c.cls, color: c.color, look: c.look, x: c.x, z: c.z, hd: c.hd || 0, parked: true });
  // The Strip: the authority's bot racers, on their lanes at the distance it has them at
  const sr = v.strip;
  if (sr && sr.racers)
    for (const q of sr.racers)
      if (q.bot && q.st !== 'dq') {
        const p = laneXZ(q.lane, q.d);
        PUPPET_IN.push({ id: 's:' + sr.id + ':' + q.id, cls: q.cls, color: q.color ?? 0x888888, x: p.x, z: p.z, hd: STRIP_HD });
      }
  const mine = v.players && v.players[me];
  DRIVE.desc = (mine && mine.desc) || null;
  DRIVE.seenAt = (mine && mine.seenAt) ?? -1e9;
  DRIVE.inSight = typeof v.now === 'number' && v.now - DRIVE.seenAt < 3;
}
/** Is this fighter drawn inside a car right now (citywar.ts hides their body)? */
export function inPuppet(id: string) {
  for (const k of PUP.keys()) if (k.startsWith('p:' + id + ':')) return true;
  return false;
}
export const PUPPET_DEBUG = { PUP, PUPPET_IN };
