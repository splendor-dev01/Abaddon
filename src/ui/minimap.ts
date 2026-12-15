// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { FIGHTERS } from '../combat/fighters';
import { cam, player } from '../core/state';
import { HERO, TAU, VILL } from '../core/util';
import { TS } from '../data/nyc';
import { FOOD } from '../conflict/rules';
import { forNear } from '../world/collision';
import { separatePlayerDots } from './map-players';
import { RG, ROADS, rgrid } from '../world/streets';
import { ctlColor, mctx } from './hud';
/* minimap (real streets and footprints around you) */
/** Extra map layers (City War): drawn in world space, then in screen space for markers off the edge. */
/** More things drawn on the map in world coordinates (sc: pixels per metre), after food and pharmacies. */
export const MINI_EXTRA: ((ctx: CanvasRenderingContext2D, sc: number, big: boolean) => void)[] = [];
export const MINI_HOOK = {
  world: null as null | ((ctx: CanvasRenderingContext2D) => void),
  screen: null as null | ((ctx: CanvasRenderingContext2D, px: number, pz: number, rot: number, sc: number, cx: number) => void),
  players: null as null | (() => { x: number; z: number; side: string; name?: string }[] | null),
};
const miniEl = () => document.getElementById('mini');
/** UI4: where the player's mission is (a driving job or race checkpoint: vehicles/trade.ts; a City War operation:
 *  conflict/citywar.ts). Shown on the minimap and the big map as a blinking blue pin; on the rim when off the map. */
