// City War gunplay in the game: the weapon in everyone's hands (from the authority's view), the player's controls
// (fire, aim, reload, switch, drop, pick up), aim assist, the weapon and armour HUD, the loadout screen, items on the
// street, supply depots, bots that shoot, armour drawn on every character. The authority (rules.ts) decides every shot,
// hit, round and piece of armour: this file asks and draws.
import { shieldPoint } from '../combat/shields-fx';
import { copTargets } from '../vehicles/puppets';
import { buildGunHud, drawGunHud, drawReticle } from '../ui/gunhud';
import * as T from 'three';
import { S, cam, player } from '../core/state';
import { camera, scene } from '../core/renderer';
import { $, clamp, isTouch } from '../core/util';
import { hostile } from '../combat/attacks';
import { FIGHTERS } from '../combat/fighters';
import { BOT_HOOK, turn } from '../combat/ai';
import { DRIVE } from '../vehicles/drive';
import { GUN_IN, MOVE_MUL } from '../combat/gunInput';
import { launchFx } from '../ui/havoc-ui';
import { THROW_DUR } from '../combat/throw-fx';
import { SOLOV } from '../ui/solo-ui';
import { gunDry, gunFired, gunFiredSoon, gunReload, gunState, holdWeapon, loadWeapons, makeHeld, sfx, updGunFx, weaponsReady } from '../combat/guns';
import { fighterLook } from '../characters/skins';
import { groundAt } from '../world/district';
import { buildingAt } from '../world/collision';
import { alarm, shootPeds, PED_SHOT, pedHuman, PEDS } from '../crowds/peds';
import { killCam } from '../combat/killcam';
import { SHOULDER } from '../camera/follow';
import { AIM_VIEW } from '../camera/aim-view';
import { clearSight } from '../camera/boom';
import { smgPressure, smgShotPressure, smgRecoil } from '../combat/smg-presentation';
import { riflePressure, rifleShotPressure, rifleRecoil } from '../combat/rifle-presentation';
import { machinegunPressure, machinegunShotPressure, machinegunRecoil } from '../combat/machinegun-presentation';
import {
  ARMORS,
  ARMOR_IDS,
  ARMORY_R,
  ASLOTS,
  DEFAULT_LOADOUT,
  DEPOTS,
  MELEE,
  PRIMARIES,
  SIDEARMS,
  WEAPONS,
  cleanLoadout,
  loadKg,
  speedFactor,
} from './arms';
import type { Link } from './link';
import type { View } from './rules';

/* ---------------------------------------------------------------- state */
const G = {
  link: null as Link | null,
  v: null as View | null,
  me: '',
  cool: 0, // until the next shot may go (client pacing; the authority has its own)
  pressed: false, // a semi-automatic shot was taken this press
  pred: { id: '', m: -1, sentAt: 0 }, // rounds in the magazine as this client counts them while firing
  dryT: 0,
  adsT: 0,
  smgPressure: 0,
  smgShots: 0,
  riflePressure: 0,
  rifleShots: 0,
  lmgPressure: 0,
  lmgShots: 0,
  faceT: 0, // keep facing the aim for a moment after a shot
  hitT: 0,
  killT: 0,
  lastSel: -9,
  relUntil: 0,
  loadoutSent: false,
  tapT: 0,
  selPending: 0, // a slot change asked for: the drawn weapon wins over the view until then
  selTarget: null as string | null,
  selAck: false,
  predEpoch: 0,
  equipSeq: 0,
};
const selPending = () => G.selTarget !== null;
const byCw = new Map<string, any>();
type PendingShot = { epoch: number; id: string; fighter: any; weapon: any; target: any; to: T.Vector3; rayA: T.Vector3; rayB: T.Vector3; civ: boolean; damage: number; aimed: boolean };
const shotPending = new WeakMap<object, PendingShot>();
const reloadPending = new WeakMap<object, { fighter: any; rel: any }>();
const equipPending = new WeakMap<object, number>();
const local = () => !!G.link && G.link.kind === 'local';
const myKit = () => {
  const p: any = G.v && G.v.players[G.me];
  return p && p.kit ? p.kit : null;
};
const inHandOf = (k: any) => (k && k.sel >= 0 ? k.w[k.sel] || '' : '');

/* ---------------------------------------------------------------- setup */
let built = false;
export function initGunplay() {
  if (built) return;
  built = true;
  loadWeapons();
  BOT_HOOK.gun = botGun;
  BOT_HOOK.idle = botCivilians;
  // an armed bot takes on enemies further off than its objective's fists would, and answers anyone shooting at it
  const goal = BOT_HOOK.goal;
  if (goal)
    BOT_HOOK.goal = (f) => {
      const g = goal(f);
      if (!g || !local() || !f.cw) return g;
      const A: any = (G.link as any).A;
      const p = A && A.s.players[f.cw];
      const k = p && p.kit;
      if (!k || !(k.w[2] || k.w[1])) return g;
      const shotAt = A.s.now - (p.lastHurt || -99) < 8;
      return { ...g, engage: Math.max(g.engage, shotAt ? 30 : 16) };
    };
  GUN_IN.key = onKey;
  buildHud();
  buildDepots();
}

