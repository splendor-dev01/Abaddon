// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { startFlyover } from '../camera/flyover';
import { LOBBY } from '../core/hooks';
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
import { PL, homeStats, renderHome, renderMissions, wireHome } from './play-ui';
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
  LOBBY.cover = true;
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
  const feat = document.querySelector('#cQuick .pl-feat');
  $('hFeat').innerHTML = feat ? feat.innerHTML : '';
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
  // the next reward on the star ladder (src/conflict/comeback.ts): what it is and how far you are
  const nx = LADDER.find((g) => g.at > st.stars);
  const prev = [...LADDER].reverse().find((g) => g.at <= st.stars);
  const from = prev ? prev.at : 0;
  $('hNextN').textContent = nx ? nx.name : 'Ladder complete';
  $('hNextS').textContent = nx ? `${st.stars} / ${nx.at} ★` : `${st.stars} ★`;
  ($('hNextBar') as HTMLElement).style.width = (nx ? Math.max(4, ((st.stars - from) / (nx.at - from)) * 100) : 100).toFixed(1) + '%';
  $('hReset').textContent = untilReset();
  const live = PLAY.canLive();
  const eff = PLAY.eff();
  for (const b of Array.from(document.querySelectorAll<HTMLElement>('.hmode'))) {
    const on = b.dataset.m === eff;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  }
  document.body.classList.toggle('hub-live', eff === 'live');
  ($('mLive') as HTMLButtonElement).disabled = !live;
  const v = CW.link && CW.link.kind === 'server' ? CW.link.v : null;
  const ps = v ? Object.values<any>(v.players || {}).filter((p) => p.online) : [];
  $('mLiveM').textContent = !live
    ? 'Not in this build'
    : CW.link && CW.link.kind === 'local' && PLAY.mode === 'live'
      ? 'Offline · solo for now'
      : v
        ? `${fmtN(ps.length)} online`
        : 'World war';
  $('mSoloM').textContent = 'Your city';
  // the side plates: which side is yours, and (live only) how many of each are online right now
  const humans = ps.filter((p) => !p.bot);
  $('plHm').textContent = v ? `${fmtN(humans.filter((p) => p.side === 'h').length)} online` : 'Heroes';
  $('plVm').textContent = v ? `${fmtN(humans.filter((p) => p.side === 'v').length)} online` : 'Destroyers';
  $('plH').classList.toggle('you', S.side === 'h');
  $('plV').classList.toggle('you', S.side === 'v');
  const n = renderMissions($('hMis'), () => toCity());
  $('tMis').textContent = `${n} plays · ${st.today}/9 ★ today`;
  $('tGar').textContent = st.garage === null ? 'Cars & showroom' : st.garage + (st.garage === 1 ? ' car' : ' cars');
  const w = WARV.war;
  const live1 = CITIES.filter((C) => C[3] === 'battle').length;
  $('tWar').textContent = w ? `${fmtN(w.h)} – ${fmtN(w.v)}` : `${live1} city at war`;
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
// Campaign entry is separate from the city. The campaign authority is not connected yet:
// use unknown progress rather than inventing a fresh account or allowing unvalidated starts.
let campaignOpening = false;
let practiceOpening = false;
let campaignUI: { update(p: import('../solo-operations/campaign-ui').CampaignProgress | null): void; setStatus(s: string): void; dispose(): void } | null = null;
let campaignAbort: AbortController | null = null;
let campaignGeneration = 0;
function closeCampaign() {
  campaignGeneration++; campaignAbort?.abort(); campaignAbort = null;
  removeEventListener('abaddon-account', reloadCampaignProgress);
  campaignUI?.dispose(); campaignUI = null;
}
async function reloadCampaignProgress() {
  const ui = campaignUI; if (!ui) return;
  const generation = ++campaignGeneration;
  campaignAbort?.abort(); const controller = campaignAbort = new AbortController();
  ui.update(null); ui.setStatus(signedIn() ? 'Loading campaign progress…' : 'Sign in to load campaign progress.');
  if (!signedIn()) return;
  try {
    const { fetchCampaignProgress } = await import('../solo-operations/campaign-client');
    const progress = await fetchCampaignProgress(controller.signal);
    if (campaignGeneration !== generation || campaignUI !== ui) return;
    ui.update(progress); ui.setStatus('');
  } catch (error) {
    if (campaignGeneration !== generation || campaignUI !== ui || controller.signal.aborted) return;
    ui.setStatus(error instanceof Error ? error.message : 'Campaign progress is unavailable.');
  }
}
async function openSoloOperations() {
  if (campaignOpening || campaignUI) return;
  campaignOpening = true;
  const solo = $('mSolo') as HTMLButtonElement;
  solo.disabled = true;
  try {
    const { mountCampaignUI } = await import('../solo-operations/campaign-ui');
    if (S.mode !== 'command' || $('command').hidden) return;
    campaignUI = mountCampaignUI(document.body, {
      progress: null,
      onBack: () => {
        closeCampaign();
        $('command').hidden = false;
        (solo as HTMLButtonElement).focus();
      },
      onSoloCity: () => {
        closeCampaign();
        $('command').hidden = false; setPlayMode('solo'); renderCommand();
        $('cPlay').focus();
      },
      onStart: () => { /* no mission is released without a trusted mission authority */ },
      onPractice: async () => {
        if (practiceOpening || !campaignUI) return;
        practiceOpening = true;
        const ui = campaignUI;
        ui.setStatus('Loading offline practice…');
        try {
          const { launchPractice } = await import('../solo-operations/practice-mission');
          if (campaignUI !== ui) return;
          const operation = await launchPractice(() => {
            if (campaignUI === ui) { const el = document.querySelector<HTMLElement>('.ops'); if (el) el.style.display = ''; ui.setStatus(''); }
          });
          if (campaignUI !== ui) { operation.dispose(); return; }
          const el = document.querySelector<HTMLElement>('.ops'); if (el) el.style.display = 'none';
          ui.setStatus('');
        } catch (error) {
          console.error('Practice unavailable', error);
          if (campaignUI === ui) ui.setStatus('Practice could not be loaded. Please try again.');
        } finally { practiceOpening = false; }
      },
    });
    $('command').hidden = true;
    addEventListener('abaddon-account', reloadCampaignProgress);
    void reloadCampaignProgress();
    document.querySelector<HTMLButtonElement>('.ops-back')?.focus();
  } catch (error) {
    console.error('Campaign failed to open', error);
    alert('Solo Operations could not be opened. Please try again.');
  } finally { campaignOpening = false; solo.disabled = false; }
}
// Live selection remains unchanged; the Solo button now opens campaign selection instead of the city.
for (const b of Array.from(document.querySelectorAll<HTMLElement>('.hmode')))
  b.addEventListener('click', () => {
    if (b.dataset.m === 'solo') { void openSoloOperations(); return; }
    setPlayMode('live');
    renderCommand();
  });
