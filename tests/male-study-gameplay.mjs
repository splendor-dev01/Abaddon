// Deterministic local gameplay smoke test. It does not certify natural inputs, online play or device performance.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch({ ...(process.env.ABADDON_CHROMIUM ? {executablePath:process.env.ABADDON_CHROMIUM}:{}), args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const base=process.env.ABADDON_BASE_URL || 'http://127.0.0.1:5180';
try {
 const p=await browser.newPage({viewport:{width:640,height:360}});
 const errors=[]; p.on('pageerror',e=>errors.push(e.message));
 await p.goto(`${base}/?adapt=0`);
 await p.waitForFunction(()=>document.getElementById('loading')?.hidden===true,null,{timeout:240000});
 await p.evaluate(()=>{window.__fl.CAPTURE.hold=true;window.__fl.pickFaction('v');window.__fl.S.skin.gd=0;window.__fl.S.skin.gx=1;window.__fl.enterCity();document.querySelector('#command').hidden=true;});
 await p.waitForFunction(()=>{const h=window.__fl.player.rig.human;return h.base==='male_villain'&&!h.standIn},null,{timeout:120000});
 const r=await p.evaluate(async()=>{
  const {startAttack}=await import('/src/combat/attacks.ts'); const {pose}=await import('/src/characters/pose.ts');
  const f=window.__fl, pl=f.player;f.FIGHTERS.forEach(x=>{if(x!==pl)x.active=false});
  const step=n=>{for(let i=0;i<n;i++)f.update(1/60)};
  step(3);let before={x:pl.x,z:pl.z};f.keys.KeyW=true;step(60);f.keys.KeyW=false;
  let distance=Math.hypot(pl.x-before.x,pl.z-before.z);step(50);
  window.dispatchEvent(new KeyboardEvent('keydown',{code:'Digit4'}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'Digit4'}));
  Object.assign(pl,{hurt:0,dead:0,dodge:0,atk:null,active:true});let previous=pl.seq;startAttack(pl,'p1');pose(pl,1/60);
  const punch={previous,seq:pl.seq,kind:pl.atk?.k,clip:pl.rig.human.oneShot?.getClip().name};step(60);
  f.keys.Space=true;step(6);const jump={y:pl.y,vy:pl.vy};f.keys.Space=false;
  return {mode:f.S.mode,base:pl.rig.human.base,distance,punch,jump,grounder:!!pl.rig._maleStudyGrounder,groundSamples:pl.rig._maleStudyGrounder?.sampleCount};
 });
 assert.equal(r.mode,'play');assert.equal(r.base,'male_villain');assert.ok(r.distance>.1);assert.ok(r.grounder && r.groundSamples > 2);assert.equal(r.punch.kind,'p1');assert.equal(r.punch.clip,'punch');assert.ok(r.punch.seq>r.punch.previous);assert.ok(r.jump.y>0);assert.deepEqual(errors,[]);
 console.log('Male gameplay smoke:',JSON.stringify(r));
} finally {await browser.close()}
