// How the game talks to the City War authority.
// - LocalLink: the authority runs in this page (solo play against bots). Its state is saved on this device.
// - NetLink: the authority is the ABADDON City War server (server/citywar-server.ts). The page only sends intents
//   and draws the state the server sends back, so captures, sentences, money and city control are decided there.
import { Authority, Cmd, Result, Side, View, WorldState } from './rules';
import { accessToken, refresh } from '../net/account';
import { addMine, addRow, setTotals, setWar } from './warfront';

export interface Link {
  kind: 'local' | 'server';
  me: string;
  v: View | null;
  connected: boolean;
  send(c: Cmd, as?: string): Result | null;
  tick(): void;
  onResult: (c: Cmd, r: Result) => void;
  close(): void;
}

const SAVE_KEY = 'abaddon.citywar.v1';

export class LocalLink implements Link {
  kind = 'local' as const;
  me = 'me';
  v: View | null = null;
  connected = true;
  A: Authority;
  saveT = 0;
  onResult = (_c: Cmd, _r: Result) => {};
  constructor(bases: Record<Side, { x: number; z: number }>) {
    let saved: WorldState | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    } catch (e) {}
    this.A = new Authority(bases, saved, Date.now() / 1000);
    // bots are recreated each session; officers and incidents of an old session are kept only if still running
    for (const p of Object.values(this.A.s.players)) if (p.bot) delete this.A.s.players[p.id];
    this.v = this.A.view(this.me);
    addEventListener('pagehide', () => this.save());
  }
  send(c: Cmd, as = this.me) {
    const r = this.A.cmd(as, c);
    if (as === this.me) this.onResult(c, r);
    return r;
  }
  tick() {
    this.A.tick(Date.now() / 1000);
    this.v = this.A.view(this.me);
    if (++this.saveT > 120) {
      this.saveT = 0;
      this.save();
    }
  }
  save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.A.save()));
    } catch (e) {}
  }
  close() {
    this.save();
  }
}

