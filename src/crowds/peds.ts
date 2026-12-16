// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { CIV_BASES, Human, baseLoaded, disposeHuman } from '../characters/humans';
import { TONES, civilianLook } from '../characters/skins';
import { DIST, groundAt } from '../world/district';
import { G, gb, gbAdd, gbGeo } from '../core/geom';
import { camera, scene } from '../core/renderer';
import { TAU, isTouch, pick, rnd } from '../core/util';
import { TS } from '../data/nyc';
import { ENV, QUAL } from '../environment/env';
import { GOV } from '../core/governor';
import { _ep } from '../traffic/traffic';
import { _col, _o } from '../world/furniture';
import { EDGES, NODES, edgePoint } from '../world/streets';
import { pushOut } from '../world/collision';
import { bloodBurst, bloodPool, popup, sparkBurst } from '../combat/effects';
import { ease } from '../characters/pose';
import { CW_HOOK, hit } from '../combat/attacks';
import { feedLine } from '../ui/hud';
import { tagShadow } from '../environment/shadows';
/* ================= sidewalk crowds =================
   Every pedestrian is simulated here. Far away they are drawn as lightweight instanced figures; the ones nearest
   the camera are drawn as full skinned people (MakeHuman bodies, everyday clothes, motion-captured walk/run)
   from a small pool, so the street up close is populated by ordinary-looking humans. */
export const PEDS = [];
/**
 * How far from an edge's centre line the sidewalk starts, per side. Most streets are e.w wide, but the width in the
 * street data does not always match the roadbed drawn from the city's road rasters (12th Ave's divided roadbeds are
 * one): there people at e.w / 2 + off walked in the traffic lanes. Measured once per edge and side, from
 * the same rasters the ground is drawn from; falls back to e.w / 2 when there is no sidewalk to be found.
 */
const _wb = { x: 0, z: 0, tx: 0, tz: 0 } as any;
function walkBase(e: any, side: number) {
  const k = side > 0 ? 'pbR' : 'pbL';
  if (e[k] !== undefined) return e[k];
  const gi = DIST.gi;
  if (!gi) return e.w / 2; // not ready yet: try again next time
  // how many of five points along the edge have both ends of the walking band (base + 2.1 .. base + 3.7) off the
  // roadbed, and how many of those on a raised sidewalk or median
  const score = (base: number) => {
    let off = 0,
      up = 0;
    for (let f = 0.2; f < 0.85; f += 0.15) {
      edgePoint(e, e.len * f, _wb);
      let road = false,
        raised = true;
      for (const o of [(base + 2.1) * side, (base + 3.7) * side]) {
        const x = _wb.x - _wb.tz * o,
          z = _wb.z + _wb.tx * o;
        const R = gi.isRoad(x, z),
          M = gi.isRaised(x, z);
        if (R && !M) road = true;
        if (!M) raised = false;
      }
      if (!road) off++;
      if (!road && raised) up++;
    }
    return { off, up };
  };
  let best = e.w / 2;
  // the street data's width is right almost everywhere: keep it unless it puts people in the road
  if (score(best).off < 4) {
    let any = -1;
    for (let base = 0; base <= e.w / 2 + 16; base += 0.5) {
      const r = score(base);
      if (r.up >= 4) {
        any = base;
        break;
      }
      if (r.off >= 4 && any < 0) any = base;
    }
    if (any >= 0) best = any;
  }
  e[k] = best;
  return best;
}
/** Set while a road is closed (The Strip during a race): `fn` is true when a step from (x, z) to (nx, nz) would walk
 * into it, `inside` when a point is on it. */
export const PED_HOLD = {
  fn: null as null | ((x: number, z: number, nx: number, nz: number) => boolean),
  inside: null as null | ((x: number, z: number) => boolean),
};
/**
 * Danger the crowd reacts to (City War incidents and gunfire): people inside the radius react, each in their own way:
 * most run from it, some duck into the nearest building until it is over, some stop at a distance and watch.
 */
export const DANGER: { x: number; z: number; r: number; until: number }[] = [];
/**
 * The block figures are the prototype's far crowd. With the realistic bodies loaded every visible pedestrian is now a
 * skinned person, so the block figures are hidden; `?boxpeds=1` brings them back for comparison (nothing removed).
 */
