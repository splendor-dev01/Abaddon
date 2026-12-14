// City War in the game: connects the authority (rules.ts, through a Link) to the city. Fighters (player, bots,
// remote players, police officers, prison guards) follow the authority's state; incidents get their storefront
// markers, loot, getaway vans, police cars with sirens and gunfire; civilians panic; bots play the objectives;
// the player acts with F. The authority decides; this file draws and asks.
import { DANCES } from '../characters/dances';
import * as T from 'three';
import { HERO, VILL, $, clamp, pick, rnd } from '../core/util';
import { S, cam, player } from '../core/state';
import { camera, scene } from '../core/renderer';
import { HERO_BASE, VILL_BASE } from '../data/nyc';
import { groundAt } from '../world/district';
import { FACTION_SET } from '../characters/skins';
/** A remote player's body: what they picked, else their faction's default (Hero a man, Destroyer a woman). */
const remoteGd = (p: any) => (p.gd === 0 || p.gd === 1 ? p.gd : p.side === 'v' ? 1 : 0);
import { FIGHTERS, botSkin, mkFighter, removeFighter, attachRig } from '../combat/fighters';
import { ACODE, CW_HOOK, KFROM, hostile, startAttack } from '../combat/attacks';
import { BOT_HOOK, resetBots } from '../combat/ai';
import { pulseEvent, setPulse } from './pulse-ui';
import { highlight } from '../share/clips';
import { camFlash, setSolo, soloResult } from '../ui/solo-ui';
import { MINI_HOOK } from '../ui/minimap';
import { feedLine } from '../ui/hud';
import { astar, nearestNode } from '../navigation/nav';
import { NODES } from '../world/streets';
import { DANGER, PED_HOOK } from '../crowds/peds';
import { CFG, EXTRACTS, GUARD_PATHS, INCIDENT_TYPES, PRECINCT, PRISON, SITES, Side, View, guardAt, guardSees, isOver } from './rules';
import { Link, LocalLink, NetLink } from './link';
import { cwServerUrl } from '../net/account';
import { PRISON_O, PRISON_STATE, buildPrison, inPrisonArea, prisonSlide, updPrison } from './prison';
import { initGunplay, updGunplay, gunResult, nearItem } from './gunplay';
import { gunFired, holdWeapon, sfxCtx } from '../combat/guns';
import { CHAT, buildCwUi, chatPush, cwBanner, cwToast, updCwUi, updSkirmishHud } from './cwui';
import { DRIVE, alarmAt, carResult, driving, exitVehicle, snapCar } from '../vehicles/drive';
import { boomAt, startBurn } from '../vehicles/burn';
import { inPuppet, setPuppets } from '../vehicles/puppets';
import { setTrade, tradeClock, tradeResult } from '../vehicles/trade';
import { setStrip } from '../vehicles/strip-ui';
import { CTL } from '../ui/controls';
import { healResult } from '../ui/activities';

const params = new URLSearchParams(location.search);
export const CW = {
  /** City War is the main game mode; ?mode=skirmish keeps the original Times Square tug of war. */
  enabled: params.get('mode') !== 'skirmish',
  on: false,
  link: null as Link | null,
  v: null as View | null,
  evN: 0,
  cityPos: { x: 0, z: 0 },
  action: null as null | { k: string; label: string; hold?: boolean; to?: string; site?: string },
  arrestT: 0,
  digT: 0,
  fHeld: false,
  fPressed: false,
  plan: null as null | { site: string; leader: string; at: number; age: number },
  nextPlan: 0,
  serverStatus: '',
  savedDist: 0,
};
const BASES: Record<Side, { x: number; z: number }> = { h: { x: HERO_BASE.x, z: HERO_BASE.z }, v: { x: VILL_BASE.x, z: VILL_BASE.z } };

