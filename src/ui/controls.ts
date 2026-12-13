// Touch controls that follow what the player is doing (phones and tablets; keyboard, mouse and gamepad are unchanged).
//
// One control-state manager reads the real gameplay state every frame (not which button was pressed last) and shows
// one layout:
//   foot       movement stick left; punch, kick, elbow, headbutt, skill, jump, dodge right
//   gun        the same stick; fire, aim, reload (when there is something to reload), switch weapon (when there is
//              another to switch to), jump, dodge right
//   drive      steering left (the same round stick by default; a slider or two pads in Settings); accelerator, brake/reverse, handbrake, horn, camera,
//              exit right; headlights once it is dark
//   passenger  exit and camera only (passenger seats arrive with shared vehicles, V6: the layout is ready for them)
//   none       menus, cut scenes, down or arrested, getting in or out: no controls at all
// Every button calls the same game actions as the keyboard (input.aim, GUN_IN, touchBtn, VIN, the vehicle functions).
// On a change of layout every held control is released first, so nothing keeps firing, accelerating or walking.
// New layouts (swimming, climbing...) are a mode name, a detect() rule and a list of slots.
import { joy, touchBtn } from '../combat/player';
import { GUN_IN } from '../combat/gunInput';
import { S, input, player } from '../core/state';
import { $, isTouch } from '../core/util';
import { lookBy } from '../camera/follow';
import { DRIVE, HORN, VIN, cycleCamera, enterVehicle, exitVehicle, isDark, requestRepair,
  requestRespray, toggleLights } from '../vehicles/drive';
import { SIG, indicate } from '../vehicles/fx';
import { TRADE, closeMenu, openMenu } from '../vehicles/trade';
import { toggleShowroom } from '../showroom/showroom';

export type CtlMode = 'none' | 'foot' | 'gun' | 'drive' | 'passenger';
/** Systems that can stop the player acting (City War: down, arrested) register here. */
export const CTL = {
  mode: 'none' as CtlMode,
  blocked: [] as (() => boolean)[],
  steer: 'stick' as 'stick' | 'slider' | 'buttons',
  sens: 1,
  /** for tests in the browser: how many times the layout changed, and the visible button ids */
  changes: 0,
  visible: [] as string[],
};
try {
  const s = JSON.parse(localStorage.getItem('abaddon.steer') || '{}');
  // v2: the round stick became the default; a slider or pads chosen before it are not kept
  if (s.v === 2 && (s.steer === 'buttons' || s.steer === 'slider' || s.steer === 'stick')) CTL.steer = s.steer;
  if (s.sens >= 0.5 && s.sens <= 2) CTL.sens = s.sens;
} catch (e) {}
function saveSteer() {
  try {
    localStorage.setItem('abaddon.steer', JSON.stringify({ steer: CTL.steer, sens: CTL.sens, v: 2 }));
  } catch (e) {}
}

/** What the player is doing, from the game state. */
export function detectMode(): CtlMode {
  if (!isTouch || S.mode !== 'play' || S.view === 'globe' || !player) return 'none';
  if (DRIVE.phase === 'enter' || DRIVE.phase === 'exit') return 'none';
  if (DRIVE.phase === 'drive') return DRIVE.seat === 'passenger' ? 'passenger' : 'drive';
  if (player.dead > 0 || !player.active) return 'none';
  for (const b of CTL.blocked) if (b()) return 'none';
  return GUN_IN.firearm ? 'gun' : 'foot';
}