/* ---------------------------------------------------------------- per frame (from citywar.updCityWar) */
export function updGunplay(v: View, L: Link, fighters: Map<string, any>, dt: number) {
  if ((G.link && G.link !== L) || !L.connected) { G.selTarget = null; G.selAck = false; G.selPending = 0; G.pred.id = ''; G.predEpoch++; }
  G.v = v;
  G.link = L;
  G.me = L.me;
  byCw.clear();
  for (const [k, f] of fighters) byCw.set(k, f);
  const me: any = v.players[L.me];
  // everyone's weapon, shots, reloads and armour, from the authority's view
  for (const p of Object.values(v.players) as any[]) {
    const f = byCw.get(p.id) || (p.id === L.me ? player : null);
    if (!f || !f.rig) continue;
    const mine = f === player;
    if (mine) f.isLocal = true;
    // W4: the shield up, if any (shields-fx draws it; attacks.ts and the shots below use it)
    f.shu = p.st === 'ACTIVE' ? p.shu || '' : '';
    const id = p.st === 'ACTIVE' || p.st === 'IMPRISONED' ? (p.st === 'IMPRISONED' ? '' : p.w || '') : '';
    if (mine && G.selAck && G.selTarget !== null && id === G.selTarget) { G.selTarget = null; G.selAck = false; G.selPending = 0; }
    if (!mine || !selPending()) holdWeapon(f, id);
    const g = gunState(f);
    // shots: the counter moved (the player's own shots are drawn when fired, not again here)
    if (f.cwSh === undefined) f.cwSh = p.sh || 0;
    if ((p.sh || 0) !== f.cwSh) {
      const n = Math.min(3, (p.sh || 0) - f.cwSh);
      f.cwSh = p.sh || 0;
      if (!mine && n > 0 && g.held && (!p.shW || p.shW === g.id)) {
        const t = p.shT ? byCw.get(p.shT) || (p.shT === L.me ? player : null) : null;
        const to = t ? new T.Vector3(t.x, groundAt(t.x, t.z) + 1.25, t.z) : null;
        // W4: a gun shield stopped them: the rounds glance off its face
        if (t && (p.shB || 0) > 0) for (let i = 0; i < n; i++) gunFired(f, shieldPoint(t, f.x, f.z), false, true, !!p.se);
        else for (let i = 0; i < n; i++) gunFired(f, to, (p.shH || 0) > 0, false, !!p.se);
        alarm(f.x, f.z, 45, 9);
        f.gunRaiseT = 2.5;
        if (t) f.yaw = f.tyaw = Math.atan2(t.x - f.x, t.z - f.z);
        if (t === player && (p.shH || 0) > 0) S.shake = Math.max(S.shake, 0.08);
      }
    }
    // Reloads are keyed by authority start time, including late observers and interrupted/restarted reloads.
    if (!mine) {
      if (p.rl && g.held && (!f.cwRl || f.cwReloadN !== p.rln || f.cwReloadAt !== p.rla)) {
        const w = WEAPONS[g.id];
        if (w && w.mag) {
          gunReload(f, w.perShell ? w.perShell * w.mag : w.reload, w.perShell ? w.mag : 1, !!p.se);
          if (g.rel && Number.isFinite(p.rla)) {
            const age = Math.max(0, Math.min(g.rel.dur, v.now - p.rla));
            g.rel.t = age;
            // Never replay insertion or magazine sounds from before this observer saw the reload.
            while (g.rel.cursor < g.rel.cues.length && g.rel.cues[g.rel.cursor].at <= age) g.rel.cursor++;
          }
        }
      }
      if (!p.rl && f.cwRl && g.rel) g.rel = null;
      if (g.id === 'rpg' && g.held?.war && !g.rel) g.held.war.visible = !p.se;
      f.cwRl = p.rl;
      f.cwReloadAt = p.rla;
      f.cwReloadN = p.rln;
    }
    // aim: towards the last target, else the way they face
    if (!mine) {
      f.gunRaiseT = Math.max(0, (f.gunRaiseT || 0) - dt);
      f.gunRaise = f.gunRaiseT > 0 || (f.combat > 0 && f.target);
      g.aimDir.set(Math.sin(f.yaw), 0, Math.cos(f.yaw));
    }
    wearArmor(f, p.ar || []);
  }
  // officers carry the service pistol
  for (const f of FIGHTERS) if (f.cwOfficer && f.rig && (!f.gs || !f.gs.id)) holdWeapon(f, 'pistol');
  for (const f of FIGHTERS) if (f.cwOfficer) f.gunRaise = f.combat > 0;
  if (me && player) playerGuns(v, me, dt);
  else GUN_IN.firearm = false;
  items(v);
  depots(v, me);
  updGunFx(dt);
  hud(v, me, dt);
}

/* ---------------------------------------------------------------- the player's controls */
const _cf = new T.Vector3(),
  _tv = new T.Vector3();
function playerGuns(v: View, me: any, dt: number) {
  const k = me.kit;
  const f = player;
  const id = inHandOf(k);
  const w = WEAPONS[id];
  const fire = !!G.link?.connected && !!(w && w.mag) && me.st === 'ACTIVE' && !f.inPrison && !me.veh && DRIVE.phase === 'foot' && S.mode === 'play';
  GUN_IN.firearm = fire;
  GUN_IN.slots = k ? [-1, 0, 1, 2].filter((s) => s < 0 || k.w[s]).length : 1;
  // send a loadout picked in the menu, while the window after entering the city is open
  if (k && !G.loadoutSent && k.win > v.now) {
    G.loadoutSent = true;
    const want = savedLoadout(me.side);
    if (want && JSON.stringify(want) !== JSON.stringify({ w: k.lo.w, a: k.lo.a })) G.link!.send({ t: 'loadout', w: want.w, a: want.a });
  }
  // carried weight and aiming slow the player
  const kg = k ? loadKg(k.lo) : 0;
  MOVE_MUL.v = (k ? speedFactor(kg) : 1) * (w ? w.move || 1 : 1) * (GUN_IN.ads && fire ? 0.55 : 1);
  G.smgPressure = smgPressure(G.smgPressure, dt);
  if (id !== 'smg') { G.smgPressure = 0; G.smgShots = 0; }
  G.riflePressure = riflePressure(G.riflePressure, dt);
  if (id !== 'rifle') { G.riflePressure = 0; G.rifleShots = 0; }
  G.lmgPressure = machinegunPressure(G.lmgPressure, dt);
  if (id !== 'lmg') { G.lmgPressure = 0; G.lmgShots = 0; }
  if (!fire) {
    GUN_IN.fire = GUN_IN.tap = false;
    if (GUN_IN.ads) GUN_IN.ads = false;
    SHOULDER.side = 0.7;
    SHOULDER.up = 0;
    f.gunRaise = false;
    return;
  }
  const g = gunState(f);
  const a = k.ammo[id] || { m: 0, r: 0 };
  // rounds as this client counts them: the authority's count, less shots it has not answered yet
  const now = performance.now() / 1000;
  if (G.pred.id !== id) G.predEpoch++;
  if (G.pred.id !== id || now - G.pred.sentAt > 0.5 || (id !== 'smg' && id !== 'rifle' && id !== 'lmg' && a.m > G.pred.m)) G.pred = { id, m: a.m, sentAt: G.pred.id === id ? G.pred.sentAt : 0 };
  // Correct local presentation after a reload or authority correction; remote ammo is not exposed.
  if (id === 'pistol' && !g.rel && g.slideBack <= 0) g.slideLocked = G.pred.m <= 0;
  if (id === 'rpg' && g.held?.war && !g.rel) g.held.war.visible = Math.min(a.m, G.pred.m) > 0;
  G.cool -= dt;
  const reloading = !!g.rel || v.now < (k.rel || 0);
  // A tube-fed reload can be interrupted as soon as the authority has credited a shell.
  const canInterrupt = !!w.perShell && reloading && a.m > 0;
  GUN_IN.reloading = reloading;
  GUN_IN.canReload = !reloading && a.r > 0 && a.m < (w.mag || 0);
  GUN_IN.scope = id === 'sniper';
  GUN_IN.name = w.name;
  // a click or tap counts even if it comes while the weapon is still cycling (kept for a quarter second)
  if (GUN_IN.tap) {
    G.tapT = 0.25;
    GUN_IN.tap = false;
  }
  G.tapT -= dt;
  const want = GUN_IN.fire || G.tapT > 0;
  if (!want) { G.pressed = false; if (G.smgPressure < 0.05) G.smgShots = 0; if (G.riflePressure < 0.05) G.rifleShots = 0; if (G.lmgPressure < 0.05) G.lmgShots = 0; }
  if (G.cool < -dt) G.cool = -dt; // no shots banked while the trigger was not held
  // as many shots as the rate allows in this frame (a slow frame must not slow the weapon), at most three
  for (let n = 0; n < 3 && want && !selPending() && G.cool <= 0 && (!reloading || canInterrupt) && g.draw <= 0 && (w.auto || !G.pressed || G.tapT > 0); n++) {
    G.pressed = true;
    G.tapT = 0;
    if (G.pred.m <= 0) {
      if (G.dryT <= 0) {
        gunDry(f);
        G.dryT = 0.4;
        if (a.r > 0) startReload(k, id);
      }
      break;
    }
    if (canInterrupt) g.rel = null;
    shoot(f, w, id);
    if (!w.auto) break;
  }
  if (G.cool < -w.rate) G.cool = 0;
  G.dryT -= dt;
  // facing: the camera's heading while aiming or just after a shot
  const heading = cam.yaw + Math.PI;
  if (GUN_IN.ads || G.faceT > 0) {
    f.yaw = heading;
    f.tyaw = heading;
  }
  G.faceT -= dt;
  f.gunRaise = GUN_IN.ads || G.faceT > -1.5 || f.combat > 0;
  // over the right shoulder: the character sits left of the crosshair, never under it
  SHOULDER.side = GUN_IN.ads ? 0.95 : 0.85;
  SHOULDER.up = GUN_IN.ads ? 0.1 : 0.18;
  // the weapon points at what is under the crosshair (a ray from the camera), so arm, barrel and tracer converge on it
  aimPoint(_ap, w.range);
  _tv.set(f.x, (f.y || 0) + 1.45, f.z);
  g.aimDir.subVectors(_ap, _tv).normalize();
  g.aimDir.y = Math.max(-0.6, Math.min(0.6, g.aimDir.y));
  g.aimDir.normalize();
  g.ads = GUN_IN.ads;
  AIM_VIEW.requested = GUN_IN.ads;
  AIM_VIEW.scope = id === 'sniper';
}
const _ap = new T.Vector3(),
  _ao = new T.Vector3();
