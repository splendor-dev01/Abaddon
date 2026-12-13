// Unit tests for the global war ledger (server/war.ts): what scores, what does not, the farming limits, and that
// totals only ever go up through saves. Run: npm run test:war
import { War, WAR } from '../server/war.ts';
import type { Who } from '../server/war.ts';
import { Authority } from '../src/conflict/rules.ts';
import type { WarEvent } from '../src/conflict/rules.ts';

let passed = 0,
  failed = 0;
function ok(c: unknown, msg: string) {
  if (c) {
    passed++;
    console.log('  ok   ' + msg);
  } else {
    failed++;
    console.log('  FAIL ' + msg);
  }
}
const section = (s: string) => console.log('\n' + s);

let clock = Date.UTC(2026, 11, 13, 12);
const now = () => clock;
const people: Record<string, NonNullable<Who>> = {
  nova: { name: 'Nova', side: 'h', human: true, account: true },
  iris: { name: 'Iris', side: 'h', human: false, account: false }, // a bot Hero
  vex: { name: 'Vex', side: 'v', human: true, account: false },
  rook: { name: 'Rook', side: 'v', human: true, account: true },
  bot: { name: 'Bot', side: 'v', human: false, account: false },
};
const whoOf = (id: string): Who => people[id] || null;
const inc = (o: Partial<Extract<WarEvent, { k: 'incident' }>>): WarEvent => ({
  k: 'incident',
  inc: 'i' + Math.random(),
  type: 'bank_robbery',
  site: 'bank42',
  winner: 'h',
  reason: 'test',
  by: [],
  heroes: [],
  ...o,
});

section('operations');
{
  const w = new War(undefined, now);
  const credits: any[] = [];
  w.onCredit = (c) => credits.push(c);
  let got = w.score(inc({ winner: 'h', by: ['vex'], heroes: ['nova'] }), whoOf);
  ok(got === 25 && w.t.h === 25 && w.t.v === 0, 'a contested bank robbery stopped by a Hero: 25 points to the Heroes');
  ok(credits.length === 1 && credits[0].to === 'nova' && credits[0].pts === 25, 'the Hero who played is credited');
  ok(w.history[0].kind === 'operation' && w.history[0].side === 'h' && w.history[0].points === 25, 'it becomes world history');
  got = w.score(inc({ winner: 'v', type: 'store_robbery', site: 'bodega44', by: ['vex', 'rook'], heroes: [] }), whoOf);
  ok(got === 5 && w.t.v === 5, 'an uncontested store robbery counts half (10 -> 5, shared exactly: 3 + 2)');
  ok(/uncontested/.test(w.history[0].detail), 'history says it was uncontested');
  got = w.score(inc({ winner: 'h', by: ['bot'], heroes: ['iris'] }), whoOf);
  ok(got === 0 && w.history.length === 2, 'bots against bots: no points and no history');
  got = w.score(inc({ winner: 'h', by: ['vex'], heroes: [] }), whoOf);
  ok(got === 0 && w.t.h === 25, 'stopped by the police with no Hero involved: no Hero points (but the story is recorded)');
  ok(w.history.length === 3, 'a human-involved outcome is still history');
  got = w.score(inc({ winner: 'h', by: ['vex'], heroes: ['vex'] }), whoOf);
  ok(got === 0, 'a Destroyer listed among the Heroes earns the Heroes nothing');
}

section('arrests and escapes');
{
  const w = new War(undefined, now);
  ok(w.score({ k: 'arrest', who: 'vex', by: 'nova' }, whoOf) === WAR.arrest, 'a Hero arresting a Destroyer: +2');
  ok(w.score({ k: 'arrest', who: 'vex', by: 'nova' }, whoOf) === 0, 'the same pair again within 15 minutes: nothing');
  clock += WAR.pairCool * 1000 + 1000;
  ok(w.score({ k: 'arrest', who: 'vex', by: 'nova' }, whoOf) === WAR.arrest, 'after the cooldown it counts again');
  ok(w.score({ k: 'arrest', who: 'vex', by: '' }, whoOf) === 0, 'a police arrest scores nothing');
  ok(w.score({ k: 'arrest', who: 'bot', by: 'nova' }, whoOf) === 0, 'arresting a bot scores nothing');
  ok(w.score({ k: 'escape', who: 'rook', how: 'tunnel' }, whoOf) === WAR.escape, 'a Destroyer breaking out: +2');
  ok(w.score({ k: 'escape', who: 'rook', how: 'bribe' }, whoOf) === 0, 'escaping again within 10 minutes: nothing');
  ok(w.t.arrests === 2 && w.t.escapes === 1, 'counters only count scoring events');
}

