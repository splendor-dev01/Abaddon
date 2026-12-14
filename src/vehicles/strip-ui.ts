// The Strip in the game (rules in src/conflict/strip.ts; the authority decides everything here is only shown):
//  - the course on 12th Avenue: chequered start and finish lines across both carriageways, a gold beam at the start
//  - the card: at the start line, in a car, stopped: stake chips, how many bots, open / join / start / back out
//  - the lights (three reds, then green), the race readout (place, metres to go, time) and the result
// Bot racers are drawn by puppets.ts from the same view.
import * as T from 'three';
import { scene } from '../core/renderer';
import { S, player } from '../core/state';
import { STRIP, STRIP_FINISH, STRIP_HD, STRIP_START, onStrip } from '../conflict/strip';
import { DRIVE } from './drive';
import { MISSION } from '../ui/minimap';
import { PED_HOLD } from '../crowds/peds';
import { toGrid } from './grid';

export const SV = { r: null as any, me: '', cash: 0, now: 0, at: 0 };
const send = (c: any) => DRIVE.send && DRIVE.send(c);
/** The authority's clock, carried forward between views (for the lights and the race clock). */
const now = () => SV.now + (performance.now() / 1000 - SV.at);

export function setStrip(v: any, me: string) {
  SV.r = v.strip || null;
  SV.me = me;
  SV.now = v.now;
  SV.at = performance.now() / 1000;
  const p = v.players && v.players[me];
  SV.cash = p ? p.cash || 0 : 0;
}

/* ---------------------------------------------------------------- the course */
let lines: T.Mesh[] = [];
let beam: T.Mesh | null = null;
function chequer() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 32;
  const g = c.getContext('2d')!;
  for (let x = 0; x < 32; x++)
    for (let y = 0; y < 4; y++) {
      g.fillStyle = (x + y) % 2 ? '#f4f4f4' : '#111';
      g.fillRect(x * 8, y * 8, 8, 8);
    }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function build() {
  if (lines.length) return;
  const mat = new T.MeshBasicMaterial({
    map: chequer(),
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const w = STRIP.lanes[STRIP.lanes.length - 1] - STRIP.lanes[0] + 4; // the four lanes and a little either side
  for (const q of [STRIP_START, STRIP_FINISH]) {
    const m = new T.Mesh(new T.PlaneGeometry(w, 2.4), mat);
    // flat on the road, its width across the strip (yaw first, then laid down)
    m.rotation.order = 'YXZ';
    m.rotation.set(-Math.PI / 2, STRIP_HD, 0);
    m.position.set(q.x, 0.06, q.z);
    m.renderOrder = 2;
    scene.add(m);
    lines.push(m);
  }
  beam = new T.Mesh(
    new T.CylinderGeometry(3, 3, 80, 20, 1, true).translate(0, 40, 0),
    new T.MeshBasicMaterial({
      color: 0xffc23a,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: T.AdditiveBlending,
      fog: false,
    }),
  );
  beam.position.set(STRIP_START.x, 0, STRIP_START.z);
  beam.frustumCulled = false;
  scene.add(beam);
}

/* ---------------------------------------------------------------- the card */
let card: HTMLElement, lightsEl: HTMLElement, hud: HTMLElement;
let stake = 500,
  bots = 1,
  shown = '',
  dismissed = '',
  lockFree = false;
function ui() {
  if (card) return;
  card = document.createElement('div');
  card.id = 'stripCard';
  card.hidden = true;
  lightsEl = document.createElement('div');
  lightsEl.id = 'stripLights';
  lightsEl.hidden = true;
  lightsEl.innerHTML = '<i></i><i></i><i></i><b></b>';
  hud = document.createElement('div');
  hud.id = 'stripHud';
  hud.hidden = true;
  document.body.append(card, lightsEl, hud);
  card.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
    if (!b || b.disabled) return;
    const a = b.dataset.a;
    if (a === 'x') {
      dismissed = shown;
      card.hidden = true;
    } else if (a === 'stake') stake = +b.dataset.v!;
    else if (a === 'bots') bots = +b.dataset.v!;
    else if (a === 'open') send({ t: 'strip', k: 'open', stake, bots });
    else if (a === 'join') send({ t: 'strip', k: 'join' });
    else if (a === 'go') send({ t: 'strip', k: 'go' });
    else if (a === 'leave') send({ t: 'strip', k: 'leave' });
    render(true);
  });
}
const esc = (s: string) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const fmt = (n: number) => n.toLocaleString('en-US');
const sideTag = (q: any) =>
  `<em class="${q.side}">${q.bot ? 'bot · ' : ''}${q.side === 'h' ? 'Hero' : 'Destroyer'}</em>`;
