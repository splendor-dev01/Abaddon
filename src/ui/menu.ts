// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { FLY_HOOK } from '../core/hooks';
import { camTarget } from '../camera/camera';
import {
  BODIES,
  BUILDS,
  CAPES,
  EMBS,
  HEADS,
  HERO_P,
  SET_NAMES,
  TONES,
  VILL_P,
  cleanSkin,
  STREET_SET,
  FACTION_SET,
  DUO_SET,
  HAIR_STYLES,
  defaultSkin,
} from '../characters/skins';
import { resetBots, spawnPt } from '../combat/ai';
import { attachRig, cleanName } from '../combat/fighters';
import { cv } from '../core/renderer';
import { S, cam, player } from '../core/state';
import { $ } from '../core/util';
import { TS } from '../data/nyc';
import { netSkin, netStart } from '../net/multiplayer';
import { feedL, feedLine } from './hud';
/* ================= menu / wardrobe ================= */
export let menuMode = 'start';
export function swatch(p) {
  return (
    '<div class="dots"><i style="background:' +
    p.su +
    '"></i><i style="background:' +
    p.ac +
    '"></i><i style="background:' +
    p.gl +
    '"></i></div>'
  );
}
export function segBuild(id, labels, key) {
  const el = $(id);
  el.textContent = '';
  labels.forEach((l, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = l;
    b.setAttribute('aria-pressed', S.skin[key] === i ? 'true' : 'false');
    b.addEventListener('click', () => {
      S.skin[key] = i;
      if (key === 'gd') S.skin.gx = 1;
      refreshMenu(true);
    });
    el.appendChild(b);
  });
}
export function refreshMenu(rebuild) {
  const side = S.side;
  document.body.classList.toggle('vil', side === 'v');
  $('sideH').setAttribute('aria-pressed', side === 'h');
  $('sideV').setAttribute('aria-pressed', side === 'v');
  const P = side === 'h' ? HERO_P : VILL_P,
    pr = $('presets');
  pr.textContent = '';
  // colourways bought at a clothing store (stores-ui.ts) come after the faction presets
  [...P, ...(((S as any).ownLooks || []) as any[]).map((l) => ({ n: l.name, su: l.su, ac: l.ac, gl: l.gl, own: 1 }))].forEach((p: any) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'preset' + (p.own ? ' bought' : '');
    b.innerHTML = swatch(p) + '<span></span>';
    b.lastChild.textContent = p.n;
    b.setAttribute('aria-pressed', S.skin.su === p.su && S.skin.ac === p.ac && S.skin.gl === p.gl ? 'true' : 'false');
    b.addEventListener('click', () => {
      S.skin.su = p.su;
      S.skin.ac = p.ac;
      S.skin.gl = p.gl;
      refreshMenu(true);
    });
    pr.appendChild(b);
  });
  $('cSu').value = S.skin.su;
  $('cAc').value = S.skin.ac;
  $('cGl').value = S.skin.gl;
  const tn = $('tones');
  tn.textContent = '';
  TONES.forEach((t) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tone';
    b.style.background = t;
    b.setAttribute('aria-label', 'Skin tone');
    b.setAttribute('aria-pressed', S.skin.tn === t ? 'true' : 'false');
    b.addEventListener('click', () => {
      S.skin.tn = t;
      refreshMenu(true);
    });
    tn.appendChild(b);
  });
  segBuild('segSet', SET_NAMES, 'sk');
  segBuild('segBody', BODIES, 'gd');
  segBuild('segHair', HAIR_STYLES[S.skin.gd === 1 ? 1 : 0], 'hr');
  segBuild('segHead', HEADS, 'hg');
  segBuild('segCape', CAPES, 'cp');
  segBuild('segBuild', BUILDS, 'bd');
  segBuild('segEmb', EMBS, 'em');
  // the Streetwear set has its own hair and photographed skin: these controls only change the armour sets
  const street = S.skin.sk === STREET_SET;
  $('setNote').hidden = !street;
  // the faction armour is a fixed design: none of the colour or armour options apply to it, so they are not shown
  const faction = S.skin.sk === FACTION_SET;
  const duo = S.skin.sk === DUO_SET;
  $('custom').hidden = faction || duo;
  $('factNote').hidden = !faction;
  $('duoNote').hidden = !duo;
  $('segHair').hidden = $('hairH').hidden = !street;
  for (const id of ['tones', 'segHead', 'segCape'])
    for (const b of $(id).querySelectorAll('button')) (b as HTMLButtonElement).disabled = street;
  if (rebuild && player) {
    player.skin = cleanSkin(S.skin, side);
    player.side = side;
    attachRig(player);
  }
}
for (const [id, k] of [
  ['cSu', 'su'],
  ['cAc', 'ac'],
  ['cGl', 'gl'],
])
  $(id).addEventListener('input', (e) => {
    S.skin[k] = e.target.value;
    if (player) {
      player.skin = cleanSkin(S.skin, S.side);
      attachRig(player);
    }
  });
