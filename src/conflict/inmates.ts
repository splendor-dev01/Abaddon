// The other inmates of the Midtown Detention Center, drawn from the authority's clock (yard.ts): where each one is and
// what they are doing comes from the shared schedule, their fights and hits from the authority's state (view.prison),
// so every player inside sees the same prison. They exist only while the local player is inside: fourteen extra
// animated bodies cost nothing to the city that way.
import { FIGHTERS, botSkin, mkFighter, removeFighter } from '../combat/fighters';
import { startAttack } from '../combat/attacks';
import { player } from '../core/state';
import type { View } from './rules';
import { INMATE_N, INMATE_NAMES, YARD, YARD_CFG, inmatePos, type Act } from './yard';
import { BALL, PRISON_O, updPrisonTv } from './prison';
import '../characters/acts';

const ACT_POSE: Partial<Record<Act, string>> = {
  eat: 'sit_eat',
  cards: 'sit_cards',
  tv: 'sit_tv',
  talk: 'talk',
  cheer: 'cheer',
  lift: 'lift',
  phone: 'phone',
  serve: 'serve',
  box: 'box',
  fight: 'fight',
  down: 'down',
};
const SEATED = new Set<Act>(['eat', 'cards', 'tv']);
const inmates: any[] = [];
const seen = new Set<string>();
const inmateSkin = (i: number) => {
  const sk: any = botSkin(i % 2 ? 'h' : 'v');
  sk.inm = 1;
  sk.gd = 0; // a men's block
  sk.hr = i % 3;
  sk.gid = 1000 + i * 37;
  return sk;
};
/** Fighters for the prison's guards (made in citywar.ts) so their hits can be addressed: 'grd:<i>' / 'grd:d'. */
export function guardCw(f: any) {
  if (f.cw) return;
  f.cw = f.cwGuard < 0 ? 'grd:d' : 'grd:' + f.cwGuard;
}
function setPose(f: any, id: string | undefined) {
  const d = f.dance;
  if (d && d.id !== id) {
    d.stop = true;
    return;
  }
  if (!d && id) f.dance = { id, t: f.cwInm * 1.7, w: 0, stop: false };
  else if (d && id) d.stop = false;
}
export function clearInmates() {
  for (const f of inmates) removeFighter(f);
  inmates.length = 0;
}
export function syncInmates(v: View, guards: any[]) {
  const inside = !!(player && player.inPrison);
  if (!inside) {
    if (inmates.length) clearInmates();
    return;
  }
  for (const g of guards) {
    guardCw(g);
    g.hp = g.max = 100;
  }
  if (!inmates.length)
    for (let i = 0; i < INMATE_N; i++) {
      const p = inmatePos(v, i);
      const f: any = mkFighter({ type: 'npc', side: 'i', name: INMATE_NAMES[i], skin: inmateSkin(i), x: PRISON_O.x + p.x, z: PRISON_O.z + p.z, hp: YARD_CFG.inmateHp });
      f.cw = 'inm:' + i;
      f.cwInm = i;
      f.inPrison = true;
      f.tx = f.px = f.x;
      f.tz = f.pz = f.z;
      f.yaw = f.tyaw = p.yaw;
      inmates.push(f);
    }
  const byCw = new Map<string, any>();
  for (const f of FIGHTERS) if (f.cw) byCw.set(f.cw, f);
  let ballHolder: any = null,
    ballActs = 0;
  for (const f of inmates) {
    const i = f.cwInm;
    const at = inmatePos(v, i);
    f.tx = PRISON_O.x + at.x;
    f.tz = PRISON_O.z + at.z;
    f.ty = 0;
    let yaw = at.yaw;
    const st: any = at.st;
    if (at.act === 'fight' && st && st.mad) {
      // squared up to whoever hit them
      const tg = byCw.get(st.mad);
      if (tg) yaw = Math.atan2(tg.x - f.x, tg.z - f.z);
    }
    f.tyaw = yaw;
    f.hp = st ? Math.max(0, st.hp) : YARD_CFG.inmateHp;
    f.max = YARD_CFG.inmateHp;
    const away = Math.hypot(f.tx - f.x, f.tz - f.z);
    // sit only once there; dance-like poses never while walking
    const pose = away > (SEATED.has(at.act) ? 0.25 : 0.6) && at.act !== 'down' ? undefined : ACT_POSE[at.act];
    setPose(f, pose);
    // the scripted yard fight: blows traded every second or so
    if (at.act === 'fight' && !st && (!f.atk || f.atk.t > 0.5)) {
      f.cwSwing = (f.cwSwing || 0) - 1 / 60;
      if (f.cwSwing <= 0) {
        f.cwSwing = 0.9 + ((i * 0.37) % 0.6);
        startAttack(f, Math.random() < 0.5 ? 'p1' : 'p2', true);
      }
    }
    if (at.act === 'ball') {
      ballActs++;
      const k = Math.floor(v.now / 3.2) % 4;
      if (ballActs - 1 === k) ballHolder = f;
    }
  }
  // the authority's blows: an inmate (or a guard) swinging
  for (const b of (v.prison as any).blows || []) {
    const key = b.from + '>' + b.to + '@' + b.t;
    if (seen.has(key)) continue;
    seen.add(key);
    const f = byCw.get(b.from);
    if (f && f !== player) {
      const tg = byCw.get(b.to);
      if (tg) f.yaw = f.tyaw = Math.atan2(tg.x - f.x, tg.z - f.z);
      startAttack(f, Math.random() < 0.5 ? 'p1' : 'p2', true);
    }
  }
  if (seen.size > 400) seen.clear();
  updBall(v, ballHolder);
  updPrisonTv(v.now);
}
/** The basketball: dribbled by whoever has it, shot at the hoop every few possessions, resting on the court otherwise. */
function updBall(v: View, holder: any) {
  const m = BALL.mesh;
  if (!m) return;
  if (!holder) {
    m.position.set(38, 0.12, -18);
    return;
  }
  const t = v.now;
  const hx = holder.x - PRISON_O.x,
    hz = holder.z - PRISON_O.z;
  const fx = Math.sin(holder.yaw),
    fz = Math.cos(holder.yaw);
  const ph = (t / 3.2) % 1;
  const shooting = Math.floor(t / 3.2) % 3 === 2 && ph > 0.62;
  if (shooting) {
    // up from the hands, over in an arc, down through the rim
    const s = Math.min(1, (ph - 0.62) / 0.3);
    const rx = YARD.hoop.x - 0.55,
      rz = YARD.hoop.z;
    const x0 = hx + fx * 0.3,
      z0 = hz + fz * 0.3;
    m.position.set(x0 + (rx - x0) * s, 1.9 + (3.1 - 1.9) * s + 2.2 * s * (1 - s), z0 + (rz - z0) * s);
    if (s >= 1) m.position.y = Math.max(0.12, 3.05 - (ph - 0.92) * 30);
    return;
  }
  const bounce = Math.abs(Math.sin(t * Math.PI * 2.4));
  m.position.set(hx + fx * 0.35 - fz * 0.22, 0.12 + bounce * 0.75, hz + fz * 0.35 + fx * 0.22);
}
