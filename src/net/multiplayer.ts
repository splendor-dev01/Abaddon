// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { cleanSkin } from '../characters/skins';
import { ACODE, KFROM, hit, startAttack } from '../combat/attacks';
import { ring } from '../combat/effects';
import { cleanName, mkFighter, removeFighter } from '../combat/fighters';
import { S, player } from '../core/state';
import { $, HERO, VILL, clamp } from '../core/util';
import { LIM } from '../globe/globe';
import { feedLine } from '../ui/hud';
/* ================= multiplayer (live presence) ================= */
export let room = null,
  myPeer = null,
  netT = 0;
export const remotes = new Map();
export let hitSeq = 0;
export async function netStart() {
  if (room || !window.claude || !window.claude.use) return;
  try {
    room = await window.claude.use('room');
    if (!room) return;
    room.onPeers(onPeers);
    netSkin(true);
  } catch (e) {
    room = null;
  }
}
export function netSkin(first?) {
  if (!room || !player) return;
  try {
    room.presence({ s: S.side, n: S.name, k: S.skin, m: player.max }).catch(() => {});
  } catch (e) {}
}
export function netTick(dt) {
  if (!room || S.mode === 'menu') return;
  netT += dt;
  if (netT < 0.07) return;
  netT = 0;
  const f = player;
  try {
    room
      .presence({
        x: +f.x.toFixed(2),
        z: +f.z.toFixed(2),
        y: +f.y.toFixed(2),
        r: +f.yaw.toFixed(2),
        hp: Math.round(f.hp),
        q: f.seq,
        ak: f.atk ? ACODE[f.atk.k] || 1 : 0,
      })
      .catch(() => {});
  } catch (e) {}
}
export function netHit(tg, dmg, kx, kz) {
  if (!room || !tg.peer) return;
  hitSeq++;
  try {
    room.presence({ hit: { to: tg.peer, n: hitSeq, d: dmg, kx: +kx.toFixed(2), kz: +kz.toFixed(2) } }).catch(() => {});
  } catch (e) {}
}
export function onPeers(ch) {
  const list = ch.peers;
  let online = 0;
  for (const p of list) {
    if (p.isMe && p.sameTab) {
      myPeer = p.peer;
    }
    if (p.kind !== 'viewer') continue;
    online++;
    if (p.isMe) continue;
    const d = p.presence || {};
    if (d.s !== 'h' && d.s !== 'v') continue;
    let f = remotes.get(p.peer);
    const nm = cleanName(d.n) || 'Player';
    if (!f) {
      if (typeof d.x !== 'number') continue;
      f = mkFighter({
        type: 'remote',
        side: d.s,
        name: nm,
        skin: cleanSkin(d.k, d.s),
        x: d.x,
        z: d.z,
        hp: clamp(+d.m || 140, 20, 400),
      });
      f.peer = p.peer;
      f.tx = f.x;
      f.tz = f.z;
      f.px = f.x;
      f.pz = f.z;
      remotes.set(p.peer, f);
<<<<<<< HEAD
      feedLine(nm + ' joined the ' + (d.s === 'h' ? 'Heroes' : 'Villains'), d.s);
=======
      feedLine(nm + ' joined the ' + (d.s === 'h' ? 'Team Save the World' : 'Team Destroy the World'), d.s);
>>>>>>> origin/main
    }
    if (S.mode === 'menu') {
      f.active = false;
    } else f.active = true;
    if (typeof d.x === 'number' && typeof d.z === 'number') {
      f.tx = clamp(d.x, -LIM, LIM);
      f.tz = clamp(d.z, -LIM, LIM);
      f.ty = clamp(+d.y || 0, 0, 6);
      f.tyaw = +d.r || 0;
    }
    if (typeof d.hp === 'number') {
      f.hp = clamp(d.hp, 0, f.max);
    }
    if (typeof d.q === 'number' && d.q !== f.lastQ) {
      f.lastQ = d.q;
      const k = KFROM[d.ak | 0];
      if (k && f.dead <= 0) {
        startAttack(f, k, true);
        if (k === 's') {
          ring(f.x, f.z, 7.5, f.side === 'h' ? HERO : VILL);
        }
      }
    }
    // hits aimed at me
    const h = d.hit;
    if (h && h.to === myPeer && myPeer && typeof h.n === 'number' && h.n > (f.hitN || 0)) {
      f.hitN = h.n;
      if (
        player &&
        player.active &&
        player.dead <= 0 &&
        player.side !== f.side &&
        Math.hypot(f.x - player.x, f.z - player.z) < 6
      ) {
        const dmg = clamp(+h.d || 0, 0, 26);
        hit(f, player, dmg, +h.kx || 0, +h.kz || 0, 4, dmg > 15);
      }
    }
  }
  for (const p of ch.left) {
    const f = remotes.get(p.peer);
    if (f) {
      feedLine(f.name + ' left', f.side);
      removeFighter(f);
      remotes.delete(p.peer);
    }
  }
  $('online').textContent = online > 1 ? online + ' players online' : 'You’re the only player here';
}