const BOX_PEDS = new URLSearchParams(location.search).get('boxpeds') === '1';
export let pedTorso, pedHead, pedLegL, pedLegR;
export function initPeds() {
  const n = QUAL[ENV.quality].peds;
  const walk = EDGES.filter((e) => (e.cls === 2 || e.cls === 3) && e.inD && e.len > 12);
  const w = walk.map((e) => {
    const p = edgePoint(e, e.len / 2, { x: 0, z: 0, tx: 0, tz: 0 });
    const dd = Math.hypot(p.x - TS.x, p.z - TS.z);
    return 1 + 5 * Math.exp(-dd / 500) + (dd < 260 ? 28 : 0);
  });
  const tot = w.reduce((a, b) => a + b, 0);
  WALK = walk;
  WALK_MID = walk.map((e) => edgePoint(e, e.len / 2, { x: 0, z: 0, tx: 0, tz: 0 }));
  const bT = gb();
  gbAdd(bT, G.box, 0, 1.18, 0, '#ffffff', { sx: 0.42, sy: 0.58, sz: 0.24 });
  gbAdd(bT, G.box, -0.27, 1.15, 0, '#ffffff', { sx: 0.1, sy: 0.52, sz: 0.12 });
  gbAdd(bT, G.box, 0.27, 1.15, 0, '#ffffff', { sx: 0.1, sy: 0.52, sz: 0.12 });
  const bH = gb();
  gbAdd(bH, G.ico, 0, 1.62, 0, '#ffffff', { sx: 0.14, sy: 0.16, sz: 0.15 });
  gbAdd(bH, G.ico, 0, 1.7, -0.02, '#2a2018', { sx: 0.14, sy: 0.09, sz: 0.15 });
  const bL = gb();
  gbAdd(bL, G.box, 0, -0.44, 0, '#2b2e36', { sx: 0.15, sy: 0.88, sz: 0.17 });
  const M = () => new T.MeshStandardMaterial({ vertexColors: true });
  pedTorso = new T.InstancedMesh(gbGeo(bT), M(), n);
  pedHead = new T.InstancedMesh(gbGeo(bH), M(), n);
  pedLegL = new T.InstancedMesh(gbGeo(bL), M(), n);
  pedLegR = new T.InstancedMesh(gbGeo(bL), M(), n);
  for (const m of [pedTorso, pedHead, pedLegL, pedLegR]) {
    m.frustumCulled = false;
    m.visible = BOX_PEDS;
    m.castShadow = !isTouch;
    tagShadow(m, 'person');
    scene.add(m);
  }
  const shirts = [
    '#c25b4a',
    '#4a78c2',
    '#e0b34a',
    '#5aa56b',
    '#8a6bc2',
    '#e4e4e4',
    '#3b3f4a',
    '#cf7a3a',
    '#1f2a44',
    '#a33d5c',
    '#2f6f73',
    '#d8c3a5',
  ];
  for (let i = 0; i < n; i++) {
    let r = Math.random() * tot,
      ei = 0;
    while (r > w[ei] && ei < w.length - 1) {
      r -= w[ei];
      ei++;
    }
    const e = walk[ei];
    const p = {
      e: e.id,
      dir: Math.random() < 0.5 ? 1 : -1,
      s: rnd(0, e.len),
      side: Math.random() < 0.5 ? -1 : 1,
      off: 2.1 + Math.random() * 1.6,
      v: 1.1 + Math.random() * 0.6,
      ph: Math.random() * TAU,
      panic: 0,
      // 0 run, 1 hide in a building, 2 stop and watch from a distance
      react: Math.random() < 0.6 ? 0 : Math.random() < 0.55 ? 1 : 2,
      fx: 0,
      fz: 0,
      hid: 0,
      cv: 0,
      x: 0,
      z: 0,
      yaw: 0,
      ...PED_LIFE,
    };
    PEDS.push(p);
    pedTorso.setColorAt(i, _col.set(pick(shirts)));
    pedHead.setColorAt(i, _col.set(pick(TONES)));
  }
  pedTorso.count = pedHead.count = pedLegL.count = pedLegR.count = n;
  initPeople(QUAL[ENV.quality].people || 0);
}
/* ---- people on the street can be hurt (by the player's own blows): they bleed, run or fight back, and can die */
const PED_HP = 45;
const PED_LIFE = {
  hp: PED_HP,
  max: PED_HP,
  hurtT: 0,
  deadT: 0,
  free: false, // off their sidewalk path: fighting, knocked about, fleeing, or walking back to it
  fight: null as any,
  brave: -1, // decided at the first blow: 1 fights back, 0 runs
  atkT: 0,
  atkCd: 0,
  atkSeq: 0,
  atkDone: false,
  kbx: 0,
  kbz: 0,
  barT: 0,
  fleeT: 0,
  fallK: 1,
  pool: null as any,
  /** W1: where a bullet left them hurt: 'leg' (limps), 'arm' (holds it), 'gut' (doubled over); '' unhurt */
  wound: '' as '' | 'leg' | 'arm' | 'gut',
  dripT: 0,
};
/** The player's blow (`att` facing att.yaw) lands on pedestrians within `rng` and in front (arc < 0: all round). */
export function hitPeds(att, dmg: number, rng: number, arc: number, kn: number, strong: boolean) {
  const fx = Math.sin(att.yaw),
    fz = Math.cos(att.yaw);
  let n = 0;
  for (const p of PEDS) {
    if (p.deadT > 0 || p.hid) continue;
    const dx = p.x - att.x,
      dz = p.z - att.z;
    if (Math.abs(dx) > rng || Math.abs(dz) > rng) continue;
    const d = Math.hypot(dx, dz);
    if (d > rng || d < 0.001) continue;
    if (arc >= 0 && (dx * fx + dz * fz) / d < arc) continue;
    hitPed(p, att, dmg, dx / d, dz / d, kn, strong);
    if (++n >= 3) break;
  }
}
function hitPed(
  p,
  att,
  dmg: number,
  kx: number,
  kz: number,
  kn: number,
  strong: boolean,
  how: 'shot' | 'beaten' = 'beaten',
  zone: '' | 'head' | 'chest' | 'gut' | 'arm' | 'leg' = '',
) {
  p.hp -= dmg;
  if (zone === 'leg' || zone === 'arm' || zone === 'gut') p.wound = zone;
  p.hurtT = strong ? 0.4 : 0.28;
  p.barT = 10;
  p.free = true;
  p.kbx += kx * kn * 0.7;
  p.kbz += kz * kn * 0.7;
  p.atkT = 0; // a blow interrupts their own swing
  const gy = groundAt(p.x, p.z);
  sparkBurst(p.x, gy + 1.4, p.z, '#d9d2c4', strong ? 6 : 4, 3);
  bloodBurst(p.x, gy + 1.45, p.z, kx, kz, strong ? 12 : 6);
  popup(p.x, gy + 2.2, p.z, String(Math.round(dmg)), '#ffffff');
  Object.assign(lastFight, { x: p.x, z: p.z, t: performance.now() / 1000 });
  if (p.hp <= 0) {
    p.hp = 0;
    p.deadT = 1e-4;
    p.fight = null;
    bloodBurst(p.x, gy + 1.2, p.z, kx, kz, 24);
    // they go down away from the blow: face where it came from and fall back
    p.yaw = Math.atan2(-kx, -kz);
    p.fallK = 0.93 + Math.random() * 0.07;
    alarm(p.x, p.z, how === 'shot' ? 45 : 30, 12);
    feedLine(
      (att.name || 'Someone') + (how === 'shot' ? ' shot a passer-by dead' : ' beat a passer-by to death'),
      att.side,
    );
    if (how === 'beaten' && att.type === 'player' && PED_HOOK.killed) PED_HOOK.killed('beaten');
    return;
  }
  // nobody squares up to a gun: a shot person runs, holding the wound
  if (how === 'shot') p.brave = 0;
  if (p.brave < 0) p.brave = Math.random() < 0.35 ? 1 : 0;
  if (p.brave === 1 && p.hp > p.max * 0.3) p.fight = att;
  else {
    p.fight = null;
    p.fleeT = 7 + Math.random() * 4;
    p.fx = att.x;
    p.fz = att.z;
  }
}
/** Gunfire and other alarms: one zone per spot, extended rather than piled up (an automatic weapon fires 10 a second). */
export function alarm(x: number, z: number, r: number, secs: number) {
  for (const d of DANGER)
    if (d.r === r && Math.abs(d.x - x) < 6 && Math.abs(d.z - z) < 6) {
      d.until = Math.max(d.until, nowS + secs);
      return;
    }
  DANGER.push({ x, z, r, until: nowS + secs });
}
/** W7 (fans.ts): passers-by gathered round a Hero are moved and posed by the crowd, not by their sidewalk path. */
export const FAN_HOOK = { pose: null as null | ((p: any, h: Human, side: T.Vector3) => void) };
/** Called once when the player's gunfire kills a passer-by (citywar reports it to the authority as heat). */
export const PED_HOOK = { killed: null as null | ((how: 'shot' | 'beaten') => void) };
const _sa = new T.Vector3(),
  _sb = new T.Vector3();
