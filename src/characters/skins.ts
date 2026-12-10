// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { clamp } from '../core/util';
/* ================= characters ================= */
export const HEADS = ['Bare', 'Helmet', 'Mask', 'Horns', 'Hood', 'Halo'],
  CAPES = ['None', 'Short', 'Long'],
  BUILDS = ['Slim', 'Standard', 'Heavy'],
  EMBS = ['Bolt', 'Star', 'Skull', 'Eye', 'Flame', 'Shield'];
export const TONES = ['#f2d0b0', '#e0ac84', '#c68a62', '#a06a47', '#7a4a31', '#4e2f20'];
export const HERO_P = [
  { n: 'Aegis', su: '#2f7fe0', ac: '#f1f5fb', gl: '#7fe3ff' },
  { n: 'Solar', su: '#e8e4d6', ac: '#e7a622', gl: '#ffd25e' },
  { n: 'Verdant', su: '#1f2a2a', ac: '#47b05b', gl: '#9dff7a' },
  { n: 'Titan', su: '#6d7683', ac: '#f08a2a', gl: '#ffe0a8' },
  { n: 'Aurora', su: '#6b4bd6', ac: '#f4eefc', gl: '#ff8fe4' },
  { n: 'Sentinel', su: '#1c2f54', ac: '#c4cfe0', gl: '#5db5ff' },
];
export const VILL_P = [
  { n: 'Ember', su: '#b3261b', ac: '#16181f', gl: '#ff7a2b' },
  { n: 'Venom', su: '#2a1646', ac: '#0e0e12', gl: '#79ff5c' },
  { n: 'Wraith', su: '#15171d', ac: '#9aa3b5', gl: '#e9eef8' },
  { n: 'Onyx', su: '#0f1014', ac: '#c79a2b', gl: '#ffd25e' },
  { n: 'Crimson', su: '#5c0f1a', ac: '#7c8696', gl: '#ff4b5c' },
  { n: 'Toxic', su: '#1b3b2b', ac: '#d6e24a', gl: '#c8ff3c' },
];
export function defaultSkin(side) {
  const p = (side === 'h' ? HERO_P : VILL_P)[0];
  return {
    su: p.su,
    ac: p.ac,
    gl: p.gl,
    tn: TONES[1],
    hg: side === 'h' ? 1 : 2,
    cp: 1,
    bd: 1,
    em: side === 'h' ? 0 : 2,
  };
}
export const HEX = /^#[0-9a-f]{6}$/i;
export function cleanSkin(s, side) {
  const d = defaultSkin(side);
  if (!s || typeof s !== 'object') return d;
  const o: any = {};
  for (const k of ['su', 'ac', 'gl', 'tn']) o[k] = typeof s[k] === 'string' && HEX.test(s[k]) ? s[k] : d[k];
  o.hg = clamp(s.hg | 0, 0, 5);
  o.cp = clamp(s.cp | 0, 0, 2);
  o.bd = clamp(s.bd | 0, 0, 2);
  o.em = clamp(s.em | 0, 0, 5);
  return o;
}
