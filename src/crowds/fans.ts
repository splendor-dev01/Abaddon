import { gameAudioOutput } from '../share/audio-bus';
// W7: the Hero's crowd. When a Hero (the player, a bot or another player) stands about the city with no fight on,
// passers-by come over and gather round them, follow them along the street, cheer and chant their name. When a
// Destroyer walks up, the same crowd turns on them and boos. The moment a fight starts (gunfire, a blast, blows
// traded close by) they scatter, and they do not come back for a while. If the Hero puts a Destroyer down, the crowd
// that is still there erupts.
// The crowd is each player's own scenery (like every passer-by): nobody earns anything from it and the authority
// never hears of it.
import * as T from 'three';
import { DANGER, FAN_HOOK, PEDS, lastFight } from './peds';
import { FIGHTERS } from '../combat/fighters';
import { camera } from '../core/renderer';
import { S, player } from '../core/state';
import { isTouch } from '../core/util';
import { DIST, groundAt } from '../world/district';
import { pushOut } from '../world/collision';
import { sfxCtx } from '../combat/guns';
import { feedLine } from '../ui/hud';
import { driving } from '../vehicles/drive';

export const FANS_CFG = {
  cap: isTouch ? 8 : 14, // people in one crowd
  pull: 28, // m: how far away passers-by notice the Hero
  ringIn: 3.6,
  ringOut: 7.5,
  lose: 45, // m: a fan left this far behind gives up
  booR: 22, // m: a Destroyer this close is booed
  fightR: 30, // m: a fight this close scatters the crowd
  away: 25, // s before a scattered crowd gathers again
};
type Mood = 'gather' | 'chant' | 'cheer' | 'boo';
export const FANS = {
  star: null as any,
  mood: 'gather' as Mood,
  moodT: 0,
  villain: null as any,
  list: [] as any[],
  awayUntil: 0,
  chants: 0,
  boos: 0,
  scatters: 0,
  cheers: 0,
  lastWord: '',
  cheerWord: '',
  told: false,
};
const now = () => performance.now() / 1000;

/* ---------------------------------------------------------------- whose crowd */
function alive(f: any) {
  if (!f || f.dead > 0 || f.hideArrest || f.inPrison) return false;
  if (f === player) return S.mode === 'play' && !driving();
  return !!f.active && !!f.rig && f.rig.root.visible;
}
function pickStar() {
  const cx = camera.position.x,
    cz = camera.position.z;
  if (player && (player as any).side === 'h' && alive(player)) return player;
  let best: any = null,
    bd = 70;
  for (const f of FIGHTERS) {
    if (f.side !== 'h' || f === player || !alive(f)) continue;
    const d = Math.hypot(f.x - cx, f.z - cz);
    if (d < bd) ((bd = d), (best = f));
  }
  return best;
}
/** A fight near (x, z): gunfire or a blast (the crowd's danger zones), or people trading blows close by. */
function fightNear(x: number, z: number) {
  const t = S.time;
  for (const d of DANGER) if (d.until > t && Math.hypot(d.x - x, d.z - z) < Math.max(FANS_CFG.fightR, d.r * 0.8)) return { x: d.x, z: d.z };
  if (now() - lastFight.t < 2 && Math.hypot(lastFight.x - x, lastFight.z - z) < FANS_CFG.fightR) return { x: lastFight.x, z: lastFight.z };
  for (const f of FIGHTERS) {
    if (f.dead > 0 || !(f.hurt > 0)) continue;
    if (Math.hypot(f.x - x, f.z - z) < 14) return { x: f.x, z: f.z };
  }
  return null;
}
function villainNear(s: any) {
  let best: any = null,
    bd = FANS_CFG.booR;
  for (const f of FIGHTERS) {
    if (f.side !== 'v' || !alive(f)) continue;
    const d = Math.hypot(f.x - s.x, f.z - s.z);
    if (d < bd) ((bd = d), (best = f));
  }
  return best;
}