/** What is under the crosshair: the first ground or building point on the camera's ray, else the weapon's reach. */
function aimPoint(out: T.Vector3, range: number) {
  camera.getWorldPosition(_ao);
  camera.getWorldDirection(_cf);
  // start the ray at the character, so a wall behind the camera or the player's own body never counts
  const t0 = 0.1;
  const max = Math.min(120, range + t0);
  for (let t = t0; t < max; t += 0.5 + t * 0.03) {
    out.copy(_ao).addScaledVector(_cf, t);
    if (out.y < groundAt(out.x, out.z) + 0.02 || buildingAt(out.x, out.z, out.y)) return out;
  }
  return out.copy(_ao).addScaledVector(_cf, max);
}
/** Whom the shot is meant for: the hostile closest to the crosshair, within reach and in front (aim assist). */
function pickTarget(w: any): any {
  camera.getWorldDirection(_cf);
  const assist = (isTouch ? 0.2 : 0.11) * (GUN_IN.ads ? 0.6 : 1);
  let best = null,
    bs = 1e9;
  for (const g of FIGHTERS) {
    if (!g.cw || g.dead > 0 || !g.active || !hostile(player, g)) continue;
    const d = Math.hypot(g.x - player.x, g.z - player.z);
    if (d > w.range) continue;
    _tv.set(g.x - camera.position.x, groundAt(g.x, g.z) + 1.2 - camera.position.y, g.z - camera.position.z);
    const ang = _tv.angleTo(_cf);
    const lim = assist + Math.min(0.25, 0.9 / Math.max(2, d)); // close targets are easier to catch
    if (ang > lim) continue;
    if (!targetVisible(g.x, groundAt(g.x, g.z) + 1.2, g.z)) continue;
    const score = ang + d * 0.002;
    if (score < bs) {
      bs = score;
      best = g;
    }
  }
  // police cruisers: people in cars, they can be shot at too (the authority answers with heat)
  for (const g of copTargets(_cops)) {
    const d = Math.hypot(g.x - player.x, g.z - player.z);
    if (d > w.range) continue;
    _tv.set(g.x - camera.position.x, groundAt(g.x, g.z) + 0.9 - camera.position.y, g.z - camera.position.z);
    const ang = _tv.angleTo(_cf);
    if (ang > assist + Math.min(0.3, 1.6 / Math.max(2, d))) continue;
    if (!targetVisible(g.x, groundAt(g.x, g.z) + 0.9, g.z)) continue;
    const score = ang + d * 0.002 + 0.02; // a person in the crosshair wins over the car behind them
    if (score < bs) {
      bs = score;
      best = g;
    }
  }
  return best;
}
const sightFrom = { x: 0, y: 0, z: 0 }, sightTo = { x: 0, y: 0, z: 0 };
function targetVisible(x: number, y: number, z: number) {
  sightTo.x = x; sightTo.y = y; sightTo.z = z;
  sightFrom.x = camera.position.x; sightFrom.y = camera.position.y; sightFrom.z = camera.position.z;
  if (!clearSight(sightFrom, sightTo, buildingAt)) return false;
  sightFrom.x = player.x; sightFrom.y = (player.y || 0) + 1.45; sightFrom.z = player.z;
  return clearSight(sightFrom, sightTo, buildingAt);
}
const _cops: { cw: string; x: number; z: number }[] = [];
function shoot(f, w: any, id: string) {
  if (w.cls === 'launcher') return lob(f, w);
  const t = pickTarget(w);
  const heading = cam.yaw + Math.PI;
  const ry = t ? Math.atan2(t.x - f.x, t.z - f.z) : heading;
  f.yaw = f.tyaw = ry;
  G.faceT = 0.6;
  G.cool += w.rate;
  if (G.cool < 0 && !w.auto) G.cool = w.rate;
  G.pred.m--;
  G.pred.sentAt = performance.now() / 1000;
  // a shot at nobody goes where the crosshair is, with the weapon's spread
  const sp = (w.spread || 0.02) * (GUN_IN.ads ? w.aimMul || 1 : 1);
  const to = t
    ? new T.Vector3(t.x, groundAt(t.x, t.z) + 1.2 + (Math.random() - 0.5) * 0.4, t.z)
    : aimPoint(new T.Vector3(), w.range).add(_tv.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(sp * 6));
  // a passer-by in the line of fire before the target (or the crosshair point) takes the bullet
  // what is hit is decided by the crosshair's ray (from the camera, starting at the character), as in third-person
  // shooters; the tracer then runs from the muzzle to that point
  aimPoint(_mt, w.range);
  camera.getWorldPosition(_mf);
  camera.getWorldDirection(_cf);
  _mf.addScaledVector(_cf, Math.max(1, Math.hypot(f.x - _mf.x, f.z - _mf.z)));
  const damage = (w.dmg || 15) * (w.pellets > 1 ? w.pellets * 0.6 : 1);
  const rayA = _mf.clone(), rayB = (t ? to : _mt).clone();
  // Probe without harming the local crowd; damage and visuals happen only after acceptance.
  const civ = !!shootPeds(f, rayA, rayB, damage, false);
  const command = { t: 'shoot' as const, ...(!civ && t ? { to: t.cw } : {}), ry: +ry.toFixed(3), ...(GUN_IN.ads ? { aim: true } : {}) };
  shotPending.set(command, { epoch: G.predEpoch, id, fighter: f, weapon: w, target: t, to: to.clone(), rayA, rayB, civ, damage, aimed: GUN_IN.ads });
  G.link!.send(command);

}
function shotRecoil(w: any, id: string, aimed = GUN_IN.ads) {
  if (id === 'lmg') {
    G.lmgPressure = machinegunShotPressure(G.lmgPressure);
    const recoil = machinegunRecoil(G.lmgPressure, aimed, ++G.lmgShots);
    cam.pitch = clamp(cam.pitch - recoil.pitch, 0.05, 1.1); cam.yaw += recoil.yaw;
    S.shake = Math.max(S.shake, .022 + G.lmgPressure * .018); return;
  }
  if (id === 'rifle') {
    G.riflePressure = rifleShotPressure(G.riflePressure);
    const recoil = rifleRecoil(G.riflePressure, aimed, ++G.rifleShots);
    cam.pitch = clamp(cam.pitch - recoil.pitch, 0.05, 1.1);
    cam.yaw += recoil.yaw;
    S.shake = Math.max(S.shake, 0.018 + G.riflePressure * 0.014);
    return;
  }
  if (id === 'smg') {
    G.smgPressure = smgShotPressure(G.smgPressure);
    const recoil = smgRecoil(G.smgPressure, aimed, ++G.smgShots);
    cam.pitch = clamp(cam.pitch - recoil.pitch, 0.05, 1.1);
    cam.yaw += recoil.yaw;
    S.shake = Math.max(S.shake, 0.014 + G.smgPressure * 0.012);
    return;
  }
  cam.pitch = clamp(cam.pitch - w.recoil * (aimed ? 0.6 : 1), 0.05, 1.1);
  cam.yaw += (Math.random() - 0.5) * w.recoil * 0.5;
  S.shake = Math.max(S.shake, 0.025 + w.recoil * 0.2);
}
const _mf = new T.Vector3(),
  _mt = new T.Vector3();
