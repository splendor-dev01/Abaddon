// The solo activities in the game (rules in src/conflict/solo.ts; the authority decides everything, this only shows):
//  - signal boxes at Midtown corners: grey traffic-signal cabinets on the sidewalk corner, painted with the Destroyers'
//    mark or scrubbed clean, as the authority has them; the card offers to spray or scrub one when standing at it
//  - speed cameras: a pole and camera housing at the kerb of the avenue; a flash and the reading when the authority
//    clocks the car
//  - landmarks: on the map (found or not); a banner when the authority says one is found
//  - businesses: a sandwich board on the corner (for sale, or yours with what the safe holds); buy and collect on the card
//  - rank: in the Activities sheet, and a banner on a new rank
import * as T from 'three';
import { scene } from '../core/renderer';
import { S, player } from '../core/state';
import { GUN_IN } from '../combat/gunInput';
import { DIST, groundAt } from '../world/district';
import { CAMERAS, LANDMARKS, RANKS, SHOPS, SOLO, TAG_SPOTS, rankOf, safeOf, xpFor, xpOf } from '../conflict/solo';
import { fromGrid, toGrid } from '../vehicles/grid';
import { DRIVE } from '../vehicles/drive';
import { MINI_EXTRA } from './minimap';
import { addPosts, type Post } from '../world/posts';

/** The authority's view, as the solo activities need it. */
export const SOLOV = {
  tags: {} as Record<string, { side: 'h' | 'v'; by: string; t: number }>,
  me: null as any, // this player's entry in the view (stats.solo, cash, side)
  now: 0,
  at: 0,
};
const now = () => SOLOV.now + (performance.now() / 1000 - SOLOV.at);
const send = (c: any) => DRIVE.send && DRIVE.send(c);
export function setSolo(v: any, me: string) {
  SOLOV.tags = v.tags || {};
  SOLOV.me = (v.players && v.players[me]) || null;
  SOLOV.now = v.now;
  SOLOV.at = performance.now() / 1000;
}
export const soloRec = () => (SOLOV.me && SOLOV.me.stats && SOLOV.me.stats.solo) || { mk: [], cam: {}, biz: {} };
const side = () => (SOLOV.me ? SOLOV.me.side : (S as any).side === 'v' ? 'v' : 'h');

/* ---------------------------------------------------------------- where things stand on the street */
/** The sidewalk corner of an intersection nearest its centre (within r), a little in from the kerb. */
export function sidewalkCorner(x: number, z: number, maxR: number) {
  const gi = DIST.gi;
  if (!gi) return null;
  const g = toGrid(x, z);
  let best: { x: number; z: number; r: number } | null = null;
  for (const ss of [1, -1])
    for (const st of [1, -1])
      for (let r = 4; r <= maxR; r += 0.5) {
        const q = fromGrid(g.s + ss * r * 0.7071, g.t + st * r * 0.7071);
        if (gi.isRaised(q.x, q.z) && !gi.isRoad(q.x, q.z)) {
          const k = fromGrid(g.s + ss * (r + 0.9) * 0.7071, g.t + st * (r + 0.9) * 0.7071);
          if (!best || r < best.r) best = { x: k.x, z: k.z, r };
          break;
        }
      }
  return best;
}
/** The kerb beside a point in the middle of an avenue (for a camera pole). */
function kerbBeside(x: number, z: number) {
  const gi = DIST.gi;
  if (!gi) return null;
  const g = toGrid(x, z);
  for (let k = 5; k < 26; k += 0.5)
    for (const sg of [1, -1]) {
      const q = fromGrid(g.s, g.t + sg * k);
      if (gi.isRaised(q.x, q.z) && !gi.isRoad(q.x, q.z)) {
        const p = fromGrid(g.s, g.t + sg * (k + 0.8));
        return { x: p.x, z: p.z, yaw: Math.atan2(x - p.x, z - p.z) };
      }
    }
  return null;
}

