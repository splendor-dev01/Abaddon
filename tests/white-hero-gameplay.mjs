// Deterministic local gameplay smoke test. It does not certify natural inputs, online play or device performance.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch({ ...(process.env.ABADDON_CHROMIUM ? {executablePath:process.env.ABADDON_CHROMIUM}:{}), args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const base=process.env.ABADDON_BASE_URL || 'http://127.0.0.1:5173';
const gender=process.env.ABADDON_HERO_GENDER || 'male';
const heroBase=`hero_${gender}_white`;
try {
 const p=await browser.newPage({viewport:{width:640,height:360}});
 const errors=[]; p.on('pageerror',e=>errors.push(e.message));
 let failed=0;
 if (process.env.ABADDON_TEST_LATE_INIT === '1') await p.route('**/src/characters/humans.ts*', async route => {
  const response=await route.fetch(), source=await response.text();
  const marker='await loadFabrics();';
  assert.ok(source.includes(marker), 'late initialization injection point missing');
  const injected=source.replace(marker, marker+`
 if (only?.includes('${heroBase}') && !window.__lateInitTestFired) { window.__lateInitTestFired=true; throw new Error('injected late initialization failure'); }`);
  await route.fulfill({response,body:injected});
 });
 if (process.env.ABADDON_TEST_RETRY === '1') await p.route('**/assets/characters/hero_*_white.glb', route => { if (failed++ < 2) return route.abort('failed'); return route.continue(); });
 await p.goto(`${base}/?adapt=0`);
 await p.waitForFunction(()=>document.getElementById('loading')?.hidden===true,null,{timeout:240000});
 await p.evaluate((g)=>{window.__fl.CAPTURE.hold=true;window.__fl.pickFaction('h');window.__fl.S.skin.gd=(g==='female'?1:0);window.__fl.S.skin.gx=1;window.__fl.enterCity();document.querySelector('#command').hidden=true;}, gender);
 await p.waitForFunction((expected)=>{const h=window.__fl.player.rig.human;return h.base===expected&&!h.standIn},heroBase,{timeout:120000});
 const r=await p.evaluate(async()=>{
  const {startAttack}=await import('/src/combat/attacks.ts'); const {pose}=await import('/src/characters/pose.ts');
  const f=window.__fl, pl=f.player;f.FIGHTERS.forEach(x=>{if(x!==pl)x.active=false});
  const step=n=>{for(let i=0;i<n;i++)f.update(1/60)};
  const soles=[];
  const sampleSole=()=>{
   const h=pl.rig.human, shoe=h.model.getObjectByName('duo_shoes');
   h.root.updateMatrixWorld(true); shoe.skeleton.update();const v=new f.T.Vector3();let min=Infinity;
   for(let i=0;i<shoe.geometry.attributes.position.count;i++){shoe.getVertexPosition(i,v);shoe.localToWorld(v);min=Math.min(min,v.y);}
   soles.push(min-(pl.gy||0));
  };
  step(3);let before={x:pl.x,z:pl.z};f.keys.KeyW=true;
  for(let i=0;i<60;i++){step(1);if(i%10===0)sampleSole();} f.keys.KeyW=false;
  let distance=Math.hypot(pl.x-before.x,pl.z-before.z);step(50);
  window.dispatchEvent(new KeyboardEvent('keydown',{code:'Digit4'}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'Digit4'}));
  Object.assign(pl,{hurt:0,dead:0,dodge:0,atk:null,active:true});let previous=pl.seq;startAttack(pl,'p1');pose(pl,1/60);
  const punch={previous,seq:pl.seq,kind:pl.atk?.k,clip:pl.rig.human.oneShot?.getClip().name};step(60);
  f.keys.Space=true;step(6);const jump={y:pl.y,vy:pl.vy};f.keys.Space=false;
  return {mode:f.S.mode,base:pl.rig.human.base,distance,punch,jump,grounder:!!pl.rig._maleStudyGrounder,groundSamples:pl.rig._maleStudyGrounder?.sampleCount,soleRange:[Math.min(...soles),Math.max(...soles)]};
 });
 if (process.env.ABADDON_TEST_LATE_INIT === '1') assert.equal(await p.evaluate(()=>window.__lateInitTestFired),true,'late initialization failure was not injected');
 if (process.env.ABADDON_TEST_RETRY === '1') assert.ok(failed >= 3, 'stand-in did not retry after both initial loads failed');
 assert.equal(r.mode,'play');assert.equal(r.base,heroBase);assert.ok(r.distance>.1);assert.ok(r.grounder && r.groundSamples > 2);assert.ok(r.soleRange[0]>-0.03 && r.soleRange[1]<0.03, `gameplay sole range ${r.soleRange}`);assert.equal(r.punch.kind,'p1');assert.equal(r.punch.clip,'punch');assert.ok(r.punch.seq>r.punch.previous);assert.ok(r.jump.y>0);assert.deepEqual(errors,[]);
 console.log('Hero gameplay smoke:',JSON.stringify(r));
} finally {await browser.close()}