// Associate launch acknowledgements with the firing-time muzzle even if the player switches weapons in transit.
const launcherPending = new WeakMap<object, { from: T.Vector3; to: T.Vector3; fighter: any; sentAt: number }>();
/** N7: the GL-40 sends the point under the crosshair; the authority flies the round and decides the blast. */
function lob(f, w: any) {
  aimPoint(_mt, w.range);
  const ry = Math.atan2(_mt.x - f.x, _mt.z - f.z);
  f.yaw = f.tyaw = ry;
  G.faceT = 0.8;
  G.cool = w.rate;
  G.pred.m--;
  G.pred.sentAt = performance.now() / 1000;
  const command = { t: 'shoot' as const, ry: +ry.toFixed(3), x: +_mt.x.toFixed(1), z: +_mt.z.toFixed(1) };
  launcherPending.set(command, { from: muzzleOf(f).clone(), to: _mt.clone(), fighter: f, sentAt: performance.now() / 1000 });
  shotPending.set(command, { epoch: G.predEpoch, id: w.id, fighter: f, weapon: w, target: null, to: _mt.clone(), rayA: _mt.clone(), rayB: _mt.clone(), civ: false, damage: 0, aimed: GUN_IN.ads });
  // Both launchers wait for the authority before playing a shot or creating a projectile.
  G.link!.send(command);
}
/** W5: throw a frag grenade at the point under the crosshair (at most 30 m). The authority counts the grenades, flies
 *  it and bursts it on its fuse; this sends the throw and plays it. Returns why not, '' when thrown, null when the
 *  authority refused (its answer is shown by frag-ui.ts's fragResult). */