/* ---------------------------------------------------------------- joining and leaving */
function join(p: any, s: any) {
  // a place round the Hero, spread out so the crowd forms a loose ring that opens towards where the Hero faces
  const n = FANS.list.length;
  const a = (s.yaw || 0) + Math.PI + (n % 2 ? 1 : -1) * (0.35 + Math.floor(n / 2) * 0.42) + (Math.random() - 0.5) * 0.2;
  p.fan = { a, r: FANS_CFG.ringIn + Math.random() * (FANS_CFG.ringOut - FANS_CFG.ringIn), ph: Math.random() * 6.3, k: Math.random(), lift: 0, chk: 0, rr: 0 };
  p.free = true;
  p.fight = null;
  p.fleeT = 0;
  FANS.list.push(p);
}
function leave(p: any, from?: { x: number; z: number }) {
  p.fan = null;
  p.free = true; // walks back to the sidewalk (or runs, below), then carries on (peds.ts pedCombat)
  if (from) {
    p.fleeT = 4 + Math.random() * 4;
    p.fx = from.x + (Math.random() - 0.5) * 2;
    p.fz = from.z + (Math.random() - 0.5) * 2;
  }
}
function disband(from?: { x: number; z: number }) {
  stopCrowdAudio();
  for (const p of FANS.list) leave(p, from);
  FANS.list.length = 0;
  FANS.villain = null;
  FANS.mood = 'gather';
}

