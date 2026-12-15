// ABADDON City War hub: everything the online authority does, without any particular server around it.
//
// The rules (src/conflict/rules.ts) decide captures, sentences, bribes, escapes, money, incidents and city control.
// The hub adds the online part: identities (guest tokens and Supabase accounts), the hello/welcome handshake, command
// checks, flood and chat limits, idle and stale-player cleanup, and the ten states a second each client gets. Two
// hosts run this same code:
//   - server/citywar-server.ts: Node + ws (local play, tests, any VPS), saves to a JSON file;
//   - cloudflare/worker.ts: a Cloudflare Durable Object, saves to Supabase.
// A host only moves bytes: it hands the hub each connection (a Sock), each message, each close, calls tick() every
// 100 ms and saves snapshot() (and progress(), for accounts) wherever it keeps data.
import { cleanText } from '../src/conflict/filter.ts';
import { Authority, CFG, RULES_VERSION, cleanGarage } from '../src/conflict/rules.ts';
import { cleanShd } from '../src/conflict/shields.ts';
import { cleanSolo } from '../src/conflict/solo.ts';
import { FRAG, cleanShop } from '../src/conflict/stores.ts';
import { RELIC } from '../src/conflict/relic.ts';
import { DONATE } from '../src/conflict/donate.ts';
import { cleanCb } from '../src/conflict/comeback.ts';
import { cleanBank, econ } from '../src/conflict/econ.ts';
import type { Cmd, Side, Stats } from '../src/conflict/rules.ts';
import type { Walls } from '../src/conflict/walls.ts';
import { War } from './war.ts';
import type { WarTotals, HistoryRow } from './war.ts';

export type Saved = {
  state: any;
  tokens: Record<string, string>;
  nextP: number;
  /** Supabase user id -> player id: the same account is the same player on every device. */
  accounts?: Record<string, string>;
  /** player id -> real time (s) the player was last connected; offline players are removed after a while */
  seen?: Record<string, number>;
};
export interface Sock {
  send(data: string): void;
  close(code: number, reason: string): void;
  isOpen(): boolean;
}
export interface Conn {
  /** One text message from the client. */
  message(raw: string): void;
  /** The connection closed. */
  close(): void;
}
/** A verified sign-in: the Supabase user id (JWT "sub"). */
export type Account = { sub: string; email?: string };
/** What is kept per account outside the city snapshot (Supabase table player_progress). */
export type Progress = { user_id: string; name: string; side: Side; cash: number; stats: Stats };
export type HubOpts = {
  scale?: number;
  /** Most players connected at once. Others are turned away with close code 4503 and play a solo city instead. */
  maxPlayers?: number;
  log?: (s: string) => void;
  /** Building footprints: the server refuses movement and hits through walls. */
  walls?: Walls | null;
  /** Check a Supabase access token. Without it, signed-in clients are refused (guests still play). */
  verify?: (jwt: string) => Promise<Account | null>;
  /** Load an account's saved progress when its player is not in the city (new device, after cleanup, new city). */
  loadProgress?: (sub: string) => Promise<Pick<Progress, 'cash' | 'stats'> | null>;
  /** The global war as saved (server/war.ts): totals that never go down, and recent history. */
  war?: { totals?: Partial<WarTotals> | null; history?: HistoryRow[] | null };
  /** A player connected or disconnected. The host uses it to refresh the admin dashboard's presence (server/presence.ts). */
  onClientsChange?: () => void;
  /** A device completed the handshake: the host reports it to the admin dashboard's traffic counter
   * (server/admin.ts makePlayReporter → SQL game_visit_play). Blank sub = a guest device. */
  onPlayed?: (device: string, sub: string) => void;
};
type Client = { sock: Sock; id: string; sub: string; chatAt: number; known: Set<string>; last: number; sent?: Map<string, string> };

