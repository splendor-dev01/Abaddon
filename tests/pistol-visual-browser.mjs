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
  await page.evaluate(()=>{const f=window.__fl;f.GUN_IN.ads=true;for(let i=0;i<20;i++) f.update(.05);f.render();});
  assert.equal(await page.locator('#soloCard').isHidden(),true,'Nearby card must not obstruct aim');
  await page.screenshot({path:'.cache/pistol-aim.png',timeout:120000});
  await page.keyboard.press('KeyJ');
  await page.evaluate(()=>{window.__fl.update(.05);window.__fl.render();});
  await page.screenshot({path:'.cache/pistol-fire.png',timeout:120000});
  console.log('Pistol aimed and firing frames rendered');
} finally {await browser.close();}