/* ---------------------------------------------------------------- icons (original line drawings, 24 x 24) */
const P = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON: Record<string, string> = {
  punch: P('M6 10V7.5a1.5 1.5 0 0 1 3 0V10M9 9.5V6.5a1.5 1.5 0 0 1 3 0v3M12 9.5V7a1.5 1.5 0 0 1 3 0v3M15 10V8.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-1a5 5 0 0 1-5-5v-3.5a1.5 1.5 0 0 1 3 0'),
  kick: P('M9 3v8l-4 7h4l3-5 5 3v-4l-4-3V3z'),
  elbow: P('M5 18l6-6 2-7M11 12l7 3M13 5h3'),
  head: P('M12 4a5 5 0 0 1 5 5c0 2-1 3-2 4v3H9v-3c-1-1-2-2-2-4a5 5 0 0 1 5-5zM9 19h6M19 6l2-2M20 10h2'),
  skill: P('M13 2L4 14h7l-1 8 9-12h-7z'),
  jump: P('M12 20V6M6 11l6-6 6 6M5 22h14'),
  dodge: P('M4 14a8 8 0 0 1 15-4M19 4v6h-6M20 10a8 8 0 0 1-15 4'),
  fire: P('M12 3v5M12 16v5M3 12h5M16 12h5M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z'),
  aim: P('M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM12 9v6M9 12h6'),
  reload: P('M20 12a8 8 0 1 1-3-6.2M20 4v5h-5'),
  swap: P('M4 8h13l-3-3M20 16H7l3 3'),
  gas: P('M8 21l2-16h4l2 16zM12 2v4M9 9h6'),
  brake: P('M6 20l2-12h8l2 12zM9 12h6M9 16h6'),
  hand: P('M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM10 16V8h3a2.5 2.5 0 0 1 0 5h-3'),
  horn: P('M4 10v4h3l5 4V6L7 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11'),
  cam: P('M4 8h4l2-2h4l2 2h4v11H4zM12 10a3 3 0 1 1 0 6 3 3 0 0 1 0-6z'),
  exit: P('M14 4H5v16h9M10 12h11M17 8l4 4-4 4'),
  lights: P('M10 6a6 6 0 0 0 0 12zM14 8h7M14 12h7M14 16h7'),
  car: P('M5 16V12l2-5h10l2 5v4zM3 16h18v3H3zM7 19v2M17 19v2M7 13h2M15 13h2'),
  wrench: P('M14.5 4a4.5 4.5 0 0 0-4.2 6.1L4 16.4 7.6 20l6.3-6.3A4.5 4.5 0 0 0 20 9.5l-2.8 2.8-3-.5-.5-3L16.5 6A4.5 4.5 0 0 0 14.5 4z'),
  siren: P('M7 17v-5a5 5 0 0 1 10 0v5zM5 17h14v3H5zM12 2v3M4 6l2 2M20 6l-2 2'),
  hazard: P('M12 4l9 16H3zM12 10l4 7H8z'),
  left: P('M15 5l-7 7 7 7'),
  right: P('M9 5l7 7-7 7'),
};

