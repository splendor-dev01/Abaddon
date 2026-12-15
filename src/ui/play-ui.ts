// The come-back loop on screen (N16; rules in src/conflict/comeback.ts: the authority starts, measures, ends and pays
// every play, this only shows it):
//  - the home screen (command.ts): a big Play button that drops into today's featured play, the three featured plays,
//    stars and the next unlock, and what this session brought
//  - in the city: a strip at the top with the play, what to do and the clock (Quit); the objective pinned on the map
//  - the results card: stars, the measure, best, what it paid and unlocked, with Play again and Next
//  - rows in the Activities sheet
import { S, player } from '../core/state';
import { $ } from '../core/util';
import { CB, LADDER, PLAYS, TITLES, featuredFor, needOf, playDef, sideId, type PlayDef } from '../conflict/comeback';
import { DRIVE } from '../vehicles/drive';
import { MISSION } from './minimap';
import { SOLOV } from './solo-ui';

const send = (c: any) => DRIVE.send && DRIVE.send(c);
const vnow = () => SOLOV.now + (performance.now() / 1000 - SOLOV.at);
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const today = () => Math.floor((SOLOV.now ? vnow() : Date.now() / 1000) / 86400);
const STAR = '★';
const stars = (n: number) => `<span class="pl-st">${STAR.repeat(n)}<i>${STAR.repeat(3 - n)}</i></span>`;
const sideOf = () => (SOLOV.me ? SOLOV.me.side : (S as any).side === 'v' ? 'v' : 'h');

export const PL = {
  /** a play asked for before the city was ready (the home screen's Play button): '' = the authority picks */
  pending: null as null | string,
  /** where the current play's objective is (from the authority's start event) */
  where: null as null | { x: number; z: number; label: string },
  last: '' as string,
  /** this session: stars and cash when it began */
  sess: null as null | { stars: number; cash: number; n: number },
};
const KEY = 'abaddon.cb';
/** The last stars and unlocks seen, so the home screen can show them before the city loads. Display only. */
function saveSeen(st: any) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ stars: Number(st.stars) || 0, u: (st.cb && st.cb.u) || [], s: (st.cb && st.cb.s) || {}, d: (st.cb && st.cb.d) || 0 }));
  } catch (e) {}
}
function seen(): { stars: number; u: string[]; s: Record<string, number>; d: number } | null {
  const st = SOLOV.me && SOLOV.me.stats;
  if (st) return { stars: Number(st.stars) || 0, u: (st.cb && st.cb.u) || [], s: (st.cb && st.cb.s) || {}, d: (st.cb && st.cb.d) || 0 };
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (o && typeof o.stars === 'number') return o;
  } catch (e) {}
  return null;
}
const todayStars = (sn: ReturnType<typeof seen>, id: string) => (sn && sn.d === today() ? sn.s[id] || 0 : 0);
const nextRung = (sn: ReturnType<typeof seen>) => LADDER.find((g) => !(sn?.u || []).includes(g.id));

