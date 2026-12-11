// Pedestrians on the W 125th St sidewalks: the game's civilian bodies (MakeHuman CC0, everyday clothes, CMU
// motion capture) walking both ways along the sidewalks at 1.1-1.5 m/s, plus a few standing near shop fronts.
import * as T from 'three';
import { CIV_BASES, Human } from '../characters/humans';
import { civilianLook } from '../characters/skins';
import { HERO } from './facades';
import { GroundIndex } from './ground';
import { Actor, World, makeActor, animate } from './player';
import { curbSpan } from './props';

type Ped = { a: Actor; dir: number; lane: number; v: number; idle: boolean };

export class Crowd {
  peds: Ped[] = [];
  constructor(scene: T.Scene, public world: World, public gi: GroundIndex, n = 22) {
    let seed = 99;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      const base = CIV_BASES[i % CIV_BASES.length];
      const h = new Human(civilianLook(base));
      const side = i % 2;
      const idle = i % 7 === 5;
      // spread along the hero stretch, closer to the start position so the opening view has people
      const x = HERO.x0 + 30 + Math.pow(r(), 1.4) * (HERO.x1 - HERO.x0 - 60);
      const a = makeActor(h, 100 + i, x, 0, 0);
      const ped: Ped = { a, dir: r() < 0.5 ? 1 : -1, lane: idle ? 0.92 : 0.25 + r() * 0.5, v: 1.1 + r() * 0.4, idle };
      // people standing about wait by the shop fronts, not on the spot where the players start
      if (idle && Math.abs(a.x - 14) < 14) a.x += 30;
      this.place(ped);
      a.yaw = ped.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      if (idle) a.yaw += Math.PI / 2 * (side ? 1 : -1);
      scene.add(h.root);
      this.peds.push(ped);
    }
  }
  /** z on the sidewalk at fraction `lane` from the curb to the building line. */
  laneZ(x: number, side: number, lane: number) {
    const s = curbSpan(this.gi, x);
    if (!s) return null;
    return side === 0 ? s[0] - 0.9 - lane * 3.6 : s[1] + 0.9 + lane * 3.4;
  }
  place(p: Ped) {
    const side = p.a.id % 2;
    for (let k = 0; k < 40; k++) {
      const z = this.laneZ(p.a.x, side, p.lane);
      if (z !== null && this.gi.isRaised(p.a.x, z)) {
        p.a.z = z;
        p.a.y = this.gi.height(p.a.x, z);
        return;
      }
      p.a.x += 3;
    }
  }
  /** `avoid`: the playable characters, which pedestrians step around like they step around each other. */
  update(dt: number, avoid: Actor[] = []) {
    const others = [...avoid, ...this.peds.map((p) => p.a)];
    for (const p of this.peds) {
      const a = p.a;
      if (p.idle) {
        a.vx = a.vz = 0;
        a.speed = 0;
      } else {
        const side = a.id % 2;
        const ahead = a.x + p.dir * 1.5;
        let z = this.laneZ(ahead, side, p.lane);
        // crossing a street: keep the line straight over the crosswalk
        if (z === null) z = a.z;
        const dz = z - a.z;
        let v = p.v,
          side2 = 0;
        // personal space: sidestep people within 2 m, slow down behind someone close ahead
        for (const o of others) {
          if (o === a) continue;
          const ox = o.x - a.x,
            oz = o.z - a.z;
          const ahead2 = ox * p.dir;
          if (ahead2 < -0.4 || ahead2 > 2.2 || Math.abs(oz) > 1.1) continue;
          const w = (1 - Math.max(0, ahead2) / 2.2) * (1 - Math.abs(oz) / 1.1);
          side2 += (oz > 0 ? -1 : 1) * w * 1.6;
          if (ahead2 > 0 && ahead2 < 1.0 && Math.abs(oz) < 0.5) v = Math.min(v, 0.35);
        }
        a.vx = p.dir * v;
        a.vz = Math.max(-1, Math.min(1, dz * 1.5 + side2));
        a.x += a.vx * dt;
        a.z += a.vz * dt;
        this.world.resolve(a, 0.3);
        a.speed = Math.hypot(a.vx, a.vz);
        a.yaw = Math.atan2(a.vx, a.vz);
        a.y += (this.gi.height(a.x, a.z) - a.y) * Math.min(1, dt * 12);
        // wrap at the ends of the slice
        if (a.x > HERO.x1 + 10) {
          a.x = HERO.x0 - 5;
          this.place(p);
        }
        if (a.x < HERO.x0 - 10) {
          a.x = HERO.x1 + 5;
          this.place(p);
        }
      }
      animate(a, dt);
    }
  }
}