/* ---------------------------------------------------------------- per frame */
let tick = 0;
const seenDown = new Map<any, number>();
export function updFans(dt: number) {
  if (S.mode !== 'play' || !PEDS.length) {
    if (FANS.list.length) disband();
    bubble(null, '', '');
    return;
  }
  const t = now();
  tick -= dt;
  if (tick <= 0) {
    tick = 0.5;
    const s = pickStar();
    if (s !== FANS.star) {
      disband();
      FANS.star = s;
    }
    if (s) {
      const fight = fightNear(s.x, s.z);
      if (fight) {
        if (FANS.list.length >= 3) {
          FANS.scatters++;
          FANS.awayUntil = t + FANS_CFG.away;
          scream(s);
        }
        if (FANS.list.length) disband(fight);
      } else if (t > FANS.awayUntil) {
        // more people come over, a couple at a time
        let add = FANS.list.length < 3 ? 3 : 2;
        if (FANS.list.length < FANS_CFG.cap)
          for (const p of PEDS) {
            if (add <= 0 || FANS.list.length >= FANS_CFG.cap) break;
            if (p.fan || p.free || p.hid || p.deadT > 0 || p.panic > 0 || p.wound) continue;
            if (Math.abs(p.x - s.x) > FANS_CFG.pull || Math.abs(p.z - s.z) > FANS_CFG.pull) continue;
            if (Math.hypot(p.x - s.x, p.z - s.z) > FANS_CFG.pull) continue;
            join(p, s);
            add--;
          }
        // the first time a crowd forms round the player, say so
        if (s === player && FANS.list.length >= 4 && !FANS.told) {
          FANS.told = true;
          feedLine('A crowd has gathered to cheer you on.', 'h');
        }
      }
      // a Destroyer walks up: the crowd turns on them
      FANS.villain = FANS.list.length >= 2 ? villainNear(s) : null;
      // the Hero put a Destroyer down nearby: the crowd erupts
      for (const f of FIGHTERS) {
        if (f.side !== 'v') continue;
        const was = seenDown.get(f) || 0;
        seenDown.set(f, f.dead);
        if (!(was <= 0 && f.dead > 0)) continue;
        if (FANS.list.length >= 2 && Math.hypot(f.x - s.x, f.z - s.z) < 40) {
          FANS.awayUntil = 0;
          setMood('cheer', 4);
          FANS.cheerWord = 'YAY!';
          FANS.cheers++;
          roar(s, 1.4);
        }
      }
    }
    // fans who lost the Hero, or who got hurt or scared on their own, drop out
    for (let i = FANS.list.length - 1; i >= 0; i--) {
      const p = FANS.list[i];
      if (p.fan && !p.hid && p.deadT <= 0 && !p.wound && s && Math.hypot(p.x - s.x, p.z - s.z) < FANS_CFG.lose) continue;
      if (p.fan) leave(p);
      FANS.list.splice(i, 1);
    }
  }
  const s = FANS.star;
  if (!s || !FANS.list.length) return void bubble(null, '', '');
  // what the crowd is doing
  FANS.moodT -= dt;
  if (FANS.villain) {
    if (FANS.mood !== 'boo') setMood('boo', 0);
    if (FANS.moodT <= 0) {
      FANS.moodT = 2.6;
      FANS.boos++;
      boo(s);
    }
  } else if (FANS.mood === 'boo' || FANS.moodT <= 0) {
    if (FANS.list.length < 3) setMood('gather', 1);
    else if (FANS.mood === 'chant') setMood('cheer', 3 + Math.random() * 3);
    else {
      setMood('chant', 3.2);
      FANS.chants++;
      chant(s);
    }
  }
  const cx = s.x,
    cz = s.z;
  let mx = 0,
    mz = 0,
    n = 0;
  const v = FANS.villain;
  for (const p of FANS.list) {
    const fn = p.fan;
    if (!fn) continue;
    // their spot round the Hero, pulled in off the roadway (the crowd stays on the sidewalk unless the Hero is in the road)
    if ((fn.chk -= dt) <= 0) {
      fn.chk = 0.6;
      fn.rr = fn.r;
      const gi = DIST.gi;
      if (gi && !gi.isRoad(cx, cz))
        while (fn.rr > 2.4 && gi.isRoad(cx + Math.cos(fn.a) * fn.rr, cz + Math.sin(fn.a) * fn.rr)) fn.rr -= 0.5;
    }
    const tx = cx + Math.cos(fn.a) * fn.rr,
      tz = cz + Math.sin(fn.a) * fn.rr;
    const dx = tx - p.x,
      dz = tz - p.z,
      d = Math.hypot(dx, dz);
    // keep up with the Hero: a walk when close, a jog to catch up
    const sp = d < 0.4 ? 0 : Math.min(d > 8 ? 3.8 : 1.6, d * 1.6);
    if (sp > 0) {
      p.x += (dx / d) * sp * dt;
      p.z += (dz / d) * sp * dt;
    }
    // step apart from each other a little
    for (const q of FANS.list) {
      if (q === p) continue;
      const ex = p.x - q.x,
        ez = p.z - q.z,
        e = ex * ex + ez * ez;
      if (e < 0.55 && e > 1e-6) {
        const k = (0.75 - Math.sqrt(e)) * 2 * dt;
        p.x += ex * k;
        p.z += ez * k;
      }
    }
    // and from the Hero
    const hx = p.x - cx,
      hz = p.z - cz,
      hd = Math.hypot(hx, hz);
    if (hd < 2.4 && hd > 1e-3) ((p.x += (hx / hd) * (2.4 - hd)), (p.z += (hz / hd) * (2.4 - hd)));
    pushOut(p, 0.35);
    p.cv = sp;
    const look = v || s;
    p.yaw = sp > 0.6 ? Math.atan2(dx, dz) : Math.atan2(look.x - p.x, look.z - p.z);
    mx += p.x;
    mz += p.z;
    n++;
  }
  const cxm = mx / n,
    czm = mz / n;
  const words =
    FANS.mood === 'boo' ? 'BOOOO!' : FANS.mood === 'chant' ? FANS.lastWord : FANS.mood === 'cheer' ? (FANS.cheerWord || 'WOOOO!') : '';
  bubble(words ? { x: cxm, z: czm } : null, words, FANS.mood);
}
function setMood(m: Mood, secs: number) {
  if (m !== FANS.mood) stopCrowdAudio();
  if (m === 'cheer') FANS.cheerWord = 'YAY!';
  FANS.mood = m;
  FANS.moodT = secs;
}

