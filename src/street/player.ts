// Player control for the street slice. Two playable characters (male and female) walk W 125th St together: the one
// you control and a companion who keeps beside you; Tab swaps them. Movement uses the game's numbers (jump 7.4 m/s,
// gravity 22 m/s², turn rate 14, the run speed 5.2 m/s) plus a walking pace as the default, since the slice is for
// looking at the street. The camera is the game's own follow camera (src/camera/follow.ts).
import * as T from 'three';
import { cam } from '../core/state';
import { clamp } from '../core/util';
import { lookBy } from '../camera/follow';
import { Human } from '../characters/humans';
import { pose } from '../characters/pose';
import { BuildingIndex, inPoly } from './data';
import { GroundIndex } from './ground';
import { Collider } from './props';
import { Grid } from './data';

export const keys: Record<string, boolean> = {};
export const WALK = 1.75,
  RUN = 5.2;

export type Actor = {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  speed: number;
  phase: number;
  dead: number;
  dodge: number;
  atk: any;
  combat: number;
  hurt: number;
  rig: { human: Human; root: T.Object3D; cape: boolean; lastAtk: any };
};

export function makeActor(h: Human, id: number, x: number, z: number, yaw: number): Actor {
  return { id, x, y: 0, z, vx: 0, vy: 0, vz: 0, yaw, speed: 0, phase: 0, dead: 0, dodge: 0, atk: null, combat: 0, hurt: 0, rig: { human: h, root: h.root, cape: false, lastAtk: null } };
}

export class World {
  colGrid = new Grid<Collider>(4);
  constructor(public bld: BuildingIndex, public ground: GroundIndex, colliders: Collider[]) {
    for (const c of colliders) this.colGrid.addBox(c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r, c);
  }
  /** Push a body of radius r out of buildings and props. */
  resolve(a: { x: number; z: number }, r = 0.32) {
    for (let it = 0; it < 3; it++) {
      for (const c of this.colGrid.at(a.x, a.z)) {
        const dx = a.x - c.x,
          dz = a.z - c.z,
          d = Math.hypot(dx, dz),
          m = c.r + r;
        if (d < m && d > 1e-5) {
          a.x = c.x + (dx / d) * m;
          a.z = c.z + (dz / d) * m;
        }
      }
      const b = this.bld.at(a.x, a.z) || this.bld.at(a.x + r, a.z) || this.bld.at(a.x - r, a.z) || this.bld.at(a.x, a.z + r) || this.bld.at(a.x, a.z - r);
      if (b) {
        // nearest point on the footprint outline, then step outside
        const ring = b.r[0];
        let best = Infinity,
          bx = a.x,
          bz = a.z;
        const n = ring.length / 2;
        for (let i = 0; i < n; i++) {
          const ax = ring[2 * i],
            az = ring[2 * i + 1],
            cx = ring[2 * ((i + 1) % n)],
            cz = ring[2 * ((i + 1) % n) + 1];
          const ex = cx - ax,
            ez = cz - az;
          const t = clamp(((a.x - ax) * ex + (a.z - az) * ez) / (ex * ex + ez * ez || 1), 0, 1);
          const px = ax + ex * t,
            pz = az + ez * t;
          const d = (px - a.x) ** 2 + (pz - a.z) ** 2;
          if (d < best) {
            best = d;
            bx = px;
            bz = pz;
          }
        }
        const inside = inPoly(a.x, a.z, b.r);
        const dx = a.x - bx,
          dz = a.z - bz,
          d = Math.hypot(dx, dz) || 1e-5;
        const s = inside ? -1 : 1;
        if (inside || d < r) {
          a.x = bx + (dx / d) * s * r * 1.01;
          a.z = bz + (dz / d) * s * r * 1.01;
        }
      }
    }
  }
  solid(x: number, z: number, y: number) {
    return this.bld.solid(x, z, y);
  }
}