/* ---------------------------------------------------------------- the home screen */
/** The hub's numbers before and after the city loads (display only). */
export function homeStats() {
  const sn = seen();
  const tday = sn && sn.d === today() ? featuredFor(today()).reduce((a, id) => a + (sn.s[sideId(id, sideOf())] || 0), 0) : 0;
  return { stars: sn ? sn.stars : 0, today: tday, cash: SOLOV.me ? Number(SOLOV.me.cash) || 0 : null, garage: SOLOV.me && SOLOV.me.garage ? SOLOV.me.garage.length : null };
}
/** The hub's Missions drawer: every play this side can do, today's stars, the featured ones marked. */
export function renderMissions(box: HTMLElement, go: () => void) {
  const side = sideOf();
  const sn = seen();
  const feat = new Set(featuredFor(today()).map((id) => sideId(id, side)));
  const list = PLAYS.filter((q) => q.not !== side);
  box.innerHTML = list
    .map(
      (q) =>
        `<button type="button" class="hm-row" data-id="${q.id}"><span><b>${esc(q.name)}</b>${feat.has(q.id) ? '<em>2×</em>' : ''}<small>${esc(q.how)}</small></span><span class="hm-r">${stars(todayStars(sn, q.id))}<small>${Math.round(q.secs / 60)} min</small></span></button>`,
    )
    .join('');
  box.onclick = (e) => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
    if (!b) return;
    PL.pending = b.dataset.id || '';
    go();
  };
  return list.length;
}
export function renderHome() {
  const box = document.getElementById('cQuick');
  if (!box) return;
  const side = sideOf();
  const feat = featuredFor(today()).map((id) => playDef(sideId(id, side))!);
  const sn = seen();
  const first = feat.find((q) => todayStars(sn, q.id) < 3) || feat[0];
  const nx = nextRung(sn);
  const total = sn ? sn.stars : 0;
  const prevAt = [...LADDER].reverse().find((g) => g.at <= total)?.at || 0;
  const f = nx ? Math.max(0, Math.min(1, (total - prevAt) / Math.max(1, nx.at - prevAt))) : 1;
  const sess = PL.sess && SOLOV.me ? { st: (Number(SOLOV.me.stats.stars) || 0) - PL.sess.stars, cash: (SOLOV.me.cash || 0) - PL.sess.cash, n: ((SOLOV.me.stats.cb && SOLOV.me.stats.cb.n) || 0) - PL.sess.n } : null;
  box.innerHTML =
    `<button class="pl-go" id="cQuickGo" type="button"><b>PLAY</b><span>${esc(first.name)} · ${Math.round(first.secs / 60)} min · 2× ${STAR}</span></button>` +
    `<div class="pl-feat">${feat
      .map(
        (q) =>
          `<button type="button" class="pl-f" data-id="${q.id}" title="${esc(q.how)}"><b>${esc(q.name)}</b>${stars(todayStars(sn, q.id))}<small>${esc(q.how)}</small></button>`,
      )
      .join('')}</div>` +
    `<div class="pl-lad"><div class="pl-lt"><b>${STAR} ${fmt(total)}</b><span>${
      nx ? `${nx.at - total} to <em>${esc(nx.name)}</em>` : 'All unlocked'
    }</span></div><div class="pl-bar"><i style="width:${Math.round(f * 100)}%"></i></div>${
      sn && sn.u.some((u) => TITLES[u]) ? `<small>Title: ${esc(TITLES[[...sn.u].reverse().find((u) => TITLES[u])!])}</small>` : ''
    }</div>` +
    (sess && (sess.n > 0 || sess.st > 0 || sess.cash !== 0)
      ? `<p class="pl-sess"><b>This session</b> ${sess.n} play${sess.n === 1 ? '' : 's'} · +${sess.st} ${STAR} · cash ${sess.cash >= 0 ? '+' : '-'}$${fmt(Math.abs(sess.cash))}${nx ? ` · ${nx.at - total} ${STAR} to ${esc(nx.name)}` : ''}</p>`
      : !sn
        ? ``
        : '');
}
/** command.ts: the Play buttons on the home screen. enter() leaves the home screen for the city. */
export function wireHome(enter: () => void) {
  const box = document.getElementById('cQuick');
  if (!box) return;
  box.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
    if (!b) return;
    PL.pending = b.id === 'cQuickGo' ? '' : b.dataset.id || '';
    enter();
  });
}