/* ---------------------------------------------------------------- the buttons */
type Size = 'xl' | 'l' | 'm' | 's' | 'pedal' | 'pedal2';
type Act = {
  label: string;
  icon: string;
  size: Size;
  /** held controls (fire, accelerator) get up() on release, layout change or a lost touch */
  down: () => void;
  up?: () => void;
  on?: () => boolean;
  ok?: () => boolean;
  show?: () => boolean;
};
const skillReady = () => !player || player.skillCd <= 0;
const ACTS: Record<string, Act> = {
  punch: { label: 'Punch', icon: 'punch', size: 'xl', down: () => (input.aim = 'p') },
  kick: { label: 'Kick', icon: 'kick', size: 'l', down: () => (input.aim = 'k') },
  elbow: { label: 'Elbow', icon: 'elbow', size: 'm', down: () => (input.aim = 'e') },
  head: { label: 'Headbutt', icon: 'head', size: 'm', down: () => (input.aim = 'h') },
  skill: { label: 'Skill', icon: 'skill', size: 'm', down: () => skillReady() && (input.aim = 's'), ok: skillReady },
  jump: { label: 'Jump', icon: 'jump', size: 's', down: () => (touchBtn.d = true) },
  dodge: { label: 'Dodge', icon: 'dodge', size: 's', down: () => (touchBtn.e = true) },
  fire: {
    label: 'Fire',
    icon: 'fire',
    size: 'xl',
    down: () => {
      GUN_IN.fire = true;
      GUN_IN.tap = true;
    },
    up: () => (GUN_IN.fire = false),
  },
  aim: { label: 'Aim', icon: 'aim', size: 'l', down: () => (GUN_IN.ads = !GUN_IN.ads), on: () => GUN_IN.ads },
  reload: {
    label: 'Reload',
    icon: 'reload',
    size: 'm',
    down: () => GUN_IN.key && GUN_IN.canReload && GUN_IN.key('reload'),
    show: () => GUN_IN.canReload || GUN_IN.reloading,
    ok: () => GUN_IN.canReload,
    on: () => GUN_IN.reloading,
  },
  swap: { label: 'Switch', icon: 'swap', size: 'm', down: () => GUN_IN.key && GUN_IN.key('next'), show: () => GUN_IN.slots > 1 },
  gas: {
    label: 'Gas',
    icon: 'gas',
    size: 'pedal',
    down: () => (VIN.throttle = 1),
    up: () => (VIN.throttle = 0),
  },
  brake: {
    label: 'Brake',
    icon: 'brake',
    size: 'pedal2',
    down: () => (VIN.brake = 1),
    up: () => (VIN.brake = 0),
  },
  hand: { label: 'Handbrake', icon: 'hand', size: 'l', down: () => (VIN.handbrake = true), up: () => (VIN.handbrake = false) },
  horn: { label: 'Horn', icon: 'horn', size: 'm', down: () => (HORN.on = true), up: () => (HORN.on = false) },
  cam: { label: 'Camera', icon: 'cam', size: 's', down: () => cycleCamera() },
  exit: { label: 'Get out', icon: 'exit', size: 's', down: () => exitVehicle() },
  lights: { label: 'Lights', icon: 'lights', size: 's', down: () => toggleLights(), on: () => DRIVE.lights === 1 },
  getin: { label: 'Get in', icon: 'car', size: 'l', down: () => enterVehicle(), show: () => !!DRIVE.near },
  repair: { label: 'Repair', icon: 'wrench', size: 'm', down: () => requestRepair(), show: () => !!DRIVE.garage && DRIVE.garage.price > 0 },
  respray: { label: 'Respray', icon: 'wrench', size: 's', down: () => requestRespray(), show: () => !!DRIVE.garage },
  siren: { label: 'Siren', icon: 'siren', size: 's', down: () => (SIG.siren = !SIG.siren), on: () => SIG.siren, show: () => DRIVE.car?.spec.id === 'police' },
  place: { label: 'Cars', icon: 'wrench', size: 's', down: () => (TRADE.at === 'chop' ? (TRADE.open === 'place' ? closeMenu() : openMenu('place')) : (closeMenu(), toggleShowroom())), show: () => !!TRADE.at || !!(TRADE.me && TRADE.me.garage && TRADE.me.garage.length) },
  jobs: { label: 'Jobs', icon: 'car', size: 's', down: () => (TRADE.open === 'jobs' ? closeMenu() : openMenu('jobs')) },
  race: { label: 'Start', icon: 'car', size: 'm', down: () => TRADE.start && DRIVE.send && DRIVE.send({ t: 'race', id: TRADE.start.id }), show: () => !!TRADE.start },
  hazard: { label: 'Hazards', icon: 'hazard', size: 's', down: () => indicate(3), on: () => SIG.ind === 3 },
};
// layouts: [action, x, y] = the button's centre in units of U from the bottom-right corner of the safe area
const ARC = (deg: number, r: number, cx = 1.2, cy = 1.15) => [cx + Math.cos((deg * Math.PI) / 180) * r, cy + Math.sin((deg * Math.PI) / 180) * r];
const LAYOUT: Record<CtlMode, [string, number, number][]> = {
  none: [],
  foot: [
    ['punch', 1.2, 1.15],
    ['kick', ...ARC(8, 1.55)],
    ['elbow', ...ARC(52, 1.5)],
    ['head', ...ARC(96, 1.5)],
    ['skill', ...ARC(4, 2.75)],
    ['jump', ...ARC(36, 2.7)],
    ['dodge', ...ARC(66, 2.65)],
    ['getin', ...ARC(108, 2.75)],
    ['place', ...ARC(132, 1.55)],
    ['jobs', ...ARC(136, 2.8)],
  ] as any,
  gun: [
    ['fire', 1.2, 1.15],
    ['aim', ...ARC(8, 1.55)],
    ['reload', ...ARC(52, 1.5)],
    ['swap', ...ARC(96, 1.5)],
    ['dodge', ...ARC(4, 2.75)],
    ['jump', ...ARC(36, 2.7)],
    ['getin', ...ARC(108, 2.75)],
  ] as any,
  drive: [
    ['gas', 0.95, 1.45],
    ['brake', 2.3, 1.15],
    ['hand', 3.65, 0.95],
    ['horn', 3.55, 2.3],
    ['cam', 2.3, 2.75],
    ['exit', 0.95, 3.25],
    ['lights', 4.65, 1.75],
    ['hazard', 4.65, 2.95],
    ['siren', 3.55, 3.5],
    ['repair', 2.3, 4.0],
    ['respray', 4.65, 4.15],
    ['place', 0.95, 4.45],
    ['jobs', 2.3, 5.2],
    ['race', 3.55, 4.7],
  ],
  passenger: [
    ['exit', 1.0, 1.1],
    ['cam', 2.3, 1.1],
  ],
};
const BTN: Record<string, HTMLButtonElement> = {};
const held = new Map<string, number>(); // action -> pointer id holding it
let root: HTMLElement, pad: HTMLElement, joyZone: HTMLElement, lookZone: HTMLElement, steerEl: HTMLElement;
let U = 56;

