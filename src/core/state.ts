// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { defaultSkin } from '../characters/skins';
/* ================= world state ================= */
export const S = {
  mode: 'loading',
  view: 'city',
  entered: false,
  skinSet: false,
  side: 'h',
  kills: 0,
  deaths: 0,
  ctl: 0,
  round: 1,
  tallyH: 0,
  tallyV: 0,
  roundEnd: 0,
  hitstop: 0,
  shake: 0,
  time: 0,
  name: '',
  /** City War is running (the authority owns health, downs and control). */
  cw: false,
  skin: defaultSkin('h'),
  camOverride: null as null | { p: any; t: any },
  /** the vehicle showroom is open (src/showroom): it takes the keys, the pointer and the screen */
  showroom: false,
};
export let player = null;
export function shake(a) {
  S.shake = Math.max(S.shake, a);
}
/* camera orbit and queued attack (were top-level lets in the prototype; objects so any module can update them) */
export const cam = { yaw: Math.PI * 0.5, pitch: 0.34, dist: 6.8, orbit: 0.6 };
export const input = { aim: null as null | string };
export function setPlayer(p) {
  player = p;
  return p;
}