let lastHtml = '';
function set(html: string) {
  if (html !== lastHtml) {
    card.innerHTML = html;
    lastHtml = html;
  }
}
/** Which card, if any: '' none, 'open' line one up, 'lobby' waiting, 'result'. */
function which(): string {
  const r = SV.r;
  const mine = r && r.racers.some((q: any) => q.id === SV.me);
  if (r && mine && r.st === 'done') return 'result:' + r.id;
  if (r && mine && r.st === 'lobby') return 'lobby:' + r.id;
  if (r && mine) return ''; // the lights and the race have their own readout
  if (!player || !DRIVE.car || DRIVE.phase !== 'drive') return '';
  const o = onStrip(player.x, player.z);
  if (Math.hypot(o.d, o.off) > STRIP.enterR) return '';
  if (r && r.st === 'lobby') return 'join:' + r.id;
  if (r && r.st !== 'done') return 'busy:' + r.id;
  return 'open';
}
function render(force = false) {
  const r = SV.r;
  const w = which();
  if (w !== shown) {
    shown = w;
    if (w && w !== dismissed && document.pointerLockElement && !lockFree) {
      // the card needs a pointer: let go of the mouse once when it appears
      document.exitPointerLock();
      lockFree = true;
    }
    if (!w) lockFree = false;
  }
  if (!w || w === dismissed) {
    card.hidden = true;
    return;
  }
  card.hidden = false;
  const head = `<div class="sh"><b>THE STRIP</b><small>${STRIP.where}</small><button data-a="x" aria-label="Close">×</button></div>`;
  const kind = w.split(':')[0];
  if (kind === 'open') {
    const chips = STRIP.stakes
      .map(
        (n) =>
          `<button data-a="stake" data-v="${n}" class="chip${n === stake ? ' on' : ''}"${n > SV.cash ? ' disabled' : ''}>$${fmt(n)}</button>`,
      )
      .join('');
    const bc = [0, 1, 2, 3]
      .map(
        (n) =>
          `<button data-a="bots" data-v="${n}" class="chip${n === bots ? ' on' : ''}">${n === 0 ? 'Players only' : n + ' bot' + (n > 1 ? 's' : '')}</button>`,
      )
      .join('');
    const pot = stake * (1 + bots);
    set(
      `${head}<p class="sl">Put up a stake. Every racer matches it; the first across the line at W 40th St takes the whole pot. Jump the lights and you lose your stake.</p>` +
        `<div class="sk">Stake</div><div class="chips">${chips}</div>` +
        `<div class="sk">Against</div><div class="chips">${bc}</div>` +
        `<div class="pot">Pot ${bots ? '' : 'from '}<b>$${fmt(pot)}</b>${bots ? '' : ' (more as players join)'}</div>` +
        `<button data-a="open" class="go"${stake > SV.cash ? ' disabled' : ''}>Line up · $${fmt(stake)}</button>` +
        `<p class="fine">${bots ? 'Bots race at about your pace and get quicker as you beat them.' : `Anyone with a car can join for ${STRIP.lobby} s.`} Credits are in-game only.</p>`,
    );
    return;
  }
  if (!r) return void (card.hidden = true);
  const list = r.racers
    .map(
      (q: any) =>
        `<li><span>${esc(q.name)}${q.id === SV.me ? ' (you)' : ''}</span>${sideTag(q)}<small>${q.cls}</small></li>`,
    )
    .join('');
  const left = Math.max(0, Math.ceil(STRIP.lobby - (now() - r.t)));
  if (kind === 'join' || kind === 'busy') {
    set(
      `${head}<p class="sl">${kind === 'busy' ? 'A race is on. Wait for it to finish.' : `A race is lined up: stake $${fmt(r.stake)}, pot $${fmt(r.pot)}. The lights in ${left} s.`}</p><ul class="rl">${list}</ul>` +
        (kind === 'join'
          ? `<button data-a="join" class="go"${r.stake > SV.cash || (r.racers.length >= STRIP.maxRacers && !r.racers.some((q: any) => q.bot)) ? ' disabled' : ''}>Join · $${fmt(r.stake)}</button>`
          : ''),
    );
    return;
  }
  if (kind === 'lobby') {
    const host = r.host === SV.me;
    set(
      `${head}<p class="sl">Stake $${fmt(r.stake)} · pot <b>$${fmt(r.pot)}</b> · lights in ${left} s. Stay on the line.</p><ul class="rl">${list}</ul>` +
        `<div class="row">${host ? `<button data-a="go" class="go"${r.racers.length < 2 ? ' disabled' : ''}>Start the lights</button>` : ''}<button data-a="leave" class="ghost">Back out (stake returned)</button></div>`,
    );
    return;
  }
  if (kind === 'result') {
    const order = [...r.racers].sort(
      (a: any, b: any) =>
        (a.st === 'fin' ? a.t : 1e9 + (a.d ? -a.d : 0)) - (b.st === 'fin' ? b.t : 1e9 + (b.d ? -b.d : 0)),
    );
    const rows = order
      .map(
        (q: any, i: number) =>
          `<li class="${q.id === r.win ? 'win' : ''}"><span>${q.st === 'fin' ? i + 1 + '. ' : ''}${esc(q.name)}${q.id === SV.me ? ' (you)' : ''}</span>${sideTag(q)}<small>${q.st === 'fin' ? q.t.toFixed(2) + ' s' : q.st === 'dq' ? 'disqualified' : 'did not finish'}</small></li>`,
      )
      .join('');
    const w2 = r.racers.find((q: any) => q.id === r.win);
    const verdict = !w2
      ? 'Nobody finished: clean racers got their stake back.'
      : r.win === SV.me
        ? `You won <b>$${fmt(r.paid || 0)}</b>.`
        : w2.bot
          ? `${esc(w2.name)} (bot) won. The house keeps the pot.`
          : `${esc(w2.name)} took the $${fmt(r.paid || 0)} pot.`;
    set(`${head}<p class="sl">${verdict}</p><ol class="rl">${rows}</ol>`);
  }
  void force;
}