const COMMANDS = new Set(['pos', 'start', 'hit', 'arrest', 'bribe', 'dig', 'distract', 'join', 'leave', 'hurt', 'loadout', 'equip', 'reload', 'shoot', 'drop', 'pickup', 'veh', 'vdmg', 'ram', 'repair', 'breakin', 'offence', 'respray', 'buy', 'sell', 'chop', 'insure', 'mod', 'fetch', 'release', 'job', 'race', 'quit', 'use', 'paint', 'eat', 'medkit', 'life', 'shield', 'throw', 'strip', 'sniper', 'solo', 'shop', 'havoc', 'play', 'bank', 'relic', 'donate']);
// a player's slow-changing details: sent once a second and to a client that has not had them yet
const STATIC_KEYS = ['name', 'side', 'bot', 'max', 'stats', 'ar'];
/** Largest client message the hub reads; hosts should refuse larger frames before they get here. */
export const MAX_MESSAGE = 4096;
/** Other players within this distance (m) come ten times a second; everyone else once a second. */
export const NEAR = 150;
/** Allow background-tab timer throttling; an actual socket close is removed immediately. */
export const IDLE = 120;
/** Default player cap for one city (see HubOpts.maxPlayers). */
export const MAX_PLAYERS = 80;
/** Offline players leave the city after this long (s), unless they are in custody or in an operation. */
export const STALE_GUEST = 24 * 3600,
  STALE_ACCOUNT = 2 * 3600;
const real = () => Date.now() / 1000;

/** N18: what of the bank goes into the saved account row (nothing for a player who never had one). */
function bankRow(A: any, p: any): Record<string, any> {
  return p.econ ? { bank: Math.floor(p.econ.bank || 0), led: (p.econ.led || []).slice(0, 25) } : {};
}

export class Hub {
  A: Authority;
  tokens: Record<string, string>;
  accounts: Record<string, string>;
  seen: Record<string, number>;
  nextP: number;
  clients = new Set<Client>();
  /** player id -> Supabase user id, for account players in the city */
  subOf: Record<string, string> = {};
  private savedProg: Record<string, string> = {};
  private tickN = 0;
  private t0: number;
  private wall0: number;
  /** Set when the world changed since the last snapshot() (the hosts skip saves otherwise). */
  dirty = false;
  private opts: HubOpts;
  /** The global war: scored here from the authority's decided outcomes, saved by the host (see war.ts). */
  war: War;

  constructor(bases: Record<Side, { x: number; z: number }>, saved: Saved | null, opts: HubOpts = {}) {
    this.opts = opts;
    // the game clock: real time, optionally fast-forwarded for automated tests. It never goes back after a restart.
    this.wall0 = real();
    this.t0 = Math.max(this.wall0, (saved && saved.state && saved.state.now) || 0);
    this.A = new Authority(bases, saved && saved.state, this.now());
    this.A.walls = opts.walls || null;
    // nobody is connected yet
    for (const p of Object.values(this.A.s.players)) p.online = false;
    // Sessions do not survive a host restart. Preserve any reserved settlement,
    // but require all disconnected participants to opt in again.
    if (this.A.s.sniper) this.A.s.sniper.participants = {};
    this.tokens = (saved && saved.tokens) || {};
    this.accounts = (saved && saved.accounts) || {};
    this.seen = (saved && saved.seen) || {};
    this.nextP = (saved && saved.nextP) || 1;
    for (const [sub, id] of Object.entries(this.accounts)) if (this.A.s.players[id]) this.subOf[id] = sub;
    this.war = new War(opts.war);
    this.A.onWar = (e) => {
      this.war.score(e, (id) => {
        const p = this.A.s.players[id];
        return p ? { name: p.name, side: p.side, human: !p.bot, account: !!this.subOf[id] } : null;
      });
    };
    this.war.onRow = (r) => this.broadcast(JSON.stringify({ t: 'hist', r }));
    this.war.onCredit = (c) => {
      const m = JSON.stringify({ t: 'warp', pts: c.pts, side: c.side, why: c.why, total: this.war.t[c.side] });
      for (const o of this.clients) if (o.id === c.to && o.sock.isOpen()) o.sock.send(m);
    };
  }
  private broadcast(m: string) {
    for (const o of this.clients)
      if (o.sock.isOpen())
        try {
          o.sock.send(m);
        } catch (e) {}
  }
  now() {
    return this.t0 + (real() - this.wall0) * Math.max(1, this.opts.scale || 1);
  }
  private log(s: string) {
    (this.opts.log || console.log)('[citywar] ' + s);
  }
  get online() {
    return this.clients.size;
  }
  snapshot(): Saved {
    this.dirty = false;
    return { state: this.A.save(), tokens: this.tokens, nextP: this.nextP, accounts: this.accounts, seen: this.seen };
  }
  status() {
    const c = this.A.s.city;
    return JSON.stringify({
      game: 'ABADDON City War',
      rules: RULES_VERSION,
      city: c.name,
      control: c.control,
      status: c.status,
      online: this.clients.size,
      war: this.war.summary(),
      incidents: Object.values(this.A.s.incidents).filter(
        (i: any) => !['COMPLETED', 'FAILED', 'CANCELLED'].includes(i.st),
      ).length,
    });
  }