let thrAt = -9;
export function throwGrenade(): string | null {
  const f = player;
  const L = G.link;
  if (!L || !f || S.mode !== 'play' || DRIVE.phase !== 'foot' || f.dead > 0) return 'You cannot throw now.';
  const t = performance.now() / 1000;
  if (t - thrAt < 1.1) return '';
  aimPoint(_mt, 30);
  let dx = _mt.x - f.x,
    dz = _mt.z - f.z;
  const d = Math.hypot(dx, dz);
  // too close (aiming at one's own feet): out to a safe 8 m ahead
  if (d < 8) {
    const yaw = cam.yaw + Math.PI;
    ((dx = Math.sin(yaw) * 8), (dz = Math.cos(yaw) * 8));
  } else if (d > 30) ((dx *= 30 / d), (dz *= 30 / d));
  const x = f.x + dx,
    z = f.z + dz;
  const ry = Math.atan2(dx, dz);
  const r: any = L.send({ t: 'throw', x: +x.toFixed(1), z: +z.toFixed(1), ry: +ry.toFixed(3) });
  if (r && !r.ok) return null;
  thrAt = t;
  f.yaw = f.tyaw = ry;
  G.faceT = 0.9;
  f.throwT = THROW_DUR;
  // it leaves the hand at the top of the swing
  const to = new T.Vector3(x, groundAt(x, z), z);
  setTimeout(() => {
    if (!player) return;
    launchFx(new T.Vector3(player.x + Math.sin(ry) * 0.4, groundAt(player.x, player.z) + 2.0, player.z + Math.cos(ry) * 0.4), to, 'frag');
  }, 260);
  alarm(f.x, f.z, 40, 8);
  return '';
}
/** The authority's answer to one of the player's weapon commands. */
export function gunResult(c: any, r: any) {
  if (c.t === 'shoot') {
    const pendingShot = shotPending.get(c);
    if (!r.ok) {
      if (pendingShot && G.predEpoch === pendingShot.epoch && G.pred.id === pendingShot.id) {
        if (r.why === 'empty') G.pred.m = 0;
        else G.pred.m = Math.min(pendingShot.weapon.mag, G.pred.m + 1);
      }
      shotPending.delete(c);
      launcherPending.delete(c);
      return;
    }
    if (pendingShot && pendingShot.weapon.cls !== 'launcher') {
      const { fighter, id, weapon, target, to, rayA, rayB, civ, damage } = pendingShot;
      const civilianHit = civ ? shootPeds(fighter, rayA, rayB, damage) : null;
      if (civilianHit) {
        if (PED_SHOT.kill || PED_SHOT.zone === 'head') {
          const p = PED_SHOT.ped, pv = new T.Vector3();
          killCam(muzzleOf(fighter), p ? pedHuman(p) : null, () => pv.set(p.x, groundAt(p.x, p.z), p.z), PED_SHOT.zone, PED_SHOT.zone === 'head' ? 'HEADSHOT' : 'KILL SHOT');
        }
        G.hitT = .18;
      }
      alarm(fighter.x, fighter.z, 45, 9);
      // A late acknowledgement must never fire the newly equipped weapon.
      if (fighter === player && fighter.gs?.id === id) {
        const empty = id === 'pistol' && r.a?.m === 0;
        if (civilianHit) gunFiredSoon(fighter, civilianHit, true, false, empty);
        else if (target && r.a?.blk) gunFiredSoon(fighter, shieldPoint(target, fighter.x, fighter.z), false, true, empty);
        else gunFiredSoon(fighter, to, !!r.a?.hits, false, empty);
        shotRecoil(weapon, id, pendingShot.aimed);
      }
    }
    if ((r.a?.k === 'gl' || r.a?.k === 'rpg') && r.a.shell && player && Number.isFinite(r.a.x) && Number.isFinite(r.a.z)) {
      // Acknowledged projectiles use the actual server-selected endpoint and flight time; no speculative blast.
      const to = new T.Vector3(r.a.x, groundAt(r.a.x, r.a.z), r.a.z);
      const pending = launcherPending.get(c);
      const duration = Number.isFinite(r.a.t) ? Math.max(.1, r.a.t - (pending ? performance.now() / 1000 - pending.sentAt : 0)) : undefined;
      launchFx(pending?.from || muzzleOf(player).clone(), to, r.a.k, duration);
      if (pending?.fighter === player && player.gs?.id === r.a.k) {
        gunFiredSoon(player, pending.to, false);
        alarm(player.x, player.z, r.a.k === 'rpg' ? 90 : 70, 12);
        cam.pitch = clamp(cam.pitch - WEAPONS[r.a.k].recoil, 0.05, 1.1);
        S.shake = Math.max(S.shake, r.a.k === 'rpg' ? .22 : .12);
      }
      launcherPending.delete(c);
    }
    if (r.a && r.a.hits > 0) {
      G.hitT = 0.18;
      if (r.a.hp !== undefined && r.a.hp <= 0) G.killT = 0.5;
      // W1: the authority says this shot killed or took the head: the bullet camera, for the shooter alone
      const kill = r.a.hp !== undefined && r.a.hp <= 0;
      if ((kill || r.a.zn === 'head') && c.to && player && !player.veh) {
        const g = FIGHTERS.find((x: any) => x.cw === c.to);
        if (g && g.rig) {
          const gv = new T.Vector3();
          killCam(muzzleOf(player), g.rig.human || null, () => gv.set(g.x, g.y || groundAt(g.x, g.z), g.z), r.a.zn || 'torso', r.a.zn === 'head' ? (kill ? 'HEADSHOT' : 'HEAD HIT') : 'KILL SHOT');
        }
      }
    }
    if (pendingShot && G.predEpoch === pendingShot.epoch && G.pred.id === pendingShot.id && r.a && typeof r.a.m === 'number') G.pred.m = Math.min(G.pred.m, r.a.m);
    shotPending.delete(c);
  }
  if (c.t === 'reload') { const q = reloadPending.get(c); if (!r.ok && q?.fighter.gs?.rel === q.rel) q.fighter.gs.rel = null; reloadPending.delete(c); }
  if (c.t === 'equip') { const seq = equipPending.get(c); if (seq === G.equipSeq) { if (!r.ok) { G.selPending = 0; G.selTarget = null; G.selAck = false; } else G.selAck = true; } equipPending.delete(c); }
}
function startReload(k: any, id: string) {
  const w = WEAPONS[id];
  const a = k.ammo[id];
  if (!w || !w.mag || !a || a.m >= w.mag || a.r <= 0 || (player.gs && player.gs.rel)) return;
  const shells = w.perShell ? Math.min(w.mag - a.m, a.r) : 1;
  const empty = (id === 'pistol' || id === 'smg' || id === 'rifle' || id === 'sniper') && (G.pred.id === id && G.pred.m >= 0 ? Math.min(a.m, G.pred.m) : a.m) <= 0;
  gunReload(player, w.perShell ? w.perShell * shells : w.reload, shells, empty);
  const command = { t: 'reload' as const };
  reloadPending.set(command, { fighter: player, rel: player.gs?.rel });
  G.link!.send(command);
}
function onKey(kind: string, arg?: number) {
  if (!G.link?.connected || !player || S.mode !== 'play') return;
  const k = myKit();
  if (!k) return;
  if (kind === 'reload') startReload(k, inHandOf(k));
  else if (kind === 'slot') equip(k, arg!);
  else if (kind === 'next') {
    const order = [-1, 0, 1, 2].filter((s) => s < 0 || k.w[s]);
    const i = order.indexOf(k.sel);
    equip(k, order[(i + 1) % order.length]);
  } else if (kind === 'drop') G.link.send({ t: 'drop' });
  else if (kind === 'loadout') toggleLoadout();
}
function equip(k: any, s: number) {
  if (s >= 0 && !k.w[s]) return;
  if (s === k.sel && !selPending()) return;
  const command = { t: 'equip' as const, s };
  const seq = ++G.equipSeq;
  equipPending.set(command, seq);
  G.selTarget = s >= 0 ? k.w[s] : '';
  G.selAck = false;
  G.selPending = performance.now() / 1000 + 0.6;
  const result: any = G.link!.send(command);
  if (result && !result.ok) return;
  // Draw immediately, but do not shoot until the authority confirms the selected weapon.
  holdWeapon(player, s >= 0 ? k.w[s] : '');
}
/* ---------------------------------------------------------------- bots (solo play) */
/** W6: a Destroyer bot with nobody to fight shoots at people in the street now and then. Its rounds go to the authority
 *  like anyone's (ammunition, heat); the passer-by it hits is hurt the same way a player's round hurts one. */
