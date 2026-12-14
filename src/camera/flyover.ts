// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { FLY_HOOK } from '../core/hooks';
import { cleanSkin } from '../characters/skins';
import { attachRig } from '../combat/fighters';
import { camera, cv } from '../core/renderer';
import { S, cam, player } from '../core/state';
import { $, clamp, lerp, smooth } from '../core/util';
import { AW, BW, LL, TS } from '../data/nyc';
import { STAGE } from '../navigation/nav';
import { refreshMenu, setMenuMode } from '../ui/menu';
import { NODES } from '../world/streets';
/* flyover into the city */
export let fly = null;
let direct = false;
export function startFlyover(quick?, straight = false) {
  direct = straight && !!FLY_HOOK.enter;
  S.view = 'city';
  S.mode = 'flyover';
  placePreview();
  const p0 = LL(40.7525, -74.034);
  const end = { x: player.x + Math.sin(player.yaw) * 3.6, y: 1.5, z: player.z + Math.cos(player.yaw) * 3.6 };
  fly = {
    t: quick ? 6.9 : 0,
    dur: 7,
    P: [
      { x: p0.x, y: 430, z: p0.z },
      { x: TS.x - BW.x * 330 - AW.x * 120, y: 150, z: TS.z - BW.z * 330 - AW.z * 120 },
      { x: TS.x - BW.x * 40, y: 45, z: TS.z - BW.z * 40 },
      end,
    ],
    L: [
      { x: TS.x, y: 60, z: TS.z },
      { x: TS.x, y: 20, z: TS.z },
      { x: player.x, y: 1.2, z: player.z },
      { x: player.x, y: 1.1, z: player.z },
    ],
  };
  $('flyHint').hidden = false;
}
export function updFly(dt) {
  fly.t += dt;
  const u = clamp(fly.t / fly.dur, 0, 1),
    seg = Math.min(2, Math.floor(u * 3)),
    k = smooth(0, 1, u * 3 - seg);
  const a = fly.P[seg],
    b = fly.P[seg + 1],
    la = fly.L[seg],
    lb = fly.L[seg + 1];
  camera.position.set(lerp(a.x, b.x, k), lerp(a.y, b.y, k), lerp(a.z, b.z, k));
  camera.lookAt(lerp(la.x, lb.x, k), lerp(la.y, lb.y, k), lerp(la.z, lb.z, k));
  if (camera.view && camera.view.enabled) camera.clearViewOffset();
  if (u >= 1) {
    fly = null;
    $('flyHint').hidden = true;
    if (direct && FLY_HOOK.enter) FLY_HOOK.enter();
    else openBuilder();
  }
}
export function placePreview() {
  const l = STAGE[S.side];
  const n = NODES[l[0]];
  player.x = n.x;
  player.z = n.z;
  player.yaw = Math.atan2(TS.x - n.x, TS.z - n.z);
  player.side = S.side;
  player.skin = cleanSkin(S.skin, S.side);
  attachRig(player);
  cam.orbit = player.yaw + 0.6;
}
export function openBuilder() {
  S.mode = 'menu';
  setMenuMode('start');
  $('menu').hidden = false;
  $('mTitle').textContent = 'Your character';
  $('mTag').textContent = 'Build your look. You fight for ' + (S.side === 'h' ? 'Team Save the World' : 'Team Destroy the World') + '.';
  $('goBtn').textContent = 'Enter the city';
  $('sideH').disabled = $('sideV').disabled = true;
  $('callsign').value = S.name || '';
  refreshMenu(false);
}
cv.addEventListener('pointerdown', () => {
  if (S.mode === 'flyover' && fly) fly.t = fly.dur;
});
