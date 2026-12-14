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
import { LADDER } from '../conflict/comeback';
import { homeStats, renderHome, renderMissions, wireHome } from './play-ui';
import { PLAY, setPlayMode } from '../conflict/citywar';
import { AFTER_ENTER } from './menu';
import { openShowroom } from '../showroom/showroom';
import { openLoadout } from '../conflict/gunplay';
import { SOLOV } from './solo-ui';
import { GFX } from '../globe/globe';
import './cine';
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
  $('cFaction').textContent = S.side === 'h' ? 'Save' : 'Destroy';
  $('cFaction').className = 'cfac ' + S.side;
  $('cName').textContent = S.name || 'Rookie';
  $('hAv').textContent = (S.name || '?').trim().charAt(0).toUpperCase() || '?';
  $('hAv').className = 'hav ' + S.side;
  renderHub();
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
    st.textContent = C[3] === 'battle' ? 'Live' : 'Soon';
    row.appendChild(nm);
    row.appendChild(st);
    box.appendChild(row);
  }
  $('cPlay').textContent = S.entered ? 'Resume' : 'Free roam';
  renderHome();
  const go = document.querySelector('#cQuickGo span');
  if (go) go.textContent = (PLAY.eff() === 'live' ? 'Live · ' : 'Solo · ') + go.textContent;
}
/** The hub (DLS-style tiles): the two ways to play as the two big cards, money and stars, today's plays, and the
 *  one-line status of everything else. Every number shown comes from the game's own state. */
const starRow = (n: number) => '<i class="on">★</i>'.repeat(n) + '<i>★</i>'.repeat(5 - n);
function untilReset() {
  const s = 86400 - (Math.floor(Date.now() / 1000) % 86400);
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}
function renderHub() {
  const st = homeStats();
  const rank = Math.min(5, Math.round((LADDER.filter((g) => g.at <= st.stars).length / LADDER.length) * 5));
  $('hStarN').textContent = String(st.stars);
  $('hCash').hidden = st.cash === null;
  if (st.cash !== null) $('hCashN').textContent = Math.round(st.cash).toLocaleString('en-US');
  $('hRank').innerHTML = starRow(rank);
  $('sStars').innerHTML = starRow(rank);
  $('sName').textContent = S.name || 'Rookie';
  $('sCash').textContent = st.cash === null ? '–' : '$' + Math.round(st.cash).toLocaleString('en-US');
  $('sCars').textContent = st.garage === null ? '–' : String(st.garage);
  $('sToday').textContent = String(st.today);
  $('hReset').textContent = untilReset();
  $('hReset2').textContent = 'New plays in ' + untilReset();
  const live = PLAY.canLive();
  const eff = PLAY.eff();
  for (const b of Array.from(document.querySelectorAll<HTMLElement>('.hmode'))) {
    const on = b.dataset.m === eff;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  }
  ($('mLive') as HTMLButtonElement).disabled = !live;
  const v = CW.link && CW.link.kind === 'server' ? CW.link.v : null;
  const ps = v ? Object.values<any>(v.players || {}).filter((p) => p.online) : [];
  const resume = (m: string) => (S.entered && eff === m ? 'Resume · ' : '');
  $('mLiveM').textContent = !live
    ? 'Not available in this build'
    : CW.link && CW.link.kind === 'local' && PLAY.mode === 'live'
      ? 'Server unreachable · playing solo for now'
      : resume('live') +
        (v ? `${ps.filter((p) => p.side === 'h').length} Heroes · ${ps.filter((p) => p.side !== 'h').length} Destroyers online` : 'Your side against the whole world');
  $('mSoloM').textContent = resume('solo') + 'Your life, your money · saved on this device';
  const w = WARV.war;
  $('lH').textContent = w ? fmtN(w.h) : '–';
  $('lV').textContent = w ? fmtN(w.v) : '–';
  $('lBar').style.width = Math.round(heroShare(w) * 100) + '%';
  const c = v ? v.city.control : null;
  $('lMid').textContent = c === null ? (w ? 'Global score' : 'Score loads when online') : 'Midtown ' + (c >= 30 ? 'held by Heroes' : c <= -30 ? 'held by Destroyers' : 'contested');
  const n = renderMissions($('hMis'), () => toCity());
  $('tMis').textContent = st.today + ' / 9 ★';
  $('tMisAll').textContent = n + ' plays';
  $('tGarN').textContent = st.garage === null ? '–' : String(st.garage);
  $('tGar').textContent = st.garage === null ? 'Cars & showroom' : st.garage === 1 ? 'car in your garage' : 'cars in your garage';
  $('tChrN').textContent = S.name || 'Rookie';
  ($('hPor') as HTMLImageElement).src = 'assets/abaddon/splash/' + (S.side === 'v' ? 'shadow' : 'vanguard') + '.webp';
  const live1 = CITIES.filter((C) => C[3] === 'battle').length;
  $('tCityN').textContent = String(live1);
  $('tWar').textContent = `${CITIES.length - live1} more coming`;
  $('tHis').textContent = WARV.history.length ? WARV.history.length + ' events' : 'The world so far';
  $('hProfile').innerHTML = [
    ['Callsign', S.name || 'Not set'],
    ['Side', S.side === 'h' ? 'Save the World' : 'Destroy the World'],
    ['Playing', eff === 'live' ? 'Live' : 'Solo'],
    ['Cash', st.cash === null ? '–' : '$' + Math.round(st.cash).toLocaleString('en-US')],
    ['Stars', String(st.stars)],
  ]
    .map(([k, x]) => `<div><span>${k}</span><b>${String(x).replace(/[<>&]/g, '')}</b></div>`)
    .join('');
}
/** Leave the hub for the city, then do what was asked there (open the garage, the armory, start a play). */
function toCity(after?: () => void) {
  if (after) {
    if (S.entered) setTimeout(after, 250);
    else AFTER_ENTER.push(after);
  }
  $('cPlay').click();
}
// The two big cards are the two ways in: tap one to play that way (DLS: Career / Dream League Live)
for (const b of Array.from(document.querySelectorAll<HTMLElement>('.hmode')))
  b.addEventListener('click', () => {
    setPlayMode(b.dataset.m as 'solo' | 'live');
    renderCommand();
    $('cPlay').click();
  });
document.querySelector('[data-go="garage"]')?.addEventListener('click', () => toCity(() => openShowroom('garage')));
document.querySelector('[data-go="armory"]')?.addEventListener('click', () => toCity(() => openLoadout()));
$('hEdit').addEventListener('click', () => $('cChar').click());
setInterval(() => {
  if (!$('command').hidden) renderHub();
}, 2000);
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
  } else startFlyover(false, S.skinSet);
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
  $('cWar').hidden = !w; // no war data (offline / no server): no empty bar
  $('cWarH').textContent = w ? fmtN(w.h) : '–';
  $('cWarV').textContent = w ? fmtN(w.v) : '–';
  $('cBattleBar').style.width = Math.round(heroShare(w) * 100) + '%';
  if (w) GFX.doom = 1 - heroShare(w); // the planet cracks as far as the Destroyers are winning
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
    ? 'Offline build: progress stays on this device.'
    : signedIn()
      ? 'Signed in. Progress follows you to any device.'
      : 'Guest. Your points count now. Create an account from the menu to keep progress on any device.';
}
WARV.listeners.push(() => {
  if (!$('command').hidden) renderWar();
});
$('worldBtn').addEventListener('click', () => openCommand());
