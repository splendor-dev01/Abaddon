// HX-60 real keyboard input and solo authority. The actual update loop is stepped for software WebGL.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM || await chromiumBinary.executablePath(),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:800,height:450}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.env.ABADDON_BASE_URL || 'http://127.0.0.1:5176',{timeout:120000});
  await page.waitForFunction(()=>document.getElementById('loading')?.hidden===true,null,{timeout:240000});
  await page.evaluate(async()=>{
    const f=window.__fl;f.CAPTURE.hold=true;f.pickFaction('h');f.enterCity();document.querySelector('#command').hidden=true;document.querySelector('#intro').hidden=true;document.body.classList.remove('incmd');
    const gun=await import('/src/combat/guns.ts');await gun.loadWeapons();for(let i=0;i<20;i++)f.update(.05);
    const {cleanShop}=await import('/src/conflict/stores.ts');f.CW.link.A.s.players.me.stats.shop=cleanShop({guns:['lmg']});const r=f.CW.link.send({t:'loadout',w:['bat','pistol','lmg'],a:[]});if(!r.ok)throw Error(JSON.stringify(r));
    for(let i=0;i<20;i++)f.update(.05); f.cam.pitch=.8;
    window.__lmgAudio=[];const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){if(this.buffer){const a=this.buffer.getChannelData(0);let peak=0;for(let i=0;i<a.length;i++)peak=Math.max(peak,Math.abs(a[i]));window.__lmgAudio.push({duration:this.buffer.duration,peak});}return start.apply(this,args);};
  });
  await page.keyboard.press('Digit3');await page.waitForTimeout(750);
  await page.evaluate(()=>{for(let i=0;i<20;i++)window.__fl.update(.05);});
  const before=await page.evaluate(()=>{const f=window.__fl,k=f.CW.v.players[f.CW.link.me].kit;return {id:k.w[k.sel],mag:k.ammo.lmg.m,draw:f.player.gs.draw,pitch:f.cam.pitch,x:f.player.x,z:f.player.z};});
  assert.equal(before.id,'lmg');assert.equal(before.mag,100);assert.ok(before.draw<=0);
  const weight=await page.evaluate(async()=>{const f=window.__fl;const {MOVE_MUL}=await import('/src/combat/gunInput.ts');const {loadKg,speedFactor,WEAPONS}=await import('/src/conflict/arms.ts');const k=f.CW.v.players.me.kit;return {actual:MOVE_MUL.v,expected:speedFactor(loadKg(k.lo))*WEAPONS.lmg.move,rifle:speedFactor(loadKg({w:['bat','pistol','rifle'],a:[]}))*WEAPONS.rifle.move};});assert.ok(Math.abs(weight.actual-weight.expected)<1e-8,JSON.stringify(weight));assert.ok(weight.actual<weight.rifle);
  await page.keyboard.down('KeyW');await page.keyboard.down('KeyJ');
  let observed=0,flashes=0,lights=0,casings=0;
  for(let i=0;i<20;i++){
    await page.waitForTimeout(85);
    const sample=await page.evaluate(()=>{const f=window.__fl;f.update(.05); const g=f.player.gs;return {mag:f.CW.v.players.me.kit.ammo.lmg.m,flash:!!f.scene.getObjectByName('gun_muzzle_flash')?.visible,light:!!f.scene.getObjectByName('lmg_muzzle_light')?.intensity,cases:f.scene.children.filter(o=>o.name==='gun_casing_r'&&o.visible).length,pulse:g.lmgPulse,pitch:f.cam.pitch};});
    observed=Math.max(observed,100-sample.mag); flashes+=+sample.flash;lights+=+sample.light;casings=Math.max(casings,sample.cases);
  }
  await page.keyboard.up('KeyJ');await page.keyboard.up('KeyW');
  const burst=await page.evaluate(()=>{const f=window.__fl,g=f.player.gs;return {mag:f.CW.v.players.me.kit.ammo.lmg.m,pulse:g.lmgPulse,pitch:f.cam.pitch,x:f.player.x,z:f.player.z,sounds:window.__lmgAudio.filter(x=>x.duration>.41&&x.duration<.43&&x.peak>.1).length};});
  assert.ok(observed>=8,JSON.stringify({observed,burst}));assert.ok(burst.pulse>.1);assert.ok(burst.pitch<before.pitch);assert.ok(Math.hypot(burst.x-before.x,burst.z-before.z)>.05);
  assert.ok(flashes>0 && lights>0 && casings>0,JSON.stringify({flashes,lights,casings}));assert.ok(burst.sounds>=3,JSON.stringify(burst));
  const recovery=await page.evaluate(()=>{const f=window.__fl;for(let i=0;i<35;i++)f.update(.05);return f.player.gs.lmgPulse;});assert.ok(recovery<burst.pulse*.1,JSON.stringify({burst,recovery}));
  await page.keyboard.press('KeyR');
  const reload=await page.evaluate(()=>{window.__fl.update(.05);const r=window.__fl.player.gs.rel;return {active:!!r,empty:r?.empty,cues:r?.cues.map(x=>x.sound)};});
  assert.deepEqual(reload,{active:true,empty:false,cues:['bolt','magout','magin','bolt']});
  await page.waitForTimeout(5000);
  const full=await page.evaluate(()=>{const f=window.__fl;for(let i=0;i<95;i++)f.update(.05);return {mag:f.CW.v.players.me.kit.ammo.lmg.m,active:!!f.player.gs.rel};});
  assert.deepEqual(full,{mag:100,active:false});
  // Arrange a single round in the solo authority, then fire/reload through real keys.
  await page.evaluate(()=>{window.__fl.CW.link.A.s.players.me.kit.ammo.lmg.m=1;});
  await page.waitForTimeout(700);await page.evaluate(()=>{for(let i=0;i<4;i++)window.__fl.update(.05);});
  await page.keyboard.press('KeyJ');
  const last=await page.evaluate(()=>{const f=window.__fl;f.update(.05);return f.CW.v.players.me.kit.ammo.lmg.m;});assert.equal(last,0);
  await page.keyboard.press('KeyR');
  const empty=await page.evaluate(()=>{window.__fl.update(.05);const r=window.__fl.player.gs.rel;return {empty:r?.empty,cues:r?.cues.map(x=>x.sound)};});
  assert.deepEqual(empty,{empty:false,cues:['bolt','magout','magin','bolt']});
  await page.waitForTimeout(5000);await page.evaluate(()=>{for(let i=0;i<95;i++)window.__fl.update(.05);});
  const detail=await page.evaluate(async()=>{const f=window.__fl,gun=await import('/src/combat/guns.ts'),g=f.player.gs;
    gun.gunReload(f.player,4.6,1,true);gun.updGunFx(2.1);gun.poseGun(f.player,.016,false);
    const hidden=!g.held.mag.visible,cues=g.rel.cues.map(x=>x.sound),cover=g.held.feedCover.rotation.x,belt=g.held.belt.visible;gun.updGunFx(2.51);gun.poseGun(f.player,.016,true);
    const complete=!g.rel,visible=g.held.mag.visible;
    g.held.root.position.set(f.player.x,1000,f.player.z);g.held.root.updateMatrixWorld(true);
    const n=Object.values(f.IMPACT_STAT).reduce((a,b)=>a+b,0),m=g.held.muzzle.getWorldPosition(new f.T.Vector3());
    gun.gunFired(f.player,m.clone().add(new f.T.Vector3(10,0,0)),false);
    const noPhantom=Object.values(f.IMPACT_STAT).reduce((a,b)=>a+b,0)===n;
    const {groundAt}=await import('/src/world/district.ts');
    g.held.root.position.set(f.player.x,groundAt(f.player.x,f.player.z)+2,f.player.z);g.held.root.updateMatrixWorld(true);
    const start=g.held.muzzle.getWorldPosition(new f.T.Vector3());
    gun.gunFired(f.player,start.clone().add(new f.T.Vector3(0,-4,0)),false);
    const surfaceHit=Object.values(f.IMPACT_STAT).reduce((a,b)=>a+b,0)>n;
    gun.gunReload(f.player,4.6,1,true);const r=g.rel;gun.holdWeapon(f.player,'pistol');gun.updGunFx(4.7);
    return {hidden,cues,cover,belt,complete,visible,noPhantom,surfaceHit,cancelled:g.rel===null&&r.t===0};});
  assert.equal(detail.hidden,true);assert.deepEqual(detail.cues,['bolt','magout','magin','bolt']);assert.ok(detail.cover>1);assert.equal(detail.belt,false);assert.ok(detail.complete&&detail.visible&&detail.noPhantom&&detail.surfaceHit&&detail.cancelled,JSON.stringify(detail));
  assert.deepEqual(errors,[]);console.log('HX-60 browser integration:',JSON.stringify({before,weight,burst,observed,flashes,lights,casings,recovery,reload,full,last,empty,detail}));
} finally {await browser.close();}
