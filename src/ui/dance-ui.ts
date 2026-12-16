import { gameAudioOutput } from '../share/audio-bus';
// Dance emotes for the player (characters/dances.ts does the bodies): the Dance button and its picker, the T key,
// the dance camera, a synthesized beat for each dance, and stopping as soon as the player moves, jumps, fights or
// gets in a car. What the player dances goes out with their position (citywar.ts) so everyone near sees it.
import * as T from 'three';
import { DANCES, DANCE_BY_ID, danceCamPose, type Dance } from '../characters/dances';
import { camera } from '../core/renderer';
import { S, player } from '../core/state';
import { isTouch } from '../core/util';
import { keys, joy } from '../combat/player';
import { driving } from '../vehicles/drive';
import { buildingAt } from '../world/collision';
import { sfxCtx } from '../combat/guns';
import { GUN_IN } from '../combat/gunInput';
import { cwToast } from '../conflict/cwui';
import { addClose } from './hud2';

const PREF = (() => {
  try {
    return JSON.parse(localStorage.getItem('abaddon.dance') || '{}');
  } catch (e) {
    return {};
  }
})() as { cam?: boolean; music?: boolean };
const camOn = () => PREF.cam !== false;
const musicOn = () => PREF.music !== false;
const savePref = () => {
  try {
    localStorage.setItem('abaddon.dance', JSON.stringify(PREF));
  } catch (e) {
    /* private mode */
  }
};

let btn: HTMLButtonElement | null = null,
  sheet: HTMLDivElement | null = null,
  chip: HTMLDivElement | null = null;

/** Start a dance (from the picker, the T key's last pick, or a test). */
export function startDance(id: string) {
  const f = player;
  const D = DANCE_BY_ID[id];
  if (!f || !D) return false;
  if (driving() || f.veh) return (cwToast('Get out of the car to dance.'), false);
  if (f.dead > 0) return false;
  if (f.y > 0.05) return false;
  f.vx = f.vz = 0;
  f.dance = { id, t: 0, w: f.dance && !f.dance.stop ? f.dance.w : 0, stop: false };
  last = id;
  music.start(D);
  closeSheet();
  showChip(D);
  return true;
}
export function stopDance() {
  const f = player;
  if (f && f.dance) f.dance.stop = true;
  music.stop();
  if (chip) chip.hidden = true;
  restoreFov();
}
let last = DANCES[0].id;
export const dancing = () => !!(player && player.dance && !player.dance.stop);

// ---------------------------------------------------------------- the picker
function build() {
  if (sheet) return;
  sheet = document.createElement('div');
  sheet.id = 'danceSheet';
  sheet.className = 'act-sheet dance-sheet';
  sheet.hidden = true;
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', 'Dances');
  sheet.innerHTML =
    '<div class="act-t">Dance</div><div class="dance-grid"></div><div class="dance-opts"><label><input type="checkbox" data-o="cam"> Dance camera</label><label><input type="checkbox" data-o="music"> Beat</label></div><div class="dance-hint">' +
    (isTouch ? 'Move the stick to stop.' : 'T to open · move to stop · Esc to close') +
    '</div>';
  const grid = sheet.querySelector('.dance-grid')!;
  DANCES.forEach((D, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dance-i' + (i === 0 ? ' hot' : '');
    b.dataset.id = D.id;
    b.innerHTML =
      `<span>${D.name}</span><small>${D.tag}</small><em>${D.bpm} bpm</em>` + (i === 0 ? '<i>Trending</i>' : '');
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      startDance(D.id);
    });
    grid.append(b);
  });
  for (const el of sheet.querySelectorAll<HTMLInputElement>('input[data-o]')) {
    const k = el.dataset.o as 'cam' | 'music';
    el.checked = k === 'cam' ? camOn() : musicOn();
    el.addEventListener('change', () => {
      PREF[k] = el.checked;
      savePref();
      if (k === 'music')
        el.checked ? player?.dance && !player.dance.stop && music.start(DANCE_BY_ID[player.dance.id]) : music.stop();
      if (k === 'cam' && !el.checked) restoreFov();
    });
  }
  addClose(sheet, closeSheet);
  document.body.append(sheet);
}
function closeSheet() {
  if (sheet) sheet.hidden = true;
  btn?.setAttribute('aria-expanded', 'false');
}
export function toggleDances() {
  build();
  if (!sheet!.hidden) return closeSheet();
  sheet!.hidden = false;
  btn?.setAttribute('aria-expanded', 'true');
  // one sheet at a time
  const act = document.getElementById('actSheet');
  if (act) act.hidden = true;
}
function showChip(D: Dance) {
  if (!chip) {
    chip = document.createElement('div');
    chip.id = 'danceChip';
    chip.className = 'dance-chip';
    chip.innerHTML = '<b></b><span></span><button type="button" data-a="stop">Stop</button>';
    chip.querySelector('[data-a=stop]')!.addEventListener('click', (e) => {
      e.stopPropagation();
      stopDance();
    });
    document.body.append(chip);
  }
  chip.querySelector('b')!.textContent = D.name;
  chip.querySelector('span')!.textContent = isTouch ? 'Move to stop' : 'Move to stop · T for another';
  chip.hidden = false;
}