section('daily budget per player');
{
  const w = new War(undefined, now);
  let sum = 0;
  for (let i = 0; i < 20; i++) sum += w.score(inc({ winner: 'v', by: ['vex'], heroes: ['nova'] }), whoOf);
  ok(sum === WAR.budgetGuest, `a guest brings at most ${WAR.budgetGuest} points a day (got ${sum})`);
  sum = 0;
  for (let i = 0; i < 20; i++) sum += w.score(inc({ winner: 'h', by: ['vex'], heroes: ['nova'] }), whoOf);
  ok(sum === WAR.budgetAccount, `an account brings at most ${WAR.budgetAccount} points a day (got ${sum})`);
  clock += 86400 * 1000;
  ok(w.score(inc({ winner: 'h', by: ['vex'], heroes: ['nova'] }), whoOf) === 25, 'the next day the budget is back');
}

section('districts and milestones');
{
  const w = new War({ totals: { h: 90 } }, now);
  ok(w.score({ k: 'district', from: 'CONTESTED', to: 'HERO_CONTROLLED', control: 31 }, whoOf) === WAR.flip, 'taking the district: +50 to the faction');
  ok(w.t.flips.h === 1 && w.history.some((r) => r.kind === 'milestone' && /100/.test(r.title)), 'crossing 100 points is a milestone');
  ok(w.score({ k: 'district', from: 'HERO_CONTROLLED', to: 'CONTESTED', control: 20 }, whoOf) === 0, 'losing the hold scores nothing');
  ok(w.history[0].title.includes('contested'), '…but is history');
}

section('saving: additions only, totals never go down');
{
  const w = new War({ totals: { h: 100, v: 40 } }, now);
  w.score(inc({ winner: 'h', by: ['vex'], heroes: ['nova'] }), whoOf);
  const p = w.pending();
  ok(p.delta.h === 25 && p.delta.v === 0 && p.rows.length === 1, 'pending holds only what happened since the last save');
  w.score({ k: 'escape', who: 'vex', how: 'tunnel' }, whoOf); // happens while the save is in flight
  w.committed(p, { h: 500, v: 300 }); // another instance had added more meanwhile
  ok(w.t.h === 500 && w.t.v === 302, 'after a save the database totals win, plus what is still pending');
  const p2 = w.pending();
  ok(p2.delta.h === 0 && p2.delta.v === 2 && p2.rows.length === 0, 'the in-flight escape stays pending');
  w.committed(p2, { h: 0, v: 0 }); // a stale answer
  ok(w.t.h === 500 && w.t.v === 302, 'a lower answer never lowers the totals');
  ok(!w.dirty, 'nothing left to save');
}

section('the authority reports decided outcomes (Authority.onWar)');
{
  const A = new Authority({ h: { x: 0, z: 0 }, v: { x: 100, z: 0 } }, null, 1000);
  const seen: WarEvent[] = [];
  A.onWar = (e) => seen.push(e);
  A.cmd('a', { t: 'join', name: 'Ann', side: 'h' });
  A.cmd('b', { t: 'join', name: 'Bo', side: 'v' });
  A.s.city.control = 25;
  A.updCity();
  ok(seen.length === 0, 'no report while nothing changes hands');
  A.s.city.control = 35;
  A.updCity();
  ok(seen.length === 1 && seen[0].k === 'district' && (seen[0] as any).to === 'HERO_CONTROLLED', 'control past 30 is reported as the Heroes taking the district');
  const solo = new Authority({ h: { x: 0, z: 0 }, v: { x: 100, z: 0 } }, null, 1000);
  ok(solo.onWar === null, 'solo play (no host) has no war at all');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
