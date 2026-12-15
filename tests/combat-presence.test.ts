import assert from 'node:assert/strict';
import { Authority } from '../src/conflict/rules.ts';
import { mapPlayers, separatePlayerDots } from '../src/ui/map-players.ts';
const bases = { h: { x: 0, z: 0 }, v: { x: 0, z: 10 } };
for (const [attacker, target] of [['h','v'], ['v','h']] as const) {
  const A = new Authority(bases, null, 1000, () => 0);
  A.cmd('h', { t: 'join', name: 'Hero', side: 'h' }); A.cmd('v', { t: 'join', name: 'Villain', side: 'v' });
  const a = A.s.players[attacker], t = A.s.players[target];
  Object.assign(a, { x: 0, z: 0, pt: 1000, ry: 0 }); Object.assign(t, { x: 0, z: 2, pt: 1000 });
  A.tick(1001);
  let r = A.cmd(attacker, { t: 'hit', to: target, dmg: 20, k: 'k', ry: 0 });
  assert.ok(r.ok && t.hp < t.max, `${attacker} can hit ${target}`);
  t.hp = t.max;
  assert.ok(A.cmd(attacker, { t: 'equip', s: 0 }).ok);
  A.tick(1002);
  r = A.cmd(attacker, { t: 'hit', to: target, dmg: 12, k: 'p1', ry: 0 });
  assert.ok(r.ok && t.hp < t.max, `${attacker} melee weapon hurts ${target}`);
  t.hp = t.max;
  assert.ok(A.cmd(attacker, { t: 'equip', s: 1 }).ok);
  A.tick(1004);
  r = A.cmd(attacker, { t: 'shoot', to: target, ry: 0, aim: true });
  assert.ok(r.ok && r.a.hits > 0 && t.hp < t.max, `${attacker} shoots ${target}`);
  A.cmd(target, { t: 'leave' }); A.tick(1005);
  assert.equal(A.cmd(attacker, { t: 'hit', to: target, dmg: 20, k: 'k', ry: 0 }).ok, false, 'disconnected player cannot be hit');
}
for (const [driver, target] of [['h','v'], ['v','h']] as const) {
  const A = new Authority(bases, null, 1000, () => 0);
  A.cmd('h', { t: 'join', name: 'Hero', side: 'h' }); A.cmd('v', { t: 'join', name: 'Villain', side: 'v' });
  const p = A.s.players[driver], t = A.s.players[target];
  Object.assign(p, { x: 0, z: 0, pt: 1000, veh: 'sedan' }); Object.assign(t, { x: 0, z: 4 });
  A.tick(1000.5);
  assert.ok(A.cmd(driver, { t: 'pos', x: 0, z: 6 }).ok);
  assert.ok(t.hp < t.max, `${driver} vehicle damages ${target} on a validated sweep`);
  const hp = t.hp;
  A.tick(1000.8); A.cmd(driver, { t: 'pos', x: 0, z: 3 });
  assert.equal(t.hp, hp, 'repeated contact is rate-limited');
}
const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [String(i), { id: String(i), x: i, z: i, side: i % 2 ? 'h' : 'v', online: true, st: 'ACTIVE' }]));
assert.equal(mapPlayers(many, '0').length, 39, 'all other active players represented');
many['1'].online = false; many['2'].st = 'DOWNED';
assert.equal(mapPlayers(many, '0').length, 37);
console.log('Faction combat, vehicle impacts, offline targeting and shared player map passed.');

// Presence disappearance is sent on the next lite state, not only on the next full state.
const { Hub } = await import('../server/hub.ts');
const hub = new Hub(bases, null, { log: () => {} });
function socket() {
  return { data: [] as any[], open: true, send(s: string) { this.data.push(JSON.parse(s)); }, close() { this.open = false; }, isOpen() { return this.open; } };
}
const sa = socket(), sb = socket();
const ca = hub.connect(sa), cb = hub.connect(sb);
ca.message(JSON.stringify({ t: 'hello', token: 'aaaaaaaaaaaaaaaa', name: 'A', side: 'h' }));
cb.message(JSON.stringify({ t: 'hello', token: 'bbbbbbbbbbbbbbbb', name: 'B', side: 'v' }));
await new Promise(resolve => setTimeout(resolve, 0));
hub.tick();
const bid = sb.data.find(x => x.t === 'welcome').id;
assert.ok(sa.data.at(-1).v.players[bid], 'full state includes other player');
cb.close(); hub.tick();
assert.ok(sa.data.at(-1).v.removedPlayers?.includes(bid), 'offline player removed in next lite state');
const sb2 = socket(), cb2 = hub.connect(sb2);
cb2.message(JSON.stringify({ t: 'hello', token: 'bbbbbbbbbbbbbbbb', name: 'B', side: 'v' }));
await new Promise(resolve => setTimeout(resolve, 0));
hub.tick();
assert.ok(sa.data.at(-1).v.players[bid], 'rejoining player is sent again');
cb2.close(); hub.tick();
assert.ok(sa.data.at(-1).v.removedPlayers?.includes(bid), 'repeated removal is never suppressed by delta caching');
ca.close();
console.log('Presence disconnect and repeated reconnect remove ghosts in lite states.');
const crowded = new Hub(bases, null, { log: () => {} });
const clients: ReturnType<typeof crowded.connect>[] = [], sockets: ReturnType<typeof socket>[] = [];
for (let i = 0; i < 25; i++) {
  const s = socket(), c = crowded.connect(s);
  sockets.push(s); clients.push(c);
  c.message(JSON.stringify({ t: 'hello', token: i.toString(16).padStart(16, '0'), name: `Player${i}`, side: i % 2 ? 'v' : 'h' }));
}
await new Promise(resolve => setTimeout(resolve, 0));
crowded.tick();
assert.equal(crowded.online, 25);
const state = sockets[0].data.at(-1).v;
assert.equal(Object.values(state.players).filter((p: any) => p.online && p.st === 'ACTIVE').length, 25);
for (const c of clients) c.close();
console.log('25 independent hub connections receive the full shared roster (in-process test).');

for (const point of [{ x: 140, y: 140 }, { x: 270, y: 140 }]) {
  const dots = separatePlayerDots(Array.from({ length: 80 }, () => point), 140, 130);
  assert.equal(new Set(dots.map(p => `${p.x},${p.y}`)).size, 80, '80 coincident players receive distinct markers');
  assert.ok(dots.every(p => Math.hypot(p.x - 140, p.y - 140) <= 130));
}
console.log('Coincident and off-screen edge markers remain distinct at 80-player capacity.');
