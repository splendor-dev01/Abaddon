// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { spawnPt } from '../combat/ai';
import { FAULT_C } from '../combat/effects';
import { FIGHTERS } from '../combat/fighters';
import { scene } from '../core/renderer';
import { S, player } from '../core/state';
import { $, HERO, VILL, clamp } from '../core/util';
import { TS } from '../data/nyc';
import { CTRL_R } from '../world/coreMarker';
import { hxFeed } from './hud2';
/* ================= HUD ================= */
export const kfEl = $('kf');
export const feedL = [];
export function feedLine(t, side) {
  feedL.unshift({ t, side, at: performance.now() });
  if (feedL.length > 5) feedL.pop();
  renderFeed();
  hxFeed(t, side);
}
export function renderFeed() {
  kfEl.textContent = '';
  for (const l of feedL) {
    const li = document.createElement('li');
    li.className = l.side || '';
    li.textContent = l.t;
    kfEl.appendChild(li);
  }
}
export const ZIG = [0, 8, -6, 9, -5, 7, -8, 0];
export function drawFault(x) {
  x = clamp(x, 12, 988);
  let d = '',
    l = '';
  for (let k = 0; k < ZIG.length; k++) {
    const y = (k * 22) / 7,
      px = x + ZIG[k];
    d += (k ? 'L' : 'M') + px.toFixed(1) + ' ' + y.toFixed(1);
    l += (k ? 'L' : 'M') + px.toFixed(1) + ' ' + y.toFixed(1);
  }
  $('fHero').setAttribute('d', 'M0 0L' + d.slice(1) + 'L0 22Z');
  $('fLine').setAttribute('d', l);
}
export let shownX = 500;
export const mini = $('mini'),
  mctx = mini.getContext('2d');
export function ctlColor() {
  return S.ctl > 8 ? HERO : S.ctl < -8 ? VILL : FAULT_C;
}
export function updHud(dt) {
  let nH = 0,
    nV = 0;
  for (const f of FIGHTERS) {
    if (f.active && f.dead <= 0 && Math.hypot(f.x - TS.x, f.z - TS.z) < CTRL_R && f.type !== 'civ') {
      const w = f.type === 'player' || f.type === 'remote' ? 2 : 1;
      if (f.side === 'h') nH += w;
      else nV += w;
    }
  }
  $('nH').textContent = nH;
  $('nV').textContent = nV;
  if (S.mode === 'play' && S.roundEnd <= 0 && !S.cw) {
    S.ctl = clamp(S.ctl + (nH - nV) * dt * 2.4, -100, 100);
    if (S.ctl >= 100) endRound('h');
    else if (S.ctl <= -100) endRound('v');
  }
  shownX += (((S.ctl + 100) / 200) * 1000 - shownX) * Math.min(1, dt * 5);
  drawFault(shownX);
  const mine = S.side;
  // City War writes its own objective and status lines (src/conflict/cwui.ts)
  if (!S.cw) $('objective').textContent =
    S.roundEnd > 0
      ? ''
      : mine === 'h'
        ? 'Hold Times Square. Push the line toward Team Save the World.'
        : 'Take Times Square. Push the line toward Team Destroy the World.';
  if (!S.cw) $('roundInfo').textContent = 'Round ' + S.round + ' · Save ' + S.tallyH + ' – ' + S.tallyV + ' Destroy';
  if (player) {
    $('hpBar').style.width = (player.hp / player.max) * 100 + '%';
    $('hpBar').style.background =
      player.hp / player.max > 0.5 ? '#7ee08a' : player.hp / player.max > 0.25 ? '#f2c14e' : '#ff5a4a';
    $('hpTxt').textContent = Math.ceil(player.hp) + ' / ' + player.max;
    const r = player.skillCd > 0;
    $('skTxt').textContent = r ? 'Skill ' + player.skillCd.toFixed(1) + 's' : 'Skill ready (E)';
    $('skBar').style.width = 100 - clamp(player.skillCd / 7, 0, 1) * 100 + '%';
  }
  const core = scene.userData;
}
export function endRound(w) {
  S.roundEnd = 7;
  if (w === 'h') S.tallyH++;
  else S.tallyV++;
  $('banner').hidden = false;
  $('bTitle').textContent = w === 'h' ? 'Team Save the World holds Times Square' : 'Team Destroy the World takes Times Square';
  $('bTitle').style.color = w === 'h' ? HERO : VILL;
  $('bSub').textContent =
    w === S.side
      ? 'Your side holds Times Square. Next round starts in a moment.'
      : 'Times Square fell. Next round starts in a moment.';
  feedLine(w === 'h' ? 'Team Save the World took Times Square' : 'Team Destroy the World took Times Square', w);
}
export function newRound() {
  S.roundEnd = 0;
  S.ctl = 0;
  S.round++;
  $('banner').hidden = true;
  for (const f of FIGHTERS) {
    if (f.type === 'remote') continue;
    f.hp = f.max;
    f.dead = 0;
    f.atk = null;
    f.hurt = 0;
    if (f.type === 'bot') {
      const p = spawnPt(f.side, false);
      f.x = p.x;
      f.z = p.z;
    } else if (f.type === 'player' && f.active) {
      const p = spawnPt(f.side, true);
      f.x = p.x;
      f.z = p.z;
      f.inv = 2;
    }
  }
  $('downMsg').hidden = true;
}
