// Contacts between a driven car and the world: building footprints (walls and corners), parked cars, traffic and
// other cars left in the street. The car is an oriented box (its body length and width); each contact pushes it out
// and applies an impulse at the contact point, so a glancing blow scrapes and turns the car, a head-on one stops it.
// Run after every physics step (sim.ts STEP). No allocation per call.
import { forNear, inBuilding, nearestEdge } from '../world/collision';
import { slotsNear } from '../world/parked';
import { postsNear, type Post } from '../world/posts';
import { CARS } from '../traffic/traffic';
import { vehicleTemplate } from '../street/traffic';
import type { VehicleSpec, VehicleState } from './sim';

/** Another solid box: centre, heading, half length, half width. */
export type Box = { x: number; z: number; yaw: number; hl: number; hw: number; w?: string };
export type Impact = { speed: number; x: number; z: number; what: string };

const E = 0.12; // restitution: cars crumple, they do not bounce
const MU = 0.35; // scraping friction along a wall
const _bld: any[] = [];
const _boxes: Box[] = [];
const _posts: Post[] = [];
const _poolBox: Box[] = [];
let _pb = 0;
function box(x: number, z: number, yaw: number, hl: number, hw: number) {
  const b = _poolBox[_pb] || (_poolBox[_pb] = { x: 0, z: 0, yaw: 0, hl: 0, hw: 0 });
  _pb++;
  b.x = x;
  b.z = z;
  b.yaw = yaw;
  b.hl = hl;
  b.hw = hw;
  b.w = undefined;
  return b;
}
/** Points around the car's outline, in its own frame (a forward, b sideways); corners rounded off a little. */
function outline(spec: VehicleSpec) {
  const hl = spec.L / 2,
    hw = spec.W / 2,
    c = 0.18;
  const P: [number, number][] = [];
  for (const b of [-hw + c, -hw * 0.33, hw * 0.33, hw - c]) {
    P.push([hl, b]);
    P.push([-hl, b]);
  }
  for (let i = 0; i <= 6; i++) {
    const a = -hl + c + ((2 * hl - 2 * c) * i) / 6;
    P.push([a, hw]);
    P.push([a, -hw]);
  }
  return P;
}
const OUT = new WeakMap<VehicleSpec, [number, number][]>();

/**
 * The car's centre of the body is `off` ahead of the state's position (the centre of mass). Resolves up to four
 * contacts in turn (deepest first) and returns the hardest impact, or null.
 */