// ---------------------------------------------------------------- per frame
export function updDanceUI(dt: number) {
  if (!btn) {
    const row = document.getElementById('hxQuick');
    if (row) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'danceBtn';
      btn.className = 'sbtn dance-btn';
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.setAttribute('aria-expanded', 'false');
      btn.title = 'Dance' + (isTouch ? '' : ' (T)');
      btn.innerHTML =
        '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M9 18.5a2.5 2.5 0 1 1-1-2V5l11-2v12.5a2.5 2.5 0 1 1-1-2V7.2L9 8.8z" fill="currentColor"/></svg><span>Dance</span>';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleDances();
      });
      row.append(btn);
      addEventListener(
        'keydown',
        (e) => {
          if (S.mode !== 'play' || e.repeat) return;
          const t = e.target as HTMLElement;
          if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
          if (e.code === 'KeyT') {
            e.preventDefault();
            toggleDances();
          } else if (e.code === 'Escape' && sheet && !sheet.hidden) closeSheet();
          else if (sheet && !sheet.hidden && /^Digit[0-9]$/.test(e.code)) {
            // 1-9, 0 for the tenth; the picker is open so the weapon keys are not needed
            const n = e.code === 'Digit0' ? 10 : +e.code.slice(5);
            if (DANCES[n - 1]) {
              e.preventDefault();
              e.stopImmediatePropagation();
              startDance(DANCES[n - 1].id);
            }
          }
        },
        true,
      );
    }
  }
  if (btn) btn.hidden = S.mode !== 'play' || driving();
  if (S.mode !== 'play' && sheet && !sheet.hidden) closeSheet();
  const f = player;
  if (!f || !f.dance || f.dance.stop) return;
  // anything else the player does ends the dance
  const moving = keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD || keys.Space || Math.hypot(joy.x, joy.y) > 0.25;
  if (
    moving ||
    f.atk ||
    f.dead > 0 ||
    f.y > 0.05 ||
    driving() ||
    f.veh ||
    S.mode !== 'play' ||
    GUN_IN.ads ||
    GUN_IN.fire ||
    GUN_IN.tap
  )
    stopDance();
  void dt;
}