// today's featured plays (the same three as on the Play button's list), straight into one
$('hFeat').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
  if (!b) return;
  PL.pending = b.dataset.id || '';
  toCity();
});
document.querySelector('[data-go="garage"]')?.addEventListener('click', () => toCity(() => openShowroom('garage')));
document.querySelector('[data-go="armory"]')?.addEventListener('click', () => toCity(() => openLoadout()));
$('hEdit').addEventListener('click', () => $('cChar').click());
setInterval(() => {
  if (!$('command').hidden) renderHub();
}, 2000);
wireHome(() => $('cPlay').click());
// lobby depth: the fighter and the word behind them drift against the pointer (mouse only)
$('command').addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  const el = $('command');
  el.style.setProperty('--px', ((e.clientX / innerWidth) * 2 - 1).toFixed(3));
  el.style.setProperty('--py', ((e.clientY / innerHeight) * 2 - 1).toFixed(3));
});
/** Embers and ash rising through the lobby: one small 2D canvas, ~60 particles, drawn only while the hub is open
 *  (stopped when it is hidden or motion is reduced). */
(function embers() {
  const c = $('hEmb') as HTMLCanvasElement;
  const g = c.getContext('2d');
  if (!g || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  type E = { x: number; y: number; v: number; s: number; w: number; p: number; r: boolean };
  let E: E[] = [];
  let W = 0,
    H = 0,
    last = 0;
  const spawn = (y?: number): E => ({ x: Math.random() * W, y: y ?? H + 10, v: 12 + Math.random() * 40, s: 0.6 + Math.random() * 1.8, w: Math.random() * 6.28, p: 0.4 + Math.random() * 1.2, r: Math.random() < 0.75 });
  const size = () => {
    const d = Math.min(devicePixelRatio || 1, 1.5);
    W = c.clientWidth;
    H = c.clientHeight;
    c.width = Math.round(W * d);
    c.height = Math.round(H * d);
    g.setTransform(d, 0, 0, d, 0, 0);
    E = Array.from({ length: W < 900 ? 36 : 60 }, () => spawn(Math.random() * H));
  };
  const tick = (t: number) => {
    requestAnimationFrame(tick);
    if ($('command').hidden || document.hidden) return (last = 0);
    if (!W || c.clientWidth !== W || c.clientHeight !== H) size();
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
    last = t;
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < E.length; i++) {
      const e = E[i];
      e.y -= e.v * dt;
      e.w += e.p * dt;
      e.x += Math.sin(e.w) * 14 * dt;
      if (e.y < -10) E[i] = spawn();
      const a = Math.min(1, e.y / H + 0.15) * (0.5 + 0.5 * Math.sin(e.w * 3));
      g.fillStyle = e.r ? `rgba(255,${120 + ((e.s * 40) | 0)},60,${(a * 0.85).toFixed(3)})` : `rgba(220,220,230,${(a * 0.35).toFixed(3)})`;
      g.beginPath();
      g.arc(e.x, e.y, e.s, 0, 6.283);
      g.fill();
    }
  };
  requestAnimationFrame(tick);
})();
/** A white flash as you leave the lobby for the city. */
function launchFlash() {
  const f = document.createElement('div');
  f.className = 'lflash';
  document.body.append(f);
  setTimeout(() => f.remove(), 700);
}
$('cPlay').addEventListener('click', () => {
  launchFlash();
  $('command').hidden = true;
  document.body.classList.remove('incmd');
  LOBBY.cover = false;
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
  LOBBY.cover = false;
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