/* ---------------------------------------------------------------- setup */
let built = false;
export function initCityWar() {
  if (!CW.enabled || built) return;
  built = true;
  buildPrison(scene);
  initPoliceLights();
  buildSiteMarkers();
  buildCwUi();
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyF' && !e.repeat && S.mode === 'play') {
      CW.fHeld = true;
      CW.fPressed = true;
    }
  });
  addEventListener('keyup', (e) => {
    if (e.code === 'KeyF') CW.fHeld = false;
  });
  const btn = $('cwAct');
  if (btn) {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      CW.fHeld = true;
      CW.fPressed = true;
    });
    for (const k of ['pointerup', 'pointercancel', 'pointerleave']) btn.addEventListener(k, () => (CW.fHeld = false));
  }
  // vehicles: getting in and out goes to the authority (rules.ts veh); City War's own F actions come first
  DRIVE.send = (c) => {
    if (CW.on && CW.link) CW.link.send(c);
  };
  DRIVE.busy = () => !!CW.action && CW.action.k !== 'none';
  // down or being arrested: no touch controls at all (ui/controls.ts)
  CTL.blocked.push(() => {
    const me = CW.on && CW.v && CW.link ? CW.v.players[CW.link.me] : null;
    return !!me && (me.st === 'DOWNED' || me.st === 'ARRESTED');
  });
  // the combat code asks City War about hits between registered fighters
  CW_HOOK.hit = cwHit;
  CW_HOOK.on = () => CW.on;
  CW_HOOK.slide = cwSlide;
  CW_HOOK.hurt = (f, dmg) => {
    const L = CW.link;
    if (!L || f !== player || !player.cw) return;
    if (local()) L.send({ t: 'hurt', dmg }, player.cw);
    else L.send({ t: 'hurt', dmg });
  };
  // killing a passer-by is witnessed: it can only add to the player's own heat
  PED_HOOK.killed = () => {
    const L = CW.link;
    if (!L || !CW.on || !player || !player.cw) return;
    if (local()) L.send({ t: 'offence', k: 'civ' }, player.cw);
    else L.send({ t: 'offence', k: 'civ' });
  };
  BOT_HOOK.goal = botGoal;
  initGunplay(); // after the bots' goal: it wraps it
  BOT_HOOK.prison = prisonBot;
  MINI_HOOK.world = miniWorld;
  MINI_HOOK.screen = miniScreen;
}
/* ---- minimap: incidents, loot, getaway van, wanted escapees */
function miniWorld(ctx: CanvasRenderingContext2D) {
  const v = CW.v;
  if (!v || !CW.on) return;
  const pulse = 0.5 + 0.5 * Math.sin(S.time * 6);
  for (const inc of Object.values(v.incidents)) {
    if (isOver(inc)) continue;
    const s = SITES.find((q) => q.id === inc.site);
    ctx.fillStyle = `rgba(255,59,59,${0.35 + 0.4 * pulse})`;
    ctx.beginPath();
    ctx.arc(s.x, s.z, 14 + 6 * pulse, 0, Math.PI * 2);
    ctx.fill();
    const L = inc.loot;
    if (L.state === 'carried' || L.state === 'dropped') {
      ctx.fillStyle = '#ffd23a';
      ctx.beginPath();
      ctx.arc(L.x, L.z, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    if (inc.stage === 'escape' && s.extract) {
      const x = EXTRACTS[s.extract];
      ctx.strokeStyle = '#ffd23a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(x.x, x.z, 14, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const me = v.players[CW.link.me];
  if (me && me.side === 'h')
    for (const p of Object.values(v.players))
      if (p.side === 'v' && p.wanted && p.st === 'ACTIVE') {
        ctx.strokeStyle = VILL;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(p.x, p.z, 10, 0, Math.PI * 2);
        ctx.stroke();
      }
  // destroyers see the targets they can hit
  if (me && me.side === 'v')
    for (const s of SITES) {
      if ((v.siteCool[s.id] || 0) > v.now) continue;
      ctx.strokeStyle = 'rgba(255,255,255,.75)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(s.x, s.z, 9, 0, Math.PI * 2);
      ctx.stroke();
    }
}
function miniScreen(ctx: CanvasRenderingContext2D, px: number, pz: number, rot: number, sc: number, cx: number) {
  const v = CW.v;
  if (!v || !CW.on) return;
  for (const inc of Object.values(v.incidents)) {
    if (isOver(inc)) continue;
    const s = SITES.find((q) => q.id === inc.site);
    const dx = s.x - px,
      dz = s.z - pz;
    if (Math.hypot(dx, dz) * sc < cx - 14) continue;
    const ang = Math.atan2(dz, dx) + rot;
    ctx.fillStyle = '#ff3b3b';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(ang) * (cx - 12), cx + Math.sin(ang) * (cx - 12), 8, 0, Math.PI * 2);
    ctx.fill();
  }
}
function connect() {
  const url = cwServerUrl();
  if (url) {
    const l = new NetLink(url, { name: S.name || 'Player', side: S.side as Side, gd: S.skin && S.skin.gd === 1 ? 1 : 0 });
    l.onStatus = (s) => {
      CW.serverStatus = s;
      cwToast(s === 'connected' ? 'Connected to the City War server.' : 'Lost the City War server. Reconnecting…');
      // on the server only real players fight: the local bots leave once the city has taken us (until then, and if
      // it never does, they keep playing)
      if (s === 'connected') {
        BOT_HOOK.off = true;
        for (const f of FIGHTERS.slice()) if (f.type === 'bot') removeFighter(f);
      }
    };
    l.onChat = (m) => chatPush(m.ch, m.from, m.text, m.side);
    // the global war: the points this player's play earned, and the world's new history, as it happens
    l.onWar = (e) => {
      if (e.k === 'pts') cwToast(`+${e.pts} war points for the ${e.side === 'h' ? 'Heroes' : 'Destroyers'} · ${e.why}`);
      else if (e.k === 'hist' && e.r) chatPush('system', 'World', e.r.title + (e.r.points ? ` (+${e.r.points})` : ''), e.r.side);
    };
    // the online city is full or out of reach: play a solo city with bots instead of waiting
    l.onUnavailable = (why) => goSolo(why);
    CHAT.send = (ch, text) => l.chat(ch, text);
    CW.link = l;
    // signing in or out in the menu reconnects as that identity
    addEventListener('abaddon-account', () => {
      if (CW.link === l) l.reconnect();
    });
  } else {
    // solo: this device runs the rules; a shorter side-switch lock suits playing alone
    CFG.sideLock = 60;
    CW.link = new LocalLink(BASES);
  }
  CW.link.onResult = onResult;
  CW.link.send({ t: 'join', name: S.name || 'You', side: S.side as Side, gd: S.skin && S.skin.gd === 1 ? 1 : 0 });
}
/** Hand over from the online city to a solo one on this device (the bots come back to play the other side). */
export function goSolo(why: 'full' | 'offline') {
  if (CW.link && CW.link.kind === 'local') return;
  if (CW.link) (CW.link as NetLink).close();
  CW.serverStatus = 'solo';
  CW.v = null;
  CW.evN = 0;
  CHAT.send = null as any;
  CFG.sideLock = 60;
  BOT_HOOK.off = false;
  CW.link = new LocalLink(BASES);
  CW.link.onResult = onResult;
  CW.link.send({ t: 'join', name: S.name || 'You', side: S.side as Side, gd: S.skin && S.skin.gd === 1 ? 1 : 0 });
  if (!FIGHTERS.some((f) => f.type === 'bot')) resetBots(S.side, 7, 8);
  cwToast(
    why === 'full'
      ? 'The online city is full right now. You are playing a solo city with bots.'
      : 'The online city cannot be reached. You are playing a solo city with bots.',
  );
}
function onResult(c, r) {
  // weapon commands: hit markers, refused reloads; a refused shot (rate, empty, reloading) needs no message
  if (c.t === 'shoot' || c.t === 'reload' || c.t === 'equip' || c.t === 'loadout') {
    gunResult(c, r);
    if (c.t === 'shoot' || (c.t === 'reload' && r.why === 'Magazine full.')) return;
  }
  if (c.t === 'eat' || c.t === 'medkit') return healResult(c, r);
  if (c.t === 'strip') return void (!r.ok && r.why && cwToast(r.why));
  if (c.t === 'solo') {
    const why = soloResult(c, r);
    return void (why && cwToast(why));
  }
  if (c.t === 'veh' || c.t === 'vdmg' || c.t === 'repair' || c.t === 'respray') carResult(c, r);
  if (c.t === 'respray') cwToast(r.ok && r.a ? `Resprayed for ${CFG.respray} credits. The description the police have no longer fits.` : r.why || 'No respray.');
  if (['buy', 'sell', 'chop', 'insure', 'mod', 'fetch', 'release', 'job', 'race', 'quit', 'use', 'paint'].includes(c.t)) {
    const m = tradeResult(c, r);
    if (m) cwToast(m);
    return;
  }
  if (c.t === 'repair' && !r.ok && r.why) cwToast(r.why);
  if (c.t === 'repair' && r.ok && r.a) cwToast(`Repaired for ${r.a.price} credits. You have ${r.a.cash}.`);
  if (r.ok) return;
  if (c.t === 'veh' && c.on) {
    // the authority said no (carrying the take, not able to act): out again
    exitVehicle(true);
    if (r.why && r.why !== 'unknown vehicle') cwToast(r.why);
    return;
  }
  if (c.t === 'pos' && driving() && r.a && typeof r.a.x === 'number' && player && !player.inPrison) {
    // a refused move at the wheel: the car goes back to where the authority has it
    snapCar(r.a.x, r.a.z);
    return;
  }
  if (c.t === 'pos') {
    // refused movement: go back to where the authority has us
    if (r.a && player) {
      if (player.inPrison) {
        player.x = PRISON_O.x + r.a.x;
        player.z = PRISON_O.z + r.a.z;
      } else if (typeof r.a.x === 'number') {
        player.x = r.a.x;
        player.z = r.a.z;
      }
      player.vx = player.vz = 0;
    }
    // a wall or the district edge: going back is the feedback, no message
    if (r.why && !['rejected', 'not active', 'blocked', 'out of bounds'].includes(r.why)) cwToast(r.why);
    return;
  }
  if (c.t === 'join' && r.a && r.a.side && r.a.side !== S.side) {
    // the authority kept our side (locked, in custody, or the other side is full)
    S.side = r.a.side;
    if (player) {
      player.side = r.a.side;
      attachRig(player);
    }
  }
  // a hit the server did not count (behind a wall, facing away): the blow just does not land
  if (c.t === 'hit' && ['no line of sight', 'not facing the target', 'facing unknown'].includes(r.why)) return;
  if (r.why && r.why !== 'duplicate' && r.why !== 'too fast') cwToast(r.why);
}

/* ---------------------------------------------------------------- per frame */
let posT = 0,
  dangerT = 0;
export function updCityWar(dt: number) {
  if (!CW.enabled) {
    if (S.mode === 'play') updSkirmishHud(player, dt);
    return;
  }
  if (!built) return;
  if (!CW.link && S.mode === 'play' && player) connect();
  const L = CW.link;
  if (!L) return;
  CW.on = true;
  S.cw = true;
  L.tick();
  const v = (CW.v = L.v);
  if (!v || !L.me || !v.players[L.me]) return;
  const me = v.players[L.me];
  DRIVE.heat = me.heat || 0;
  DRIVE.taken = v.taken || [];
  setPuppets(v, L.me);
  setTrade(v, L.me);
  setStrip(v, L.me);
  setSolo(v, L.me);
  setPulse(v, L.me);
  tradeClock(v.now);
  // the authority took the car away (pulled over and impounded, or arrested): out of it
  if (hadVeh && !me.veh && driving()) exitVehicle(true);
  hadVeh = !!me.veh;
  if (local()) registerBots();
  syncFighters(v, dt);
  updGunplay(v, L, byCw, dt);
  posT += dt;
  if (posT >= 0.1) {
    posT = 0;
    reportPositions();
  }
  events(v);
  if (S.mode === 'play') interact(v, me, dt);
  updVisuals(v, dt);
  dangerT -= dt;
  if (dangerT <= 0) {
    dangerT = 0.5;
    setDanger(v);
  }
  PRISON_STATE.backdoorOpen = me.st === 'IMPRISONED' && (me.backdoorUntil || 0) > v.now;
  PRISON_STATE.tunnelOpen = v.prison.tunnelOpenUntil > v.now;
  updPrison(v.now, v.prison.distractUntil, v.prison.distractStart);
  if (CW.plan) CW.plan.age += dt;
  if (local()) planDestroyers(v);
  if (player && !player.inPrison) {
    CW.cityPos.x = player.x;
    CW.cityPos.z = player.z;
  }
  // a close camera inside the prison's rooms (the follow camera does not collide with its walls)
  if (player && player.inPrison && !CW.savedDist) {
    CW.savedDist = cam.dist;
    cam.dist = 3.2;
    cam.pitch = 0.22;
  } else if (player && !player.inPrison && CW.savedDist) {
    cam.dist = CW.savedDist;
    CW.savedDist = 0;
  }
  document.body.classList.toggle('cw-on', S.mode === 'play');
  // the old tug-of-war bar shows Manhattan's control
  S.ctl = v.city.control;
  updCwUi(v, me, CW.action, CW.arrestT, L);
}
const local = () => CW.link && CW.link.kind === 'local';

/* ---------------------------------------------------------------- fighters */
const byCw = new Map<string, any>();
function registerBots() {
  const A = (CW.link as LocalLink).A;
  const seen = new Set<string>();
  for (const f of FIGHTERS) {
    if (f.type !== 'bot') continue;
    if (!f.cw) {
      f.cw = 'bot' + f.id;
      A.cmd(f.cw, { t: 'join', name: f.name, side: f.side, bot: true });
      const p = A.s.players[f.cw];
      p.max = p.hp = f.max;
      f.cwTele = p.tele;
      // the authority starts the bot where it already is
      p.x = f.x;
      p.z = f.z;
    }
    seen.add(f.cw);
  }
  // bots that left the game (side change resets the squads) leave the authority too
  for (const p of Object.values(A.s.players)) if (p.bot && !seen.has(p.id)) delete A.s.players[p.id];
}
function syncFighters(v: View, dt: number) {
  const me = CW.link.me;
  if (player) player.cw = me;
  byCw.clear();
  for (const f of FIGHTERS) if (f.cw) byCw.set(f.cw, f);
  // remote players (server mode): one fighter per other player the server lists
  if (!local()) {
    for (const p of Object.values(v.players)) {
      if (p.id === me || !p.online) continue;
      let f = byCw.get(p.id);
      if (!f) {
        // other players wear their faction's character (Hero or Destroyer); server bots keep streetwear
        const skin = p.bot ? botSkin(p.side) : { ...botSkin(p.side), sk: FACTION_SET, gd: remoteGd(p) };
        f = mkFighter({ type: 'remote', side: p.side, name: p.name, skin, x: p.x, z: p.z, hp: p.max });
        f.cw = p.id;
        f.cwRemote = true;
        f.max = p.max;
        byCw.set(p.id, f);
      }
      // they picked another body (rejoined): dress them again
      if (!p.bot && f.skin && f.skin.gd !== remoteGd(p)) {
        f.skin = { ...f.skin, gd: remoteGd(p) };
        attachRig(f);
      }
      const at = p.st === 'IMPRISONED' ? { x: PRISON_O.x + p.px, z: PRISON_O.z + p.pz } : { x: p.x, z: p.z };
      f.tx = at.x;
      f.tz = at.z;
      if (Math.hypot(f.x - at.x, f.z - at.z) > 30) {
        f.x = at.x;
        f.z = at.z;
      }
      f.ty = 0;
      // their latest move, played here as it is reported (damage is the server's business)
      const atk = (p as any).atk || 0;
      if (atk !== f.cwAtk) {
        if (f.cwAtk !== undefined && atk && p.st === 'ACTIVE') {
          f.yaw = Number.isFinite((p as any).ry) ? (p as any).ry : f.yaw;
          startAttack(f, KFROM[atk % 8] || 'p1', true);
        }
        f.cwAtk = atk;
      }
      // their dance, started here when it starts there (the beat is local: nobody needs it to the millisecond)
      const em = (p as any).em || 0;
      if (em !== (f.cwEm || 0)) {
        f.cwEm = em;
        const D = em > 0 ? DANCES[em - 1] : null;
        if (D) f.dance = { id: D.id, t: 0, w: f.dance && !f.dance.stop ? f.dance.w : 0, stop: false };
        else if (f.dance) f.dance.stop = true;
      }
      const mv = Math.hypot(f.tx - f.px, f.tz - f.pz);
      if (mv > 0.05) f.tyaw = Math.atan2(f.tx - f.px, f.tz - f.pz);
    }
    for (const f of FIGHTERS.slice()) if (f.cwRemote && (!v.players[f.cw] || !v.players[f.cw].online)) removeFighter(f);
  }
  // state of every registered fighter
  for (const f of FIGHTERS) {
    if (!f.cw) continue;
    const p = v.players[f.cw];
    if (!p) continue;
    f.max = p.max;
    dressInmate(f, p.st === 'IMPRISONED');
    if (p.st === 'ACTIVE') {
      if (f.inPrison && p.tele !== f.cwTele) f.inPrison = false;
      if (p.tele !== f.cwTele) {
        f.cwTele = p.tele;
        f.x = p.x;
        f.z = p.z;
        f.vx = f.vz = 0;
        f.path = null;
        if (f === player) camSnap();
      }
      if (f.dead > 0) {
        f.dead = 0;
        f.inv = 1.5;
        if (f === player) $('downMsg').hidden = true;
      }
      f.hp = p.hp;
      f.active = f !== player || S.mode === 'play';
      f.carrying = p.carrying;
    } else if (p.st === 'DOWNED' || p.st === 'ARRESTED') {
      if (f.dead <= 0) {
        f.dead = 1;
        f.deadT = 0;
        f.atk = null;
      }
      f.respawn = 1e9; // the authority decides when they get up
      f.hp = 0;
      f.carrying = false;
      f.arrested = p.st === 'ARRESTED';
    } else if (p.st === 'IMPRISONED') {
      if (!f.inPrison || p.tele !== f.cwTele) {
        f.inPrison = true;
        f.cwTele = p.tele;
        f.x = PRISON_O.x + p.px;
        f.z = PRISON_O.z + p.pz;
        f.vx = f.vz = 0;
        f.dead = 0;
        f.hp = f.max;
        f.target = null;
        if (f === player) {
          camSnap();
          cwBanner('Midtown Detention Center', 'Serve your sentence, bribe the guard, or find a way out.', 'v');
        }
      }
      f.dead = 0;
      f.hp = f.max;
      f.arrested = false;
    }
    // arrested people are taken away: hidden after a moment
    f.hideArrest = p.st === 'ARRESTED' && Date.now() / 1000 - (p.downAt || 0) > 0;
  }
  syncOfficers(v);
  syncGuards(v);
}
/** Inmates wear the orange jumpsuit for as long as they are serving (their own clothes are kept and put back). */
function dressInmate(f, on: boolean) {
  if (!f.skin || !!(f.skin as any).inm === on) return;
  if (on) {
    f.ownSkin = f.skin;
    f.skin = { ...f.skin, inm: 1 };
  } else f.skin = f.ownSkin || { ...f.skin, inm: 0 };
  attachRig(f);
}
function camSnap() {
  // the follow camera eases; a teleport should not sweep the camera across Manhattan
  camera.position.set(player.x - Math.sin(player.yaw) * 6, 3.2, player.z - Math.cos(player.yaw) * 6);
}

/* ---- police officers: fighters on the police side, placed by the authority */
const policeSkin = () => {
  const sk: any = botSkin('h');
  sk.su = '#1c2b4a';
  sk.ac = '#1c2b4a';
  sk.gl = '#d6b54a';
  sk.hr = Math.floor(Math.random() * 3);
  return sk;
};
const guardSkin = () => {
  const sk: any = botSkin('h');
  sk.su = '#3a3f46';
  sk.ac = '#3a3f46';
  sk.gl = '#9aa3ad';
  sk.hr = 0;
  return sk;
};
function syncOfficers(v: View) {
  const now = v.now;
  for (const o of Object.values(v.officers)) {
    let f = byCw.get(o.id);
    if (o.st === 'gone') {
      if (f) f.cwGoneT = (f.cwGoneT || 0) + 1;
      continue;
    }
    const arrived = now >= ((o as any).eta || 0);
    if (!f) {
      if (!arrived) continue; // still in the car
      f = mkFighter({ type: 'npc', side: 'p', name: 'Police', skin: policeSkin(), x: o.x, z: o.z, hp: CFG.officerHp });
      f.cw = o.id;
      f.cwOfficer = true;
      f.max = CFG.officerHp;
      byCw.set(o.id, f);
      holdWeapon(f, 'pistol');
    }
    f.tx = o.x;
    f.tz = o.z;
    f.ty = 0;
    f.hp = o.hp;
    f.active = o.st !== 'down';
    if (o.st === 'down') {
      if (f.dead <= 0) {
        f.dead = 1;
        f.deadT = 0;
      }
    }
    const mv = Math.hypot(f.tx - f.px, f.tz - f.pz);
    if (mv > 0.03) f.tyaw = Math.atan2(f.tx - f.px, f.tz - f.pz);
    else if (o.tgt && v.players[o.tgt]) {
      const t = v.players[o.tgt];
      f.tyaw = Math.atan2(t.x - f.x, t.z - f.z);
      f.combat = 2;
    }
  }
  for (const f of FIGHTERS.slice())
    if (f.cwOfficer && (!v.officers[f.cw] || v.officers[f.cw].st === 'gone')) {
      f.fade = (f.fade || 0) + 1;
      if (f.fade > 200 || !v.officers[f.cw]) removeFighter(f);
    }
}
/* ---- prison guards: walk their patrols (a function of the authority's clock) */
const guards: any[] = [];
function syncGuards(v: View) {
  if (!guards.length) {
    for (let i = 0; i < GUARD_PATHS.length; i++) {
      const p = guardAt(i, v.now);
      const f: any = mkFighter({ type: 'npc', side: 'g', name: 'Guard', skin: guardSkin(), x: PRISON_O.x + p.x, z: PRISON_O.z + p.z, hp: 100 });
      f.cwGuard = i;
      guards.push(f);
    }
    // the corrupt one, at the office door
    const f: any = mkFighter({ type: 'npc', side: 'g', name: 'Officer Dyer', skin: guardSkin(), x: PRISON_O.x + PRISON.guardPost.x, z: PRISON_O.z + PRISON.guardPost.z - 0.8, hp: 100 });
    f.cwGuard = -1;
    f.yaw = f.tyaw = Math.PI / 2;
    guards.push(f);
  }
  for (const f of guards) {
    if (f.cwGuard < 0) {
      f.tx = PRISON_O.x + PRISON.guardPost.x;
      f.tz = PRISON_O.z + PRISON.guardPost.z - 0.8;
      f.tyaw = Math.PI / 2;
      continue;
    }
    const p = guardAt(f.cwGuard, v.now, v.prison.distractUntil, v.prison.distractStart);
    f.tx = PRISON_O.x + p.x;
    f.tz = PRISON_O.z + p.z;
    f.ty = 0;
    f.tyaw = Math.atan2(p.dx, p.dz);
  }
}

/* ---------------------------------------------------------------- hits */
function cwHit(att, tg, dmg: number) {
  const L = CW.link;
  if (!L || !att.cw || !tg.cw) return true;
  if (local()) {
    const r = L.send({ t: 'hit', to: tg.cw, dmg }, att.cw);
    return !!(r && r.ok);
  }
  // server: only our own hits are ours to claim; the server's state brings the damage back
  if (att !== player) return false;
  // the server checks range, line of sight and (for melee) that the target is in front of this facing
  L.send({ t: 'hit', to: tg.cw, dmg, k: att.atk ? att.atk.k : undefined, ry: +att.yaw.toFixed(2) });
  return true;
}

/* ---------------------------------------------------------------- positions */
/** The player's latest attack as count * 8 + kind (attacks.ts ACODE), sent with positions for other players to see. */
function atkCode(f) {
  if (f.atk && f.seq !== f.cwSeq) {
    f.cwSeq = f.seq;
    f.cwAtk = (f.seq % 1e6) * 8 + (ACODE[f.atk.k] || 1);
  }
  return f.cwAtk || 0;
}
/** The dance a fighter is doing, 1-based (characters/dances.ts), 0 for none: sent with positions for others to see. */
function emoteCode(f) {
  const d = f.dance;
  if (!d || d.stop) return 0;
  const i = DANCES.findIndex((q) => q.id === d.id);
  return i < 0 ? 0 : i + 1;
}
function reportPositions() {
  const L = CW.link,
    v = CW.v;
  const send = (f, id: string) => {
    const p = v.players[id];
    if (!p) return;
    const em = emoteCode(f);
    if (p.st === 'IMPRISONED' && f.inPrison) L.send({ t: 'pos', x: +(f.x - PRISON_O.x).toFixed(2), z: +(f.z - PRISON_O.z).toFixed(2), ...(em ? { em } : {}) }, id);
    else if (p.st === 'ACTIVE' && !f.inPrison && p.tele === f.cwTele)
      L.send({ t: 'pos', x: +f.x.toFixed(2), z: +f.z.toFixed(2), ry: +f.yaw.toFixed(2), ...(f === player ? { a: atkCode(f) } : {}), ...(em ? { em } : {}) }, id);
  };
  if (player && S.mode === 'play') send(player, L.me);
  if (local()) for (const f of FIGHTERS) if (f.type === 'bot' && f.cw) send(f, f.cw);
}

/* ---------------------------------------------------------------- events */
const audio = { ctx: null as AudioContext | null, siren: null as any, lastShot: 0 };
function events(v: View) {
  const me = CW.link.me;
  const mine = v.players[me];
  for (const e of v.events) {
    if (e.n <= CW.evN) continue;
    if (CW.evN === 0 && v.now - e.t > 3) continue; // old events from a saved game
    if (e.k === 'shot') {
      shotFx(v, e);
      continue;
    }
    // UI3: a wreck on fire, and the blast (burn.ts shows them; the authority decided both)
    if (e.k === 'burn' || e.k === 'boom') {
      const x = (e as any).x,
        z = (e as any).z,
        a = (e as any).a || {};
      const mineCar = (e as any).by === me && DRIVE.car ? DRIVE.car : null;
      if (e.k === 'burn') {
        startBurn(x, z, mineCar, Math.max(0.5, (a.at || v.now + 5) - v.now), a.vid);
        if ((e as any).by === me) cwBanner('Get out!', 'Your car is on fire. It is going to blow.', mine ? mine.side : 'h');
      } else {
        boomAt(x, z, a.vid);
        if (DRIVE.car && DRIVE.phase === 'drive' && Math.hypot(DRIVE.car.st.x - x, DRIVE.car.st.z - z) < 4) exitVehicle(true);
        if (player && Math.hypot(player.x - x, player.z - z) < 120) feedLine('A car exploded nearby.', 'v');
      }
      continue;
    }
    // City Pulse: the surprises the authority puts in the city (pulse-ui.ts)
    if (e.k === 'pulse') pulseEvent(e, mine ? mine.side : 'h');
    if (e.k === 'daily' && e.to === me) cwToast(e.m);
    if (e.k === 'strip' && e.to === me) cwToast(e.m);
    // solo activities (solo-ui.ts): camera readings, landmarks, ranks, takings
    if (e.to === me && (e.k === 'cam' || e.k === 'solo' || e.k === 'mark')) cwToast(e.m);
    if (e.k === 'cam' && e.to === me) camFlash((e as any).x, (e as any).z);
    if (e.k === 'mark' && e.to === me && /^Landmark found: /.test(e.m)) cwBanner('Landmark found', e.m.replace(/^Landmark found: /, ''), mine ? mine.side : 'h');
    if (e.k === 'rank' && e.to === me) {
      cwBanner('Rank up', e.m, mine ? mine.side : 'h');
      highlight('Rank up');
    }
    if (e.k === 'strip' && e.to === me && / credits\.$/.test(e.m) && /^You won/.test(e.m)) highlight('Won on The Strip');
    // highlights this player was part of: a clip a few seconds later (share/clips.ts)
    if (e.k === 'outcome' && mine && e.side === mine.side) {
      const inc = e.inc && v.incidents[e.inc];
      if (inc && (inc.by.includes(me) || inc.heroes.includes(me))) highlight(e.side === 'h' ? 'We stopped a robbery' : 'The getaway');
    }
    if (e.k === 'escaped' && e.to === me) highlight('Prison break');
    if (e.k === 'event' && e.to === me && / credits\.$/.test(e.m)) highlight(e.m.split(':')[0] + ', paid');
    if (e.k === 'trade' && e.to === me && e.m.includes('your new')) highlight('My new car');
    // V3: someone else's stolen car is howling, or a driver was dragged out: sound and crowd reaction where it happened
    if ((e.k === 'alarm' || e.k === 'jack') && (e as any).by !== me && typeof (e as any).x === 'number') {
      if (e.k === 'alarm') alarmAt((e as any).x, (e as any).z, 20);
      else DANGER.push({ x: (e as any).x, z: (e as any).z, r: 22, until: S.time + 10 });
    }
    if (e.to && e.to !== me && ['bribe', 'tool', 'caught', 'repair', 'offence', 'roadblock', 'busted', 'job', 'event', 'trade', 'strip', 'cam', 'mark', 'rank', 'solo'].includes(e.k)) continue;
    const side = (e.side || '') as string;
    const big = ['incident', 'alert', 'outcome', 'overwhelmed'].includes(e.k) || (e.to === me && ['arrest', 'jailed', 'escaped', 'released', 'bribe', 'caught', 'tunnel', 'busted', 'roadblock'].includes(e.k));
    if (e.k === 'alert' && mine && mine.side === 'v') {
      cwBanner('Heroes alerted', 'The Heroes know where you are. Finish it or get out.', 'v');
    } else if (big) {
      const title =
        e.k === 'incident'
          ? 'Emergency alert · Manhattan'
          : e.k === 'alert'
            ? 'Heroes: respond'
            : e.k === 'outcome'
              ? e.side === 'h'
                ? 'Incident stopped'
                : 'The Destroyers got away'
              : e.k === 'overwhelmed'
                ? 'Police overwhelmed'
                : e.k === 'arrest'
                  ? 'Arrested'
                  : e.k === 'escaped'
                    ? 'Escaped'
                    : e.k === 'released'
                      ? 'Released'
                      : e.k === 'bribe'
                        ? 'The guard'
                        : e.k === 'caught'
                          ? 'Caught'
                          : e.k === 'tunnel'
                            ? 'Tunnel open'
                            : e.k === 'busted'
                              ? 'Pulled over'
                              : e.k === 'roadblock'
                                ? 'Roadblock ahead'
                                : 'Midtown Detention Center';
      cwBanner(title, e.m, side || (mine ? mine.side : 'h'));
    }
    if (e.m) {
      feedLine(e.m, side === 'v' ? 'v' : 'h');
      chatPush('system', '', e.m, side);
    }
  }
  if (v.events.length) CW.evN = Math.max(CW.evN, v.events[v.events.length - 1].n);
}

let hadVeh = false;
/* ---------------------------------------------------------------- the player's actions (F) */
function interact(v: View, me, dt: number) {
  const L = CW.link;
  let act: typeof CW.action = null;
  const f = player;
  if (me.st === 'ACTIVE' && f && !f.inPrison) {
    if (me.side === 'v') {
      for (const s of SITES) {
        if (Math.hypot(f.x - s.x, f.z - s.z) > CFG.workRange + 3) continue;
        const live = Object.values(v.incidents).find((i) => i.site === s.id && !isOver(i));
        if (live) {
          if (INCIDENT_TYPES[live.type].obj === 'loot' && live.loot.state === 'inside')
            act = { k: 'work', label: `Stay at the ${s.name}: ${Math.round(live.prog * 100)}%` };
        } else {
          const T0 = INCIDENT_TYPES[s.types[0]];
          const cool = (v.siteCool[s.id] || 0) - v.now;
          act = cool > 0 ? { k: 'none', label: `${s.name}: police still around (${Math.ceil(cool)} s)` } : { k: 'start', label: `F · ${T0.title}: ${s.name}`, site: s.id };
        }
      }
    } else {
      let best = null,
        bd = CFG.arrestRange;
      for (const p of Object.values(v.players)) {
        if (p.side !== 'v' || p.st !== 'DOWNED') continue;
        const d = Math.hypot(p.x - f.x, p.z - f.z);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      if (best) act = { k: 'arrest', label: `Hold F · Arrest ${best.name}`, hold: true, to: best.id };
    }
  } else if (me.st === 'IMPRISONED' && f && f.inPrison) {
    const lx = f.x - PRISON_O.x,
      lz = f.z - PRISON_O.z;
    if (Math.hypot(lx - PRISON.guardPost.x, lz - PRISON.guardPost.z) < 3) {
      const lock = (me.bribeLock || 0) - v.now;
      act =
        (me.backdoorUntil || 0) > v.now
          ? { k: 'none', label: 'The back door is open. Go!' }
          : lock > 0
            ? { k: 'none', label: `The guard ignores you (${Math.ceil(lock)} s)` }
            : { k: 'bribe', label: `F · Bribe Officer Dyer: ${me.bribePrice} credits (you have ${me.cash}). Risky.` };
    } else if (Math.hypot(lx - PRISON.tunnel.x, lz - PRISON.tunnel.z) < CFG.digRange + 0.5) {
      if (v.prison.tunnelOpenUntil > v.now) act = { k: 'none', label: 'The drain is open: crawl in!' };
      else if (!me.hasTool) act = { k: 'none', label: 'The drain is loose. You need something to pry it with.' };
      else act = { k: 'dig', label: `Hold F · Dig (tunnel ${Math.round(v.prison.tunnel * 100)}%). Watch the guards!`, hold: true };
    } else if (Math.hypot(lx - PRISON.distract.x, lz - PRISON.distract.z) < 2.5) {
      act = v.prison.distractCool > v.now ? { k: 'none', label: 'The yard is too tense to start anything.' } : { k: 'distract', label: 'F · Start a fight here (draws the yard guards, +20 s)' };
    }
  }
  // something on the street to pick up (weapons, ammunition)
  if (!act && me.st === 'ACTIVE' && f && !f.inPrison) {
    const it = nearItem(CFG.pickRange);
    if (it) act = { k: 'pickup', label: it.label, to: it.id };
  }
  // at the wheel, the car's own controls take over F
  if (DRIVE.phase !== 'foot') act = null;
  CW.action = act;
  // press / hold
  if (CW.fPressed && act) {
    if (act.k === 'start') L.send({ t: 'start', site: act.site });
    else if (act.k === 'bribe') L.send({ t: 'bribe' });
    else if (act.k === 'distract') L.send({ t: 'distract' });
    else if (act.k === 'pickup') L.send({ t: 'pickup', id: act.to });
    else if (act.k === 'arrest') {
      L.send({ t: 'arrest', to: act.to });
      CW.arrestT = 0.001;
    }
  }
  CW.fPressed = false;
  if (act && act.k === 'arrest' && CW.fHeld && CW.arrestT > 0) CW.arrestT += dt;
  else CW.arrestT = 0;
  if (act && act.k === 'dig' && CW.fHeld) {
    CW.digT -= dt;
    if (CW.digT <= 0) {
      CW.digT = 1;
      L.send({ t: 'dig' });
    }
  } else CW.digT = 0;
}

/* ---------------------------------------------------------------- bots */
/** Called by botAI: the bot's objective in City War, or null to use the old behaviour. */
export function botGoal(f): null | { x: number; z: number; engage: number; stand?: boolean } {
  const v = CW.v;
  if (!CW.on || !v || !f.cw || !local()) return null;
  const p = v.players[f.cw];
  if (!p || p.st !== 'ACTIVE') return null;
  const live = Object.values(v.incidents).filter((i) => !isOver(i));
  if (f.side === 'v') {
    const inc = live.find((i) => i.by.includes(f.cw)) || live[0];
    if (inc) {
      const site = SITES.find((s) => s.id === inc.site);
      const L = inc.loot;
      const x = EXTRACTS[site.extract];
      if (L.state === 'carried' && L.carrier === f.cw) return { x: x.x, z: x.z, engage: 2.5 };
      if (L.state === 'dropped') return { x: L.x, z: L.z, engage: 6 };
      if (L.state === 'carried') {
        const c = v.players[L.carrier];
        if (c) return c.side === 'h' ? { x: c.x, z: c.z, engage: 30 } : { x: c.x + rnd(-4, 4), z: c.z + rnd(-4, 4), engage: 14 };
      }
      // at the storefront (rob it / hold the plaza), fighting anyone who comes close
      return { x: site.x + ((f.id % 5) - 2) * 1.4, z: site.z + ((f.id % 3) - 1) * 1.4, engage: 12, stand: true };
    }
    if (CW.plan) {
      const site = SITES.find((s) => s.id === CW.plan.site);
      if (f.cw === CW.plan.leader && Math.hypot(f.x - site.x, f.z - site.z) < CFG.workRange) {
        CW.link.send({ t: 'start', site: site.id }, f.cw);
        CW.plan = null;
      }
      return { x: site.x + ((f.id % 5) - 2) * 2, z: site.z + ((f.id % 3) - 1) * 2, engage: 10 };
    }
    return null;
  }
  // heroes: arrest the incapacitated, recover the loot, defend the site once alerted
  let down = null,
    dd = 60;
  for (const q of Object.values(v.players)) {
    if (q.side !== 'v' || q.st !== 'DOWNED') continue;
    const d = Math.hypot(q.x - f.x, q.z - f.z);
    if (d < dd) {
      dd = d;
      down = q;
    }
  }
  if (down) {
    if (dd < CFG.arrestRange - 0.3) {
      if (!down.arrestBy && (f.arrestCd || 0) <= 0) {
        CW.link.send({ t: 'arrest', to: down.id }, f.cw);
        f.arrestCd = 2;
      }
      return { x: down.x, z: down.z, engage: 3, stand: true };
    }
    return { x: down.x, z: down.z, engage: 5 };
  }
  const inc = live.find((i) => i.alerted);
  if (inc) {
    const site = SITES.find((s) => s.id === inc.site);
    const L = inc.loot;
    if (L.state === 'carried') {
      const c = v.players[L.carrier];
      if (c && c.side === 'v') return { x: c.x, z: c.z, engage: 6 };
      if (c && c.id === f.cw) return { x: site.x, z: site.z, engage: 3 };
      if (c) return { x: c.x + rnd(-3, 3), z: c.z + rnd(-3, 3), engage: 14 };
    }
    if (L.state === 'dropped') return { x: L.x, z: L.z, engage: 6 };
    return { x: site.x, z: site.z, engage: 22 };
  }
  return null;
}
/** Destroyer bots plan their own operations now and then (solo play): the city is never quiet for long. */
function planDestroyers(v: View) {
  const live = Object.values(v.incidents).filter((i) => !isOver(i));
  if (live.length || CW.plan) {
    // gave up: counted in frame time, like the bots' walk to the site (slow frames slow both)
    if (CW.plan && CW.plan.age > 150) CW.plan = null;
    return;
  }
  if (!CW.nextPlan) CW.nextPlan = v.now + (S.side === 'v' ? 150 : 25);
  if (v.now < CW.nextPlan) return;
  CW.nextPlan = v.now + (S.side === 'v' ? 240 : 70) + Math.random() * 60;
  const free = FIGHTERS.filter((f) => f.type === 'bot' && f.side === 'v' && f.cw && v.players[f.cw] && v.players[f.cw].st === 'ACTIVE');
  if (free.length < 2) return;
  const sites = SITES.filter((s) => !((v.siteCool[s.id] || 0) > v.now));
  if (!sites.length) return;
  // the site nearest the squad
  const cx = free.reduce((a, f) => a + f.x, 0) / free.length,
    cz = free.reduce((a, f) => a + f.z, 0) / free.length;
  sites.sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz));
  const site = Math.random() < 0.7 ? sites[0] : pick(sites);
  CW.plan = { site: site.id, leader: free[0].cw, at: v.now, age: 0 };
  feedLine('Word on the street: the Destroyers are moving on the ' + site.name + '.', 'v');
}
/** Prison life for bots: wander the yard; some look for their tool and dig when no guard is looking. */
export function prisonBot(f, dt: number) {
  const v = CW.v;
  if (!v || !f.cw) return;
  const p = v.players[f.cw];
  if (!p) return;
  const lx = f.x - PRISON_O.x,
    lz = f.z - PRISON_O.z;
  const escaper = f.id % 2 === 0;
  let gx: number, gz: number;
  if (escaper && !p.hasTool && p.tool >= 0) ({ x: gx, z: gz } = PRISON.tools[p.tool]);
  else if (escaper && p.hasTool) ({ x: gx, z: gz } = PRISON.tunnel);
  else {
    if (!f.pgoal || Math.hypot(f.pgoal.x - lx, f.pgoal.z - lz) < 1) f.pgoal = { x: rnd(-12, 12), z: rnd(-27, -9) };
    gx = f.pgoal.x;
    gz = f.pgoal.z;
  }
  if (v.prison.tunnelOpenUntil > v.now) ({ x: gx, z: gz } = PRISON.tunnelExit);
  const dx = gx - lx,
    dz = gz - lz,
    d = Math.hypot(dx, dz);
  const spd = d < 0.6 ? 0 : 1.6;
  f.vx += ((d > 0.01 ? (dx / d) * spd : 0) - f.vx) * Math.min(1, dt * 6);
  f.vz += ((d > 0.01 ? (dz / d) * spd : 0) - f.vz) * Math.min(1, dt * 6);
  if (Math.hypot(f.vx, f.vz) > 0.3) f.yaw = Math.atan2(f.vx, f.vz);
  f.dig = (f.dig || 0) - dt;
  if (escaper && p.hasTool && d < 1.2 && f.dig <= 0 && local()) {
    f.dig = 1;
    const seen = [0, 1, 2].some((i) => guardSees(i, v.now, lx, lz, v.prison.distractUntil, v.prison.distractStart));
    if (!seen) CW.link.send({ t: 'dig' }, f.cw);
  }
}

/* ---------------------------------------------------------------- visuals */
const siteMarks = new Map<string, { ring: T.Mesh; beam: T.Mesh; zone: T.Mesh }>();
const ringM = (c: string, o: number) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, toneMapped: false, side: T.DoubleSide });
let lootMesh: T.Group, van: T.Group, vanRing: T.Mesh, vanBeam: T.Mesh;
function buildSiteMarkers() {
  for (const s of SITES) {
    const y = groundAt(s.x, s.z) + 0.06;
    const ring = new T.Mesh(new T.RingGeometry(1.8, 2.2, 40), ringM('#ffffff', 0.35));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(s.x, y, s.z);
    const beam = new T.Mesh(new T.CylinderGeometry(0.6, 0.6, 120, 12, 1, true), new T.MeshBasicMaterial({ color: '#ff3b3b', transparent: true, opacity: 0.22, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }));
    beam.position.set(s.x, 60, s.z);
    beam.visible = false;
    const zone = new T.Mesh(new T.RingGeometry(CFG.holdRange - 0.3, CFG.holdRange, 64), ringM('#ff3b3b', 0.5));
    zone.rotation.x = -Math.PI / 2;
    zone.position.set(s.x, y, s.z);
    zone.visible = false;
    scene.add(ring, beam, zone);
    siteMarks.set(s.id, { ring, beam, zone });
  }
  // the loot: a heavy black duffel bag
  lootMesh = new T.Group();
  const bag = new T.Mesh(new T.CapsuleGeometry(0.18, 0.45, 4, 10), new T.MeshStandardMaterial({ color: '#15161a', roughness: 0.7 }));
  bag.rotation.z = Math.PI / 2;
  const strap = new T.Mesh(new T.TorusGeometry(0.16, 0.015, 6, 16, Math.PI), new T.MeshStandardMaterial({ color: '#2b2d33' }));
  strap.position.y = 0.17;
  const glow = new T.Mesh(new T.RingGeometry(0.5, 0.62, 24), ringM('#ffd23a', 0.7));
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = -0.16;
  glow.name = 'glow';
  lootMesh.add(bag, strap, glow);
  lootMesh.visible = false;
  scene.add(lootMesh);
  // the getaway van
  van = new T.Group();
  const body = new T.Mesh(new T.BoxGeometry(2.1, 2.2, 5.4), new T.MeshStandardMaterial({ color: '#d9d9d6', roughness: 0.45, metalness: 0.3 }));
  body.position.y = 1.45;
  const glass = new T.Mesh(new T.BoxGeometry(2.0, 0.7, 0.05), new T.MeshStandardMaterial({ color: '#101418', roughness: 0.1, metalness: 0.6 }));
  glass.position.set(0, 1.9, 2.72);
  van.add(body, glass);
  for (const [x, z] of [
    [-1, 1.7],
    [1, 1.7],
    [-1, -1.7],
    [1, -1.7],
  ]) {
    const w = new T.Mesh(new T.CylinderGeometry(0.38, 0.38, 0.28, 14), new T.MeshStandardMaterial({ color: '#111' }));
    w.rotation.z = Math.PI / 2;
    w.position.set(x, 0.38, z);
    van.add(w);
  }
  van.visible = false;
  scene.add(van);
  vanRing = new T.Mesh(new T.RingGeometry(CFG.extractRange - 0.4, CFG.extractRange, 48), ringM('#ff3b3b', 0.55));
  vanRing.rotation.x = -Math.PI / 2;
  vanRing.visible = false;
  vanBeam = new T.Mesh(new T.CylinderGeometry(0.8, 0.8, 120, 12, 1, true), new T.MeshBasicMaterial({ color: '#ffd23a', transparent: true, opacity: 0.2, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }));
  vanBeam.visible = false;
  scene.add(vanRing, vanBeam);
}
/* police cars driving from the precinct along the streets, lights flashing */
type Car = { g: T.Group; path: { x: number; z: number }[]; len: number; t0: number; t1: number; park: { x: number; z: number; yaw: number }; bars: T.Mesh[] };
const cars = new Map<string, Car>();
/** Police strobes: a fixed pool, always in the scene (see updCars). */
const POLICE_POOL = 2;
const POLICE_LIGHTS: T.PointLight[] = [];
/** Create the police strobe lights up front (called at start-up, before shaders are compiled). */
export function initPoliceLights() {
  if (POLICE_LIGHTS.length) return;
  for (let i = 0; i < POLICE_POOL; i++) {
    const l = new T.PointLight('#ff2a2a', 0, 32, 2);
    scene.add(l);
    POLICE_LIGHTS.push(l);
  }
}
function carMesh() {
  const g = new T.Group();
  const white = new T.MeshStandardMaterial({ color: '#eef0f2', roughness: 0.35, metalness: 0.4 });
  const navy = new T.MeshStandardMaterial({ color: '#16233f', roughness: 0.4, metalness: 0.4 });
  const lower = new T.Mesh(new T.BoxGeometry(1.85, 0.62, 4.8), white);
  lower.position.y = 0.62;
  const stripe = new T.Mesh(new T.BoxGeometry(1.87, 0.14, 4.82), navy);
  stripe.position.y = 0.72;
  const cabin = new T.Mesh(new T.BoxGeometry(1.6, 0.55, 2.4), new T.MeshStandardMaterial({ color: '#0e1216', roughness: 0.12, metalness: 0.7 }));
  cabin.position.set(0, 1.2, -0.2);
  const roof = new T.Mesh(new T.BoxGeometry(1.6, 0.06, 2.2), white);
  roof.position.set(0, 1.5, -0.2);
  g.add(lower, stripe, cabin, roof);
  const red = new T.Mesh(new T.BoxGeometry(0.6, 0.12, 0.25), new T.MeshBasicMaterial({ color: '#ff2a2a', toneMapped: false }));
  red.position.set(-0.34, 1.6, -0.2);
  const blue = new T.Mesh(new T.BoxGeometry(0.6, 0.12, 0.25), new T.MeshBasicMaterial({ color: '#2a6bff', toneMapped: false }));
  blue.position.set(0.34, 1.6, -0.2);
  g.add(red, blue);
  for (const [x, z] of [
    [-0.9, 1.5],
    [0.9, 1.5],
    [-0.9, -1.5],
    [0.9, -1.5],
  ]) {
    const w = new T.Mesh(new T.CylinderGeometry(0.34, 0.34, 0.24, 14), new T.MeshStandardMaterial({ color: '#111' }));
    w.rotation.z = Math.PI / 2;
    w.position.set(x, 0.34, z);
    g.add(w);
  }
  g.traverse((o: any) => o.isMesh && (o.castShadow = true));
  return { g, bars: [red, blue] };
}
function carsFor(v: View, inc) {
  const site = SITES.find((s) => s.id === inc.site);
  const n = Math.ceil(Object.values(v.officers).filter((o) => o.inc === inc.id).length / 2);
  for (let k = 0; k < n; k++) {
    const key = inc.id + ':' + k;
    if (cars.has(key)) continue;
    const backup = k >= Math.ceil(inc.units / 2);
    const s0 = nearestNode(PRECINCT.x, PRECINCT.z),
      s1 = nearestNode(site.ax, site.az);
    const nodes = astar(s0, s1) || [s0, s1];
    const path = nodes.map((i) => ({ x: NODES[i].x, z: NODES[i].z }));
    // park around the intersection, nose toward the site
    const a = (k / Math.max(1, n)) * Math.PI * 2 + 0.6;
    const park = { x: site.ax + Math.cos(a) * 9, z: site.az + Math.sin(a) * 9, yaw: 0 };
    park.yaw = Math.atan2(site.x - park.x, site.z - park.z) + 0.5;
    path.push({ x: park.x, z: park.z });
    let len = 0;
    for (let i = 1; i < path.length; i++) len += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
    const { g, bars } = carMesh();
    scene.add(g);
    const eta = inc.eta + (backup ? 12 : 0);
    // leave so the drive at sirens' speed ends at the authority's arrival time (staggered a little per car)
    const t1 = eta + k * 0.8;
    const t0 = Math.max(inc.called || v.now, t1 - len / 22);
    cars.set(key, { g, path, len, t0, t1, park, bars });
  }
}
function carAt(c: Car, now: number) {
  const k = clamp((now - c.t0) / Math.max(0.1, c.t1 - c.t0), 0, 1);
  let s = k * c.len;
  for (let i = 1; i < c.path.length; i++) {
    const a = c.path[i - 1],
      b = c.path[i];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    if (s <= l || i === c.path.length - 1) {
      const f = l > 0 ? Math.min(1, s / l) : 1;
      return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, yaw: Math.atan2(b.x - a.x, b.z - a.z), done: k >= 1 };
    }
    s -= l;
  }
  return { ...c.park, done: true };
}
const tracers: { m: T.Line; life: number; flash: T.Mesh }[] = [];
const tracerMat = new T.LineBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: 0.9, toneMapped: false });
const flashMat = new T.MeshBasicMaterial({ color: '#ffd36b', transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false });
function shotFx(v: View, e) {
  const o = byCw.get(e.a.from);
  const t = byCw.get(e.to);
  const fx = o ? o.x : e.a.x,
    fz = o ? o.z : e.a.z;
  const tx = t ? t.x : fx,
    tz = t ? t.z : fz;
  const gy = groundAt(fx, fz);
  const from = new T.Vector3(fx, gy + 1.35, fz);
  const miss = e.a.hit ? 0 : 1.6;
  const to = new T.Vector3(tx + rnd(-miss, miss), groundAt(tx, tz) + 1.2 + rnd(-0.3, miss * 0.4), tz + rnd(-miss, miss));
  // start the tracer a little ahead of the muzzle
  const dir = to.clone().sub(from).normalize();
  from.addScaledVector(dir, 0.5);
  // the officer's pistol fires (flash, tracer, casing and its own report); the old line tracer is the fallback
  const drawn = o && o.gs && o.gs.held;
  if (drawn) {
    o.yaw = o.tyaw = Math.atan2(tx - o.x, tz - o.z);
    o.gunRaise = true;
    gunFired(o, to, !!e.a.hit);
  } else {
    const geo = new T.BufferGeometry().setFromPoints([from, to]);
    const m = new T.Line(geo, tracerMat);
    const flash = new T.Mesh(new T.SphereGeometry(0.09, 6, 4), flashMat);
    flash.position.copy(from);
    scene.add(m, flash);
    tracers.push({ m, life: 0.07, flash });
  }
  if (o) {
    o.combat = 2;
    o.tyaw = Math.atan2(tx - o.x, tz - o.z);
  }
  if (e.a.hit && t) t.hurt = Math.max(t.hurt || 0, 0.18);
  DANGER.push({ x: fx, z: fz, r: 45, until: S.time + 5 });
  if (!drawn) gunshot(Math.hypot(fx - camera.position.x, fz - camera.position.z));
}
function ac() {
  // one audio context for the whole game (combat/guns.ts)
  audio.ctx = sfxCtx();
  return audio.ctx;
}
let noiseBuf: AudioBuffer = null;
function gunshot(d: number) {
  const c = ac();
  if (!c || d > 220) return;
  const t = c.currentTime;
  if (t - audio.lastShot < 0.05) return;
  audio.lastShot = t;
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate * 0.4, c.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ch.length, 3);
  }
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2400 - Math.min(1800, d * 8);
  const gn = c.createGain();
  gn.gain.setValueAtTime(Math.min(0.5, 6 / (6 + d)), t);
  gn.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
  src.connect(lp).connect(gn).connect(c.destination);
  src.start(t);
}
function siren(nearest: number) {
  const c = ac();
  if (!c) return;
  if (!audio.siren) {
    const o = c.createOscillator();
    o.type = 'sawtooth';
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.35;
    const lg = c.createGain();
    lg.gain.value = 320;
    lfo.connect(lg).connect(o.frequency);
    o.frequency.value = 960;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1800;
    const gn = c.createGain();
    gn.gain.value = 0;
    o.connect(lp).connect(gn).connect(c.destination);
    o.start();
    lfo.start();
    audio.siren = { gn };
  }
  const target = nearest < 400 ? Math.min(0.05, 2.5 / (40 + nearest)) : 0;
  audio.siren.gn.gain.setTargetAtTime(target, c.currentTime, 0.3);
}
function updVisuals(v: View, dt: number) {
  const now = v.now;
  const me = v.players[CW.link.me];
  const live = Object.values(v.incidents).filter((i) => !isOver(i));
  const pulse = 0.5 + 0.5 * Math.sin(S.time * 5);
  for (const s of SITES) {
    const m = siteMarks.get(s.id);
    const inc = live.find((i) => i.site === s.id);
    const cool = (v.siteCool[s.id] || 0) > now;
    m.ring.visible = !!inc || (me && me.side === 'v' && !cool);
    (m.ring.material as T.MeshBasicMaterial).color.set(inc ? '#ff3b3b' : '#ffffff');
    (m.ring.material as T.MeshBasicMaterial).opacity = inc ? 0.4 + 0.4 * pulse : 0.3;
    m.beam.visible = !!inc;
    (m.beam.material as T.MeshBasicMaterial).opacity = 0.12 + 0.12 * pulse;
    m.zone.visible = !!inc && INCIDENT_TYPES[inc.type].obj === 'hold';
  }
  // loot and van (first live incident with loot out)
  lootMesh.visible = false;
  van.visible = vanRing.visible = vanBeam.visible = false;
  for (const inc of live) {
    const L = inc.loot;
    const site = SITES.find((s) => s.id === inc.site);
    if (L.state === 'dropped') {
      lootMesh.visible = true;
      lootMesh.position.set(L.x, groundAt(L.x, L.z) + 0.2, L.z);
      lootMesh.getObjectByName('glow').visible = true;
      lootMesh.rotation.y = S.time;
    } else if (L.state === 'carried') {
      const c = byCw.get(L.carrier);
      if (c) {
        lootMesh.visible = true;
        lootMesh.getObjectByName('glow').visible = false;
        lootMesh.position.set(c.x - Math.sin(c.yaw) * 0.32, (c.y || 0) + groundAt(c.x, c.z) + 1.15, c.z - Math.cos(c.yaw) * 0.32);
        lootMesh.rotation.y = c.yaw + Math.PI / 2;
      }
    }
    if (inc.stage === 'escape' && site.extract) {
      const x = EXTRACTS[site.extract];
      van.visible = vanRing.visible = vanBeam.visible = true;
      const y = groundAt(x.x, x.z);
      van.position.set(x.x, y, x.z);
      van.rotation.y = 0.5;
      vanRing.position.set(x.x, y + 0.06, x.z);
      vanBeam.position.set(x.x, 60, x.z);
    }
  }
  // police cars and their lights
  let nearest = 1e9;
  for (const inc of Object.values(v.incidents)) if (inc.called) carsFor(v, inc);
  for (const [key, c] of cars) {
    const incId = key.split(':')[0];
    const inc = v.incidents[incId];
    if (!inc || (isOver(inc) && now - inc.ended > 25)) {
      scene.remove(c.g);
      cars.delete(key);
      continue;
    }
    if (now < c.t0) {
      c.g.visible = false;
      continue;
    }
    c.g.visible = true;
    const p = carAt(c, now);
    const yaw = p.done ? c.park.yaw : p.yaw;
    c.g.position.set(p.x, groundAt(p.x, p.z), p.z);
    c.g.rotation.y += (((yaw - c.g.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 6);
    const on = Math.floor(S.time * 6 + c.g.id) % 2 === 0;
    c.bars[0].visible = on;
    c.bars[1].visible = !on;
    if (!isOver(inc)) nearest = Math.min(nearest, Math.hypot(p.x - camera.position.x, p.z - camera.position.z));
  }
  // one flashing light per incident with cars on scene, from a fixed pool: adding or removing a light makes three
  // recompile every lit material in the city (a freeze of a second or more), so the pool's lights always stay in the
  // scene and an unused one just has no intensity
  initPoliceLights();
  const shown: { at: { x: number; z: number }; d: number }[] = [];
  for (const inc of Object.values(v.incidents)) {
    const show = inc.arrived && !(isOver(inc) && now - inc.ended > 25);
    if (!show) continue;
    // above the first parked patrol car (not over the storefront, where players stand), a strobe that tints the
    // street without washing out the view
    let at: { x: number; z: number } | null = null;
    for (const [key, c] of cars)
      if (key.startsWith(inc.id + ':') && c.g.visible) {
        at = c.g.position;
        break;
      }
    if (at) shown.push({ at, d: Math.hypot(at.x - camera.position.x, at.z - camera.position.z) });
  }
  // the pool goes to the incidents nearest the camera
  shown.sort((a, b) => a.d - b.d);
  const ph = Math.floor(S.time * 3) % 2;
  POLICE_LIGHTS.forEach((l, i) => {
    const s = shown[i];
    if (!s) {
      l.intensity = 0;
      return;
    }
    l.position.set(s.at.x, 6, s.at.z);
    l.color.set(ph ? '#ff2a2a' : '#2a5bff');
    l.intensity = 90 * (0.5 + 0.5 * Math.abs(Math.sin(S.time * 9)));
  });
  siren(live.length ? nearest : 1e9);
  for (let i = tracers.length - 1; i >= 0; i--) {
    const t = tracers[i];
    t.life -= dt;
    if (t.life <= 0) {
      scene.remove(t.m, t.flash);
      t.m.geometry.dispose();
      t.flash.geometry.dispose();
      tracers.splice(i, 1);
    }
  }
  // arrested people are led away
  for (const f of FIGHTERS) if (f.cw && f.rig) f.rig.root.visible = f.rig.root.visible && !(f.arrested && f.deadT > 2.5) && !(f !== player && inPuppet(f.cw));
}
/** Civilians react to live incidents (and gunfire, added in shotFx). */
function setDanger(v: View) {
  for (let i = DANGER.length - 1; i >= 0; i--) if (DANGER[i].until < S.time) DANGER.splice(i, 1);
  for (const inc of Object.values(v.incidents)) {
    if (isOver(inc)) continue;
    const site = SITES.find((s) => s.id === inc.site);
    const r = inc.arrived ? 120 : 70;
    DANGER.push({ x: site.x, z: site.z, r, until: S.time + 1 });
    const L = inc.loot;
    if (L.state === 'carried' || L.state === 'dropped') DANGER.push({ x: L.x, z: L.z, r: 35, until: S.time + 1 });
  }
}
/** In the prison, fighters slide against its walls; returns true when it handled the move. */
export function cwSlide(f, dx: number, dz: number) {
  if (!f.inPrison && !inPrisonArea(f.x, f.z)) return false;
  prisonSlide(f, dx, dz);
  return true;
}
export const cwHostile = hostile;
