import assert from 'node:assert/strict';
import {marksmanBolt,marksmanMagazine} from '../src/combat/marksman-presentation.ts';
import {reloadCues,advanceReloadCues,casingEjectDelay} from '../src/combat/reload-cues.ts';
assert.deepEqual(marksmanBolt(0),{back:0,lift:0});assert.equal(marksmanBolt(.2).lift,1);assert.ok(marksmanBolt(.4).back>.9);assert.equal(marksmanBolt(.9).back,0);assert.equal(marksmanBolt(.9).lift,0);
assert.equal(marksmanMagazine(.2).visible,true);assert.equal(marksmanMagazine(.45).visible,false);assert.equal(marksmanMagazine(.6).visible,true);assert.equal(marksmanMagazine(.8).down,0);
const tac=reloadCues('sniper',3.1,1,false),empty=reloadCues('sniper',3.1,1,true);assert.deepEqual(tac.map(x=>x.sound),['magout','magin']);assert.deepEqual(empty.map(x=>x.sound),['magout','magin','bolt']);assert.equal(advanceReloadCues(empty,0,4).sounds.length,3);assert.equal(advanceReloadCues(empty,3,4).sounds.length,0);assert.equal(casingEjectDelay('sniper'),.45);
console.log('L-50 bolt, magazine, reload cues and casing timing passed');