/* ---------------------------------------------------------------- the bodies (peds.ts calls this for fans drawn as people) */
const _up = new T.Vector3(0, 1, 0);
function pose(p: any, h: any, side: T.Vector3) {
  const fn = p.fan;
  if (!fn || p.cv > 0.6) return;
  const t = S.time + fn.ph;
  const m = FANS.mood;
  if (m === 'boo') {
    // hands cupped round the mouth, or an arm thrust out at the Destroyer
    if (fn.k < 0.5) {
      h.addWorldRot('RightArm', side, -1.05);
      h.addWorldRot('RightForeArm', side, -1.9);
      h.addWorldRot('LeftArm', side, -1.05);
      h.addWorldRot('LeftForeArm', side, -1.9);
      h.addWorldRot('Neck', side, -0.15);
    } else {
      const jab = 0.15 * Math.max(0, Math.sin(t * 5));
      h.addWorldRot('RightArm', side, -1.45 - jab);
      h.addWorldRot('Spine', side, 0.08 + jab * 0.3);
    }
    return;
  }
  if (m === 'chant' || m === 'cheer') {
    // on the beat: both arms up, or a fist pumped, the body bouncing
    const beat = Math.max(0, Math.sin(t * (m === 'chant' ? 6.2 : 8)));
    h.root.position.y += beat * (m === 'cheer' ? 0.12 : 0.05);
    if (fn.k < 0.45 || m === 'cheer') {
      h.addWorldRot('LeftArm', side, -2.5 - beat * 0.3);
      h.addWorldRot('RightArm', side, -2.5 - beat * 0.3);
      h.addWorldRot('LeftForeArm', side, -0.3);
      h.addWorldRot('RightForeArm', side, -0.3);
    } else {
      h.addWorldRot('RightArm', side, -2.2 - beat * 0.6);
      h.addWorldRot('RightForeArm', side, -0.9 + beat * 0.7);
    }
    h.addWorldRot('Neck', side, 0.12);
    return;
  }
  // gathered and watching: a wave now and then, phones out
  if (fn.k > 0.7) {
    h.addWorldRot('RightArm', side, -1.1);
    h.addWorldRot('RightForeArm', side, -1.5);
    h.addWorldRot('Neck', side, 0.2);
  } else if (Math.sin(t * 0.7) > 0.6) {
    h.addWorldRot('RightArm', side, -2.6);
    h.addWorldRot('RightArm', _up, 0.3 * Math.sin(t * 9));
  }
}
FAN_HOOK.pose = pose;

/* ---------------------------------------------------------------- what they shout (on screen) */
let bub: HTMLElement | null = null;
const _v = new T.Vector3();
function bubble(at: { x: number; z: number } | null, text: string, mood: string) {
  if (!bub) {
    bub = document.createElement('div');
    bub.id = 'fanBubble';
    bub.hidden = true;
    document.body.appendChild(bub);
  }
  if (!at || !text) return void (bub.hidden = true);
  _v.set(at.x, groundAt(at.x, at.z) + 2.7, at.z).project(camera);
  if (_v.z > 1 || Math.abs(_v.x) > 1 || Math.abs(_v.y) > 1) return void (bub.hidden = true);
  bub.hidden = false;
  if (bub.textContent !== text) bub.textContent = text;
  bub.className = mood;
  bub.style.left = ((_v.x * 0.5 + 0.5) * innerWidth).toFixed(0) + 'px';
  bub.style.top = ((-_v.y * 0.5 + 0.5) * innerHeight).toFixed(0) + 'px';
}
/** Consonant pairs a syllable can start with (so "Kestrel" is KES-TREL, not KEST-REL). */
const ONSET = new Set(['BL', 'BR', 'CH', 'CL', 'CR', 'DR', 'FL', 'FR', 'GL', 'GR', 'PH', 'PL', 'PR', 'SH', 'SK', 'SL', 'SM', 'SN', 'SP', 'ST', 'SW', 'TH', 'TR', 'TW', 'WH', 'WR']);
/** "Halcyon-3" → "HAL-CYON", "Nightjar-21" → "NIGHT-JAR"; a player's own name the same way (letters only, up to
 *  three syllables). Between two vowels the consonants split so the next syllable starts the way English words do. */