/* ---------------------------------------------------------------- per frame */
let rT = 0;
const inCourse = (x: number, z: number) => {
  // the northbound roadbed from kerb to kerb (strip.ts), not the median or the sidewalk
  const g = toGrid(x, z),
    d = g.s - STRIP.s0;
  return d > -15 && d < STRIP.len + 30 && g.t > STRIP.kerbs[0] && g.t < STRIP.kerbs[1];
};
const closed = (x: number, z: number, nx: number, nz: number) => !inCourse(x, z) && inCourse(nx, nz);
export function updStrip(dt: number) {
  if (S.mode !== 'play' || !player) {
    if (card) card.hidden = lightsEl.hidden = hud.hidden = true;
    return;
  }
  ui();
  build();
  const r = SV.r;
  // from the lobby to the flag, people on foot wait at the curb instead of crossing the course: the lobby gives the
  // ones already crossing time to reach the other side before the lights
  const shut = !!r && r.st !== 'done';
  PED_HOLD.fn = shut ? closed : null;
  PED_HOLD.inside = shut ? inCourse : null;
  const mine = r && r.racers.find((q: any) => q.id === SV.me);
  // the beam at the start: when nobody is racing, within a kilometre
  const dStart = Math.hypot(player.x - STRIP_START.x, player.z - STRIP_START.z);
  beam!.visible = !mine && dStart < 1000;
  (beam!.material as T.MeshBasicMaterial).opacity = dStart < 60 ? 0.08 : 0.22;
  for (const l of lines) l.visible = dStart < 1400;
  if ((rT -= dt) <= 0) {
    rT = 0.25;
    render();
  }
  // lights
  const t = now();
  if (mine && r && (r.st === 'count' || (r.st === 'race' && t - r.go < 1))) {
    lightsEl.hidden = false;
    const k = r.go - t; // seconds to green
    const on = k > 0 ? Math.min(3, Math.max(0, 3 - Math.ceil(k) + 1)) : 0;
    lightsEl.className = k <= 0 ? 'green' : '';
    lightsEl.querySelectorAll('i').forEach((el, i) => el.classList.toggle('on', k > 0 && i < on));
    (lightsEl.querySelector('b') as HTMLElement).textContent = k > 0 ? 'Hold it…' : 'GO!';
  } else lightsEl.hidden = true;
  // race readout
  if (mine && r && r.st === 'race' && mine.st === 'run') {
    const o = onStrip(player.x, player.z);
    const myD = Math.max(mine.d, o.d);
    const place =
      1 + r.racers.filter((q: any) => q.id !== SV.me && (q.st === 'fin' || (q.st === 'run' && q.d > myD))).length;
    const n = r.racers.filter((q: any) => q.st !== 'dq').length;
    hud.hidden = false;
    hud.innerHTML = `<b>${place}<sup>${['st', 'nd', 'rd'][place - 1] || 'th'}</sup><small>/${n}</small></b><span>${Math.max(0, Math.round(STRIP.len - myD))} m to go</span><span>${Math.max(0, t - r.go).toFixed(1)} s</span>${o.off > STRIP.half - 2 ? '<em>Stay on the strip!</em>' : ''}`;
    MISSION.job = { x: STRIP_FINISH.x, z: STRIP_FINISH.z, label: 'The Strip finish' };
  } else hud.hidden = true;
}
/** For the Activities sheet: where The Strip starts. */
export const STRIP_PIN = { x: STRIP_START.x, z: STRIP_START.z, label: `The Strip (${STRIP.where})` };
