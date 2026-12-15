import assert from 'node:assert/strict';
import { recommendNext } from '../src/ui/next-action.ts';

const sites = [
  { id: 'a', name: 'A', where: 'A Street', x: 0, z: 0 },
  { id: 'b', name: 'B', where: 'B Street', x: 100, z: 0 },
];
const base = { side: 'v' as const, state: 'ACTIVE', id: 'me', x: 0, z: 0, now: 10, sites, incidents: [], siteCool: {}, maxIncidents: 2 };
assert.equal(recommendNext(base).site?.id, 'a');
assert.equal(recommendNext({ ...base, siteCool: { a: 11 } }).site?.id, 'b');
assert.equal(recommendNext({ ...base, state: 'IMPRISONED' }).kind, 'unavailable');
const inc = { site: 'b', st: 'ACTIVE', alerted: 0, by: ['other'], heroes: [] };
assert.equal(recommendNext({ ...base, incidents: [inc] }).kind, 'operation');
assert.equal(recommendNext({ ...base, side: 'h', incidents: [inc] }).kind, 'jobs');
assert.equal(recommendNext({ ...base, side: 'h', incidents: [{ ...inc, alerted: 2 }] }).site?.id, 'b');
assert.equal(recommendNext({ ...base, incidents: [{ ...inc, st: 'COMPLETED' }] }).site?.id, 'a');
assert.equal(recommendNext({ ...base, siteCool: { a: 100, b: 100 } }).kind, 'jobs');
const myInc = { ...inc, site: 'b', by: ['me'] };
const closer = { ...inc, site: 'a' };
assert.equal(recommendNext({ ...base, incidents: [closer, myInc] }).site?.id, 'b');
console.log('Next-action recommendations: all tests passed.');
