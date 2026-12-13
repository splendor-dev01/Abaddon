// ABADDON Global Conflict: the war score that never resets, and the world's history.
//
// The City War authority (src/conflict/rules.ts) decides outcomes. When the server hosts it, the hub passes each
// decided outcome (Authority.onWar) to this ledger, which turns it into points for a faction. Nothing a client sends
// becomes points directly: a robbery has to be carried out to the end against police and Heroes, an arrest completed,
// an escape made, a district turned. Pressing buttons, standing near an operation or playing alone against bots earns
// nothing (solo play has no ledger at all).
//
// Farming limits (all server-side):
//   - only real players count: bots never earn, and an outcome nobody played for is recorded with 0 points;
//   - an outcome with no human on the other side counts for half (an uncontested robbery is worth less);
//   - every player has a daily budget of points they can bring their faction (accounts more than guests);
//   - the same arrest pair, and the same escaper, count once per cooldown.
// Points only ever add up. The hosts save them as additions (Supabase: war_commit() refuses to lower a total), so a
// restart, a lost city save or a new city never takes points away.
import { INCIDENT_TYPES, SITES } from '../src/conflict/rules.ts';
import type { Side, WarEvent } from '../src/conflict/rules.ts';

export type WarTotals = {
  h: number;
  v: number;
  /** operations won by each side, arrests, escapes and district changes, since the war began */
  ops: { h: number; v: number };
  arrests: number;
  escapes: number;
  flips: { h: number; v: number };
};
export type HistoryRow = {
  /** ISO time */
  at: string;
  kind: 'operation' | 'district' | 'milestone';
  side: Side | '';
  title: string;
  detail: string;
  district: string;
  points: number;
};
/** Who a player id is, as far as scoring needs to know. */
export type Who = { name: string; side: Side; human: boolean; account: boolean } | null;
/** Points one player brought their faction, to tell them. */
export type Credit = { to: string; pts: number; side: Side; why: string };

export const WAR = {
  district: 'Midtown',
  /** a won operation is worth its severity in district control (rules INCIDENT_TYPES.control): 10..25 */
  uncontested: 0.5,
  arrest: 2,
  escape: 2,
  /** taking a district (control past ±30) */
  flip: 50,
  /** how many points one player can bring their faction per UTC day */
  budgetAccount: 150,
  budgetGuest: 60,
  pairCool: 15 * 60, // s: the same Hero arresting the same Destroyer
  escapeCool: 10 * 60, // s: the same Destroyer escaping
  /** history kept in memory and sent to players */
  keep: 30,
  milestones: [100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000],
};

const zero = (): WarTotals => ({ h: 0, v: 0, ops: { h: 0, v: 0 }, arrests: 0, escapes: 0, flips: { h: 0, v: 0 } });
const NAME = { h: 'Heroes', v: 'Destroyers' } as const;
const day = (ms: number) => Math.floor(ms / 86400000);

export class War {
  /** totals as last saved, plus what has happened since */
  t: WarTotals;
  history: HistoryRow[];
  /** not yet saved: points, counters and history rows since the last commit */
  private dt: WarTotals = zero();
  private newRows: HistoryRow[] = [];
  private budget = new Map<string, { d: number; used: number }>();
  private cool = new Map<string, number>();
  /** called with each new history row and each player's credit (the hub sends them on) */
  onRow: (r: HistoryRow) => void = () => {};
  onCredit: (c: Credit) => void = () => {};
  now: () => number;

  constructor(saved?: { totals?: Partial<WarTotals> | null; history?: HistoryRow[] | null }, now = () => Date.now()) {
    this.now = now;
    this.t = { ...zero(), ...(saved?.totals || {}) };
    this.t.ops = { ...zero().ops, ...(saved?.totals?.ops || {}) };
    this.t.flips = { ...zero().flips, ...(saved?.totals?.flips || {}) };
    this.history = (saved?.history || []).slice(0, WAR.keep);
  }

  summary() {
    const { h, v, ops, arrests, escapes, flips } = this.t;
    return { h, v, ops, arrests, escapes, flips, district: WAR.district };
  }

  /** Points a player may still bring their faction today. */
  left(id: string, who: NonNullable<Who>) {
    const d = day(this.now());
    let b = this.budget.get(id);
    if (!b || b.d !== d) this.budget.set(id, (b = { d, used: 0 }));
    return Math.max(0, (who.account ? WAR.budgetAccount : WAR.budgetGuest) - b.used);
  }
  private spend(id: string, pts: number) {
    const b = this.budget.get(id);
    if (b) b.used += pts;
  }

  /**
   * Share `pts` among the contributors, each within their remaining budget. Returns what was actually awarded.
   */
  private award(side: Side, pts: number, ids: string[], whoOf: (id: string) => Who, why: string) {
    const people = ids.map((id) => [id, whoOf(id)] as const).filter(([, w]) => w && w.human && w.side === side);
    if (!people.length || pts <= 0) return 0;
    let total = 0;
    // whole points, shared out exactly: 5 between two players is 3 + 2
    const base = Math.floor(pts / people.length);
    let extra = pts - base * people.length;
    for (const [id, w] of people) {
      const share = base + (extra > 0 ? (extra--, 1) : 0);
      const got = Math.min(share, this.left(id, w!));
      if (got <= 0) continue;
      this.spend(id, got);
      total += got;
      this.onCredit({ to: id, pts: got, side, why });
    }
    this.add(side, total);
    return total;
  }
  private add(side: Side, pts: number) {
    if (pts <= 0) return;
    const before = this.t[side];
    this.t[side] += pts;
    this.dt[side] += pts;
    for (const m of WAR.milestones)
      if (before < m && this.t[side] >= m)
        this.row('milestone', side, `${NAME[side]} reach ${m.toLocaleString('en-US')} war points`, 'Every point was won in play on the live server.', 0);
  }
  private row(kind: HistoryRow['kind'], side: Side | '', title: string, detail: string, points: number) {
    const r: HistoryRow = { at: new Date(this.now()).toISOString(), kind, side, title, detail, district: WAR.district, points };
    this.history.unshift(r);
    this.history.length = Math.min(this.history.length, WAR.keep);
    this.newRows.push(r);
    this.onRow(r);
  }