function botCivilians(f, dt: number) {
  if (!local() || !f.cw || f.side !== 'v' || f.inPrison) return;
  f.civT = Math.max(0, (f.civT || 0) - dt);
  f.civCk = (f.civCk ?? 2 + Math.random() * 6) - dt;
  if (f.civCk > 0) return;
  f.civCk = 4 + Math.random() * 6;
  const A: any = (G.link as any).A;
  const p = A && A.s.players[f.cw];
  if (!p || p.st !== 'ACTIVE' || p.veh || !p.kit || Math.random() < 0.35) return;
  let ped: any = null,
    pd = 22;
  for (const q of PEDS) {
    if (q.deadT > 0 || q.hid) continue;
    const d = Math.hypot(q.x - f.x, q.z - f.z);
    if (d > 4 && d < pd) ((pd = d), (ped = q));
  }
  if (!ped) return;
  const k = p.kit;
  const id = k.sel >= 0 ? k.w[k.sel] : '';
  const w = WEAPONS[id];
  if (!w || !w.mag || w.cls === 'launcher' || !(k.ammo[id] && k.ammo[id].m > 0)) {
    // draw the sidearm first (the next check fires)
    const s = k.w[1] && hasAmmo(k, k.w[1]) ? 1 : k.w[2] && hasAmmo(k, k.w[2]) && WEAPONS[k.w[2]].cls !== 'launcher' ? 2 : -1;
    if (s >= 0 && s !== k.sel) (A.cmd(f.cw, { t: 'equip', s }), (f.civCk = 1.4));
    return;
  }
  const ry = Math.atan2(ped.x - f.x, ped.z - f.z);
  f.yaw = f.tyaw = ry;
  f.civT = 1.2;
  f.gunRaise = true;
  f.gunRaiseT = 2.5;
  const r: any = A.cmd(f.cw, { t: 'shoot', ry: +ry.toFixed(3) });
  if (!r || !r.ok) return;
  const from = muzzleOf(f);
  const to = new T.Vector3(ped.x, groundAt(ped.x, ped.z) + 1.1 + (Math.random() - 0.5) * 0.3, ped.z);
  const hit = shootPeds(f, from, to, (w.dmg || 15) * 1.6);
  gunFiredSoon(f, hit || to, !!hit);
  alarm(f.x, f.z, 45, 9);
}
/** A bot with a gun stands off and shoots instead of closing to punch. Its shots go to the authority like anyone's. */
function botGun(f, g, d: number, dt: number): boolean {
  if (!local() || !f.cw || !g.cw) return false;
  const A: any = (G.link as any).A;
  const p = A && A.s.players[f.cw];
  if (!p || !p.kit) return false;
  const k = p.kit;
  // W4: bots carry both shields: the combat shield against a fist coming in, the gun shield when hurt under fire
  f.shCk = (f.shCk || 0) - dt;
  if (f.shCk <= 0 && p.st === 'ACTIVE') {
    f.shCk = 1.2 + Math.random() * 0.8;
    const h = p.shd;
    if (!h || A.s.now >= h.rd) {
      if (d < 2.8 && g.atk && Math.random() < 0.45) A.cmd(f.cw, { t: 'shield', k: 'up', w: 'c' });
      else if (d > 4 && (g.gunRaiseT || 0) > 0 && p.hp < p.max * 0.85 && Math.random() < 0.3) A.cmd(f.cw, { t: 'shield', k: 'up', w: 'g' });
    }
  }
  // W5: a grenade at someone 9-24 m away now and then (two each; the authority counts them)
  f.fragCk = (f.fragCk ?? 4 + Math.random() * 6) - dt;
  if (f.fragCk <= 0 && p.st === 'ACTIVE') {
    f.fragCk = 10 + Math.random() * 8;
    if (d > 9 && d < 24 && Math.random() < 0.3) {
      const r = A.cmd(f.cw, { t: 'throw', x: +(g.x + (Math.random() - 0.5) * 3).toFixed(1), z: +(g.z + (Math.random() - 0.5) * 3).toFixed(1), ry: Math.atan2(g.x - f.x, g.z - f.z) });
      if (r && r.ok) ((f.throwT = THROW_DUR), (f.yaw = f.tyaw = Math.atan2(g.x - f.x, g.z - f.z)));
    }
  }
  // draw the primary (or the sidearm) when a fight starts at range; close in with the melee weapon or fists
  const want = d > 4 ? (k.w[2] && hasAmmo(k, k.w[2]) ? 2 : k.w[1] && hasAmmo(k, k.w[1]) ? 1 : k.w[0] ? 0 : -1) : k.w[0] ? 0 : -1;
  if (want !== k.sel && (f.gunSwapT || 0) <= 0) {
    A.cmd(f.cw, { t: 'equip', s: want });
    f.gunSwapT = 1.2;
  }
  f.gunSwapT = (f.gunSwapT || 0) - dt;
  const id = k.sel >= 0 ? k.w[k.sel] : '';
  const w = WEAPONS[id];
  if (!w || !w.mag || d < 3.2 || d > w.range * 0.8) return false;
  // stand and shoot, stepping sideways now and then
  const yaw = Math.atan2(g.x - f.x, g.z - f.z);
  turn(f, yaw, dt, 10);
  const nx = (g.x - f.x) / d,
    nz = (g.z - f.z) / d;
  const strafe = f.strafe * 1.4;
  f.vx += (-nz * strafe - f.vx) * Math.min(1, dt * 4);
  f.vz += (nx * strafe - f.vz) * Math.min(1, dt * 4);
  f.gunRaise = true;
  f.gunRaiseT = 2;
  f.gunCd = (f.gunCd || 0.6 + Math.random() * 0.6) - dt;
  if (f.gunCd <= 0) {
    const a = k.ammo[id];
    if (!a || a.m <= 0) {
      A.cmd(f.cw, { t: 'reload' });
      f.gunCd = 1;
    } else {
      A.cmd(f.cw, { t: 'shoot', to: g.cw, ry: yaw });
      // bursts for automatics, a steady pace otherwise, and a human pause between bursts
      f.gunBurst = (f.gunBurst || 0) + 1;
      const burst = w.auto ? 3 + Math.floor(Math.random() * 3) : 1;
      if (f.gunBurst >= burst) {
        f.gunBurst = 0;
        f.gunCd = w.rate + 0.5 + Math.random() * 0.9;
      } else f.gunCd = w.rate * 1.15;
    }
  }
  return true;
}
const hasAmmo = (k: any, id: string) => {
  const a = k.ammo[id];
  return !!a && a.m + a.r > 0;
};

/* ---------------------------------------------------------------- armour on the characters */
function wearArmor(f, ar: string[]) {
  const key = ar.slice().sort().join(',');
  const r = f.rig;
  if (r.arKey === key) return;
  r.arKey = key;
  const look = fighterLook(f.skin, f.side);
  const pieces = ar.map((a) => ARMORS[a] && ARMORS[a].piece).filter((p) => p && r.human.pieces[p]);
  if (!pieces.length && !r.arOn) return;
  r.arOn = pieces.length > 0;
  // under a helmet: no hair (the faction hair pieces and MakeHuman hair)
  const helmet = ar.some((a) => ARMORS[a] && ARMORS[a].slot === 'head');
  look.pieces = look.pieces.filter((p) => !(helmet && /hair/.test(p))).concat(pieces);
  r.human.setLook(look);
}