/* ---------------------------------------------------------------- textures */
function seeded(n: number) {
  let s = n * 9301 + 49297;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
}
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** Painted steel with grime and a few stickers: the box as the city left it. */
function metal(g: CanvasRenderingContext2D, r: () => number) {
  g.fillStyle = '#8a8f94';
  g.fillRect(0, 0, 256, 384);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${r() < 0.5 ? '40,40,40' : '200,200,200'},${0.03 + r() * 0.05})`;
    g.fillRect(r() * 256, r() * 384, 1 + r() * 3, 1 + r() * 3);
  }
  const grime = g.createLinearGradient(0, 260, 0, 384);
  grime.addColorStop(0, 'rgba(50,45,40,0)');
  grime.addColorStop(1, 'rgba(50,45,40,.45)');
  g.fillStyle = grime;
  g.fillRect(0, 0, 256, 384);
  g.strokeStyle = 'rgba(30,30,30,.55)';
  g.lineWidth = 3;
  g.strokeRect(14, 14, 228, 356); // the door
  g.fillStyle = '#5d6166';
  g.fillRect(200, 170, 18, 40); // the handle
}
function tagTex(n: number) {
  const r = seeded(n + 7);
  return canvasTex(256, 384, (g) => {
    metal(g, r);
    // a throw-up: two colours, a fat outline, drips
    g.save();
    g.translate(128, 190);
    g.rotate(-0.18 + r() * 0.2);
    g.font = '900 italic 92px Impact, "Arial Black", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 18;
    g.strokeStyle = '#0b0b0d';
    g.strokeText('ABDN', 0, 0);
    g.fillStyle = r() < 0.5 ? '#d3122b' : '#e8243a';
    g.fillText('ABDN', 0, 0);
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(255,255,255,.65)';
    g.strokeText('ABDN', -2, -3);
    g.restore();
    g.fillStyle = '#b0101f';
    for (let i = 0; i < 9; i++) {
      const x = 40 + r() * 176,
        y = 215 + r() * 30,
        l = 20 + r() * 70;
      g.fillRect(x, y, 3, l);
      g.beginPath();
      g.arc(x + 1.5, y + l, 3, 0, Math.PI * 2);
      g.fill();
    }
    // a crown-and-horns mark underneath
    g.strokeStyle = '#0b0b0d';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(70, 320);
    g.lineTo(95, 290);
    g.lineTo(128, 318);
    g.lineTo(161, 290);
    g.lineTo(186, 320);
    g.stroke();
  });
}
function cleanTex(n: number) {
  const r = seeded(n + 3);
  return canvasTex(256, 384, (g) => {
    metal(g, r);
    // scrubbed: a lighter patch with the ghost of the paint, and the Heroes' sticker
    g.fillStyle = 'rgba(235,238,240,.35)';
    g.beginPath();
    g.ellipse(128, 190, 110, 80, -0.1, 0, Math.PI * 2);
    g.fill();
    g.font = '900 italic 92px Impact, "Arial Black", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(160,40,50,.12)';
    g.fillText('ABDN', 128, 190);
    g.fillStyle = '#f4f6fa';
    g.fillRect(150, 300, 84, 54);
    g.fillStyle = '#2f6dff';
    g.beginPath();
    g.arc(178, 327, 17, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#f4f6fa';
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(178, 327, 17, 7, 0, 0, Math.PI * 2);
    g.moveTo(178, 310);
    g.lineTo(178, 344);
    g.stroke();
    g.fillStyle = '#1b2440';
    g.font = '800 11px system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillText('CLEAN', 199, 322);
    g.fillText('CITY', 199, 336);
  });
}
function plainTex(n: number) {
  const r = seeded(n + 11);
  return canvasTex(256, 384, (g) => {
    metal(g, r);
    // old flyers and a utility sticker
    for (let i = 0; i < 3; i++) {
      g.fillStyle = ['#efe9d2', '#e8e8e8', '#f3d9a8'][i];
      const x = 30 + r() * 150,
        y = 40 + r() * 230;
      g.fillRect(x, y, 46 + r() * 20, 30 + r() * 20);
    }
    g.fillStyle = '#ffd400';
    g.fillRect(40, 330, 60, 20);
  });
}
function boardTex(title: string, line: string, own: boolean) {
  return canvasTex(256, 320, (g) => {
    g.fillStyle = own ? '#16130a' : '#1c1c22';
    g.fillRect(0, 0, 256, 320);
    g.strokeStyle = own ? '#ffcf3f' : '#d9dce4';
    g.lineWidth = 8;
    g.strokeRect(8, 8, 240, 304);
    g.textAlign = 'center';
    g.fillStyle = own ? '#ffcf3f' : '#ffffff';
    g.font = '900 34px Impact, "Arial Black", sans-serif';
    g.fillText(own ? 'YOURS' : 'FOR SALE', 128, 62);
    g.fillStyle = '#eef1f7';
    g.font = '800 21px system-ui, sans-serif';
    const words = title.split(' ');
    let ln = '',
      y = 118;
    for (const w of words) {
      if (g.measureText(ln + ' ' + w).width > 210 && ln) {
        g.fillText(ln, 128, y);
        y += 28;
        ln = w;
      } else ln = ln ? ln + ' ' + w : w;
    }
    g.fillText(ln, 128, y);
    g.fillStyle = own ? '#ffe08a' : '#b9a77a';
    g.font = '700 19px system-ui, sans-serif';
    g.fillText(line, 128, 270);
  });
}

/* ---------------------------------------------------------------- the props */
type Box = { id: string; x: number; z: number; mesh: T.Mesh; state: string; i: number };
type Cam = { id: string; g: T.Group; flash: T.MeshBasicMaterial; flashT: number };
type Board = { id: string; x: number; z: number; mesh: T.Mesh; key: string };
const BOXES: Box[] = [];
const CAMS: Cam[] = [];
const BOARDS: Board[] = [];
/** Places with no prop (no sidewalk corner or kerb found there): left off the map and the Activities sheet. */
const OFF = new Set<string>();
const on = (q: { id: string }) => !OFF.has(q.id);
let built = false;
const boxGeo = new T.BoxGeometry(0.78, 1.38, 0.52);
const steel = new T.MeshStandardMaterial({ color: 0x80868c, roughness: 0.55, metalness: 0.45 });
const texCache: Record<string, T.MeshStandardMaterial> = {};
function faceMat(kind: string, i: number) {
  const k = kind + (i % 4);
  if (!texCache[k])
    texCache[k] = new T.MeshStandardMaterial({
      map: kind === 'v' ? tagTex(i % 4) : kind === 'h' ? cleanTex(i % 4) : plainTex(i % 4),
      roughness: 0.6,
      metalness: 0.3,
    });
  return texCache[k];
}
function setBox(b: Box, st: string) {
  if (b.state === st) return;
  b.state = st;
  const f = faceMat(st, b.i);
  // +x, -x, top, bottom, front (+z), back: the door and one side carry the paint
  b.mesh.material = [f, steel, steel, steel, f, steel];
}
function buildProps() {
  if (built || !DIST.gi) return;
  built = true;
  TAG_SPOTS.forEach((t, i) => {
    const c = sidewalkCorner(t.x, t.z, SOLO.tagR - 2);
    if (!c) return void OFF.add(t.id); // no sidewalk corner found: not offered anywhere
    const m = new T.Mesh(boxGeo, steel);
    m.position.set(c.x, groundAt(c.x, c.z) + 0.69, c.z);
    m.rotation.y = Math.atan2(t.x - c.x, t.z - c.z); // the door faces the intersection
    m.castShadow = true;
    scene.add(m);
    const b: Box = { id: t.id, x: c.x, z: c.z, mesh: m, state: '', i };
    setBox(b, '');
    BOXES.push(b);
  });
  const poleMat = new T.MeshStandardMaterial({ color: 0x3b3f44, roughness: 0.5, metalness: 0.6 });
  const houseMat = new T.MeshStandardMaterial({ color: 0xd9dbd6, roughness: 0.45, metalness: 0.2 });
  const lensMat = new T.MeshStandardMaterial({ color: 0x0b0d10, roughness: 0.15, metalness: 0.8 });
  for (const c of CAMERAS) {
    const k = kerbBeside(c.x, c.z);
    if (!k) {
      OFF.add(c.id);
      continue;
    }
    const g = new T.Group();
    const pole = new T.Mesh(new T.CylinderGeometry(0.07, 0.09, 4.6, 10), poleMat);
    pole.position.y = 2.3;
    const arm = new T.Mesh(new T.BoxGeometry(0.08, 0.08, 1.1), poleMat);
    arm.position.set(0, 4.45, 0.5);
    const house = new T.Mesh(new T.BoxGeometry(0.42, 0.34, 0.7), houseMat);
    house.position.set(0, 4.25, 1.0);
    const lens = new T.Mesh(new T.CylinderGeometry(0.1, 0.1, 0.05, 14), lensMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 4.25, 1.37);
    const flash = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
    const fl = new T.Mesh(new T.PlaneGeometry(0.9, 0.5), flash);
    fl.position.set(0, 4.05, 1.38);
    const sign = new T.Mesh(
      new T.PlaneGeometry(0.6, 0.75),
      new T.MeshStandardMaterial({
        map: canvasTex(128, 160, (q) => {
          q.fillStyle = '#f4f4f0';
          q.fillRect(0, 0, 128, 160);
          q.strokeStyle = '#111';
          q.lineWidth = 6;
          q.strokeRect(5, 5, 118, 150);
          q.fillStyle = '#111';
          q.textAlign = 'center';
          q.font = '900 20px Arial, sans-serif';
          q.fillText('SPEED', 64, 46);
          q.fillText('CAMERA', 64, 72);
          q.font = '800 15px Arial, sans-serif';
          q.fillText('IN USE', 64, 104);
          q.fillRect(36, 118, 56, 22);
          q.fillStyle = '#f4f4f0';
          q.fillRect(44, 123, 22, 12);
        }),
        roughness: 0.7,
        side: T.DoubleSide,
      }),
    );
    sign.position.set(0, 2.6, 0.1);
    g.add(pole, arm, house, lens, fl, sign);
    g.position.set(k.x, groundAt(k.x, k.z), k.z);
    g.rotation.y = k.yaw; // the arm and the lens reach out over the road
    scene.add(g);
    CAMS.push({ id: c.id, g, flash, flashT: 0 });
  }
  // solid like the rest of the street furniture (posts.ts): people step round them, cars hit them
  const solid: Post[] = [
    ...BOXES.map((b) => ({ x: b.x, z: b.z, r: 0.42 })),
    ...CAMS.map((c) => ({ x: c.g.position.x, z: c.g.position.z, r: 0.12 })),
  ];
  for (const b of SHOPS) {
    const c = sidewalkCorner(b.x, b.z, SOLO.bizR - 2);
    if (!c) {
      OFF.add(b.id);
      continue;
    }
    const m = new T.Mesh(new T.BoxGeometry(0.66, 0.92, 0.05), steel);
    m.position.set(c.x, groundAt(c.x, c.z) + 0.5, c.z);
    m.rotation.set(-0.12, Math.atan2(b.x - c.x, b.z - c.z), 0, 'YXZ');
    m.castShadow = true;
    scene.add(m);
    BOARDS.push({ id: b.id, x: c.x, z: c.z, mesh: m, key: '' });
    solid.push({ x: c.x, z: c.z, r: 0.35 });
  }
  addPosts('solo', solid);
}
function updBoards() {
  const rec = soloRec();
  for (const bd of BOARDS) {
    const b = SHOPS.find((q) => q.id === bd.id)!;
    const own = !!rec.biz[b.id];
    const line = own
      ? `Safe: $${safeOf(b, rec.biz[b.id], now()).toLocaleString('en-US')}`
      : `$${b.price.toLocaleString('en-US')}`;
    const key = (own ? 'y' : 'n') + line;
    if (key === bd.key) continue;
    bd.key = key;
    const tex = boardTex(b.name, line, own);
    const face = new T.MeshStandardMaterial({ map: tex, roughness: 0.7 });
    const old = bd.mesh.material as any;
    bd.mesh.material = [steel, steel, steel, steel, face, face];
    if (Array.isArray(old)) for (const m of old) if (m !== steel) (m.map?.dispose(), m.dispose());
  }
}

/* ---------------------------------------------------------------- the map */
const TAU = Math.PI * 2;
function drawMap(ctx: CanvasRenderingContext2D, sc: number, big: boolean) {
  if (!CAMERAS.length) return;
  const rec = soloRec();
  const r0 = (big ? 4.5 : 5) / sc;
  // landmarks: a violet diamond until found, then a small gold one
  for (const l of LANDMARKS) {
    const found = rec.mk.includes(l.id);
    const r = found ? r0 * 0.75 : r0 * 1.1;
    ctx.fillStyle = found ? '#c9a23a' : '#b56cff';
    ctx.beginPath();
    ctx.moveTo(l.x, l.z - r);
    ctx.lineTo(l.x + r, l.z);
    ctx.lineTo(l.x, l.z + r);
    ctx.lineTo(l.x - r, l.z);
    ctx.closePath();
    ctx.fill();
  }
  // signal boxes: in the colour of the side that holds them
  for (const t of TAG_SPOTS.filter(on)) {
    const h = SOLOV.tags[t.id];
    ctx.fillStyle = !h ? '#9aa0a8' : h.side === 'v' ? '#ff3348' : '#3d7bff';
    ctx.fillRect(t.x - r0 * 0.7, t.z - r0 * 0.7, r0 * 1.4, r0 * 1.4);
  }
  // cameras: a white ring
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.6 / sc;
  for (const c of CAMERAS.filter(on)) {
    ctx.beginPath();
    ctx.arc(c.x, c.z, r0 * 0.9, 0, TAU);
    ctx.stroke();
  }
  // shops: gold if yours, else a gold ring
  for (const b of SHOPS.filter(on)) {
    const own = !!rec.biz[b.id];
    ctx.beginPath();
    ctx.arc(b.x, b.z, r0, 0, TAU);
    if (own) {
      ctx.fillStyle = '#ffcf3f';
      ctx.fill();
    } else {
      ctx.strokeStyle = '#ffcf3f';
      ctx.stroke();
    }
  }
}

/* ---------------------------------------------------------------- the card */
let card: HTMLElement | null = null;
let shown = '';
let dismissed = '';
let lastHtml = '';
let spray: { id: string; t0: number } | null = null;
const fmt = (n: number) => n.toLocaleString('en-US');
const esc = (s: string) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
function ui() {
  if (card) return;
  card = document.createElement('div');
  card.id = 'soloCard';
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Nearby');
  document.body.append(card);
  card.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
    if (!b || b.disabled) return;
    const a = b.dataset.a,
      id = b.dataset.id || '';
    if (a === 'x') {
      dismissed = shown;
      card!.hidden = true;
    } else if (a === 'tag') send({ t: 'solo', k: 'tag', id });
    else if (a === 'buy') send({ t: 'solo', k: 'buy', id });
    else if (a === 'collect') send({ t: 'solo', k: 'collect', id });
  });
  MINI_EXTRA.push(drawMap);
}
const near = (x: number, z: number, r: number) => player && Math.hypot(player.x - x, player.z - z) < r;
/** What the card is about: a shop or a signal box the player is standing at (on foot). */
function which(): string {
  if (!player || !SOLOV.me || DRIVE.phase !== 'foot' || SOLOV.me.st !== 'ACTIVE') return '';
  for (const b of SHOPS) if (near(b.x, b.z, SOLO.bizR - 1.5)) return 'shop:' + b.id;
  for (const bx of BOXES) {
    const t = TAG_SPOTS.find((q) => q.id === bx.id)!;
    if (near(bx.x, bx.z, 3.5) && near(t.x, t.z, SOLO.tagR - 1)) return 'box:' + bx.id;
  }
  return '';
}
function render() {
  // Proximity cards should not cover the reticle or intercept touch fire/aim in a firefight.
  // This only hides the card temporarily; dismissals and transactions remain unchanged.
  if (GUN_IN.ads || GUN_IN.fire || (player && player.gunRaise)) {
    card!.hidden = true;
    return;
  }
  const w = which();
  if (w !== shown) shown = w;
  if (!w || w === dismissed) {
    card!.hidden = true;
    if (!w) dismissed = '';
    return;
  }
  card!.hidden = false;
  const [k, id] = w.split(':');
  let html = '';
  if (k === 'shop') {
    const b = SHOPS.find((q) => q.id === id)!;
    const rec = soloRec();
    const own = !!rec.biz[id];
    const safe = own ? safeOf(b, rec.biz[id], now()) : 0;
    const cap = Math.floor(b.hr * SOLO.bizCap);
    html =
      `<div class="sh"><b>${own ? 'YOUR SHOP' : 'FOR SALE'}</b><small>${esc(b.name)}</small><button data-a="x" aria-label="Close">×</button></div>` +
      (own
        ? `<p class="sl">Takings: <b>$${fmt(b.hr)}</b> an hour, into a safe that holds ${fmt(cap)} (${SOLO.bizCap} hours). Come back to empty it.</p>` +
          `<div class="pot">In the safe <b>$${fmt(safe)}</b></div><button class="go" data-a="collect" data-id="${id}"${safe < 1 ? ' disabled' : ''}>Empty the safe</button>`
        : `<p class="sl">A corner business of your own. It takes <b>$${fmt(b.hr)}</b> an hour into its safe (up to ${SOLO.bizCap} hours' worth) while you do other things.</p>` +
          `<div class="pot">Price <b>$${fmt(b.price)}</b></div><button class="go" data-a="buy" data-id="${id}"${(SOLOV.me.cash || 0) < b.price ? ' disabled' : ''}>Buy · $${fmt(b.price)}</button>`) +
      `<p class="fine">A made-up business. Money is in-game only.</p>`;
  } else {
    const t = TAG_SPOTS.find((q) => q.id === id)!;
    const h = SOLOV.tags[id];
    const sd = side();
    const lock = h ? Math.max(0, Math.ceil(SOLO.tagLock - (now() - h.t))) : 0;
    const held = Object.values(SOLOV.tags).filter((q) => q.side === 'v').length;
    let act = '';
    if (spray && spray.id === id) {
      const f = Math.min(1, (performance.now() / 1000 - spray.t0) / SOLO.tagTime);
      act = `<div class="bar"><i style="width:${Math.round(f * 100)}%"></i></div><p class="fine">${sd === 'v' ? 'Spraying' : 'Scrubbing'}... stay at the box.</p>`;
    } else if (sd === 'v')
      act =
        h && h.side === 'v'
          ? `<p class="sl">It already carries your mark.</p>`
          : lock && h
            ? `<p class="sl">Fresh paint: ${lock} s.</p>`
            : `<button class="go" data-a="tag" data-id="${id}">Spray your mark · ${SOLO.tagTime} s</button>`;
    else
      act =
        !h || h.side === 'h'
          ? `<p class="sl">Clean. Nothing to scrub here.</p>`
          : lock
            ? `<p class="sl">Fresh paint: ${lock} s.</p>`
            : `<button class="go" data-a="tag" data-id="${id}">Scrub it clean · ${SOLO.tagTime} s</button>`;
    html =
      `<div class="sh"><b>SIGNAL BOX</b><small>${esc(t.name)}</small><button data-a="x" aria-label="Close">×</button></div>` +
      `<p class="sl">${!h ? 'Clean.' : h.side === 'v' ? `Tagged by ${esc(h.by)}.` : `Scrubbed by ${esc(h.by)}.`} The Destroyers' mark is on ${held} of ${TAG_SPOTS.length} boxes in Midtown.</p>` +
      act +
      `<p class="fine">${sd === 'v' ? 'Destroyers tag boxes; Heroes scrub them.' : 'Heroes scrub the boxes the Destroyers tag.'} +$${SOLO.tagPay} a box, a few times a day.</p>`;
  }
  if (html !== lastHtml) {
    card!.innerHTML = html;
    lastHtml = html;
  }
}