export function chantWord(name: string) {
  const w = (String(name || 'Hero').split(/[-\s_]/)[0] || 'Hero').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 12) || 'HERO';
  const vow = (i: number) => /[AEIOU]/.test(w[i]) || (w[i] === 'Y' && i > 0 && !/[AEIOU]/.test(w[i - 1] || ''));
  const out: string[] = [];
  let i = 0,
    cur = '';
  while (i < w.length) {
    while (i < w.length && !vow(i)) cur += w[i++];
    while (i < w.length && vow(i)) cur += w[i++];
    let j = i;
    while (j < w.length && !vow(j)) j++;
    const cl = w.slice(i, j);
    // the end of the word: the consonants left stay with this syllable
    if (j >= w.length) {
      cur += w.slice(i);
      out.push(cur);
      cur = '';
      break;
    }
    const keep = cl.length >= 2 && ONSET.has(cl.slice(-2)) ? 2 : cl.length ? 1 : 0;
    cur += cl.slice(0, cl.length - keep);
    out.push(cur);
    cur = cl.slice(cl.length - keep);
    i = j;
  }
  if (cur) out.push(cur);
  // a final syllable that is only a silent e ("SA-BLE") reads as one beat with the one before
  if (out.length > 1 && /^[^AEIOUY]{1,2}E$/.test(out[out.length - 1])) {
    const e = out.pop()!;
    out[out.length - 1] += e;
  }
  return out.filter(Boolean).slice(0, 3).join('-');
}

