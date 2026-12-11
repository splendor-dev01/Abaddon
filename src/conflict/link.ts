// How the game talks to the City War authority.
// - LocalLink: the authority runs in this page (solo play against bots). Its state is saved on this device.
// - NetLink: the authority is the ABADDON City War server (server/citywar-server.ts). The page only sends intents
//   and draws the state the server sends back, so captures, sentences, money and city control are decided there.
import { Authority, Cmd, Result, Side, View, WorldState } from './rules';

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
  chat(ch: string, text: string) {
    if (this.connected) this.ws.send(JSON.stringify({ t: 'chat', ch, text }));
  }
  constructor(
    public url: string,
    public hello: { name: string; side: Side },
  ) {
    this.open();
  }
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
  open() {
    this.ws = new WebSocket(this.url);
    this.ws.onopen = () => {
      this.connected = true;
      this.ws.send(JSON.stringify({ t: 'hello', token: this.token(), ...this.hello }));
      this.onStatus('connected');
    };
    this.ws.onclose = () => {
      this.connected = false;
      this.onStatus('disconnected');
      // reconnect; the server keeps the player's state (and sentence) meanwhile
      setTimeout(() => this.open(), 2000);
    };
    this.ws.onmessage = (m) => {
      let d: any;
      try {
        d = JSON.parse(m.data);
      } catch (e) {
        return;
      }
      if (d.t === 'welcome') this.me = d.id;
      else if (d.t === 'state') {
        // between full states the server sends only what moves for players we already know: merge onto the last
        // full details (server/citywar-server.ts)
        const v = d.v;
        if (v.lite && this.v) {
          const prev = this.v.players || {};
          for (const id in v.players) v.players[id] = Object.assign({}, prev[id], v.players[id]);
          delete v.lite;
        }
        this.v = v;
      }
      else if (d.t === 'chat') this.onChat(d);
      else if (d.t === 'res') {
        const c = this.sent.get(d.n);
        this.sent.delete(d.n);
        if (c) this.onResult(c, d.r);
      }
    };
  }
  send(c: Cmd) {
    if (!this.connected) return null;
    c.n = ++this.n;
    if (c.t !== 'pos') this.sent.set(c.n, c);
    else this.sent.set(c.n, c); // position refusals carry the authority's position back
    if (this.sent.size > 200) this.sent.delete(this.sent.keys().next().value);
    this.ws.send(JSON.stringify({ t: 'cmd', c }));
    return null;
  }
  tick() {}
  close() {
    this.ws.onclose = null;
    this.ws.close();
  }
}
