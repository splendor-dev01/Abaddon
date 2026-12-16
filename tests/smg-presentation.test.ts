import assert from 'node:assert/strict';
import {smgPressure,smgShotPressure,smgRecoil,smgMagazine} from '../src/combat/smg-presentation.ts';
import {reloadCues,advanceReloadCues} from '../src/combat/reload-cues.ts';
let p=0; for(let i=0;i<12;i++){p=smgPressure(p,.07);p=smgShotPressure(p);}
assert.ok(p>.6 && p<=1);
assert.ok(smgRecoil(p,false,1).pitch > smgRecoil(0,false,1).pitch);
assert.ok(smgRecoil(p,true,1).pitch < smgRecoil(p,false,1).pitch);
assert.ok(smgRecoil(p,false,1).yaw * smgRecoil(p,false,2).yaw < 0);
assert.ok(smgPressure(p,2)<.01);
let a=1,b=1;for(let i=0;i<30;i++)a=smgPressure(a,1/30);for(let i=0;i<120;i++)b=smgPressure(b,1/120);assert.ok(Math.abs(a-b)<1e-10);
assert.equal(smgMagazine(.2).visible,true);assert.equal(smgMagazine(.43).visible,false);assert.equal(smgMagazine(.6).visible,true);assert.equal(smgMagazine(.8).down,0);
const tactical=reloadCues('smg',1.9,1,false), empty=reloadCues('smg',1.9,1,true);
assert.deepEqual(tactical.map(x=>x.sound),['magout','magin']);assert.deepEqual(empty.map(x=>x.sound),['magout','magin','bolt']);
assert.equal(advanceReloadCues(empty,0,2).sounds.length,3);assert.equal(advanceReloadCues(empty,3,2).sounds.length,0);
console.log('K-7 burst, recoil, recovery, reload and cue tests passed');
