// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { startFlyover } from '../camera/flyover';
import { defaultSkin } from '../characters/skins';
import { cv } from '../core/renderer';
import { S } from '../core/state';
import { $ } from '../core/util';
import { CITIES, gT, setGlobeClock } from '../globe/globe';
import { openWardrobe, saveProfile } from './menu';
import { WARV, ago, fetchWar, fmtN, heroShare } from '../conflict/warfront';
import { cwServerUrl, signedIn } from '../net/account';
import { CW } from '../conflict/citywar';
import { renderHome, wireHome } from './play-ui';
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
  // the home screen covers the city: nothing from the street (touch controls, the gun HUD, play strip) shows over it
  document.body.classList.add('incmd');
  $('command').hidden = false;
  $('hud').hidden = true;
  $('abaddon-hud').hidden = true;
  $('menu').hidden = true;
  renderCommand();
  fetchWar();
  if (document.pointerLockElement) document.exitPointerLock();
}
export function renderCommand() {
  document.body.classList.toggle('vil', S.side === 'v');
  $('cFaction').textContent = S.side === 'h' ? 'Save the World' : 'Destroy the World';
  $('cFaction').className = 'cfac ' + S.side;
  $('cName').textContent = S.name ? 'Callsign ' + S.name : 'No callsign yet';
  renderWar();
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
  renderHome();
}
wireHome(() => $('cPlay').click());
$('cPlay').addEventListener('click', () => {
  $('command').hidden = true;
  document.body.classList.remove('incmd');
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
  document.body.classList.remove('incmd');
  if (S.entered) {
    S.view = 'city';
    S.mode = 'play';
    openWardrobe();
  } else startFlyover(true);
});
const plural = (n: number, w: string) => fmtN(n) + ' ' + w + (n === 1 ? '' : 's');
/** The global war panel: live totals and history from the City War server (src/conflict/warfront.ts). */
function renderWar() {
  const w = WARV.war,
    st = WARV.state;
  $('cWarH').textContent = w ? fmtN(w.h) : '–';
  $('cWarV').textContent = w ? fmtN(w.v) : '–';
  $('cBattleBar').style.width = Math.round(heroShare(w) * 100) + '%';
  // Midtown, the one district in play: from the server's own state when connected, else the war summary
  const v = CW.link && CW.link.kind === 'server' ? CW.link.v : null;
  const mid = v ? (v.city.control >= 30 ? 'held by the Heroes' : v.city.control <= -30 ? 'held by the Destroyers' : 'contested') : '';
  $('cBattle').textContent =
    st === 'live' && w
      ? `Operations won: Heroes ${fmtN(w.ops.h)} · Destroyers ${fmtN(w.ops.v)} · ${plural(w.arrests, 'arrest')} · ${plural(w.escapes, 'escape')}` +
        (mid ? ` · Midtown ${mid}` : '') +
        (WARV.mine ? ` · You brought your side ${fmtN(WARV.mine)} points this session` : '')
      : st === 'solo'
        ? 'Solo play: the city war runs on this device against bots and does not count toward the global war.'
        : st === 'down'
          ? 'The war server could not be reached. The score will appear when it answers.'
          : 'Loading the war…';
  const ol = $('cHist');
  ol.textContent = '';
  const rows = WARV.history.slice(0, 8);
  if (!rows.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent =
      st === 'live' ? 'Nothing has happened yet. The first operation carried out or stopped on the server will be written here.' : 'History is kept by the war server.';
    ol.appendChild(li);
  }
  for (const r of rows) {
    const li = document.createElement('li');
    li.className = r.side || 'n';
    const b = document.createElement('b');
    b.textContent = r.title;
    const sm = document.createElement('small');
    sm.textContent = [ago(r.at), r.points ? '+' + r.points + ' points' : '', r.detail].filter(Boolean).join(' · ');
    li.appendChild(b);
    li.appendChild(sm);
    ol.appendChild(li);
  }
  $('cAcct').textContent = !cwServerUrl()
    ? 'Online play is off in this build: nothing is saved beyond this device.'
    : signedIn()
      ? 'Signed in: your money and stats are saved to your account and follow you to any device.'
      : 'You play as a guest: your points count for your side right away. Create an account from the menu (before entering) to keep your money and stats on any device; this browser’s guest progress moves to the account.';
}
WARV.listeners.push(() => {
  if (!$('command').hidden) renderWar();
});
$('worldBtn').addEventListener('click', () => openCommand());