const turn = (a: Actor, target: number, dt: number, rate: number) => {
  let d = target - a.yaw;
  d = ((((d + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
  a.yaw += d * Math.min(1, dt * rate);
};

function integrate(a: Actor, w: World, dt: number) {
  a.vy -= 22 * dt;
  const g = w.ground.height(a.x, a.z);
  a.y += a.vy * dt;
  if (a.y <= g) {
    // step up the curb smoothly, land on the ground
    a.y = a.y < g - 0.3 ? g : Math.max(a.y, g - 0.02) + (g - a.y) * Math.min(1, dt * 18);
    if (a.y < g) a.y = g;
    a.vy = 0;
  }
  a.x += a.vx * dt;
  a.z += a.vz * dt;
  w.resolve(a);
  a.speed = Math.hypot(a.vx, a.vz);
}

/** The controlled character: WASD relative to the camera, Shift runs, Space jumps. */
export function playerUpdate(a: Actor, w: World, dt: number) {
  const fw = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) + joy.y,
    rt = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + joy.x;
  const l = Math.hypot(fw, rt);
  const sy = Math.sin(cam.yaw),
    cy = Math.cos(cam.yaw);
  let wx = 0,
    wz = 0;
  if (l > 0.01) {
    wx = (-sy * fw + cy * rt) / l;
    wz = (-cy * fw - sy * rt) / l;
  }
  const run = keys.ShiftLeft || keys.ShiftRight || joy.run;
  const sp = Math.min(1, l) * (run ? RUN : WALK);
  const k = Math.min(1, dt * 8);
  a.vx += (wx * sp - a.vx) * k;
  a.vz += (wz * sp - a.vz) * k;
  if (l > 0.05) turn(a, Math.atan2(wx, wz), dt, 10);
  const g = w.ground.height(a.x, a.z);
  if (keys.Space && a.y <= g + 0.01) {
    a.vy = 7.4 * 0.62; // a hop, not the game's combat jump height
    keys.Space = false;
  }
  integrate(a, w, dt);
}

/** The companion keeps about 1.1 m to the leader's right, walking or running to catch up. */
export function companionUpdate(a: Actor, lead: Actor, w: World, dt: number) {
  const ry = lead.yaw;
  const tx = lead.x + Math.cos(ry) * -1.1 + Math.sin(ry) * -0.3,
    tz = lead.z - Math.sin(ry) * -1.1 + Math.cos(ry) * -0.3;
  const dx = tx - a.x,
    dz = tz - a.z,
    d = Math.hypot(dx, dz);
  let sp = 0;
  if (d > 0.25) sp = clamp(d * 1.6, 0, d > 4 ? RUN : Math.max(WALK, lead.speed * 1.05));
  if (lead.speed < 0.2 && d < 0.6) sp = 0;
  const ux = d > 1e-3 ? dx / d : 0,
    uz = d > 1e-3 ? dz / d : 0;
  const k = Math.min(1, dt * 6);
  a.vx += (ux * sp - a.vx) * k;
  a.vz += (uz * sp - a.vz) * k;
  if (sp > 0.3) turn(a, Math.atan2(a.vx, a.vz), dt, 8);
  else turn(a, lead.yaw, dt, 3);
  if (d > 12) {
    a.x = tx;
    a.z = tz;
  }
  integrate(a, w, dt);
}

export function animate(a: Actor, dt: number) {
  pose(a, dt);
}

// ---------------------------------------------------------------- input (keyboard, mouse look, wheel, touch)
export const joy = { x: 0, y: 0, run: false };
export function bindInput(cv: HTMLCanvasElement, onKey: (code: string) => void) {
  addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    if (!e.repeat) onKey(e.code);
  });
  addEventListener('keyup', (e) => (keys[e.code] = false));
  addEventListener('blur', () => {
    for (const k in keys) keys[k] = false;
  });
  let drag = false,
    lx = 0,
    ly = 0,
    locked = false;
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return;
    drag = true;
    lx = e.clientX;
    ly = e.clientY;
    if (!locked && cv.requestPointerLock) {
      try {
        const p: any = cv.requestPointerLock();
        if (p && p.catch) p.catch(() => {});
      } catch (_) {}
    }
  });
  addEventListener('pointerup', () => (drag = false));
  cv.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    if (locked) return lookBy(e.movementX || 0, e.movementY || 0);
    if (!drag) return;
    lookBy(e.clientX - lx, e.clientY - ly);
    lx = e.clientX;
    ly = e.clientY;
  });
  document.addEventListener('pointerlockchange', () => (locked = document.pointerLockElement === cv));
  cv.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      cam.dist = clamp(cam.dist + e.deltaY * 0.005, 3.8, 11);
    },
    { passive: false },
  );
  // touch: left half is a stick, right half looks around
  const touches = new Map<number, { x: number; y: number; stick: boolean }>();
  cv.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY, stick: e.clientX < innerWidth / 2 });
  });
  cv.addEventListener('pointermove', (e) => {
    const t = touches.get(e.pointerId);
    if (!t) return;
    if (t.stick) {
      const dx = (e.clientX - t.x) / 60,
        dy = (e.clientY - t.y) / 60;
      const l = Math.hypot(dx, dy);
      joy.x = clamp(dx, -1, 1);
      joy.y = clamp(-dy, -1, 1);
      joy.run = l > 1.4;
    } else {
      lookBy((e.clientX - t.x) * 1.1, (e.clientY - t.y) * 1.1);
      t.x = e.clientX;
      t.y = e.clientY;
    }
  });
  const end = (e: PointerEvent) => {
    const t = touches.get(e.pointerId);
    if (t && t.stick) {
      joy.x = joy.y = 0;
      joy.run = false;
    }
    touches.delete(e.pointerId);
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
}