/* ---------------------------------------------------------------- items on the street */
const itemObjs = new Map<string, T.Object3D>();
function items(v: View) {
  const all = (v as any).items || {};
  if (!weaponsReady()) return;
  for (const [id, o] of itemObjs)
    if (!all[id]) {
      scene.remove(o);
      itemObjs.delete(id);
    }
  for (const it of Object.values(all) as any[]) {
    let o = itemObjs.get(it.id);
    if (!o) {
      o = new T.Group();
      if (it.k === 'w') {
        const h = makeHeld(it.w);
        if (h) {
          // lying on its side
          h.root.rotation.set(0, 0, Math.PI / 2);
          h.root.position.y = 0.035;
          o.add(h.root);
        }
      } else {
        // a box of rounds: two magazines and a shell carrier
        for (const [wid, x] of [
          ['rifle', -0.05],
          ['pistol', 0.06],
        ] as [string, number][]) {
          const h = makeHeld(wid);
          if (h && h.mag) {
            const m = h.mag.clone();
            m.position.set(x, 0.03, 0);
            m.rotation.set(Math.PI / 2, 0, 0.3);
            o.add(m);
          }
        }
      }
      o.rotation.y = (it.x * 13.7 + it.z * 7.1) % 6.28;
      o.position.set(it.x, groundAt(it.x, it.z), it.z);
      scene.add(o);
      itemObjs.set(it.id, o);
    }
    o.visible = Math.hypot(it.x - camera.position.x, it.z - camera.position.z) < 70;
  }
}
/** The nearest item the player can pick up (for the F prompt in citywar.interact). */
export function nearItem(range: number): null | { id: string; label: string } {
  const v = G.v;
  if (!v || !player) return null;
  let best = null,
    bd = range;
  for (const it of Object.values((v as any).items || {}) as any[]) {
    const d = Math.hypot(it.x - player.x, it.z - player.z);
    if (d < bd) {
      bd = d;
      best = it;
    }
  }
  if (!best) return null;
  return { id: best.id, label: best.k === 'w' ? `F · Pick up the ${WEAPONS[best.w].name}` : 'F · Pick up ammunition' };
}

/* ---------------------------------------------------------------- supply depots */
const depotObjs: T.Object3D[] = [];
function buildDepots() {
  const ring = new T.MeshBasicMaterial({ color: '#7fd0ff', transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false, side: T.DoubleSide });
  for (const d of DEPOTS) {
    const g = new T.Group();
    const r = new T.Mesh(new T.RingGeometry(ARMORY_R - 0.4, ARMORY_R, 64), ring);
    r.rotation.x = -Math.PI / 2;
    r.position.y = 0.05;
    g.add(r);
    g.position.set(d.x, groundAt(d.x, d.z), d.z);
    g.visible = false;
    scene.add(g);
    depotObjs.push(g);
  }
}
function depots(v: View, me: any) {
  DEPOTS.forEach((d, i) => {
    depotObjs[i].visible = !!player && Math.hypot(d.x - player.x, d.z - player.z) < 160;
  });
}

/* ---------------------------------------------------------------- HUD */
let scopeEl: HTMLElement, lpanel: HTMLElement;
function el(tag: string, id: string, parent: HTMLElement, cls = ''): HTMLElement {
  const e = document.createElement(tag);
  if (id) e.id = id;
  if (cls) e.className = cls;
  parent.appendChild(e);
  return e;
}
function buildHud() {
  buildGunHud(
    (s) => onKey('slot', s),
    () => toggleLoadout(),
  );
  scopeEl = el('div', 'scope', document.body);
  scopeEl.hidden = true;
  lpanel = el('div', 'loadout', document.body, 'lpanel');
  lpanel.hidden = true;
}
const NAMES: Record<string, string> = {},
  CLS: Record<string, string> = {};
let tgtT = 0,
  onTgt = false;
function hud(v: View, me: any, dt: number) {
  const k = me && me.kit;
  const show = !!k && S.mode === 'play' && me.st === 'ACTIVE' && !(player && player.inPrison) && DRIVE.phase === 'foot';
  const id = inHandOf(k);
  const w = WEAPONS[id];
  if (!show) {
    drawGunHud(false, null);
    drawReticle(false, '', 0, false, false, false, false);
    return;
  }
  for (const s of k.w) if (s && !NAMES[s] && WEAPONS[s]) (NAMES[s] = WEAPONS[s].name), (CLS[s] = WEAPONS[s].cls);
  const a = (w && w.mag && k.ammo[id]) || { m: 0, r: 0 };
  const m = w && w.mag ? (G.pred.id === id ? Math.min(a.m, Math.max(0, G.pred.m)) : a.m) : 0;
  const g = player && player.gs;
  const worn = k.worn || {};
  drawGunHud(true, {
    sel: k.sel,
    slots: k.w,
    names: NAMES,
    cls: CLS,
    id: w ? id : '',
    name: w ? w.name : 'Fists',
    mag: w && w.mag ? w.mag : 0,
    m,
    r: a.r,
    rel: g && g.rel ? Math.min(1, g.rel.t / g.rel.dur) : 0,
    armor: Object.keys(worn)
      .filter((x) => ARMORS[x])
      .map((x) => ({ slot: ARMORS[x].slot, name: ARMORS[x].name, p: Math.max(0, worn[x]) / ARMORS[x].dur })),
    load: {
      ok: k.win > v.now || !!k.armory,
      armory: !!k.armory,
      label: !k.armory && k.win > v.now ? Math.ceil(k.win - v.now) + 's' : '',
    },
    touch: isTouch,
  });
  // reticle: spread, the target the aim assist would take (checked a few times a second), hit and kill flashes
  G.hitT -= dt;
  G.killT -= dt;
  if (w && w.mag) {
    const moving = player && player.speed > 1.2;
    const spread = w.spread * (GUN_IN.ads ? w.aimMul : 1) + (moving ? w.moveSpread || 0.02 : 0);
    tgtT -= dt;
    if (tgtT <= 0) {
      tgtT = 0.1;
      onTgt = !!pickTarget(w);
    }
    drawReticle(true, w.cls, clamp(7 + spread * 420, 6, 60), onTgt, G.hitT > 0, G.killT > 0, !!GUN_IN.ads);
  } else drawReticle(false, '', 0, false, false, false, false);
  if (!lpanel.hidden) renderLoadoutStatus(k, v);
}