/**
 * A bullet from `a` to `b` (world points): the first passer-by on its line is hit. Their body is a capsule of radius
 * 0.32 m from the feet to 1.8 m; head shots (above 1.5 m) do 2.5x, body shots 1.6x the weapon's damage (people on the
 * street have no armour). Returns where it struck, or null. The crowd is each player's own scenery: no score,
 * money or capture depends on it, only the player's own heat (reported, never awarded).
 */
/** The last bullet tested against the crowd (for browser checks). */
export const PED_SHOT = { a: [0, 0, 0], b: [0, 0, 0], near: 1e9, zone: '', kill: false, ped: null as any };
export function shootPeds(att, a: T.Vector3, b: T.Vector3, dmg: number, apply = true): T.Vector3 | null {
  PED_SHOT.a = [a.x, a.y, a.z];
  PED_SHOT.b = [b.x, b.y, b.z];
  _sa.subVectors(b, a);
  const len = _sa.length();
  if (len < 0.01) return null;
  _sa.divideScalar(len);
  let best = null,
    bt = len,
    by = 0;
  for (const p of PEDS) {
    if (p.deadT > 0 || p.hid) continue;
    const dx = p.x - a.x,
      dz = p.z - a.z;
    // distance along the bullet's ground track, and across it
    const hl = Math.hypot(_sa.x, _sa.z) || 1e-6;
    const t = (dx * _sa.x + dz * _sa.z) / (hl * hl);
    if (t < 0.4 || t > bt) continue;
    const cx = a.x + _sa.x * t - p.x,
      cz = a.z + _sa.z * t - p.z;
    if (cx * cx + cz * cz > 0.32 * 0.32) continue;
    const y = a.y + _sa.y * t - groundAt(p.x, p.z);
    if (y < 0.05 || y > 1.8) continue;
    best = p;
    bt = t;
    by = y;
  }
  if (!best) return null;
  if (!apply) return _sb.set(a.x + _sa.x * bt, a.y + _sa.y * bt, a.z + _sa.z * bt);
  const p = best;
  const kx = _sa.x,
    kz = _sa.z,
    hk = Math.hypot(kx, kz) || 1;
  // W1: where on the body, from the height and how far off the centre line the bullet passed: a head shot is fatal,
  // the chest nearly always is, the gut and limbs wound (they limp, hold an arm or double over, and bleed as they go)
  const cx = a.x + _sa.x * bt - p.x,
    cz = a.z + _sa.z * bt - p.z;
  const off = Math.hypot(cx, cz);
  const zone: 'head' | 'chest' | 'gut' | 'arm' | 'leg' =
    by > 1.5 ? 'head' : by < 0.88 ? 'leg' : off > 0.2 && by > 0.95 ? 'arm' : by > 1.17 ? 'chest' : 'gut';
  const mul = { head: 99, chest: 2.6, gut: 1.5, arm: 0.6, leg: 0.75 }[zone];
  const was = p.hp;
  hitPed(p, att, dmg * mul, kx / hk, kz / hk, zone === 'head' ? 3 : 2.2, true, 'shot', zone);
  PED_SHOT.zone = zone;
  PED_SHOT.kill = was > 0 && p.hp <= 0;
  PED_SHOT.ped = p;
  if (was > 0 && p.hp <= 0 && PED_HOOK.killed) PED_HOOK.killed('shot');
  return _sb.set(a.x + _sa.x * bt, a.y + _sa.y * bt, a.z + _sa.z * bt);
}
let nowS = 0;
const _civ = { type: 'civ', side: 'c', name: 'A passer-by', x: 0, z: 0, yaw: 0, cw: '' };
/** Fighting, fleeing, knocked about, walking back to the sidewalk path, or dead. Returns true while off the path. */
function pedCombat(p, i: number, dt: number, pathX: number, pathZ: number) {
  if (p.deadT > 0) {
    p.deadT += dt;
    p.cv = 0;
    if (p.deadT > 0.8 && !p.pool) p.pool = bloodPool(p.x, groundAt(p.x, p.z), p.z, 0.75 + Math.random() * 0.35, 60);
    // the body stays for a minute, then the passer-by is replaced by someone new (out of sight when possible)
    const far = Math.hypot(p.x - camera.position.x, p.z - camera.position.z) > 70;
    if ((p.deadT > 60 && far) || p.deadT > 120) Object.assign(p, PED_LIFE, { look: null, pool: null });
    return true;
  }
  p.hurtT = Math.max(0, p.hurtT - dt);
  p.barT = Math.max(0, p.barT - dt);
  p.atkCd -= dt;
  // knock-back
  p.x += p.kbx * dt;
  p.z += p.kbz * dt;
  const kd = Math.exp(-dt * 6);
  p.kbx *= kd;
  p.kbz *= kd;
  let mx = 0,
    mz = 0,
    sp = 0;
  const f = p.fight;
  if (f) {
    const dx = f.x - p.x,
      dz = f.z - p.z,
      d = Math.hypot(dx, dz);
    if (f.dead > 0 || !f.active || d > 18 || p.hp < p.max * 0.3) {
      // the attacker is gone, too far, or the fight is lost: run
      p.fight = null;
      p.fleeT = 6;
      p.fx = f.x;
      p.fz = f.z;
    } else {
      p.yaw = Math.atan2(dx, dz);
      if (p.atkT > 0) {
        p.atkT += dt;
        if (!p.atkDone && p.atkT > 0.2) {
          p.atkDone = true;
          const fwd = (dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) / (d || 1);
          if (d < 1.7 && fwd > 0.5) punchBack(p, f, dx / (d || 1), dz / (d || 1));
        }
        if (p.atkT > 0.45) p.atkT = 0;
      } else if (d > 1.15) {
        mx = dx / d;
        mz = dz / d;
        sp = 3.4;
      } else if (p.atkCd <= 0 && p.hurtT <= 0) {
        p.atkT = 1e-4;
        p.atkDone = false;
        p.atkSeq++;
        p.atkCd = 0.9 + Math.random() * 0.7;
      }
      if (d < 0.75) {
        mx = -dx / (d || 1);
        mz = -dz / (d || 1);
        sp = 1.5;
      }
    }
  } else if (p.fleeT > 0) {
    p.fleeT -= dt;
    const dx = p.x - p.fx,
      dz = p.z - p.fz,
      d = Math.hypot(dx, dz) || 1;
    mx = dx / d;
    mz = dz / d;
    sp = p.wound === 'leg' ? 1.5 : p.wound === 'gut' ? 2.2 : p.wound === 'arm' ? 4.2 : 5;
    p.yaw = Math.atan2(mx, mz);
  } else {
    // calm again: walk back to the sidewalk path, then carry on
    const dx = pathX - p.x,
      dz = pathZ - p.z,
      d = Math.hypot(dx, dz);
    if (d < 0.5 && Math.hypot(p.kbx, p.kbz) < 0.3) {
      p.free = false;
      return false;
    }
    mx = dx / (d || 1);
    mz = dz / (d || 1);
    sp = 1.6;
    p.yaw = Math.atan2(mx, mz);
  }
  if (p.hurtT > 0) sp *= 0.3;
  else if (p.wound === 'leg') sp = Math.min(sp, 1.5);
  // a wound bleeds: drops on the sidewalk behind them as they go
  if (p.wound && (p.dripT -= dt) <= 0) {
    p.dripT = 0.5 + Math.random() * 0.5;
    if (Math.hypot(p.x - camera.position.x, p.z - camera.position.z) < 40) bloodBurst(p.x, groundAt(p.x, p.z) + 0.9, p.z, 0, 0, 2);
  }
  p.x += mx * sp * dt;
  p.z += mz * sp * dt;
  pushOut(p, 0.35);
  p.cv = sp;
  return true;
}
function punchBack(p, f, kx: number, kz: number) {
  const dmg = 5 + Math.floor(Math.random() * 4);
  if (f.type === 'player' && CW_HOOK.on() && CW_HOOK.hurt) {
    // City War: the player's health belongs to the authority; report the blow against ourselves
    if (f.inv > 0) return popup(f.x, 2.2, f.z, 'Dodged', '#d6c8ff');
    CW_HOOK.hurt(f, dmg);
    f.hurt = 0.22;
    f.vx += kx * 2.2;
    f.vz += kz * 2.2;
    bloodBurst(f.x, 1.45, f.z, kx, kz, 3);
    popup(f.x, 2.3, f.z, '-' + dmg, '#ff6b5a');
    return;
  }
  _civ.x = p.x;
  _civ.z = p.z;
  _civ.yaw = p.yaw;
  hit(_civ, f, dmg, kx, kz, 2.2, false);
}
/* bars over hurt passers-by (pooled, like the fighters' bars) */
const BARS: T.Group[] = [];
function pedBars() {
  if (!BARS.length)
    for (let i = 0; i < 8; i++) {
      const g = new T.Group();
      const bk = new T.Mesh(
        new T.PlaneGeometry(0.9, 0.1),
        new T.MeshBasicMaterial({
          color: 0x05070d,
          transparent: true,
          opacity: 0.7,
          depthTest: false,
          toneMapped: false,
        }),
      );
      const fl = new T.Mesh(
        new T.PlaneGeometry(0.84, 0.065),
        new T.MeshBasicMaterial({ color: 0xffffff, depthTest: false, toneMapped: false }),
      );
      fl.position.z = 0.001;
      bk.renderOrder = 20;
      fl.renderOrder = 21;
      g.add(bk, fl);
      g.userData.fill = fl;
      g.visible = false;
      scene.add(g);
      BARS.push(g);
    }
  let k = 0;
  const cx = camera.position.x,
    cz = camera.position.z;
  for (const p of PEDS) {
    if (k >= BARS.length) break;
    if (p.barT <= 0 || p.deadT > 0 || p.hid || Math.hypot(p.x - cx, p.z - cz) > 35) continue;
    const g = BARS[k++],
      w = Math.max(0.001, p.hp / p.max);
    g.visible = true;
    g.position.set(p.x, groundAt(p.x, p.z) + 2.05, p.z);
    g.quaternion.copy(camera.quaternion);
    const fl = g.userData.fill;
    fl.scale.x = w;
    fl.position.x = -(1 - w) * 0.42;
    fl.material.color.setHSL(0.33 * w, 0.75, 0.5);
  }
  for (; k < BARS.length; k++) BARS[k].visible = false;
}