  /** Accounts whose credits, stats, name or side changed since they were last saved. Call markSaved() after saving. */
  progress(): Progress[] {
    const out: Progress[] = [];
    for (const [id, sub] of Object.entries(this.subOf)) {
      const p = this.A.s.players[id];
      if (!p) continue;
      // owned cars (V5) travel with the account inside the stats column
      // N18: the bank balance and its history travel with the account too
      const row: Progress = { user_id: sub, name: p.name, side: p.side, cash: Math.round(p.cash), stats: { ...p.stats, cars: p.garage || [], ...bankRow(this.A, p) } as unknown as Stats };
      if (JSON.stringify(row) !== this.savedProg[id]) out.push(row);
    }
    return out;
  }
  markSaved(rows: Progress[]) {
    for (const r of rows) {
      const id = this.accounts[r.user_id];
      if (id) this.savedProg[id] = JSON.stringify(r);
    }
  }

  connect(sock: Sock): Conn {
    let cl: Client | null = null;
    let pending = false,
      closed = false;
    let msgs = 0,
      win = real();
    const hub = this,
      A = this.A;
    return {
      message(raw: string) {
        // flood guard: about 60 messages a second is far above what the game sends (positions + actions)
        const t = real(); // real time, also under a test time scale
        if (t - win > 1) {
          win = t;
          msgs = 0;
        }
        if (++msgs > 60 || raw.length > MAX_MESSAGE) return;
        let d: any;
        try {
          d = JSON.parse(raw);
        } catch (e) {
          return;
        }
        if (!d || typeof d !== 'object') return;
        if (cl) cl.last = t;
        if (d.t === 'hello') {
          if (cl || pending) return;
          pending = true;
          hub
            .hello(sock, d)
            .then((c) => {
              pending = false;
              if (!c) return;
              if (closed) return hub.drop(c); // the socket went away while the sign-in was checked
              cl = c;
            })
            .catch((e) => {
              pending = false;
              hub.log('hello failed: ' + ((e && e.message) || e));
              sock.close(1011, 'server error');
            });
          return;
        }
        if (!cl) return;
        if (d.t === 'ping') return;
        if (d.t === 'cmd' && d.c && typeof d.c === 'object' && COMMANDS.has(d.c.t)) {
          const c = d.c as Cmd;
          // clients cannot register bots or act for anyone else; a join can only rename or switch side
          if (c.t === 'join') delete (c as any).bot;
          const r = A.cmd(cl.id, c);
          hub.dirty = true;
          if (typeof c.n === 'number') sock.send(JSON.stringify({ t: 'res', n: c.n, r }));
          return;
        }
        if (d.t === 'chat') {
          if (t - cl.chatAt < 1.5) return;
          cl.chatAt = t;
          const p = A.s.players[cl.id];
          let text = String(d.text || '')
            .replace(/[\u0000-\u001f<>]/g, '')
            .trim()
            .slice(0, 140);
          text = cleanText(text);
          if (!text || !p) return;
          const ch = d.ch === 'crew' ? 'crew' : 'world';
          const m = JSON.stringify({ t: 'chat', ch, from: p.name, side: p.side, text });
          for (const o of hub.clients) if (ch === 'world' || A.s.players[o.id]?.side === p.side) o.sock.send(m);
        }
      },
      close() {
        closed = true;
        if (!cl) return;
        const me = cl;
        cl = null;
        hub.drop(me);
      },
    };
  }