$('sideH').addEventListener('click', () => {
  if (menuMode !== 'start') return;
  S.side = 'h';
  S.skin = Object.assign(defaultSkin('h'), { tn: S.skin.tn, bd: S.skin.bd }, S.skin.gx ? { gd: S.skin.gd, gx: 1 } : {});
  refreshMenu(true);
});
$('sideV').addEventListener('click', () => {
  if (menuMode !== 'start') return;
  S.side = 'v';
  S.skin = Object.assign(defaultSkin('v'), { tn: S.skin.tn, bd: S.skin.bd }, S.skin.gx ? { gd: S.skin.gd, gx: 1 } : {});
  refreshMenu(true);
});
export function saveProfile() {
  try {
    localStorage.setItem('faultline.nyc.v1', JSON.stringify({ side: S.side, name: S.name, skin: { ...S.skin, v: 4 } }));
  } catch (e) {}
}
export function loadProfile() {
  try {
    const o = JSON.parse(localStorage.getItem('faultline.nyc.v1') || 'null');
    if (o && (o.side === 'h' || o.side === 'v')) {
      S.side = o.side;
      S.name = cleanName(o.name);
      S.skin = cleanSkin(o.skin, o.side);
      // profiles saved before the realistic Streetwear set existed (2026-12-11) move to it once; the armour sets
      // stay available in the wardrobe
      // profiles saved before the Hero and Destroyer existed (2026-12-12) move to them once; every other set stays
      // available in the wardrobe
      if (!o.skin || (o.skin.v !== 3 && o.skin.v !== 4)) S.skin.sk = FACTION_SET;
      // profiles from before the Body choice applied to them (2026-12-12): their faction's own gender, once
      if (!o.skin || o.skin.v !== 4) Object.assign(S.skin, { gd: o.side === 'v' ? 1 : 0, gx: 0 });
      S.skinSet = true;
    }
  } catch (e) {}
}
/** Things the home screen asked for, done once the player is in the city (open the garage, the armory, a play). */
export const AFTER_ENTER: (() => void)[] = [];
export function enterCity() {
  S.name = cleanName($('callsign').value) || S.name || 'Rookie-' + (1000 + Math.floor(Math.random() * 9000));
  S.skin = cleanSkin(S.skin, S.side);
  saveProfile();
  player.name = S.name;
  player.side = S.side;
  player.skin = S.skin;
  player.hp = player.max = 140;
  player.active = true;
  player.dead = 0;
  attachRig(player);
  const p = spawnPt(S.side, true);
  player.x = p.x;
  player.z = p.z;
  player.yaw = Math.atan2(TS.x - p.x, TS.z - p.z);
  player.vx = player.vz = 0;
  player.inv = 2;
  cam.yaw = player.yaw + Math.PI;
  camTarget.set(player.x, 1.5, player.z);
  S.mode = 'play';
  S.view = 'city';
  S.entered = true;
  menuMode = 'play';
  $('menu').hidden = true;
  $('hud').hidden = false;
  $('abaddon-hud').hidden = false;
  $('banner').hidden = true;
  S.ctl = 0;
  S.round = 1;
  S.tallyH = S.tallyV = 0;
  S.roundEnd = 0;
  S.kills = S.deaths = 0;
  resetBots(S.side, 7, 8);
  $('pName').textContent = S.name;
  $('pName').className = 'nm ' + S.side;
  feedL.length = 0;
  feedLine(S.name + ' entered Midtown', S.side);
  netStart();
  setTimeout(() => {
    $('hint').style.opacity = '0';
  }, 14000);
  cv.focus();
  for (const f of AFTER_ENTER.splice(0)) setTimeout(f, 300);
}
FLY_HOOK.enter = enterCity;
export function openWardrobe() {
  if (S.mode !== 'play') return;
  S.mode = 'wardrobe';
  menuMode = 'wardrobe';
  if (document.pointerLockElement) document.exitPointerLock();
  $('menu').hidden = false;
  $('mTitle').textContent = 'Wardrobe';
  $('mTag').textContent = 'Change your look. It updates live.';
  $('goBtn').textContent = 'Back to the fight';
  $('sideH').disabled = $('sideV').disabled = true;
  $('callsign').parentNode && 0;
  $('mNote').textContent = 'Your side is locked once you enter the city.';
  $('callsign').value = S.name;
  refreshMenu(false);
}
export function closeWardrobe() {
  S.skin = cleanSkin(S.skin, S.side);
  S.name = cleanName($('callsign').value) || S.name;
  player.name = S.name;
  attachRig(player);
  $('pName').textContent = S.name;
  saveProfile();
  S.mode = 'play';
  $('menu').hidden = true;
  netSkin();
  cv.focus();
}
$('goBtn').addEventListener('click', () => {
  if (menuMode === 'start') enterCity();
  else closeWardrobe();
});
$('wardBtn').addEventListener('click', openWardrobe);
export function setMenuMode(m) {
  menuMode = m;
}