export const MISSION = {
  job: null as null | { x: number; z: number; label: string },
  op: null as null | { x: number; z: number; label: string },
  /** the City Pulse, when there is one */
  pulse: null as null | { x: number; z: number; label: string },
  /** N16: the objective of the play in progress (ui/play-ui.ts) */
  play: null as null | { x: number; z: number; label: string },
  /** a place picked in Activities (ui/activities.ts) */
  place: null as null | { x: number; z: number; label: string },
};
const BLUE = '#2f8fff';
let lastMission = '';
function drawMission(px: number, pz: number, rot: number, sc: number, cx: number, big: boolean) {
  const m = MISSION.job || MISSION.play || MISSION.op || MISSION.place || MISSION.pulse;
  // a new mission: the map's rim glows blue for a moment so the eye goes to it
  const key = m ? m.label + Math.round(m.x / 20) + ',' + Math.round(m.z / 20) : '';
  if (key !== lastMission) {
    lastMission = key;
    const el = miniEl();
    if (m && el) {
      el.classList.remove('mission-new');
      void el.offsetWidth;
      el.classList.add('mission-new');
      setTimeout(() => el.classList.remove('mission-new'), 3200);
    }
  }
  if (!m) return;
  const t = performance.now() / 1000;
  const c = Math.cos(rot),
    s = Math.sin(rot);
  const dx = (m.x - px) * sc,
    dz = (m.z - pz) * sc;
  let x = dx * c - dz * s,
    y = dx * s + dz * c;
  const d = Math.hypot(x, y),
    edge = cx - 14,
    off = d > edge;
  if (off) {
    x *= edge / d;
    y *= edge / d;
  }
  x += cx;
  y += cx;
  const blink = 0.55 + 0.45 * Math.sin(t * 7);
  mctx.save();
  if (!off) {
    // radar pings going out from the spot
    for (let k = 0; k < 2; k++) {
      const ph = (t * 0.9 + k * 0.5) % 1;
      mctx.beginPath();
      mctx.arc(x, y, 8 + ph * (big ? 30 : 24), 0, TAU);
      mctx.strokeStyle = `rgba(47,143,255,${(1 - ph) * 0.85})`;
      mctx.lineWidth = 3;
      mctx.stroke();
    }
    mctx.globalAlpha = blink;
    mctx.beginPath();
    mctx.arc(x, y, big ? 9 : 8, 0, TAU);
    mctx.fillStyle = BLUE;
    mctx.fill();
    mctx.lineWidth = 2.5;
    mctx.strokeStyle = '#fff';
    mctx.stroke();
    mctx.globalAlpha = 1;
    if (big && m.label) {
      mctx.font = '700 15px "Instrument Sans",system-ui,sans-serif';
      mctx.textBaseline = 'middle';
      // above the pin, kept inside the round map
      mctx.textAlign = 'center';
      const w = mctx.measureText(m.label).width / 2;
      const tx = Math.max(w + 18, Math.min(2 * cx - w - 18, x)),
        ty = y - 24;
      mctx.lineWidth = 4;
      mctx.strokeStyle = 'rgba(5,7,13,.85)';
      mctx.strokeText(m.label, tx, ty);
      mctx.fillStyle = '#9fd0ff';
      mctx.fillText(m.label, tx, ty);
    }
  } else {
    // on the rim: a blue arrowhead pointing at it
    const a = Math.atan2(y - cx, x - cx);
    mctx.translate(x, y);
    mctx.rotate(a);
    mctx.globalAlpha = blink;
    mctx.beginPath();
    mctx.moveTo(9, 0);
    mctx.lineTo(-6, -8);
    mctx.lineTo(-3, 0);
    mctx.lineTo(-6, 8);
    mctx.closePath();
    mctx.fillStyle = BLUE;
    mctx.fill();
    mctx.lineWidth = 2;
    mctx.strokeStyle = '#fff';
    mctx.stroke();
  }
  mctx.restore();
}
/** Dot colour for a side: heroes green, destroyers red, police pale blue. */
const sideColor = (side: string) => (side === 'h' ? HERO : side === 'p' ? '#cfe0ff' : VILL);
export function drawMini() {
  // the big map (Map button) zooms out to show most of the district
  const big = !!miniEl()?.classList.contains('big');
  const W = 280,
    cx = 140,
    sc = big ? 0.105 : 0.85;
  const px = player.x,
    pz = player.z;
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  mctx.clearRect(0, 0, W, W);
  mctx.save();
  mctx.beginPath();
  mctx.arc(cx, cx, cx - 2, 0, TAU);
  mctx.clip();
  mctx.fillStyle = '#0c1322';
  mctx.fillRect(0, 0, W, W);
  const fwx = -Math.sin(cam.yaw),
    fwz = -Math.cos(cam.yaw);
  const rot = -Math.PI / 2 - Math.atan2(fwz, fwx);
  mctx.translate(cx, cx);
  mctx.rotate(rot);
  mctx.scale(sc, sc);
  mctx.translate(-px, -pz);
  const R = big ? 1340 : 180;
  const seen = new Set();
  mctx.lineCap = 'round';
  for (let i = Math.floor((px - R) / RG); i <= Math.floor((px + R) / RG); i++)
    for (let j = Math.floor((pz - R) / RG); j <= Math.floor((pz + R) / RG); j++) {
      const l = rgrid.get(i * 65536 + j);
      if (!l) continue;
      for (const code of l) {
        if (seen.has(code)) continue;
        seen.add(code);
        const ri = Math.floor(code / 4096),
          k = code % 4096,
          r = ROADS[ri];
        mctx.strokeStyle = r.cls === 5 ? '#3f5a3a' : '#3a4456';
        mctx.lineWidth = r.w;
        mctx.beginPath();
        mctx.moveTo(r.pts[k * 2 - 2], r.pts[k * 2 - 1]);
        mctx.lineTo(r.pts[k * 2], r.pts[k * 2 + 1]);
        mctx.stroke();
      }
    }
  const seenB = new Set();
  mctx.fillStyle = '#243048';
  forNear(px, pz, R, (b) => {
    if (seenB.has(b.id)) return;
    seenB.add(b.id);
    const o = b.rings[0];
    mctx.beginPath();
    for (let k = 0; k < o.length / 2; k++) {
      if (k) mctx.lineTo(o[k * 2], o[k * 2 + 1]);
      else mctx.moveTo(o[k * 2], o[k * 2 + 1]);
    }
    mctx.closePath();
    mctx.fill();
  });
  mctx.fillStyle = ctlColor();
  mctx.beginPath();
  mctx.arc(TS.x, TS.z, 9, 0, TAU);
  mctx.fill();
  for (const f of FIGHTERS) {
    if (!f.active || f.dead > 0 || f === player || f.type === 'remote' || (MINI_HOOK.players && f.cw)) continue;
    if (f.side === 'g' || f.inPrison) continue;
    mctx.fillStyle = sideColor(f.side);
    mctx.beginPath();
    mctx.arc(f.x, f.z, 4 / sc, 0, TAU);
    mctx.fill();
  }
  // P7: food (green) and pharmacies (white with a red cross)
  for (const f of FOOD) {
    if (Math.abs(f.x - px) > R || Math.abs(f.z - pz) > R) continue;
    const r = (big ? 5 : 5.5) / sc;
    mctx.fillStyle = f.kind === 'rx' ? '#ffffff' : '#3ddc84';
    mctx.beginPath();
    mctx.arc(f.x, f.z, r, 0, TAU);
    mctx.fill();
    if (f.kind === 'rx') {
      mctx.fillStyle = '#e23b3b';
      mctx.fillRect(f.x - r * 0.6, f.z - r * 0.18, r * 1.2, r * 0.36);
      mctx.fillRect(f.x - r * 0.18, f.z - r * 0.6, r * 0.36, r * 1.2);
    }
  }
  for (const f of MINI_EXTRA) f(mctx, sc, big);
  if (MINI_HOOK.world) MINI_HOOK.world(mctx);
  mctx.restore();
  drawPlayers(px, pz, rot, sc, cx, big);
  if (MINI_HOOK.screen) MINI_HOOK.screen(mctx, px, pz, rot, sc, cx);
  drawMission(px, pz, rot, sc, cx, big);
  mctx.save();
  mctx.translate(cx, cx);
  mctx.rotate(rot + Math.atan2(Math.cos(player.yaw), Math.sin(player.yaw)) + Math.PI / 2);
  mctx.fillStyle = sideColor(player.side);
  mctx.beginPath();
  mctx.moveTo(0, -9);
  mctx.lineTo(7, 7);
  mctx.lineTo(-7, 7);
  mctx.closePath();
  mctx.fill();
  mctx.restore();
  const dx = TS.x - px,
    dz = TS.z - pz,
    dd = Math.hypot(dx, dz);
  if (dd * sc > cx - 12) {
    const ang = Math.atan2(dz, dx) + rot;
    mctx.fillStyle = ctlColor();
    mctx.beginPath();
    mctx.arc(cx + Math.cos(ang) * (cx - 12), cx + Math.sin(ang) * (cx - 12), 6, 0, TAU);
    mctx.fill();
  }
}