  private drop(me: Client) {
    if (!this.clients.delete(me)) return;
    this.opts.onClientsChange && this.opts.onClientsChange();
    this.seen[me.id] = real();
    // still connected in another tab?
    if ([...this.clients].some((o) => o.id === me.id)) return;
    this.A.cmd(me.id, { t: 'leave' });
    this.dirty = true;
    this.log(`${me.id} left`);
  }

  /** The handshake: a guest token, optionally a Supabase access token. */
  private async hello(sock: Sock, d: any): Promise<Client | null> {
    const A = this.A;
    const token = String(d.token || '');
    if (!/^[0-9a-f]{16,64}$/i.test(token)) return (sock.close(1008, 'bad token'), null);
    // a full city turns new players away (the client then plays a solo city with bots); a player who is already
    // connected (another tab, a reconnect) is never counted twice
    const cap = this.opts.maxPlayers || MAX_PLAYERS;
    const ids = new Set([...this.clients].map((o) => o.id));
    const full = (known: string | undefined) => ids.size >= cap && !(known && ids.has(known));
    if (!d.jwt && full(this.tokens[token])) return (sock.close(4503, 'city full'), null);
    let acct: Account | null = null;
    if (d.jwt) {
      acct = this.opts.verify ? await this.opts.verify(String(d.jwt)).catch(() => null) : null;
      // the client refreshes its session and reconnects, or signs out and plays as a guest
      if (!acct) return (sock.close(4401, 'sign-in not accepted'), null);
    }
    if (acct && full(this.accounts[acct.sub])) return (sock.close(4503, 'city full'), null);
    let id: string;
    if (acct) {
      id = this.accounts[acct.sub];
      if (!id) {
        // first sign-in on this server: a guest player of this browser becomes the account's player
        const g = this.tokens[token];
        if (g && A.s.players[g] && !this.subOf[g]) {
          id = g;
          delete this.tokens[token];
        } else id = 'p' + this.nextP++;
        this.accounts[acct.sub] = id;
      }
      this.subOf[id] = acct.sub;
    } else {
      id = this.tokens[token];
      if (!id) id = this.tokens[token] = 'p' + this.nextP++;
    }
    // an account's progress lives in Supabase: a player that is not in the city (other device, cleaned up, new city)
    // starts from it
    const fresh = !A.s.players[id];
    const prog =
      acct && fresh && this.opts.loadProgress ? await this.opts.loadProgress(acct.sub).catch(() => null) : null;
    if (sock.isOpen && !sock.isOpen()) return null;
    // one connection per player: a new tab takes over from the old one
    for (const o of this.clients) if (o.id === id) o.sock.close(4000, 'replaced');
    const side: Side = d.side === 'v' ? 'v' : 'h';
    const gd = d.gd === 1 ? 1 : d.gd === 0 ? 0 : undefined;
    let r = A.cmd(id, { t: 'join', name: String(d.name || 'Player'), side, gd });
    if (!r.ok && !A.s.players[id])
      r = A.cmd(id, { t: 'join', name: String(d.name || 'Player'), side: side === 'h' ? 'v' : 'h', gd });
    const p = A.s.players[id];
    if (!p) return (sock.close(1013, r.why || 'cannot join'), null);
    if (prog) {
      if (Number.isFinite(prog.cash)) p.cash = Math.max(0, Math.round(prog.cash));
      if (prog.stats && typeof prog.stats === 'object')
        for (const k of Object.keys(p.stats)) if (Number.isFinite(prog.stats[k])) p.stats[k] = prog.stats[k];
      if (prog.stats && Array.isArray((prog.stats as any).cars)) p.garage = cleanGarage((prog.stats as any).cars);
      // solo activities (landmarks found, camera bests, shops owned) travel with the account too
      if (prog.stats && (prog.stats as any).solo) p.stats.solo = cleanSolo((prog.stats as any).solo);
      if (prog.stats && (prog.stats as any).shop) p.stats.shop = cleanShop((prog.stats as any).shop);
      // N16: today's stars, bests and the unlock ladder
      if (prog.stats && (prog.stats as any).cb) p.stats.cb = cleanCb((prog.stats as any).cb);
      // W4: the shields owned
      if ((prog.stats as any)?.shd) (p.stats as any).shd = cleanShd((prog.stats as any).shd);
      // W5: frag grenades carried (whole number, at most FRAG.max)
      { const fr = Number((prog.stats as any)?.frag); if (Number.isInteger(fr) && fr > 0) (p.stats as any).frag = Math.min(FRAG.max, fr); }
      // W8: Dawnstones carried, and how many raised
      { const rl = Number((prog.stats as any)?.relic); if (Number.isInteger(rl) && rl > 0) (p.stats as any).relic = Math.min(RELIC.max, rl); }
      { const rs = Number((prog.stats as any)?.relics); if (Number.isInteger(rs) && rs > 0) (p.stats as any).relics = Math.min(1e6, rs); }
      // W9: today's help from the street (so a reconnect does not reset the daily limits), and the totals
      { const q = (prog.stats as any)?.dnd; const dd = Number(q?.day), dn = Number(q?.n), ds = Number(q?.sum);
        if (Number.isInteger(dd) && Number.isInteger(dn) && Number.isInteger(ds) && dn >= 0 && ds >= 0) (p.stats as any).dnd = { day: dd, n: Math.min(DONATE.perDay, dn), sum: Math.min(DONATE.dayMax, ds) }; }
      for (const k of ['gifted', 'helped']) { const v = Number((prog.stats as any)?.[k]); if (Number.isInteger(v) && v > 0) (p.stats as any)[k] = Math.min(1e9, v); }
      // W3: spare lives bought (whole number, at most lifeMax)
      { const lv = Number((prog.stats as any)?.lives); if (Number.isInteger(lv) && lv > 0) p.stats.lives = Math.min(CFG.lifeMax, lv); }
      if (prog.stats && (prog.stats as any).bank !== undefined) {
        const b = cleanBank((prog.stats as any).bank, (prog.stats as any).led);
        const e = econ(A, p);
        e.bank = b.bank;
        e.led = b.led;
      }
      // the car in use: only if it is still one of theirs
      const ac = (prog.stats as any)?.activeCar;
      if (typeof ac === 'string' && (p.garage || []).some((o) => o.id === ac)) p.stats.activeCar = ac;
      this.savedProg[id] = JSON.stringify({
        user_id: acct!.sub,
        name: p.name,
        side: p.side,
        cash: p.cash,
        stats: { ...p.stats, cars: p.garage || [], ...bankRow(A, p) },
      });
    }
    p.lastN = -1; // the client starts counting its commands again
    const cl: Client = { sock, id, sub: acct ? acct.sub : '', chatAt: 0, known: new Set<string>(), last: real() };
    this.clients.add(cl);
    this.seen[id] = real();
    this.dirty = true;
    // the device that just played (sent with the hello by the game page): reported to the traffic counter as
    // "actually played" — the authority's own confirmation, not a client claim. Malformed ids are ignored.
    const device = typeof d.device === 'string' && /^[A-Za-z0-9_-]{16,40}$/.test(d.device) ? d.device : '';
    if (device && this.opts.onPlayed) this.opts.onPlayed(device, acct ? acct.sub : '');
    this.opts.onClientsChange && this.opts.onClientsChange();
    sock.send(JSON.stringify({ t: 'welcome', id, side: p.side, account: !!acct, why: r.ok ? '' : r.why }));
    sock.send(JSON.stringify({ t: 'war', war: this.war.summary(), history: this.war.history }));
    sock.send(JSON.stringify({ t: 'state', v: A.view(id) }));
    this.log(`${p.name} (${id}${acct ? ', account' : ', guest'}) joined as ${p.side}, ${p.st}`);
    return cl;
  }