/* ---- near pedestrians as skinned people */
const PEOPLE: { h: Human; base: string; ped: number }[] = [];
let PEOPLE_RANGE = 70;
/** Beyond this the reduced meshes are used (meshoptimizer, see prepareLods in humans.ts). */
const LOD_NEAR = 28;
const _fr = new T.Frustum(),
  _pv = new T.Matrix4(),
  _sp = new T.Sphere(new T.Vector3(), 2.2);
let peopleT = 0;
const HIDDEN = new T.Matrix4().makeScale(0, 0, 0);
const _lat = new T.Vector3(),
  _fw = new T.Vector3();
/** The passer-by bodies in use: those loaded at start; growCrowd adds the rest when they arrive. */
let CROWD: string[] = [];
let PEOPLE_K = 0;
/** How many of the full-body people may be shown (the frame governor lowers it on slow machines). */
let PEOPLE_CAP = 1e9;
GOV.setCrowd = (share) => {
  PEOPLE_CAP = share >= 1 ? 1e9 : Math.round(PEOPLE.length * share);
  peopleT = 0;
};
function initPeople(k) {
  PEOPLE_K = k;
  PEOPLE_RANGE = QUAL[ENV.quality].peopleR || 70;
  CROWD = CIV_BASES.filter(baseLoaded);
  if (!CROWD.length) return;
  for (let i = 0; i < k; i++) {
    const base = CROWD[i % CROWD.length];
    const h = new Human(civilianLook(base));
    h.root.visible = false;
    scene.add(h.root);
    PEOPLE.push({ h, base, ped: -1 });
  }
  PEDS.forEach((p, i) => (p.base = CROWD[i % CROWD.length]));
}
/** More passer-by bodies have loaded: share the people slots and the pedestrians among all of them. */
export function growCrowd() {
  const all = CIV_BASES.filter(baseLoaded);
  if (!PEOPLE.length) return void (PEOPLE_K && all.length && initPeople(PEOPLE_K));
  if (all.length <= CROWD.length) return;
  CROWD = all;
  // rebuild the slots round-robin over every body, reusing the people already made where the body matches
  const k = PEOPLE.length;
  const old = PEOPLE.splice(0, k);
  for (let i = 0; i < k; i++) {
    const base = CROWD[i % CROWD.length];
    const j = old.findIndex((s) => s.base === base);
    if (j >= 0) {
      const s = old.splice(j, 1)[0];
      s.ped = -1;
      s.h.root.visible = false;
      PEOPLE.push(s);
      continue;
    }
    const h = new Human(civilianLook(base));
    h.root.visible = false;
    scene.add(h.root);
    PEOPLE.push({ h, base, ped: -1 });
  }
  for (const s of old) {
    scene.remove(s.h.root);
    disposeHuman(s.h);
  }
  PEDS.forEach((p, i) => {
    const b = CROWD[i % CROWD.length];
    if (p.base !== b) {
      p.base = b;
      p.look = null;
    }
  });
}
function assignPeople() {
  // nearest pedestrians per body base; keep existing assignments that are still near
  const cx = camera.position.x,
    cz = camera.position.z;
  const near = {};
  PEDS.forEach((p, i) => {
    const d = Math.hypot(p.x - cx, p.z - cz);
    if (d >= PEOPLE_RANGE) return;
    // people in view are picked before those behind the camera
    _sp.center.set(p.x, 1, p.z);
    const s = _fr.intersectsSphere(_sp) ? d : d * 3 + 40;
    (near[p.base] = near[p.base] || []).push([s, i]);
  });
  for (const b of CROWD) {
    const slots = PEOPLE.filter((s, i) => s.base === b && i < PEOPLE_CAP);
    PEOPLE.forEach((s, i) => {
      if (i >= PEOPLE_CAP && s.ped >= 0) {
        s.ped = -1;
        s.h.root.visible = false;
      }
    });
    const list = (near[b] || [])
      .sort((a, c) => a[0] - c[0])
      .slice(0, slots.length)
      .map((a) => a[1]);
    const want = new Set(list);
    const free = [];
    for (const s of slots) {
      if (s.ped >= 0 && want.has(s.ped)) want.delete(s.ped);
      else free.push(s);
    }
    for (const s of free) {
      const next = want.values().next();
      if (next.done) {
        s.ped = -1;
        s.h.root.visible = false;
        continue;
      }
      want.delete(next.value);
      s.ped = next.value;
      const p = PEDS[s.ped];
      if (!p.look) p.look = civilianLook(b); // each pedestrian keeps its own outfit
      s.h.setLook(p.look);
      s.h.root.visible = true;
    }
  }
}
function updPeople(dt) {
  if (!PEOPLE.length) return;
  peopleT -= dt;
  if (peopleT <= 0) {
    peopleT = 0.4;
    assignPeople();
  }
  _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _fr.setFromProjectionMatrix(_pv);
  for (const s of PEOPLE) {
    if (s.ped < 0) continue;
    const p = PEDS[s.ped],
      h = s.h;
    // the slot's pedestrian stays hidden as a block figure even when off screen
    if (BOX_PEDS) {
      pedTorso.setMatrixAt(s.ped, HIDDEN);
      pedHead.setMatrixAt(s.ped, HIDDEN);
      pedLegL.setMatrixAt(s.ped, HIDDEN);
      pedLegR.setMatrixAt(s.ped, HIDDEN);
    }
    _sp.center.set(p.x, 1, p.z);
    const d = Math.hypot(p.x - camera.position.x, p.z - camera.position.z);
    const vis = _fr.intersectsSphere(_sp);
    h.root.visible = vis;
    if (!vis) continue; // off screen: no animation or skinning work
    const v = p.cv;
    const cs = h.meta.clipSpeed || {};
    const run = v > 3;
    if (p.hid) {
      h.root.visible = false;
      continue;
    }
    const idle = p.fight && p.deadT <= 0 ? 'guard' : 'idle';
    h.blend(v < 0.1 ? { [idle]: 1 } : run ? { run: 1 } : { walk: 1 }, {
      walk: v / (cs.walk || 1.6),
      run: v / (cs.run || 3.5),
    });
    if (p.atkSeq !== (s as any).seq) {
      (s as any).seq = p.atkSeq;
      if (p.atkT > 0) h.playOnce(p.atkSeq % 2 ? 'punch' : 'punch_l', 0.45);
    }
    h.mixer.update(dt);
    // dying: the knees go (a short sag), then the body tips back to the ground
    const sag = p.deadT > 0 ? ease(Math.min(1, p.deadT / 0.22)) : 0;
    const dead = p.deadT > 0 ? ease(Math.min(1, Math.max(0, p.deadT - 0.12) / 0.55)) : 0;
    h.root.position.set(p.x, groundAt(p.x, p.z) - sag * (1 - dead) * 0.28 + dead * 0.12, p.z);
    h.root.rotation.y = p.yaw;
    h.root.rotation.x = -dead * (Math.PI / 2) * (p.fallK || 1);
    if (p.deadT > 0 && dead < 1) {
      h.root.updateMatrixWorld();
      _lat.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
      h.addWorldRot('Spine', _lat, 0.5 * sag * (1 - dead));
      h.addWorldRot('Neck', _lat, -0.4 * (1 - dead) * sag);
    }
    if (p.wound && !dead) {
      h.root.updateMatrixWorld();
      _lat.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
      const t = performance.now() / 1000;
      if (p.wound === 'gut') {
        h.addWorldRot('Spine', _lat, 0.45);
        h.addWorldRot('Neck', _lat, -0.2);
      } else if (p.wound === 'leg') {
        // a limp: the body dips and leans over the good leg on every step
        const st = Math.abs(Math.sin(t * 4.2 + p.x));
        h.root.position.y -= st * 0.07;
        h.addWorldRot('Spine', _lat, 0.15 + st * 0.12);
        _fw.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
        h.addWorldRot('Hips', _fw, 0.12 * st);
      } else {
        // holding the arm: the other hand clamps it, the hurt one hangs in close
        _fw.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
        h.addWorldRot('LeftArm', _fw, 0.55);
        h.addWorldRot('RightArm', _lat, -0.9);
        h.addWorldRot('RightForeArm', _lat, -1.1);
        h.addWorldRot('Spine', _fw, 0.12);
      }
    }
    if ((p.fan || p.give) && FAN_HOOK.pose && !dead) {
      h.root.updateMatrixWorld();
      _lat.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
      FAN_HOOK.pose(p, h, _lat);
    }
    if (p.hurtT > 0 && !dead) {
      h.root.updateMatrixWorld();
      _lat.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
      const k = p.hurtT / 0.4;
      h.addWorldRot('Spine', _lat, -0.4 * k);
      h.addWorldRot('Neck', _lat, 0.35 * k);
    }
    h.setShadow(d < 35);
    h.setLod(d > LOD_NEAR);
  }
}
/* ---- keep the crowd where the player is
   Pedestrians that end up far from the camera are moved to a sidewalk 60-170 m away (preferably behind or beside the
   camera, where the move cannot be seen), so the streets around the player stay busy wherever they go. */