export function collide(spec: VehicleSpec, s: VehicleState, off: number, others: Box[], out: Impact): Impact | null {
  let pts = OUT.get(spec);
  if (!pts) OUT.set(spec, (pts = outline(spec)));
  const hl = spec.L / 2,
    hw = spec.W / 2,
    R = hl + 1.5;
  // what is near, gathered once per step
  _bld.length = 0;
  forNear(s.x, s.z, R, (b) => {
    if (b.maxx < s.x - R || b.minx > s.x + R || b.maxz < s.z - R || b.minz > s.z + R) return;
    if (!_bld.includes(b)) _bld.push(b);
  });
  _boxes.length = 0;
  _pb = 0;
  // street furniture (lamp posts, trees, hydrants): circles, resolved on their own below (a thin box could push the
  // car out through its far side)
  _posts.length = 0;
  postsNear(s.x, s.z, R, (p) => _posts.push(p));
  slotsNear(s.x, s.z, R, (sl) => _boxes.push(box(sl.x, sl.z, sl.yaw, sl.L / 2, sl.W / 2)));
  for (const c of CARS as any[]) {
    if (c.gone || Math.abs(c.x - s.x) > R + 7 || Math.abs(c.z - s.z) > R + 7) continue;
    const t = vehicleTemplate(c.vk);
    _boxes.push(box(c.x, c.z, c.yaw, t.L / 2, t.W / 2));
  }
  for (const o of others) if (Math.abs(o.x - s.x) < R + 4 && Math.abs(o.z - s.z) < R + 4) _boxes.push(o);
  let worst: Impact | null = null;
  for (let iter = 0; iter < 4; iter++) {
    const fx = Math.sin(s.yaw),
      fz = Math.cos(s.yaw);
    const sx = Math.cos(s.yaw),
      sz = -Math.sin(s.yaw);
    const cx = s.x + fx * off,
      cz = s.z + fz * off;
    // deepest contact this round: point (px, pz), normal (nx, nz) pushing the car out, depth d
    let best = 0,
      bpx = 0,
      bpz = 0,
      bnx = 0,
      bnz = 0,
      what = '';
    // 1. the car's outline inside a building or another box
    for (const [a, b] of pts) {
      const px = cx + fx * a + sx * b,
        pz = cz + fz * a + sz * b;
      for (const bl of _bld) {
        if (px < bl.minx || px > bl.maxx || pz < bl.minz || pz > bl.maxz) continue;
        if (!inBuilding(bl, px, pz)) continue;
        const e = nearestEdge(bl, px, pz);
        if (e.d > best && e.d > 1e-4) {
          best = e.d;
          bpx = px;
          bpz = pz;
          bnx = (e.x - px) / e.d;
          bnz = (e.z - pz) / e.d;
          what = 'building';
        }
      }
      for (const o of _boxes) {
        const dx = px - o.x,
          dz = pz - o.z;
        const ofx = Math.sin(o.yaw),
          ofz = Math.cos(o.yaw);
        const oa = dx * ofx + dz * ofz,
          ob = dx * ofz - dz * ofx;
        const da = o.hl - Math.abs(oa),
          db = o.hw - Math.abs(ob);
        if (da <= 0 || db <= 0) continue;
        const d = Math.min(da, db);
        if (d > best) {
          best = d;
          bpx = px;
          bpz = pz;
          if (da < db) {
            bnx = Math.sign(oa) * ofx;
            bnz = Math.sign(oa) * ofz;
          } else {
            bnx = Math.sign(ob) * ofz;
            bnz = -Math.sign(ob) * ofx;
          }
          what = o.w || 'car';
        }
      }
    }
    // 2. building corners and other cars' corners poking into the car
    const pen = (vx: number, vz: number, kind: string) => {
      const dx = vx - cx,
        dz = vz - cz;
      const a = dx * fx + dz * fz,
        b = dx * sx + dz * sz;
      const da = hl - Math.abs(a),
        db = hw - Math.abs(b);
      if (da <= 0 || db <= 0) return;
      const d = Math.min(da, db);
      if (d <= best) return;
      best = d;
      bpx = vx;
      bpz = vz;
      // the car moves away from the corner, along its own axis of least overlap
      if (db < da) {
        bnx = -Math.sign(b) * sx;
        bnz = -Math.sign(b) * sz;
      } else {
        bnx = -Math.sign(a) * fx;
        bnz = -Math.sign(a) * fz;
      }
      what = kind;
    };
    for (const bl of _bld)
      for (const r of bl.rings) {
        for (let i = 0; i < r.length; i += 2) {
          const vx = r[i],
            vz = r[i + 1];
          if (Math.abs(vx - cx) < R && Math.abs(vz - cz) < R) pen(vx, vz, 'building');
        }
      }
    for (const o of _boxes) {
      const ofx = Math.sin(o.yaw),
        ofz = Math.cos(o.yaw);
      for (const ka of [-1, 1])
        for (const kb of [-1, 1]) pen(o.x + ofx * o.hl * ka + ofz * o.hw * kb, o.z + ofz * o.hl * ka - ofx * o.hw * kb, o.w || 'car');
    }
    // 3. posts: the closest point of the car's box to the post's centre, closer than its radius
    for (const q of _posts) {
      const dx = q.x - cx,
        dz = q.z - cz;
      const a = dx * fx + dz * fz,
        b = dx * sx + dz * sz;
      if (Math.abs(a) > hl + q.r || Math.abs(b) > hw + q.r) continue;
      let d: number, nx: number, nz: number, ppx: number, ppz: number;
      if (Math.abs(a) < hl && Math.abs(b) < hw) {
        // the post's centre is inside the car: out through the nearer face, the post's radius beyond it
        const da = hl - Math.abs(a),
          db = hw - Math.abs(b);
        if (da < db) {
          d = da + q.r;
          nx = -Math.sign(a) * fx;
          nz = -Math.sign(a) * fz;
        } else {
          d = db + q.r;
          nx = -Math.sign(b) * sx;
          nz = -Math.sign(b) * sz;
        }
        ppx = q.x;
        ppz = q.z;
      } else {
        const ca = Math.max(-hl, Math.min(hl, a)),
          cb = Math.max(-hw, Math.min(hw, b));
        const ea = ca - a,
          eb = cb - b;
        const dist = Math.hypot(ea, eb);
        if (dist >= q.r || dist < 1e-6) continue;
        d = q.r - dist;
        nx = (ea * fx + eb * sx) / dist;
        nz = (ea * fz + eb * sz) / dist;
        ppx = cx + fx * ca + sx * cb;
        ppz = cz + fz * ca + sz * cb;
      }
      if (d > best) {
        best = d;
        bpx = ppx;
        bpz = ppz;
        bnx = nx;
        bnz = nz;
        what = 'pole';
      }
    }
    if (best <= 0) break;
    // push out (a little extra so the next step starts clear), then the impulse at the contact point
    s.x += bnx * (best + 0.002);
    s.z += bnz * (best + 0.002);
    const rx = bpx - s.x,
      rz = bpz - s.z;
    // velocity of the contact point: v + r_yaw * (rz, -rx)
    const vpx = s.vx + s.r * rz,
      vpz = s.vz - s.r * rx;
    const vn = vpx * bnx + vpz * bnz;
    if (vn < 0) {
      const Iz = (spec.mass * (spec.L * spec.L + spec.W * spec.W)) / 12;
      const k = rz * bnx - rx * bnz;
      const jn = (-(1 + E) * vn) / (1 / spec.mass + (k * k) / Iz);
      // friction along the surface, limited by the normal impulse
      const tx = -bnz,
        tz = bnx;
      const vt = vpx * tx + vpz * tz;
      const kt = rz * tx - rx * tz;
      let jt = -vt / (1 / spec.mass + (kt * kt) / Iz);
      jt = Math.max(-MU * jn, Math.min(MU * jn, jt));
      s.vx += (jn * bnx + jt * tx) / spec.mass;
      s.vz += (jn * bnz + jt * tz) / spec.mass;
      s.r += (jn * k + jt * kt) / Iz;
      if (!worst || -vn > worst.speed) {
        worst = out;
        out.speed = -vn;
        out.x = bpx;
        out.z = bpz;
        out.what = what;
      }
    }
  }
  return worst;
}