  /** Offline players who are free (not in custody, not in an operation) leave the city after a while. */
  cleanup() {
    const t = real(),
      A = this.A;
    const online = new Set([...this.clients].map((c) => c.id));
    let n = 0;
    for (const p of Object.values(A.s.players)) {
      if (p.bot || online.has(p.id)) continue;
      if (!(p.id in this.seen)) this.seen[p.id] = t; // from an older save: start counting now
      const acct = !!this.subOf[p.id];
      if (t - this.seen[p.id] < (acct ? STALE_ACCOUNT : STALE_GUEST)) continue;
      if (p.st !== 'ACTIVE' || p.inc || p.carrying) continue;
      // an account's latest progress must be saved first (the host saves progress() regularly)
      if (acct && this.progress().some((r) => this.accounts[r.user_id] === p.id)) continue;
      delete A.s.players[p.id];
      delete this.seen[p.id];
      delete this.subOf[p.id];
      delete this.savedProg[p.id];
      for (const [k, v] of Object.entries(this.tokens)) if (v === p.id) delete this.tokens[k];
      n++;
    }
    if (n) {
      this.dirty = true;
      this.log(`removed ${n} long-offline player${n > 1 ? 's' : ''}`);
    }
    return n;
  }

  /** Advance the world and send every client its view. Call every 100 ms. */
  tick() {
    const A = this.A;
    A.tick(this.now());
    this.dirty = true;
    const t = real();
    // A full state once a second: everyone, all details. In between, only players near the viewer, and for players
    // the client already knows only what moves. The client keeps the rest from the last state
    // (src/conflict/link.ts). This keeps 30 players inside free-plan bandwidth and CPU.
    const full = this.tickN++ % 10 === 0;
    if (this.tickN % 600 === 0) this.cleanup();
    for (const c of this.clients) {
      if (!c.sock.isOpen()) continue;
      if (t - c.last > IDLE) {
        c.sock.close(4001, 'idle');
        continue;
      }
      const v: any = A.view(c.id);
      // Lite states merge into a previous full view on the client. Explicitly
      // invalidate departed players rather than leaving ghosts until the next full view.
      const removed = [...c.known].filter((id) => !v.players[id]);
      for (const id of removed) c.known.delete(id);
      if (removed.length) v.removedPlayers = removed;
      if (!full) {
        const me = A.s.players[c.id];
        const inPrison = me && me.st === 'IMPRISONED';
        for (const [id, p] of Object.entries<any>(v.players)) {
          if (id === c.id) continue;
          const near =
            me &&
            (inPrison
              ? p.st === 'IMPRISONED' && Math.hypot(p.px - me.px, p.pz - me.pz) <= NEAR
              : p.st !== 'IMPRISONED' && Math.hypot(p.x - me.x, p.z - me.z) <= NEAR);
          if (!near && p.online && c.known.has(id)) {
            delete v.players[id];
            continue;
          }
          if (c.known.has(id)) for (const k of STATIC_KEYS) delete p[k];
        }
        v.lite = 1;
      } else {
        v.full = 1;
        v.war = { h: this.war.t.h, v: this.war.t.v };
      }
      for (const id in v.players) c.known.add(id);
      // Parts of the view other than players and the clock (city, prison, units, pulse, events...) change rarely:
      // between full states they go out only when they changed since this client last got them, and the client
      // keeps the rest (src/conflict/link.ts). Built from the per-part JSON so nothing is stringified twice.
      const sent = c.sent || (c.sent = new Map());
      const parts: string[] = [];
      for (const k in v) {
        const j = JSON.stringify(v[k]);
        if (j === undefined) continue;
        if (!full && k !== 'players' && k !== 'now' && k !== 'seq' && k !== 'lite' && k !== 'removedPlayers' && sent.get(k) === j) continue;
        sent.set(k, j);
        parts.push(JSON.stringify(k) + ':' + j);
      }
      try {
        c.sock.send('{"t":"state","v":{' + parts.join(',') + '}}');
      } catch (e) {}
    }
  }
}

/** The two faction bases: the same points the game uses (src/data/nyc.ts), from the district's street grid. */
export function basesFromGrid(grid: { a: number[]; b: number[] }): Record<Side, { x: number; z: number }> {
  const fromUV = (u: number, v: number) => ({ x: u * grid.a[0] + v * grid.b[0], z: -(u * grid.a[1] + v * grid.b[1]) });
  return { h: fromUV(-3170, 640), v: fromUV(-1985, 640) };
}