/**
 * Every real player in the city, wherever they are: a dot with a white ring in their team's colour, held on the edge
 * of the map (pointing their way) when they are beyond it. The big map adds their names.
 */
function drawPlayers(px: number, pz: number, rot: number, sc: number, cx: number, big: boolean) {
  const c = Math.cos(rot),
    s = Math.sin(rot),
    edge = cx - 10;
  mctx.font = '700 15px "Instrument Sans",system-ui,sans-serif';
  mctx.textBaseline = 'middle';
  const shared = MINI_HOOK.players?.();
  const people = shared ?? FIGHTERS.filter(f => f.type === 'remote' && f.active && !f.inPrison);
  const positions = people.map(f => {
    const dx = (f.x - px) * sc, dz = (f.z - pz) * sc;
    let x = dx * c - dz * s, y = dx * s + dz * c;
    const d = Math.hypot(x, y), off = d > edge;
    if (off) { x *= edge / d; y *= edge / d; }
    return { x: x + cx, y: y + cx, off };
  });
  const packed = separatePlayerDots(positions, cx, edge);
  for (let i = 0; i < people.length; i++) {
    const f = people[i], { x, y } = packed[i], { off } = positions[i];
    mctx.globalAlpha = (f as any).dead > 0 ? 0.45 : 1;
    mctx.beginPath();
    mctx.arc(x, y, off ? 5 : big ? 7 : 6.5, 0, TAU);
    mctx.fillStyle = sideColor(f.side);
    mctx.fill();
    mctx.lineWidth = 2;
    mctx.strokeStyle = '#fff';
    mctx.stroke();
    if (big && !off) {
      const name = String(f.name || '').slice(0, 16);
      const right = x < cx + 60;
      mctx.textAlign = right ? 'left' : 'right';
      mctx.lineWidth = 4;
      mctx.strokeStyle = 'rgba(5,7,13,.85)';
      mctx.strokeText(name, x + (right ? 11 : -11), y);
      mctx.fillStyle = sideColor(f.side);
      mctx.fillText(name, x + (right ? 11 : -11), y);
    }
    mctx.globalAlpha = 1;
  }
}