  /** Score one decided outcome. `whoOf` describes a player id at this moment (null if unknown). */
  score(e: WarEvent, whoOf: (id: string) => Who) {
    const s = this.now() / 1000;
    if (e.k === 'incident') {
      const T = INCIDENT_TYPES[e.type];
      const site = SITES.find((x) => x.id === e.site);
      const winners = e.winner === 'v' ? e.by : e.heroes;
      const losers = e.winner === 'v' ? e.heroes : e.by;
      const contested = losers.some((id) => whoOf(id)?.human);
      const pts = Math.round(T.control * (contested ? 1 : WAR.uncontested));
      const got = this.award(e.winner, pts, winners, whoOf, T.title);
      if (got > 0) this.t.ops[e.winner]++, this.dt.ops[e.winner]++;
      // only operations a real player took part in become history; bot-only skirmishes are not the world's story
      if (winners.concat(losers).some((id) => whoOf(id)?.human)) {
        const names = winners.map((id) => whoOf(id)).filter((w) => w && w.human).map((w) => w!.name);
        this.row(
          'operation',
          e.winner,
          `${T.title} at ${site ? site.where : 'Midtown'}: ${e.winner === 'v' ? 'the Destroyers got away' : 'the Heroes stopped it'}`,
          (names.length ? names.slice(0, 4).join(', ') + (names.length > 4 ? ` and ${names.length - 4} more` : '') + '. ' : '') +
            e.reason +
            (contested ? '' : ' (uncontested: half points)'),
          got,
        );
      }
      return got;
    }
    if (e.k === 'arrest') {
      const a = whoOf(e.by),
        t = whoOf(e.who);
      if (!a || !t || !a.human || !t.human) return 0; // police arrests and bots do not score
      const key = 'a:' + e.by + '>' + e.who;
      if ((this.cool.get(key) || 0) > s) return 0;
      this.cool.set(key, s + WAR.pairCool);
      this.t.arrests++, this.dt.arrests++;
      return this.award('h', WAR.arrest, [e.by], whoOf, 'Arrest');
    }
    if (e.k === 'escape') {
      const w = whoOf(e.who);
      if (!w || !w.human) return 0;
      const key = 'e:' + e.who;
      if ((this.cool.get(key) || 0) > s) return 0;
      this.cool.set(key, s + WAR.escapeCool);
      this.t.escapes++, this.dt.escapes++;
      return this.award('v', WAR.escape, [e.who], whoOf, e.how === 'bribe' ? 'Bribed out' : 'Broke out');
    }
    if (e.k === 'district') {
      if (e.to === 'CONTESTED') {
        this.row('district', '', `${WAR.district} is contested`, `${e.from === 'HERO_CONTROLLED' ? 'The Heroes' : 'The Destroyers'} lost their hold on the district.`, 0);
        return 0;
      }
      const side: Side = e.to === 'HERO_CONTROLLED' ? 'h' : 'v';
      // a district change follows operations the authority already decided: it is the faction's, not a player's
      this.add(side, WAR.flip);
      this.t.flips[side]++, this.dt.flips[side]++;
      this.row(
        'district',
        side,
        side === 'h' ? `The Heroes secured ${WAR.district}` : `The Destroyers took ${WAR.district}`,
        `District control reached ${Math.abs(Math.round(e.control))} for the ${NAME[side]}.`,
        WAR.flip,
      );
      return WAR.flip;
    }
    return 0;
  }

  /** Whether anything is waiting to be saved. */
  get dirty() {
    return this.newRows.length > 0 || JSON.stringify(this.dt) !== JSON.stringify(zero());
  }
  /** What to save: additions since the last commit. Call committed() with it once saved. */
  pending() {
    return { delta: JSON.parse(JSON.stringify(this.dt)) as WarTotals, rows: this.newRows.slice() };
  }
  /** The save succeeded: forget what it held (anything added meanwhile stays pending). */
  committed(p: { delta: WarTotals; rows: HistoryRow[] }, saved?: Partial<WarTotals> | null) {
    const d = this.dt;
    d.h -= p.delta.h;
    d.v -= p.delta.v;
    d.arrests -= p.delta.arrests;
    d.escapes -= p.delta.escapes;
    for (const k of ['h', 'v'] as const) {
      d.ops[k] -= p.delta.ops[k];
      d.flips[k] -= p.delta.flips[k];
    }
    this.newRows.splice(0, p.rows.length);
    // the database's totals are the truth (another server instance, or an earlier save, may have added more)
    if (saved && Number.isFinite(saved.h) && Number.isFinite(saved.v)) {
      const t = this.t;
      t.h = Math.max(t.h, (saved.h as number) + d.h);
      t.v = Math.max(t.v, (saved.v as number) + d.v);
    }
  }
}
