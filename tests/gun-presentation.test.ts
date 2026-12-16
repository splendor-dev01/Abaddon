import assert from 'node:assert/strict';
import { WEAPONS } from '../src/conflict/arms.ts';
import { reloadCues, advanceReloadCues, casingEjectDelay } from '../src/combat/reload-cues.ts';

const firearms = Object.values(WEAPONS).filter(w => w.mag > 0);
assert.equal(firearms.length, 8);
for (const w of firearms) {
  const duration = w.perShell ? w.perShell * 4 : w.reload;
  const cues = reloadCues(w.id, duration, 4);
  assert.ok(cues.length, `${w.id} has reload cues`);
  assert.ok(cues.every((c, i) => c.at >= 0 && c.at <= duration && (!i || c.at >= cues[i - 1].at)), `${w.id} cues ordered and in range`);
  let cursor = 0;
  const played: string[] = [];
  for (let t = 0; t <= duration + 0.05; t += 0.05) {
    const step = advanceReloadCues(cues, cursor, t);
    cursor = step.cursor;
    played.push(...step.sounds.map(c => c.sound));
  }
  assert.deepEqual(played, cues.map(c => c.sound), `${w.id} cues play once`);
  assert.deepEqual(advanceReloadCues(cues, cursor, duration * 2).sounds, []);
}
assert.equal(reloadCues('shotgun', 2, 4).filter(c => c.sound === 'shell').length, 4);
assert.equal(reloadCues('shotgun', 2, 1).filter(c => c.sound === 'shell').length, 1);
assert.ok(!reloadCues('rpg', 2, 1).some(c => c.sound === 'magout'));
assert.ok(!reloadCues('gl', 2, 1).some(c => c.sound === 'magout'));
assert.ok(casingEjectDelay('shotgun') > 0 && casingEjectDelay('sniper') > 0);
assert.equal(casingEjectDelay('rifle'), 0);
assert.equal(reloadCues('shotgun', NaN, NaN).length, 1);
// A single delayed frame must not lose cues or play them more than once.
const cues = reloadCues('lmg', 4, 1);
const crossed = advanceReloadCues(cues, 0, 4);
assert.equal(crossed.sounds.length, cues.length);
assert.equal(advanceReloadCues(cues, crossed.cursor, 5).sounds.length, 0);
console.log('gun presentation cue tests passed for all eight firearms');
