import assert from 'node:assert/strict';
import {riflePressure,rifleShotPressure,rifleRecoil,rifleMagazine} from '../src/combat/rifle-presentation.ts';
import {reloadCues,advanceReloadCues} from '../src/combat/reload-cues.ts';
let p=0; for(let i=0;i<12;i++){p=riflePressure(p,.07);p=rifleShotPressure(p);}
assert.ok(p>.6 && p<=1);
assert.ok(rifleRecoil(p,false,1).pitch > rifleRecoil(0,false,1).pitch);
assert.ok(rifleRecoil(p,true,1).pitch < rifleRecoil(p,false,1).pitch);
assert.ok(rifleRecoil(p,false,1).yaw * rifleRecoil(p,false,2).yaw < 0);
assert.ok(riflePressure(p,2)<.01);
let a=1,b=1;for(let i=0;i<30;i++)a=riflePressure(a,1/30);for(let i=0;i<120;i++)b=riflePressure(b,1/120);assert.ok(Math.abs(a-b)<1e-10);
assert.equal(rifleMagazine(.2).visible,true);assert.equal(rifleMagazine(.43).visible,false);assert.equal(rifleMagazine(.6).visible,true);assert.equal(rifleMagazine(.8).down,0);
const tactical=reloadCues('rifle',2.35,1,false), empty=reloadCues('rifle',2.35,1,true);
assert.deepEqual(tactical.map(x=>x.sound),['magout','magin']);assert.deepEqual(empty.map(x=>x.sound),['magout','magin','bolt']);
assert.equal(advanceReloadCues(empty,0,2).sounds.length,3);assert.equal(advanceReloadCues(empty,3,2).sounds.length,0);
console.log('R-16 burst, recoil, recovery, reload and cue tests passed');
