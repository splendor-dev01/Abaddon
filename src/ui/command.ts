// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { startFlyover } from '../camera/flyover';
import { defaultSkin } from '../characters/skins';
import { cv } from '../core/renderer';
import { S } from '../core/state';
import { $ } from '../core/util';
import { CITIES, gT, setGlobeClock } from '../globe/globe';
import { openWardrobe, saveProfile } from './menu';
export function showChoose() {
  S.mode = 'choose';
  $('intro').hidden = true;
  $('choose').hidden = false;
}
$('skip').addEventListener('click', () => {
  setGlobeClock(Math.max(gT, 8));
  showChoose();
});
export function pickFaction(side) {
  if (S.side !== side || !S.skinSet) {
    S.side = side;
    S.skin = defaultSkin(side);
  }
  S.skinSet = true;
  try {
    localStorage.setItem('faultline.nyc.seen', '1');
  } catch (e) {}
  saveProfile();
  $('choose').hidden = true;
  openCommand();
}
$('joinH').addEventListener('click', () => pickFaction('h'));
$('joinV').addEventListener('click', () => pickFaction('v'));
export function openCommand() {
  S.mode = 'command';
  S.view = 'globe';
  $('command').hidden = false;
  $('hud').hidden = true;
  $('abaddon-hud').hidden = true;
  $('menu').hidden = true;
  renderCommand();
  if (document.pointerLockElement) document.exitPointerLock();
}
export function renderCommand() {
  document.body.classList.toggle('vil', S.side === 'v');
  $('cFaction').textContent = S.side === 'h' ? 'Save the World' : 'Destroy the World';
  $('cFaction').className = 'cfac ' + S.side;
  $('cName').textContent = S.name ? 'Callsign ' + S.name : 'No callsign yet';
  const hp = Math.round((S.ctl + 100) / 2);
  $('cBattle').textContent = 'Save the World ' + hp + '% · Destroy the World ' + (100 - hp) + '%';
  $('cBattleBar').style.width = hp + '%';
  const box = $('cCities');
  box.textContent = '';
  let country = '';
  for (const C of CITIES) {
    if (C[4] !== country) {
      country = C[4];
      const h = document.createElement('h4');
      h.textContent = country;
      box.appendChild(h);
    }
    const row = document.createElement('div');
    row.className = 'city' + (C[3] === 'battle' ? ' live' : '');
    const nm = document.createElement('b');
    nm.textContent = C[0];
    const st = document.createElement('span');
    st.textContent = C[3] === 'battle' ? 'Midtown Manhattan · playable now' : 'Planned expansion';
    row.appendChild(nm);
    row.appendChild(st);
    box.appendChild(row);
  }
  $('cPlay').textContent = S.entered ? 'Resume the fight' : 'Enter New York';
}
$('cPlay').addEventListener('click', () => {
  $('command').hidden = true;
  if (S.entered) {
    S.mode = 'play';
    S.view = 'city';
    $('hud').hidden = false;
    $('abaddon-hud').hidden = false;
    cv.focus();
  } else startFlyover();
});
$('cChar').addEventListener('click', () => {
  $('command').hidden = true;
  if (S.entered) {
    S.view = 'city';
    S.mode = 'play';
    openWardrobe();
  } else startFlyover(true);
});
$('worldBtn').addEventListener('click', () => openCommand());