// ---------------------------------------------------------------- the dance camera
const cp = { p: new T.Vector3(), t: new T.Vector3(), fov: 60, roll: 0 };
let baseFov = 0;
const _cur = new T.Vector3();
function restoreFov() {
  if (baseFov) {
    camera.fov = baseFov;
    camera.updateProjectionMatrix();
    baseFov = 0;
  }
}
/** Called by camera.ts before the follow camera: true when the dance camera has the shot this frame. */
export function danceCamera(dt: number) {
  const f = player;
  if (!f || !f.dance || f.dance.stop || !camOn() || S.mode !== 'play') {
    if (baseFov && !(f && f.dance)) restoreFov();
    return false;
  }
  const D = DANCE_BY_ID[f.dance.id];
  if (!D) return false;
  if (!baseFov) baseFov = camera.fov;
  const gy = f.gy || 0;
  const hb = f.rig && f.rig.human && f.rig.human.bones.Head;
  if (hb) hb.getWorldPosition(_cur);
  danceCamPose(D, f.dance.t, f.x, f.z, f.yaw, cp, hb ? _cur.y - gy : 1.55);
  cp.p.y += gy;
  cp.t.y += gy;
  // not inside a building: pull in towards the dancer until the shot is clear
  for (let i = 0; i < 8 && buildingAt(cp.p.x, cp.p.z, cp.p.y); i++) cp.p.lerp(_cur.set(f.x, cp.p.y, f.z), 0.3);
  if (camera.view && camera.view.enabled) camera.clearViewOffset();
  const k = 1 - Math.exp(-dt * 7);
  camera.position.lerp(cp.p, k);
  camera.lookAt(cp.t);
  if (cp.roll) camera.rotateZ(cp.roll);
  camera.fov += (cp.fov - camera.fov) * k;
  camera.updateProjectionMatrix();
  return true;
}

// ---------------------------------------------------------------- the beat (synthesized: no audio files)
const music = (() => {
  let timer: any = 0,
    D: Dance | null = null,
    step = 0,
    next = 0,
    out: GainNode | null = null;
  const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
  function kick(c: AudioContext, t: number) {
    const o = c.createOscillator(),
      g = c.createGain();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g).connect(out!);
    o.start(t);
    o.stop(t + 0.32);
  }
  let nb: AudioBuffer | null = null;
  function noise(c: AudioContext, t: number, f: number, type: BiquadFilterType, gain: number, dec: number) {
    if (!nb) {
      nb = c.createBuffer(1, c.sampleRate * 0.4, c.sampleRate);
      const ch = nb.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    }
    const s = c.createBufferSource(),
      fl = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = nb;
    fl.type = type;
    fl.frequency.value = f;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dec);
    s.connect(fl).connect(g).connect(out!);
    s.start(t);
    s.stop(t + dec + 0.02);
  }
  function bass(c: AudioContext, t: number, n: number, len: number) {
    const o = c.createOscillator(),
      fl = c.createBiquadFilter(),
      g = c.createGain();
    o.type = 'sawtooth';
    o.frequency.value = midi(n);
    fl.type = 'lowpass';
    fl.frequency.setValueAtTime(900, t);
    fl.frequency.exponentialRampToValueAtTime(180, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(fl).connect(g).connect(out!);
    o.start(t);
    o.stop(t + len + 0.02);
  }
  function tick() {
    const c = sfxCtx();
    if (!c || !D || !out) return;
    const sd = 60 / D.bpm / 4;
    while (next < c.currentTime + 0.12) {
      const i = step % 16,
        B = D.beat;
      if (B.kick.includes(i)) kick(c, next);
      if (B.snare.includes(i))
        (noise(c, next, 1800, 'bandpass', 0.55, 0.16), noise(c, next, 220, 'lowpass', 0.3, 0.08));
      if (B.hat && i % B.hat === 0) noise(c, next, 8000, 'highpass', i % 4 === 2 ? 0.22 : 0.12, 0.035);
      if (i % 4 === 0) bass(c, next, B.root + B.bass[(i / 4) % B.bass.length], sd * 3.6);
      step++;
      next += sd;
    }
  }
  return {
    start(d: Dance) {
      this.stop();
      if (!musicOn()) return;
      const c = sfxCtx();
      if (!c) return;
      D = d;
      out = c.createGain();
      out.gain.value = 0.22;
      out.connect(gameAudioOutput(c));
      step = 0;
      next = c.currentTime + 0.06;
      timer = setInterval(tick, 25);
      tick();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = 0;
      if (out) {
        const o = out,
          c = sfxCtx();
        if (c) o.gain.setTargetAtTime(0, c.currentTime, 0.05);
        setTimeout(() => o.disconnect(), 400);
      }
      out = null;
      D = null;
    },
  };
})();

/** For tests and the browser check (__fl.DANCE). */
export const DANCE_DEBUG = { DANCES, startDance, stopDance, dancing };