/* ---------------------------------------------------------------- the sound of a crowd (synthesised) */
function vol(s: any) {
  const d = Math.hypot(s.x - camera.position.x, s.z - camera.position.z);
  return Math.max(0, 1 - d / 80) * Math.min(1, 0.35 + FANS.list.length / FANS_CFG.cap);
}
let noiseB: AudioBuffer | null = null;
function noise(c: AudioContext) {
  if (!noiseB) {
    noiseB = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = noiseB.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseB;
}
const FORM: Record<string, [number, number]> = { A: [780, 1200], E: [520, 1850], I: [330, 2250], O: [520, 880], U: [340, 820], Y: [330, 2250] };
/** One shouted syllable from a dozen throats: detuned voices (men and women) through the syllable's vowel. */
function shout(c: AudioContext, out: AudioNode, at: number, dur: number, vowel: string, g: number, slide = 1.12) {
  const [f1, f2] = FORM[vowel] || FORM.A;
  const env = c.createGain();
  env.gain.setValueAtTime(0, at);
  env.gain.linearRampToValueAtTime(g, at + 0.04);
  env.gain.setValueAtTime(g * 0.85, at + dur * 0.6);
  env.gain.exponentialRampToValueAtTime(0.001, at + dur);
  const b1 = c.createBiquadFilter(),
    b2 = c.createBiquadFilter();
  b1.type = b2.type = 'bandpass';
  b1.frequency.value = f1;
  b2.frequency.value = f2;
  b1.Q.value = 4;
  b2.Q.value = 5;
  const g2 = c.createGain();
  g2.gain.value = 0.5;
  b1.connect(env);
  b2.connect(g2).connect(env);
  env.connect(out);
  for (let i = 0; i < 9; i++) {
    const o = c.createOscillator();
    o.type = 'sawtooth';
    const f0 = (i % 3 === 0 ? 210 : 125) * (0.9 + Math.random() * 0.25);
    const st = at + Math.random() * 0.05;
    o.frequency.setValueAtTime(f0, st);
    o.frequency.linearRampToValueAtTime(f0 * slide, st + dur * 0.5);
    o.frequency.linearRampToValueAtTime(f0 * (slide > 1 ? 0.95 : 0.85), st + dur);
    o.connect(b1);
    o.connect(b2);
    o.start(st);
    o.stop(at + dur + 0.05);
  }
  // breath and grit
  const n = c.createBufferSource();
  n.buffer = noise(c);
  const nf = c.createBiquadFilter();
  nf.type = 'bandpass';
  nf.frequency.value = f2;
  nf.Q.value = 1.2;
  const ng = c.createGain();
  ng.gain.value = 0.18;
  n.connect(nf).connect(ng).connect(env);
  n.start(at, Math.random());
  n.stop(at + dur + 0.05);
}
function clap(c: AudioContext, out: AudioNode, at: number, g: number) {
  for (let i = 0; i < 6; i++) {
    const n = c.createBufferSource();
    n.buffer = noise(c);
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1100 + Math.random() * 900;
    f.Q.value = 1.5;
    const e = c.createGain();
    const st = at + Math.random() * 0.04;
    e.gain.setValueAtTime(g, st);
    e.gain.exponentialRampToValueAtTime(0.001, st + 0.09);
    n.connect(f).connect(e).connect(out);
    n.start(st, Math.random());
    n.stop(st + 0.12);
  }
}
function master(c: AudioContext, v: number) {
  const m = c.createGain();
  m.gain.value = v;
  m.connect(gameAudioOutput(c));
  return m;
}
// Short public-domain recordings of actual voices, not synthesized vowel/noise.
// Load on first use and discard late results after the crowd changes mood.
const crowdBuffers: Record<string, Promise<AudioBuffer>> = {};
let crowdSources: AudioBufferSourceNode[] = [];
let crowdGeneration = 0;
function stopCrowdAudio() {
  crowdGeneration++;
  for (const source of crowdSources) { try { source.stop(); } catch (_) {} }
  crowdSources = [];
}
function playCrowd(s: any, kind: 'yay' | 'boo') {
  stopCrowdAudio();
  const generation = crowdGeneration;
  const volume = vol(s);
  const c = volume > 0.02 ? sfxCtx() : null;
  if (!c) return;
  const expectedMood = FANS.mood;
  const names = kind === 'yay' ? ['yay', 'crowd-cheer'] : ['boo', 'crowd-boo'];
  const load = (name: string) => {
    if (!crowdBuffers[name]) {
      crowdBuffers[name] = fetch(`${import.meta.env.BASE_URL}assets/audio/crowd/${name}.mp3`)
        .then(r => { if (!r.ok) throw new Error('crowd audio unavailable'); return r.arrayBuffer(); })
        .then(b => c.decodeAudioData(b))
        .catch(e => { delete crowdBuffers[name]; throw e; });
    }
    return crowdBuffers[name];
  };
  Promise.all(names.map(load)).then(buffers => {
    if (generation !== crowdGeneration || FANS.star !== s || FANS.mood !== expectedMood || !FANS.list.length) return;
    // Both recordings start together: intelligible voices in front and a real crowd behind.
    const at = c.currentTime + 0.02;
    buffers.forEach((buffer, i) => {
      const source = c.createBufferSource(), gain = c.createGain();
      source.buffer = buffer;
      gain.gain.value = (i === 0 ? 0.36 : 0.24) * vol(s);
      source.connect(gain).connect(gameAudioOutput(c));
      crowdSources.push(source);
      source.onended = () => { crowdSources = crowdSources.filter(x => x !== source); };
      source.start(at);
    });
  }).catch(() => {});
}
function chant(s: any) {
  FANS.lastWord = 'YAY!';
  playCrowd(s, 'yay');
}
function boo(s: any) { playCrowd(s, 'boo'); }
function roar(s: any, _len: number) { playCrowd(s, 'yay'); }
/** The crowd breaks and runs: a burst of screams. */
function scream(s: any) {
  const v = vol(s);
  const c = v > 0.02 ? sfxCtx() : null;
  if (!c) return;
  const out = master(c, 0.4 * v);
  const at = c.currentTime + 0.03;
  for (let i = 0; i < 4; i++) shout(c, out, at + i * 0.12, 0.55, i % 2 ? 'A' : 'E', 0.35, 1.5);
}
export const FANS_DEBUG = { FANS, chantWord };