/* ---------------------------------------------------------------- results and events (citywar.ts calls these) */
export function soloResult(c: any, r: any) {
  if (!r.ok) return r.why ? r.why : '';
  if (c.k === 'tag') spray = { id: c.id, t0: performance.now() / 1000 };
  return '';
}
/** A camera that clocked this player: flash it. */
export function camFlash(x: number, z: number) {
  let best: Cam | null = null,
    bd = 1e9;
  for (const c of CAMS) {
    const d = Math.hypot(c.g.position.x - x, c.g.position.z - z);
    if (d < bd) ((bd = d), (best = c));
  }
  if (best && bd < 40) best.flashT = 0.35;
  const f =
    document.getElementById('soloFlash') ||
    document.body.appendChild(Object.assign(document.createElement('div'), { id: 'soloFlash' }));
  f.classList.remove('on');
  void (f as HTMLElement).offsetWidth;
  f.classList.add('on');
}

/* ---------------------------------------------------------------- per frame */
let t = 0;
export function updSolo(dt: number) {
  if (S.mode !== 'play' || !player) {
    if (card) card.hidden = true;
    return;
  }
  ui();
  if (GUN_IN.ads || GUN_IN.fire || player.gunRaise) card!.hidden = true;
  buildProps();
  for (const b of BOXES) {
    const h = SOLOV.tags[b.id];
    setBox(b, h ? h.side : '');
  }
  for (const c of CAMS)
    if (c.flashT > 0) {
      c.flashT -= dt;
      c.flash.opacity = Math.max(0, c.flashT / 0.35);
    }
  if (spray && performance.now() / 1000 - spray.t0 > SOLO.tagTime + 1.5) spray = null;
  if ((t -= dt) > 0) return;
  t = 0.25;
  updBoards();
  render();
}

