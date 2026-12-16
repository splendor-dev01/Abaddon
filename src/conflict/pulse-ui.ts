import { gameAudioOutput } from '../share/audio-bus';
/* ABADDON — City Pulse on screen: the surprise the authority (rules.ts tickPulse) put in the city.
 * A column of gold light where it is, a pill with what, where, how far and how long, an alert with a chime when one
 * appears, and a banner when this player wins one. Nothing here decides anything: the pulse, its pay and who won
 * all come from the view. */
import * as T from 'three';
import { scene } from '../core/renderer';
import { S, player } from '../core/state';
import { PRECINCT, PULSE_NAMES, RARITY, type Pulse, type View } from './rules';
import { cwBanner } from './cwui';
import { MISSION } from '../ui/minimap';
import { addClose, hxBrief, hxFeed } from '../ui/hud2';
import { sfxCtx } from '../combat/guns';
import { highlight } from '../share/clips';

const COL = { bag: 0xffb21a, crate: 0xff6a1a, hotlap: 0x3ab8ff, rush: 0x5ee86a } as const;
let pill: HTMLDivElement | null = null;
/** What each pulse is about (its announcement), shown once when the player reaches the place. */
const brief: Record<string, { m: string; shown: boolean }> = {};
/** The player closed the pill for this pulse. */
let pillOff = '';
let beam: T.Mesh | null = null;
let ring: T.Mesh | null = null;
let cur: Pulse | null = null;
let me = '';
let clockNow = 0,
  clockAt = 0;

function build() {
  pill = document.createElement('div');
  pill.id = 'pulsePill';
  pill.hidden = true;
  pill.setAttribute('role', 'status');
  document.body.append(pill);
  // no fog: a marker has to show through the city's haze (with fog it fades to a pale column at 40 m)
  // normal blending: added light is tone-mapped to a washed-out cream by the post chain's output pass
  const mat = new T.MeshBasicMaterial({ color: 0xffb21a, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false, fog: false });
  beam = new T.Mesh(new T.CylinderGeometry(1.6, 1.6, 140, 16, 1, true).translate(0, 70, 0), mat);
  beam.renderOrder = 3;
  beam.frustumCulled = false;
  ring = new T.Mesh(new T.RingGeometry(3.2, 4, 40).rotateX(-Math.PI / 2), mat.clone());
  ring.renderOrder = 3;
  beam.visible = ring.visible = false;
  scene.add(beam, ring);
}

/** From the City War view, every frame (citywar.ts). */
export function setPulse(v: View, id: string) {
  me = id;
  cur = ((v as any).pulse as Pulse) || null;
  clockNow = v.now;
  clockAt = performance.now() / 1000;
}
const now = () => clockNow + (performance.now() / 1000 - clockAt);

function chime(big: boolean) {
  const a = sfxCtx();
  if (!a) return;
  const t = a.currentTime;
  const notes = big ? [660, 880, 1320] : [740, 988];
  notes.forEach((f, i) => {
    const o = a.createOscillator(),
      g = a.createGain();
    o.type = 'triangle';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t + i * 0.11);
    g.gain.exponentialRampToValueAtTime(0.16, t + i * 0.11 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.11 + 0.5);
    o.connect(g).connect(gameAudioOutput(a));
    o.start(t + i * 0.11);
    o.stop(t + i * 0.11 + 0.55);
  });
}

/** A 'pulse' event from the authority. Returns true when it was handled (citywar.ts still feeds it to the log). */
export function pulseEvent(e: { m: string; a?: any }, mySide: string) {
  const a = e.a || {};
  if (a.win) {
    if (a.win === me) {
      const rare = a.rare ? RARITY[a.rare] + ' · ' : '';
      cwBanner(`${rare}You got it${a.pay ? ` · +${a.pay}` : ''}`, e.m, mySide);
      chime(true);
      highlight(a.pay ? `City Pulse: +$${a.pay}` : 'City Pulse: I got there first');
    }
    return;
  }
  if (a.end) return;
  if (typeof a.x === 'number' || (a.id && !a.carry)) {
    // a new pulse (or a dropped bag): a chime, one line, and a pin on the map. What it is about is told on arrival.
    const q = cur;
    if (q) brief[q.id] = { m: e.m, shown: false };
    hxFeed('New on your map: ' + (q ? PULSE_NAMES[q.k] : 'City Pulse'), mySide);
    chime(!!(q && q.rare));
  } else if (a.carry === me) cwBanner('You have the bag', e.m, 'h');
}