/* ---------------------------------------------------------------- in the city */
let strip: HTMLElement | null = null;
let card: HTMLElement | null = null;
function ui() {
  if (strip) return;
  strip = document.createElement('div');
  strip.id = 'plStrip';
  strip.hidden = true;
  document.body.append(strip);
  strip.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (b && b.dataset.a === 'quit') send({ t: 'play', k: 'quit' });
  });
  card = document.createElement('div');
  card.id = 'plCard';
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Play result');
  document.body.append(card);
  card.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
    if (!b) return;
    card!.hidden = true;
    if (b.dataset.a === 'again') send({ t: 'play', k: 'go', id: PL.last });
    else if (b.dataset.a === 'next') send({ t: 'play', k: 'go', not: PL.last });
  });
}
/** citywar.ts, every view: this player's entry. */
export function setPlay(v: any, me: string) {
  const m = v.players && v.players[me];
  if (!m) return;
  if (m.stats) {
    if (!PL.sess) PL.sess = { stars: Number(m.stats.stars) || 0, cash: m.cash || 0, n: (m.stats.cb && m.stats.cb.n) || 0 };
    saveSeen(m.stats);
  }
  // the home screen asked for a play: ask the authority as soon as the player is on the street
  if (PL.pending !== null && m.st === 'ACTIVE' && S.mode === 'play') {
    const id = PL.pending;
    PL.pending = null;
    send(id ? { t: 'play', k: 'go', id } : { t: 'play', k: 'go' });
  }
  if (!m.play) PL.where = null;
}
/** citywar.ts: a 'play' or 'unlock' event for this player. */
export function playEvent(e: any): boolean {
  const a = e.a || {};
  if (e.k === 'play' && a.start) {
    PL.last = a.start;
    PL.where = a.where || null;
    if (card) card.hidden = true;
    return false; // the toast says what to do
  }
  if (e.k === 'play' && a.id) {
    PL.last = a.id;
    PL.where = null;
    showResult(a);
    return true;
  }
  return false;
}
function showResult(a: any) {
  ui();
  const q = playDef(a.id);
  if (!q || !card) return;
  const { lower } = needOf(q);
  const fmtM = (m: number) => (q.unit === 's' ? m.toFixed(2) + ' s' : `${fmt(m)} ${q.unit}`);
  const need = needOf(q).need;
  const nextStar = a.stars < 3 ? `${lower ? 'Under' : 'At least'} ${fmtM(need[a.stars])} for ${a.stars + 1} ${STAR}` : 'Top marks.';
  card.innerHTML =
    `<div class="sh"><b>${a.stars ? (a.stars === 3 ? 'BRILLIANT' : a.stars === 2 ? 'NICE' : 'DONE') : 'TIME'}</b><small>${esc(q.name)}${a.feat ? ' · featured' : ''}</small><button data-a="x" aria-label="Close">×</button></div>` +
    `<div class="pl-big">${stars(a.stars)}</div>` +
    `<p class="sl">${a.m > 0 ? fmtM(a.m) : 'No result this run.'}${a.isPb ? ' <em class="pl-pb">Personal best</em>' : a.pb ? ` · best ${fmtM(a.pb)}` : ''}</p>` +
    `<p class="fine">${a.fresh ? `+${a.fresh} new star${a.fresh === 1 ? '' : 's'} today · +$${fmt(a.paid)}` : a.stars ? 'You already had these stars today: beat them for more.' : 'No stars lost. Try again any time.'} · ${esc(nextStar)}</p>` +
    (a.got && a.got.length ? `<p class="pl-un">Unlocked: ${a.got.map(esc).join(', ')}</p>` : '') +
    `<p class="fine">${STAR} ${fmt(a.total)}${a.next ? ` · ${a.next.at - a.total} to ${esc(a.next.name)}` : ''}</p>` +
    `<div class="pl-btns"><button class="go" data-a="again">Play again</button><button class="go alt" data-a="next">Next</button></div>`;
  card.hidden = false;
}
let tm = 0;
/** main.ts, every frame. */
export function updPlay(dt: number) {
  const m = SOLOV.me;
  const on = S.mode === 'play' && m && m.play;
  MISSION.play = on && PL.where ? PL.where : null;
  if (!strip && !on) return;
  ui();
  if (S.mode !== 'play') {
    strip!.hidden = true;
    card!.hidden = true;
    return;
  }
  if ((tm -= dt) > 0) return;
  tm = 0.25;
  if (!on) {
    strip!.hidden = true;
    return;
  }
  const q = playDef(m.play.id) as PlayDef;
  const left = Math.max(0, Math.ceil(m.play.until - vnow()));
  const { need } = needOf(q);
  const prog =
    q.kind === 'stat'
      ? `${m.play.m}/${need[2]} ${q.unit}`
      : q.kind === 'cam'
        ? `best ${m.play.m || 0} km/h`
        : m.run
          ? 'on the clock'
          : PL.where && player
            ? `${fmtD(Math.hypot(player.x - PL.where.x, player.z - PL.where.z))} to the start`
            : '';
  const html = `<b>${STAR} ${esc(q.name)}</b><span>${esc(prog)}</span><em>${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</em><button type="button" data-a="quit" aria-label="Quit the play">Quit</button>`;
  if (strip!.innerHTML !== html) strip!.innerHTML = html;
  strip!.classList.toggle('feat', !!m.play.feat);
  strip!.hidden = false;
}
const fmtD = (d: number) => (d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km');

/* ---------------------------------------------------------------- the Activities sheet */
export function playRows(row: (label: string, sub: string, on: (() => void) | null, cls?: string) => void) {
  const m = SOLOV.me;
  if (!m) return;
  const side = m.side;
  const feat = featuredFor(today()).map((id) => sideId(id, side));
  const s = (m.stats.cb && m.stats.cb.d === today() && m.stats.cb.s) || {};
  if (m.play) {
    const q = playDef(m.play.id)!;
    row(`Playing: ${q.name}`, 'Quit to pick another (nothing is lost)', () => send({ t: 'play', k: 'quit' }), 'act-go');
    return;
  }
  for (const id of feat) {
    const q = playDef(id)!;
    row(`${STAR.repeat(s[id] || 0)}${'☆'.repeat(3 - (s[id] || 0))} ${q.name} · featured`, `${q.how} ${Math.round(q.secs / 60)} min · $${CB.starPay * CB.featMult} a new star`, () => send({ t: 'play', k: 'go', id }), 'act-go');
  }
  for (const q of PLAYS) {
    if (feat.includes(q.id) || q.not === side) continue;
    row(`${STAR.repeat(s[q.id] || 0)}${'☆'.repeat(3 - (s[q.id] || 0))} ${q.name}`, `${q.how} ${Math.round(q.secs / 60)} min · $${CB.starPay} a new star`, () => send({ t: 'play', k: 'go', id: q.id }));
  }
}
export const PLAY_DEBUG = { PL, renderHome };
void $;