/* ---------------------------------------------------------------- the Activities sheet */
/** Store pins and their Activities rows live in stores-ui.ts. */
export function soloRows(
  row: (label: string, sub: string, on: (() => void) | null, cls?: string) => void,
  pin: (x: number, z: number, label: string, k: string) => void,
  dist: (x: number, z: number) => number,
  fmtD: (m: number) => string,
) {
  const m = SOLOV.me;
  if (!m) return;
  const rec = soloRec();
  const xp = xpOf(m.stats || {});
  const r = rankOf(xp);
  const next = r < RANKS.length ? xpFor(r + 1) : 0;
  row(
    `Rank ${r} · ${RANKS[r - 1]}`,
    next
      ? `${fmt(xp)} / ${fmt(next)} experience · next: ${RANKS[r]} (+$${50 * (r + 1)})`
      : `${fmt(xp)} experience · the top rank`,
    null,
    'info',
  );
  const nearestOf = <Q extends { x: number; z: number }>(list: Q[]) =>
    list.reduce<Q | null>((a, q) => (!a || dist(q.x, q.z) < dist(a.x, a.z) ? q : a), null);
  const lm = nearestOf(LANDMARKS.filter((l) => !rec.mk.includes(l.id)));
  row(
    `Landmarks: ${rec.mk.length} of ${LANDMARKS.length} found`,
    lm
      ? `Nearest: ${lm.name} · ${fmtD(dist(lm.x, lm.z))} · +$${SOLO.markPay}, +${SOLO.markAll} for all`
      : 'Every landmark found',
    lm ? () => pin(lm.x, lm.z, lm.name, 'mark') : null,
    lm ? 'act-go' : 'act-done',
  );
  const sd = side();
  const held = Object.values(SOLOV.tags).filter((q) => q.side === 'v').length;
  const todo = TAG_SPOTS.filter(on).filter((q) => {
    const h = SOLOV.tags[q.id];
    return sd === 'v' ? !h || h.side !== 'v' : h && h.side === 'v';
  });
  const bx = nearestOf(todo);
  row(
    sd === 'v'
      ? `Tag signal boxes: ${held} of ${TAG_SPOTS.length} carry your mark`
      : `Scrub tagged boxes: ${held} of ${TAG_SPOTS.length} tagged`,
    bx
      ? `Nearest: ${bx.name} · ${fmtD(dist(bx.x, bx.z))} · +$${SOLO.tagPay}`
      : sd === 'v'
        ? 'Every box carries your mark'
        : 'Every box is clean',
    bx ? () => pin(bx.x, bx.z, 'Signal box', 'tag') : null,
    bx ? 'act-go' : 'act-done',
  );
  const cam = nearestOf(CAMERAS.filter(on));
  const bests = Object.values(rec.cam as Record<string, number>);
  row(
    'Speed cameras',
    `${cam ? `Nearest: ${cam.name} · ${fmtD(dist(cam.x, cam.z))}` : ''}${bests.length ? ` · your best ${Math.max(...bests)} km/h` : ''} · +${SOLO.camPb} for a personal best, +${SOLO.camRec} for a camera record`,
    cam ? () => pin(cam.x, cam.z, 'Speed camera', 'cam') : null,
    'act-go',
  );
  const owned = SHOPS.filter((b) => rec.biz[b.id]);
  const inSafes = owned.reduce((a, b) => a + safeOf(b, rec.biz[b.id], now()), 0);
  const fullest = owned.reduce<(typeof SHOPS)[number] | null>(
    (a, b) => (!a || safeOf(b, rec.biz[b.id], now()) > safeOf(a, rec.biz[a.id], now()) ? b : a),
    null,
  );
  const forSale = nearestOf(SHOPS.filter(on).filter((b) => !rec.biz[b.id]));
  if (owned.length)
    row(
      `Your shops: ${owned.length} · $${fmt(inSafes)} in the safes`,
      fullest ? `Fullest: ${fullest.name} · ${fmtD(dist(fullest.x, fullest.z))}` : '',
      fullest ? () => pin(fullest.x, fullest.z, fullest.name, 'shop') : null,
      'act-go',
    );
  if (forSale)
    row(
      `Buy a business`,
      `${forSale.name} · $${fmt(forSale.price)} · $${fmt(forSale.hr)} an hour · ${fmtD(dist(forSale.x, forSale.z))}`,
      () => pin(forSale.x, forSale.z, forSale.name, 'shop'),
      'act-go',
    );
}
/** For checks in the browser (window.__fl.SOLO). */
export const SOLO_DEBUG = { BOXES, CAMS, BOARDS, SOLOV, OFF };