let WALK = [],
  WALK_MID = [],
  recycleI = 0;
const RECYCLE_FAR = 380;
let lastCx = 1e9,
  lastCz = 1e9;
function recycle() {
  if (!WALK.length) return;
  const cx = camera.position.x,
    cz = camera.position.z;
  // first frame or a jump (spawn, respawn, teleport): spread the whole crowd around the new spot at once
  const all = Math.hypot(cx - lastCx, cz - lastCz) > 250;
  lastCx = cx;
  lastCz = cz;
  const dMin = all ? 8 : 60,
    dMax = all ? 320 : 170;
  camera.getWorldDirection(_dir);
  const fl = Math.hypot(_dir.x, _dir.z) || 1,
    fx = _dir.x / fl,
    fz = _dir.z / fl;
  for (let k = 0; k < (all ? PEDS.length : 40); k++) {
    recycleI = (recycleI + 1) % PEDS.length;
    const p = PEDS[recycleI];
    if (Math.hypot(p.x - cx, p.z - cz) < (all ? 200 : RECYCLE_FAR)) continue;
    for (let tries = 0; tries < (all ? 30 : 12); tries++) {
      const j = (Math.random() * WALK.length) | 0,
        m = WALK_MID[j];
      const dx = m.x - cx,
        dz = m.z - cz,
        d = Math.hypot(dx, dz);
      if (d < dMin || d > dMax) continue;
      if (!all && tries < 8 && (dx * fx + dz * fz) / d > 0.5 && d < 140) continue; // in plain view
      const e = WALK[j];
      p.e = e.id;
      p.s = rnd(0, e.len);
      p.dir = Math.random() < 0.5 ? 1 : -1;
      p.panic = 0;
      // someone new walks here: a body or a brawl left far behind does not travel with them
      if (p.deadT > 0 || p.free) Object.assign(p, PED_LIFE, { look: null, pool: null });
      break;
    }
  }
}
let recycleT = 0;
const _dir = new T.Vector3();
export let lastFight = { x: 0, z: 0, t: -99 };
export function updPeds(dt, now) {
  if (!pedTorso) return;
  nowS = now;
  const n = pedTorso.count;
  recycleT -= dt;
  if (recycleT <= 0 || Math.hypot(camera.position.x - lastCx, camera.position.z - lastCz) > 250) {
    recycleT = 0.5;
    recycle();
  }
  for (let i = 0; i < n; i++) {
    const p = PEDS[i];
    let e = EDGES[p.e];
    if (now - lastFight.t < 2 && Math.hypot(p.x - lastFight.x, p.z - lastFight.z) < 22) {
      if (p.panic <= 0) p.panic = 3;
      p.fx = lastFight.x;
      p.fz = lastFight.z;
    }
    for (const d of DANGER)
      if (
        d.until > now &&
        Math.abs(p.x - d.x) < d.r &&
        Math.abs(p.z - d.z) < d.r &&
        Math.hypot(p.x - d.x, p.z - d.z) < d.r
      ) {
        if (p.panic <= 0) p.panic = 3;
        else p.panic = Math.max(p.panic, 1.5);
        p.fx = d.x;
        p.fz = d.z;
      }
    const threatD = Math.hypot(p.x - p.fx, p.z - p.fz);
    if (p.panic > 0) {
      p.panic -= dt;
      if (p.panic > 2.9) {
        const fx = Math.sin(p.yaw),
          fz = Math.cos(p.yaw);
        if ((p.fx - p.x) * fx + (p.fz - p.z) * fz > 0) p.dir *= -1;
      }
      // hiding: step off toward the buildings and stay inside while it lasts
      if (p.react === 1) {
        p.off = Math.min(6.5, p.off + dt * 2);
        if (p.off >= 6.4) p.hid = 1;
      }
    } else if (p.hid) {
      // it is over: come back out after a moment
      p.hid += dt;
      if (p.hid > 4 + (i % 7)) {
        p.hid = 0;
        p.off = 2.1 + (i % 5) * 0.35;
      }
    }
    // W9: walking over to give a broke Hero money (donate-ui.ts moves them; a scare ends it)
    if (p.give && p.deadT <= 0) {
      if (p.panic > 0 || p.hurtT > 0 || p.fight || p.fleeT > 0) p.give = null;
      else continue;
    }
    // W7: one of a Hero's crowd (fans.ts moves them; a scare sends them running like anyone else)
    if (p.fan && p.deadT <= 0) {
      if (p.panic > 0 || p.hurtT > 0 || p.fight || p.fleeT > 0) {
        p.fan = null;
        if (!p.fight) p.fleeT = Math.max(p.fleeT, 4 + Math.random() * 3);
      } else continue;
    }
    if (p.free || p.deadT > 0) {
      // off the path: the path point is where they go back to once it is over
      edgePoint(e, p.dir > 0 ? p.s : e.len - p.s, _ep);
      const o = (walkBase(e, p.side) + p.off) * p.side;
      if (pedCombat(p, i, dt, _ep.x + -_ep.tz * o, _ep.z + _ep.tx * o)) continue;
    }
    const watching = p.panic > 0 && p.react === 2 && threatD > 32;
    // a closed road (The Strip during a race): wait at the curb rather than step into it, even when running from something
    const held = PED_HOLD.fn && PED_HOLD.fn(p.x, p.z, p.x + Math.sin(p.yaw) * 1.2, p.z + Math.cos(p.yaw) * 1.2);
    let v = p.hid || held ? 0 : watching ? 0 : p.panic > 0 ? (p.react === 1 ? 2.6 : 4.6) : p.v;
    // caught on the closed road when it shut: run for the curb (a crossing is ~15 m: clear before the lights go green)
    if (v > 0 && v < 4.6 && PED_HOLD.inside && PED_HOLD.inside(p.x, p.z)) v = 4.6;
    p.cv = v;
    if (watching) p.yaw = Math.atan2(p.fx - p.x, p.fz - p.z);
    p.s += v * dt;
    if (p.s >= e.len) {
      const nodeI = p.dir > 0 ? e.b : e.a,
        nd = NODES[nodeI];
      const opts = nd.e.filter((k) => k !== p.e && (EDGES[k].cls === 2 || EDGES[k].cls === 3) && EDGES[k].inD);
      if (opts.length) {
        const ne = pick(opts);
        p.s -= e.len;
        p.e = ne;
        p.dir = EDGES[ne].a === nodeI ? 1 : -1;
      } else {
        p.dir *= -1;
        p.s = e.len - p.s;
      }
      e = EDGES[p.e];
    }
    edgePoint(e, p.dir > 0 ? p.s : e.len - p.s, _ep);
    const tx = _ep.tx * p.dir,
      tz = _ep.tz * p.dir;
    const o = (walkBase(e, p.side) + p.off) * p.side;
    p.x = _ep.x + -_ep.tz * o;
    p.z = _ep.z + _ep.tx * o;
    if (!watching) p.yaw = Math.atan2(tx, tz);
    p.ph += dt * v * 3.2;
    // The optional block-figure debug view is hidden in normal play. Simulation and full-body
    // animation remain unchanged, but do not build four invisible instance transforms per pedestrian.
    if (BOX_PEDS) {
      const bob = Math.abs(Math.sin(p.ph)) * 0.05 + groundAt(p.x, p.z),
        sw = Math.sin(p.ph) * 0.55 * (v / 1.4);
      _o.position.set(p.x, bob, p.z);
      _o.rotation.set(0, p.yaw, 0);
      _o.scale.setScalar(1);
      _o.updateMatrix();
      pedTorso.setMatrixAt(i, _o.matrix);
      pedHead.setMatrixAt(i, _o.matrix);
      _o.position.set(p.x + Math.cos(p.yaw) * -0.1, 0.9 + bob, p.z - Math.sin(p.yaw) * -0.1);
      _o.rotation.set(sw, p.yaw, 0, 'YXZ');
      _o.updateMatrix();
      pedLegL.setMatrixAt(i, _o.matrix);
      _o.position.set(p.x + Math.cos(p.yaw) * 0.1, 0.9 + bob, p.z - Math.sin(p.yaw) * 0.1);
      _o.rotation.set(-sw, p.yaw, 0, 'YXZ');
      _o.updateMatrix();
      pedLegR.setMatrixAt(i, _o.matrix);
      _o.rotation.order = 'XYZ';
    }
  }
  updPeople(dt);
  pedBars();
  if (BOX_PEDS) {
    pedTorso.instanceMatrix.needsUpdate =
      pedHead.instanceMatrix.needsUpdate =
      pedLegL.instanceMatrix.needsUpdate =
      pedLegR.instanceMatrix.needsUpdate = true;
  }
}
/** For tests: the people slots by body and how many are showing someone. */
export const crowdInfo = () => ({
  bases: CROWD.slice(),
  slots: PEOPLE.length,
  shown: PEOPLE.filter((s) => s.ped >= 0).length,
});

/** W1: the skinned person drawing a pedestrian right now (null when they are too far to have one). */
export function pedHuman(p): Human | null {
  for (const s of PEOPLE) if (s.ped >= 0 && PEDS[s.ped] === p) return s.h;
  return null;
}