export class NetLink implements Link {
  kind = 'server' as const;
  me = '';
  v: View | null = null;
  connected = false;
  ws: WebSocket;
  n = 0;
  sent = new Map<number, Cmd>();
  onResult = (_c: Cmd, _r: Result) => {};
  onStatus = (_s: string) => {};
  onChat = (_m: { ch: string; from: string; side: string; text: string }) => {};
  onWar = (_e: any) => {};
  /** The online city cannot take this player: 'full' (the server said so) or 'offline' (no answer for WAIT_MS). */
  onUnavailable = (_why: 'full' | 'offline') => {};
  /** When the link last lost (or never had) the server; 0 while connected. */
  downSince = performance.now();
  private gaveUp = false;
  private watch = 0;
  private giveUp(why: 'full' | 'offline') {
    if (this.gaveUp) return;
    this.gaveUp = true;
    this.close();
    this.onUnavailable(why);
  }
  chat(ch: string, text: string) {
    if (!this.connected) return;
    this.ws.send(JSON.stringify({ t: 'chat', ch, text }));
    this.lastSend = performance.now();
  }
  constructor(
    public url: string,
    public hello: { name: string; side: Side; gd?: number },
  ) {
    this.open();
    // never leave a player stuck on "Reconnecting…": a city that stays out of reach hands over to a solo city
    this.watch = setInterval(() => {
      if (!this.connected && performance.now() - this.downSince > NetLink.WAIT_MS) this.giveUp('offline');
    }, 1000) as any;
  }
  static WAIT_MS = 10000;
  token() {
    let t = '';
    try {
      t = localStorage.getItem('abaddon.token') || '';
      if (!t) {
        t = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
        localStorage.setItem('abaddon.token', t);
      }
    } catch (e) {
      t = String(Math.random()).slice(2);
    }
    return t;
  }
  /** The device id the page-open traffic beacon created (index.html / street.html), for the hello handshake. */
  device() {
    try {
      return localStorage.getItem('abaddon.device') || '';
    } catch (e) {
      return '';
    }
  }
  lastSend = 0;
  pinger = 0;
  open() {
    const ws = (this.ws = new WebSocket(this.url));
    ws.onopen = async () => {
      // signed in: the server checks the account's access token (server/auth.ts); otherwise a guest token
      const jwt = await accessToken();
      if (ws !== this.ws || ws.readyState !== 1) return;
      // the device id from the traffic beacon: the server reports it to the dashboard as "actually played"
      // (server/hub.ts onPlayed → SQL game_visit_play), so the play count is confirmed, not claimed
      const dev = this.device();
      ws.send(JSON.stringify({ t: 'hello', token: this.token(), ...(jwt ? { jwt } : {}), ...(dev ? { device: dev } : {}), ...this.hello }));
      this.lastSend = performance.now();
    };
    ws.onclose = (e) => {
      if (ws !== this.ws) return;
      const was = this.connected;
      this.connected = false;
      clearInterval(this.pinger);
      if (was) {
        this.downSince = performance.now();
        this.onStatus('disconnected');
      }
      // the city is full: play solo now rather than queue (server/hub.ts MAX_PLAYERS)
      if (e.code === 4503) return this.giveUp('full');
      if (this.gaveUp) return;
      // the server did not accept the sign-in: refresh the session (or drop it and play as a guest), then reconnect
      if (e.code === 4401) refresh().finally(() => this.open());
      // reconnect; the server keeps the player's state (and sentence) meanwhile
      else setTimeout(() => this.open(), 2000);
    };
    this.ws.onmessage = (m) => {
      let d: any;
      try {
        d = JSON.parse(m.data);
      } catch (e) {
        return;
      }
      if (d.t === 'welcome') {
        this.me = d.id;
        this.account = !!d.account;
        this.connected = true;
        this.downSince = 0;
        this.lastPos = { x: NaN, z: NaN, t: -1e9 };
        // the server closes connections that stay silent for 30 s (a player who is down or in transport sends no
        // positions): a small ping every 15 s of silence
        clearInterval(this.pinger);
        this.pinger = setInterval(() => {
          if (this.connected && performance.now() - this.lastSend > 14000) {
            this.ws.send('{"t":"ping"}');
            this.lastSend = performance.now();
          }
        }, 5000) as any;
        this.onStatus('connected');
      } else if (d.t === 'state') {
        // Network events continue in many background tabs even when timers are throttled.
        // A lightweight heartbeat keeps an open, idle tab present without movement input.
        if (this.connected && performance.now() - this.lastSend > 10000) {
          this.ws.send('{"t":"ping"}');
          this.lastSend = performance.now();
        }
        // Once a second a full state with everyone. In between, only players near us, and for players we already
        // know only what moves: merge onto what we have; players not in it keep their last state
        // (server/hub.ts tick).
        const v = d.v;
        if (v.lite && this.v) {
          const prev = this.v.players || {};
          const all = Object.assign({}, prev);
          for (const id in v.players) all[id] = Object.assign({}, prev[id], v.players[id]);
          for (const id of v.removedPlayers || []) delete all[id];
          delete v.removedPlayers;
          v.players = all;
          // parts that did not change since the last state are left out (server/hub.ts tick): keep ours
          for (const k in this.v) if (!(k in v)) v[k] = this.v[k];
          delete v.lite;
        }
        delete v.full;
        delete v.removedPlayers;
        if (v.war) setTotals(v.war);
        delete v.war;
        this.v = v;
      } else if (d.t === 'chat') this.onChat(d);
      // the global war (server/war.ts): totals and history on joining, new history as it happens, and the points
      // this player's play just brought their faction
      else if (d.t === 'war') setWar(d.war, d.history);
      else if (d.t === 'hist') {
        addRow(d.r);
        this.onWar({ k: 'hist', r: d.r });
      } else if (d.t === 'warp') {
        addMine(d.pts);
        this.onWar({ k: 'pts', pts: d.pts, side: d.side, why: d.why, total: d.total });
      }
      else if (d.t === 'res') {
        const c = this.sent.get(d.n);
        this.sent.delete(d.n);
        if (c) this.onResult(c, d.r);
      }
    };
  }
  // Positions go out at most 5 times a second and only when they changed, plus one every 10 s while standing still.
  // The server checks speed against the time between reports, so a slower rate is still exact; it keeps a
  // 30-player game inside the Cloudflare free plan (20 incoming messages count as one request, 100,000 a day).
  lastPos: { x: number; z: number; t: number; a?: number } = { x: NaN, z: NaN, t: -1e9 };
  send(c: Cmd) {
    if (!this.connected) return null;
    if (c.t === 'pos') {
      const t = performance.now(),
        q = this.lastPos;
      const moved = Math.abs(c.x - q.x) > 0.05 || Math.abs(c.z - q.z) > 0.05;
      // a new attack goes out at once, so other players see the swing as it happens
      const swung = c.a !== undefined && c.a !== q.a;
      if (!swung && (t - q.t < 190 || (!moved && t - q.t < 10000))) return null;
      this.lastPos = { x: c.x, z: c.z, t, a: c.a };
    }
    c.n = ++this.n;
    if (c.t !== 'pos') this.sent.set(c.n, c);
    else this.sent.set(c.n, c); // position refusals carry the authority's position back
    if (this.sent.size > 200) this.sent.delete(this.sent.keys().next().value);
    this.ws.send(JSON.stringify({ t: 'cmd', c }));
    this.lastSend = performance.now();
    return null;
  }
  /** Signed in or out: connect again as the new identity. */
  reconnect() {
    const old = this.ws;
    this.connected = false;
    clearInterval(this.pinger);
    old.onclose = null;
    old.close();
    this.downSince = performance.now();
    this.onStatus('disconnected');
    this.open();
  }
  account = false;
  tick() {}
  close() {
    clearInterval(this.pinger);
    clearInterval(this.watch);
    this.connected = false;
    this.ws.onclose = null;
    this.ws.close();
  }
}