/* ---------------------------------------------------------------- loadout screen */
let draft: { w: [string, string, string]; a: string[] } | null = null;
function savedLoadout(side: 'h' | 'v') {
  try {
    const j = JSON.parse(localStorage.getItem('abaddon-loadout-' + side) || 'null');
    return j ? cleanLoadout(j, side) : null;
  } catch (e) {
    return null;
  }
}
/** Open the loadout panel (the gun store and home cards: stores-ui.ts). */
export function openLoadout() {
  if (lpanel && lpanel.hidden) toggleLoadout();
}
function toggleLoadout() {
  if (!lpanel.hidden) {
    lpanel.hidden = true;
    return;
  }
  const me: any = G.v && G.v.players[G.me];
  if (!me || !me.kit) return;
  draft = { w: [...me.kit.lo.w] as any, a: [...me.kit.lo.a] };
  renderLoadout(me.side);
  lpanel.hidden = false;
  if (document.pointerLockElement) document.exitPointerLock();
}
const bar = (label: string, v: number) => `<div class="st"><span>${label}</span><i style="width:${Math.round(clamp(v, 0.03, 1) * 100)}%"></i></div>`;
function stats(id: string) {
  const w = WEAPONS[id];
  if (!w.mag)
    return bar('Damage', w.dmg / 40) + bar('Reach', w.range / 3) + bar('Speed', 0.3 / w.rate);
  return (
    bar('Damage', (w.dmg * w.pellets) / 100) +
    bar('Range', w.range / 220) +
    bar('Rate', 0.07 / w.rate) +
    bar('Accuracy', 0.012 / w.spread) +
    bar('Capacity', w.mag / 32) +
    bar('Reload', 1.45 / (w.perShell ? w.perShell * w.mag : w.reload)) +
    bar('Handling', w.move || 1)
  );
}
/** A weapon bought at a gun store (stores.ts W_PRICED): its price until it is owned. */
function priced(id: string) {
  const w = WEAPONS[id];
  if (!w.price) return '';
  const me = SOLOV.me;
  const own = !!(me && me.stats && me.stats.shop && (me.stats.shop.guns || []).includes(id));
  return `<em class="lprice ${own ? 'own' : ''}">${own ? 'Owned' : `$${w.price.toLocaleString('en-US')} · gun store`}</em>`;
}
function renderLoadout(side: 'h' | 'v') {
  if (!draft) return;
  const col = (title: string, slot: number, ids: string[]) =>
    `<div class="lcol"><h4>${title}</h4>` +
    ids
      .map(
        (id) =>
          `<button type="button" class="litem ${draft!.w[slot] === id ? 'on' : ''}" data-w="${slot}:${id}"><b>${WEAPONS[id].name}</b><small>${WEAPONS[id].blurb}</small>${priced(id)}${stats(id)}</button>`,
      )
      .join('') +
    '</div>';
  const arm =
    `<div class="lcol arm"><h4>Armour</h4>` +
    ASLOTS.map((sl) => {
      const opts = ARMOR_IDS.filter((a) => ARMORS[a].slot === sl);
      return (
        `<div class="aslot"><span>${sl}</span>` +
        ['', ...opts]
          .map((a) => {
            const on = a ? draft!.a.includes(a) : !opts.some((o) => draft!.a.includes(o));
            const A = a ? ARMORS[a] : null;
            return `<button type="button" class="${on ? 'on' : ''}" data-a="${sl}:${a}" title="${A ? A.blurb : 'Nothing'}">${A ? A.name + ` <small>${A.kg} kg</small>` : 'None'}</button>`;
          })
          .join('') +
        '</div>'
      );
    }).join('') +
    '</div>';
  const kg = loadKg(draft as any);
  lpanel.innerHTML =
    `<div class="lhead"><h3>Loadout</h3><span id="lStatus"></span><button type="button" id="lClose" aria-label="Close">✕</button></div>` +
    `<div class="lgrid">${col('Melee', 0, MELEE)}${col('Sidearm', 1, SIDEARMS)}${col('Primary', 2, PRIMARIES)}${arm}</div>` +
    `<div class="lfoot"><span>Carried: <b>${kg.toFixed(1)} kg</b> · Speed <b>${Math.round(speedFactor(kg) * 100)}%</b></span>` +
    `<button type="button" id="lReset">Faction default</button><button type="button" id="lApply" class="prim">Apply</button></div>`;
  lpanel.querySelectorAll('[data-w]').forEach((b) =>
    b.addEventListener('click', () => {
      const [s, id] = (b as HTMLElement).dataset.w!.split(':');
      draft!.w[Number(s)] = id;
      renderLoadout(side);
    }),
  );
  lpanel.querySelectorAll('[data-a]').forEach((b) =>
    b.addEventListener('click', () => {
      const [sl, a] = (b as HTMLElement).dataset.a!.split(':');
      draft!.a = draft!.a.filter((x) => ARMORS[x].slot !== sl);
      if (a) draft!.a.push(a);
      renderLoadout(side);
    }),
  );
  $('lClose').addEventListener('click', () => (lpanel.hidden = true));
  $('lReset').addEventListener('click', () => {
    draft = { w: [...DEFAULT_LOADOUT[side].w] as any, a: [...DEFAULT_LOADOUT[side].a] };
    renderLoadout(side);
  });
  $('lApply').addEventListener('click', () => {
    if (!G.link || !draft) return;
    try {
      localStorage.setItem('abaddon-loadout-' + side, JSON.stringify(draft));
    } catch (e) {}
    const r: any = G.link.send({ t: 'loadout', w: draft.w, a: draft.a });
    const st = $('lStatus');
    if (r && !r.ok) st.textContent = r.why;
    else {
      st.textContent = 'Issued. Full ammunition, new armour.';
      sfx('switch', player);
      setTimeout(() => (lpanel.hidden = true), 700);
    }
  });
}
function renderLoadoutStatus(k: any, v: View) {
  const b = $('lApply') as HTMLButtonElement;
  const st = $('lStatus');
  if (!b || !st) return;
  const ok = k.win > v.now || k.armory;
  b.disabled = !ok;
  if (!ok && !st.textContent) st.textContent = 'Go to your base or a supply depot to change it.';
}

const _muz = new T.Vector3();
/** Where the player's weapon's muzzle is (the bullet camera starts there). */
function muzzleOf(f: any) {
  const g = f.gs;
  if (g && g.held && g.held.muzzle) {
    g.held.root.updateMatrixWorld(true);
    return g.held.muzzle.getWorldPosition(_muz);
  }
  return _muz.set(f.x + Math.sin(f.yaw) * 0.5, groundAt(f.x, f.z) + 1.4, f.z + Math.cos(f.yaw) * 0.5);
}