function mkButton(id: string, a: Act) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'cb cb-' + a.size;
  b.dataset.a = id;
  b.innerHTML = ICON[a.icon] + `<span>${a.label}</span>`;
  b.setAttribute('aria-label', a.label);
  b.hidden = true;
  const release = (e: PointerEvent) => {
    if (held.get(id) !== e.pointerId) return;
    held.delete(id);
    b.classList.remove('down');
    if (a.up) a.up();
  };
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (b.hidden || CTL.mode === 'none' || (a.ok && !a.ok())) return;
    if (held.has(id)) return; // a second finger on a held control: ignored
    try {
      b.setPointerCapture(e.pointerId);
    } catch (_) {}
    b.classList.add('down');
    a.down();
    if (a.up) held.set(id, e.pointerId);
    else setTimeout(() => b.classList.remove('down'), 120);
  });
  b.addEventListener('pointerup', release);
  b.addEventListener('pointercancel', release);
  b.addEventListener('lostpointercapture', release);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  pad.appendChild(b);
  BTN[id] = b;
}
/** Release everything held (layout change, the page losing focus). */
export function releaseAll() {
  for (const [id] of held) {
    const a = ACTS[id];
    if (a.up) a.up();
    BTN[id] && BTN[id].classList.remove('down');
  }
  held.clear();
  VIN.throttle = VIN.brake = VIN.steer = 0;
  VIN.handbrake = false;
  HORN.on = false;
  GUN_IN.fire = false;
  joy.x = joy.y = 0;
  touchBtn.a = touchBtn.b = touchBtn.c = touchBtn.d = touchBtn.e = false;
  stickEnd();
  steerEnd();
}

/* ---------------------------------------------------------------- the round stick (on foot; steering by default)
   Always on screen at its resting place, bottom left, so the player can see where to put a thumb. A thumb that lands
   on the ring uses it where it is; one that lands elsewhere in the left half brings the stick to it (Apple HIG: the
   control comes to the thumb). On release it glides back. Driving with the stick: left and right steer. */
let jid: number | null = null,
  ox = 0,
  oy = 0,
  restX = 0,
  restY = 0;
