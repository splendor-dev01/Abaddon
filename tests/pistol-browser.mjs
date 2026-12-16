// Real local-authority P-9 input plus focused visual/sound integration. Software WebGL, not a device benchmark.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM || await chromiumBinary.executablePath(),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:800,height:450}});
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.env.ABADDON_BASE_URL || 'http://127.0.0.1:5176',{timeout:120000});
  await page.waitForFunction(()=>document.getElementById('loading')?.hidden===true,null,{timeout:240000});
  await page.evaluate(async()=>{
    const f=window.__fl; f.CAPTURE.hold=true; f.pickFaction('h'); f.enterCity();
    document.querySelector('#command').hidden=true; document.querySelector('#intro').hidden=true; document.body.classList.remove('incmd');
    const gun=await import('/src/combat/guns.ts'); await gun.loadWeapons();
    for(let i=0;i<20;i++) f.update(.05);
    window.__audioStarted=[];
    const original=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      if(this.buffer) {const a=this.buffer.getChannelData(0); let peak=0; for(let i=0;i<a.length;i++) peak=Math.max(peak,Math.abs(a[i])); window.__audioStarted.push({duration:this.buffer.duration,peak});}
      return original.apply(this,args);
    };
  });
  // A real gesture unlocks audio. Select the sidearm with its actual key binding.
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(700);
  await page.evaluate(()=>{for(let i=0;i<20;i++) window.__fl.update(.05);});
  const before=await page.evaluate(()=>{const f=window.__fl,k=f.CW.v.players[f.CW.link.me].kit;return {id:k.w[k.sel],mag:k.ammo.pistol.m,held:f.player.gs?.id,draw:f.player.gs?.draw};});
  assert.equal(before.id,'pistol'); assert.equal(before.held,'pistol'); assert.ok(before.draw<=0,JSON.stringify(before));
  await page.keyboard.press('KeyJ');
  const shot=await page.evaluate(async()=>{
    const f=window.__fl; f.update(.05);
    const g=f.player.gs, k=f.CW.v.players[f.CW.link.me].kit;
    const light=f.scene.getObjectByName('pistol_muzzle_light');
    const casing=f.scene.getObjectByName('gun_casing_s');
    return {mag:k.ammo.pistol.m,kick:g.kick,slide:g.held.slide.position.z-g.held.rest.get(g.held.slide).z,
      flash:f.scene.getObjectByName('gun_muzzle_flash')?.visible, light:light?.intensity,
      casing:!!casing?.visible,sounds:window.__audioStarted};
  });
  console.log('P-9 shot diagnostic:',JSON.stringify(shot));
  assert.equal(shot.mag,before.mag-1); assert.ok(shot.kick>0); assert.ok(shot.slide>.025); assert.equal(shot.flash,true);
  assert.ok(shot.light>0); assert.equal(shot.casing,true);
  assert.ok(shot.sounds.some(x=>x.duration>.3 && x.duration<.4 && x.peak>.1),JSON.stringify(shot.sounds));
  // Genuine partial reload request; presentation and authority agree after the reload settles.
  await page.keyboard.press('KeyR');
  const reload=await page.evaluate(()=>{window.__fl.update(.05); const r=window.__fl.player.gs.rel; return {active:!!r,empty:r?.empty,cues:r?.cues.map(x=>x.sound)};});
  assert.equal(reload.active,true); assert.equal(reload.empty,false); assert.deepEqual(reload.cues,['magout','magin']);
  await page.waitForTimeout(1600);
  const reloaded=await page.evaluate(()=>{const f=window.__fl; for(let i=0;i<35;i++) f.update(.05); const k=f.CW.v.players[f.CW.link.me].kit; return {mag:k.ammo.pistol.m,active:!!f.player.gs.rel};});
  assert.equal(reloaded.mag,before.mag); assert.equal(reloaded.active,false);
  // Set up a one-round magazine in the solo authority, then use the real trigger and reload input.
  await page.evaluate(()=>{window.__fl.CW.link.A.s.players.me.kit.ammo.pistol.m=1;});
  await page.waitForTimeout(650);
  await page.evaluate(()=>{for(let i=0;i<4;i++) window.__fl.update(.05);});
  await page.keyboard.press('KeyJ');
  const last=await page.evaluate(()=>{const f=window.__fl; f.update(.05); return {ammo:f.CW.v.players.me.kit.ammo.pistol.m,locked:f.player.gs.slideLocked};});
  assert.deepEqual(last,{ammo:0,locked:true});
  await page.keyboard.press('KeyR');
  const emptyReload=await page.evaluate(()=>{window.__fl.update(.05);const r=window.__fl.player.gs.rel;return {empty:r?.empty,cues:r?.cues.map(x=>x.sound)};});
  assert.deepEqual(emptyReload,{empty:true,cues:['magout','magin','slide']});
  await page.waitForTimeout(1600);
  const emptyDone=await page.evaluate(()=>{const f=window.__fl; for(let i=0;i<35;i++) f.update(.05);return {ammo:f.CW.v.players.me.kit.ammo.pistol.m,locked:f.player.gs.slideLocked};});
  assert.deepEqual(emptyDone,{ammo:15,locked:false});
  const detail=await page.evaluate(async()=>{
    const f=window.__fl, gun=await import('/src/combat/guns.ts'), g=f.player.gs;
    // Exercise last-round and empty-reload presentation directly without altering authoritative ammunition.
    g.held.root.visible=true; gun.gunFired(f.player,null,false,false,true);
    const locked=g.slideLocked; gun.poseGun(f.player,.05,true);
    const back=g.held.slide.position.z-g.held.rest.get(g.held.slide).z;
    gun.gunReload(f.player,1.45,1,true);
    const started=g.rel ? {t:g.rel.t,dur:g.rel.dur,cues:g.rel.cues.map(x=>x.sound)} : null;
    gun.updGunFx(.6); gun.poseGun(f.player,.016,false);
    const magHidden=!g.held.mag.visible; const cues=g.rel?.cues.map(x=>x.sound) || [];
    if (!g.rel) return {issue:'reload absent',started,id:g.id,hasHeld:!!g.held};
    gun.updGunFx(.85); gun.poseGun(f.player,.016,true);
    const done=!g.rel,unlocked=!g.slideLocked,closed=g.held.slide.position.z-g.held.rest.get(g.held.slide).z;
    gun.updGunFx(.1); const light=f.scene.getObjectByName('pistol_muzzle_light')?.intensity || 0;
    // A miss into open sky must not fabricate a ground impact at its endpoint.
    g.held.root.position.set(f.player.x,300,f.player.z); g.held.root.updateMatrixWorld(true);
    const impactsBefore=Object.values(f.IMPACT_STAT).reduce((a,b)=>a+b,0);
    const muzzle=g.held.muzzle.getWorldPosition(new f.T.Vector3());
    gun.gunFired(f.player,muzzle.clone().add(new f.T.Vector3(10,0,0)),false);
    const noPhantomImpact=Object.values(f.IMPACT_STAT).reduce((a,b)=>a+b,0)===impactsBefore;
    gun.gunReload(f.player,1.45,1,true); const interrupted=g.rel;
    gun.holdWeapon(f.player,'rifle'); gun.updGunFx(2);
    const cancelled=g.rel===null && interrupted.t===0;
    return {locked,back,magHidden,cues,done,unlocked,closed,light,cancelled,noPhantomImpact};
  });
  console.log('P-9 detail diagnostic:', JSON.stringify(detail));
  assert.equal(detail.locked,true); assert.ok(detail.back>.025); assert.equal(detail.magHidden,true);
  assert.deepEqual(detail.cues,['magout','magin','slide']); assert.equal(detail.done,true); assert.equal(detail.unlocked,true);
  assert.ok(Math.abs(detail.closed)<.001); assert.equal(detail.light,0); assert.equal(detail.cancelled,true); assert.equal(detail.noPhantomImpact,true);
  assert.deepEqual(errors,[]); console.log('P-9 browser integration:',JSON.stringify({before,shot,reload,reloaded,last,emptyReload,emptyDone,detail}));
} finally {await browser.close();}