/** Every frame: the beam, the ring and the pill. */
export function updPulse(_dt: number) {
  if (!pill) build();
  const q = cur;
  const on = !!q && q.st !== 'done' && S.mode === 'play' && !!player && !S.showroom;
  if (!on) {
    MISSION.pulse = null;
    pill!.hidden = true;
    beam!.visible = ring!.visible = false;
    return;
  }
  const mine = q!.k === 'bag' && q!.st === 'carried' && q!.by === me;
  // the bag in a Hero's hands goes to the precinct; hot lap: the start line; rush hour has no place
  const tgt = mine ? PRECINCT : q!.k === 'rush' ? null : { x: q!.x, z: q!.z };
  const col = COL[q!.k];
  const t = performance.now() / 1000;
  if (tgt) {
    beam!.visible = ring!.visible = true;
    beam!.position.set(tgt.x, 0, tgt.z);
    ring!.position.set(tgt.x, 0.15, tgt.z);
    const m = beam!.material as T.MeshBasicMaterial,
      rm = ring!.material as T.MeshBasicMaterial;
    m.color.setHex(col);
    rm.color.setHex(col);
    m.opacity = 0.38 + 0.18 * (0.5 + 0.5 * Math.sin(t * 4)) + (q!.rare ? 0.1 : 0);
    rm.opacity = 0.8;
    ring!.scale.setScalar(1 + 0.25 * (0.5 + 0.5 * Math.sin(t * 3)));
  } else beam!.visible = ring!.visible = false;
  const left = Math.max(0, Math.round(q!.until - now()));
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  const d = tgt ? Math.round(Math.hypot(tgt.x - player.x, tgt.z - player.z)) : 0;
  // on the map, blinking blue like every mission
  MISSION.pulse = tgt ? { x: tgt.x, z: tgt.z, label: PULSE_NAMES[q!.k] as string } : null;
  // arrived: now the player is told what it is about
  const br = brief[q!.id];
  if (tgt && d < 35 && br && !br.shown) {
    br.shown = true;
    hxBrief(PULSE_NAMES[q!.k] as string, br.m);
  }
  const tag = q!.rare ? `<b class="pr r${q!.rare}">${RARITY[q!.rare]}</b>` : '';
  let what = PULSE_NAMES[q!.k] as string;
  let sub = '';
  if (q!.k === 'bag') {
    if (mine) sub = `take it to the precinct · ${d} m`;
    else if (q!.st === 'carried') sub = `a Hero is carrying it · ${d} m`;
    else sub = `${q!.where} · ${d} m`;
  } else if (q!.k === 'crate') sub = `${q!.where} · ${d} m`;
  else if (q!.k === 'hotlap') {
    what += ` ×${q!.mult}`;
    sub = `start: ${q!.where} · ${d} m`;
  } else {
    what += ` ×${q!.mult}`;
    sub = 'jobs pay more';
  }
  const html = `<i style="background:#${col.toString(16).padStart(6, '0')}"></i>${tag}<span>${what}</span><small>${sub} · ${clock}</small>`;
  // the pill only near the place (the map leads the way there), unless closed
  if (pill!.innerHTML !== html) {
    pill!.innerHTML = html;
    addClose(pill, () => (pillOff = q!.id));
  }
  pill!.hidden = pillOff === q!.id || (!!tgt && d > 120 && !mine);
  // never on top of a city alert: while one shows, the pill sits just below it
  const al = document.getElementById('cwAlert');
  const top = !pill!.hidden && al && !al.hidden ? Math.round(al.getBoundingClientRect().bottom + 6) + 'px' : '';
  if (pill!.style.top !== top) pill!.style.top = top;
}
