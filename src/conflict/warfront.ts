// The global war, as players see it: the faction totals since the war began (they never reset), Midtown's status, the
// world's history, and what the player's own play brought their faction. Everything here comes from the City War
// server (server/war.ts scores it, Supabase keeps it); this page only shows it. Solo play has no war score: the
// screen says so instead of showing numbers.
import { cwServerUrl } from '../net/account';

export type WarRow = { at: string; kind: string; side: '' | 'h' | 'v'; title: string; detail: string; district: string; points: number };
export type WarSummary = {
  h: number;
  v: number;
  ops: { h: number; v: number };
  arrests: number;
  escapes: number;
  flips: { h: number; v: number };
  district: string;
};
export const WARV = {
  /** 'live' once the server answered; 'solo' with no server; 'down' when it could not be reached */
  state: 'idle' as 'idle' | 'loading' | 'live' | 'solo' | 'down',
  war: null as WarSummary | null,
  history: [] as WarRow[],
  /** points this player brought their faction this session */
  mine: 0,
  listeners: [] as (() => void)[],
};
const changed = () => WARV.listeners.forEach((f) => f());

/** The /war address of the City War server the game plays on ('' in solo play). */
export function warUrl() {
  const ws = cwServerUrl();
  if (!ws) return '';
  try {
    const u = new URL(ws);
    u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
    u.pathname = u.pathname.replace(/\/ws\/?$/, '').replace(/\/$/, '') + '/war';
    u.search = '';
    return u.toString();
  } catch (e) {
    return '';
  }
}

let inflight: Promise<void> | null = null;
/** Ask the server for the war (the command screen, before the player is connected). */
export function fetchWar() {
  const url = warUrl();
  if (!url) {
    WARV.state = 'solo';
    changed();
    return Promise.resolve();
  }
  if (inflight) return inflight;
  if (WARV.state !== 'live') WARV.state = 'loading';
  changed();
  inflight = fetch(url, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((d) => setWar(d.war, d.history))
    .catch(() => {
      if (WARV.state !== 'live') WARV.state = 'down';
      changed();
    })
    .finally(() => (inflight = null));
  return inflight;
}

/* ---- from the server's messages (src/conflict/link.ts) */
export function setWar(war: WarSummary, history?: WarRow[]) {
  if (!war || typeof war.h !== 'number') return;
  WARV.war = war;
  if (Array.isArray(history)) WARV.history = history.slice(0, 30);
  WARV.state = 'live';
  changed();
}
export function setTotals(t: { h: number; v: number }) {
  if (!WARV.war || !t || (t.h === WARV.war.h && t.v === WARV.war.v)) return;
  WARV.war = { ...WARV.war, h: t.h, v: t.v };
  changed();
}
export function addRow(r: WarRow) {
  if (!r || !r.title) return;
  WARV.history.unshift(r);
  WARV.history.length = Math.min(WARV.history.length, 30);
  changed();
}
export function addMine(pts: number) {
  WARV.mine += Math.max(0, pts | 0);
  changed();
}

/* ---- presentation helpers */
export const fmtN = (n: number) => Math.round(n).toLocaleString('en-US');
export function ago(iso: string) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (!Number.isFinite(s)) return '';
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  return Math.floor(s / 86400) + ' d ago';
}
/** Share of all war points held by the Heroes (0..1); 0.5 before anyone has scored. */
export function heroShare(w: WarSummary | null) {
  if (!w || w.h + w.v <= 0) return 0.5;
  return w.h / (w.h + w.v);
}