/** Where the stick rests: its CSS place (bottom left, inside the safe area); read from the page, not computed here. */
function readRest() {
  const r = base.getBoundingClientRect();
  restX = r.left + r.width / 2;
  restY = r.top + r.height / 2;
}
let base: HTMLElement, knob: HTMLElement;
const stickDrives = () => CTL.mode === 'drive' && CTL.steer === 'stick';
function stickRest() {
  if (!base) return;
  base.classList.add('rest');
  base.classList.remove('live');
  base.style.left = '';
  base.style.top = '';
  knob.style.transform = 'translate(-50%,-50%)';
  base.style.setProperty('--ax', '0');
  base.style.setProperty('--ay', '0');
}
function stickEnd() {
  jid = null;
  joy.x = joy.y = 0;
  if (stickDrives()) VIN.steer = 0;
  stickRest();
}
function buildStick() {
  joyZone = $('joyZone');
  base = $('joyBase');
  knob = $('joyKnob');
  // the ring: four arrows and a soft direction glow (original drawing)
  const ring = document.createElement('div');
  ring.className = 'joy-ring';
  ring.innerHTML =
    '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" class="o"/><circle cx="50" cy="50" r="37" class="i"/>' +
    '<path d="M50 6l-6 7h12zM50 94l-6-7h12zM6 50l7-6v12zM94 50l-7-6v12z" class="a"/></svg><i class="glow"></i>';
  base.prepend(ring);
  base.style.display = 'block';
  joyZone.addEventListener('pointerdown', (e) => {
    if (jid !== null || !(CTL.mode === 'foot' || CTL.mode === 'gun' || stickDrives())) return;
    jid = e.pointerId;
    const R = base.offsetWidth / 2;
    if (base.classList.contains('rest')) readRest();
    base.classList.remove('rest');
    base.classList.add('live');
    if (Math.hypot(e.clientX - restX, e.clientY - restY) <= R * 1.15) {
      ox = restX; // on the ring: it stays put and the knob jumps to the thumb
      oy = restY;
    } else {
      ox = e.clientX;
      oy = e.clientY;
      place();
    }
    try {
      joyZone.setPointerCapture(e.pointerId);
    } catch (_) {}
    move(e.clientX, e.clientY);
  });
  // the stick sits inside the zone: screen coordinates to the zone's own
  const place = () => {
    const z = joyZone.getBoundingClientRect();
    base.style.left = ox - z.left + 'px';
    base.style.top = oy - z.top + 'px';
  };
  const move = (x: number, y: number) => {
    let dx = x - ox,
      dy = y - oy;
    const m = Math.hypot(dx, dy),
      R = Math.max(46, U * 1.0);
    if (m > R) {
      // the stick follows a thumb that keeps going, so a long push never runs out of travel
      ox += (dx / m) * (m - R);
      oy += (dy / m) * (m - R);
      place();
      dx = (dx / m) * R;
      dy = (dy / m) * R;
    }
    if (stickDrives()) {
      const v = Math.max(-1, Math.min(1, (dx / R) * CTL.sens));
      VIN.steer = Math.sign(v) * Math.pow(Math.abs(v), 1.3); // finer near the centre
      joy.x = joy.y = 0;
    } else {
      joy.x = dx / R;
      joy.y = dy / R;
    }
    knob.style.transform = `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;
    base.style.setProperty('--ax', (dx / R).toFixed(3));
    base.style.setProperty('--ay', (dy / R).toFixed(3));
  };
  joyZone.addEventListener('pointermove', (e) => {
    if (e.pointerId === jid) move(e.clientX, e.clientY);
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId === jid) stickEnd();
  };
  joyZone.addEventListener('pointerup', end);
  joyZone.addEventListener('pointercancel', end);
  joyZone.addEventListener('lostpointercapture', end);
}

/* ---------------------------------------------------------------- steering (driving) */
let sid: number | null = null,
  sx0 = 0;
const steerPads = new Map<number, number>(); // pointer -> -1 / +1 (pad mode)
let sKnob: HTMLElement, sTrack: HTMLElement, padL: HTMLElement, padR: HTMLElement;
function steerEnd() {
  sid = null;
  steerPads.clear();
  VIN.steer = 0;
  if (sKnob) sKnob.style.transform = 'translate(-50%,-50%)';
  padL && padL.classList.remove('down');
  padR && padR.classList.remove('down');
}
function buildSteer() {
  steerEl = document.createElement('div');
  steerEl.id = 'steer';
  steerEl.innerHTML =
    `<div class="st-track"><i class="st-l">${ICON.left}</i><i class="st-r">${ICON.right}</i><b class="st-knob"></b></div>` +
    `<button type="button" class="cb cb-l st-pad" data-d="-1" aria-label="Steer left">${ICON.left}</button>` +
    `<button type="button" class="cb cb-l st-pad" data-d="1" aria-label="Steer right">${ICON.right}</button>`;
  root.appendChild(steerEl);
  sTrack = steerEl.querySelector('.st-track')!;
  sKnob = steerEl.querySelector('.st-knob')!;
  [padL, padR] = Array.from(steerEl.querySelectorAll('.st-pad')) as HTMLElement[];
  // slider: drag sideways from where the thumb lands; the wheel centres again on release
  sTrack.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (sid !== null || CTL.mode !== 'drive') return;
    sid = e.pointerId;
    sx0 = e.clientX;
    try {
      sTrack.setPointerCapture(e.pointerId);
    } catch (_) {}
  });
  sTrack.addEventListener('pointermove', (e) => {
    if (e.pointerId !== sid) return;
    const half = sTrack.clientWidth * 0.36;
    const v = Math.max(-1, Math.min(1, ((e.clientX - sx0) / half) * CTL.sens));
    VIN.steer = Math.sign(v) * Math.pow(Math.abs(v), 1.3); // finer near the centre
    sKnob.style.transform = `translate(calc(-50% + ${v * half}px),-50%)`;
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId === sid) steerEnd();
  };
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) sTrack.addEventListener(k, end as any);
  // pads: hold left or right (the car's own steering rate eases the wheel in)
  for (const p of [padL, padR]) {
    const d = Number(p.dataset.d);
    p.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (CTL.mode !== 'drive') return;
      try {
        p.setPointerCapture(e.pointerId);
      } catch (_) {}
      steerPads.set(e.pointerId, d);
      p.classList.add('down');
      padSteer();
    });
    const up = (e: PointerEvent) => {
      if (!steerPads.has(e.pointerId)) return;
      steerPads.delete(e.pointerId);
      p.classList.remove('down');
      padSteer();
    };
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) p.addEventListener(k, up as any);
  }
}
function padSteer() {
  let v = 0;
  for (const d of steerPads.values()) v += d;
  VIN.steer = Math.max(-1, Math.min(1, v)) * Math.min(1, 0.75 * CTL.sens);
}

/* ---------------------------------------------------------------- camera drag (right side) */
function buildLook() {
  lookZone = $('lookZone');
  let lid: number | null = null,
    tx = 0,
    ty = 0;
  lookZone.addEventListener('pointerdown', (e) => {
    if (lid !== null || CTL.mode === 'none') return;
    lid = e.pointerId;
    tx = e.clientX;
    ty = e.clientY;
    try {
      lookZone.setPointerCapture(e.pointerId);
    } catch (_) {}
  });
  lookZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lid) return;
    lookBy((e.clientX - tx) * 1.1, (e.clientY - ty) * 1.1);
    tx = e.clientX;
    ty = e.clientY;
  });
  const lend = (e: PointerEvent) => {
    if (e.pointerId === lid) lid = null;
  };
  lookZone.addEventListener('pointerup', lend);
  lookZone.addEventListener('pointercancel', lend);
}

/* ---------------------------------------------------------------- layout */
function measure() {
  // one unit: about a seventh of the short side of the screen, within comfortable thumb sizes
  U = Math.max(46, Math.min(64, Math.min(innerWidth, innerHeight) * 0.145));
  root.style.setProperty('--u', U + 'px');
  if (jid === null) stickRest();
}
function layout(mode: CtlMode) {
  measure();
  const slots = LAYOUT[mode];
  const used = new Set<string>();
  for (const [id, x, y] of slots) {
    const b = BTN[id];
    if (!b) continue;
    used.add(id);
    b.style.setProperty('--x', String(x));
    b.style.setProperty('--y', String(y));
  }
  for (const id in BTN) if (!used.has(id)) BTN[id].hidden = true;
  const onFoot = mode === 'foot' || mode === 'gun';
  joyZone.hidden = !(onFoot || (mode === 'drive' && CTL.steer === 'stick'));
  steerEl.hidden = mode !== 'drive' || CTL.steer === 'stick';
  steerEl.dataset.m = CTL.steer;
  lookZone.hidden = mode === 'none';
  root.dataset.mode = mode;
}
/** Every frame: switch layouts when the game state changes; show, enable and light the buttons of this one. */
export function updControls(_dt: number) {
  if (!root) return;
  const m = detectMode();
  if (m !== CTL.mode) {
    releaseAll();
    CTL.mode = m;
    CTL.changes++;
    layout(m);
  }
  if (m === 'none') {
    CTL.visible.length = 0;
    return;
  }
  const vis: string[] = [];
  for (const [id] of LAYOUT[m]) {
    const a = ACTS[id],
      b = BTN[id];
    let show = !a.show || a.show();
    if (id === 'lights') show = DRIVE.lights !== 0 || isDark();
    if (b.hidden === show) b.hidden = !show;
    if (!show) {
      if (held.has(id)) {
        held.delete(id);
        if (a.up) a.up();
      }
      continue;
    }
    vis.push(id);
    const dis = !!a.ok && !a.ok();
    if (b.classList.contains('off') !== dis) b.classList.toggle('off', dis);
    const on = !!a.on && a.on();
    if (b.classList.contains('on') !== on) b.classList.toggle('on', on);
  }
  CTL.visible = vis;
}

export function initControls() {
  if (!isTouch) return;
  root = $('touch');
  root.hidden = false;
  document.body.classList.add('touch');
  pad = document.createElement('div');
  pad.id = 'pad';
  root.appendChild(pad);
  for (const id in ACTS) mkButton(id, ACTS[id]);
  buildStick();
  buildLook();
  buildSteer();
  layout('none');
  addEventListener('resize', () => layout(CTL.mode));
  addEventListener('orientationchange', () => setTimeout(() => layout(CTL.mode), 200));
  addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => document.hidden && releaseAll());
  // no pinch zoom, double-tap zoom or pull-to-refresh while playing
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  root.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  // Settings: steering style and sensitivity
  const seg = document.getElementById('sSteer');
  const sens = document.getElementById('sSens') as HTMLInputElement | null;
  const sensL = document.getElementById('sSensL');
  const sync = () => {
    if (seg) for (const b of Array.from(seg.children) as HTMLElement[]) b.setAttribute('aria-pressed', b.dataset.v === CTL.steer ? 'true' : 'false');
    if (sens) sens.value = String(CTL.sens);
    if (sensL) sensL.textContent = Math.round(CTL.sens * 100) + '%';
    steerEl.dataset.m = CTL.steer;
    layout(CTL.mode);
  };
  if (seg)
    for (const b of Array.from(seg.children) as HTMLElement[])
      b.addEventListener('click', () => {
        CTL.steer = b.dataset.v === 'buttons' ? 'buttons' : b.dataset.v === 'slider' ? 'slider' : 'stick';
        saveSteer();
        sync();
      });
  if (sens)
    sens.addEventListener('input', () => {
      CTL.sens = +sens.value;
      saveSteer();
      sync();
    });
  sync();
}
