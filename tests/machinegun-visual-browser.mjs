// Render actual HX-60 aimed, firing and reload frames for visual inspection (software WebGL).
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM || await chromiumBinary.executablePath(),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
 const page=await browser.newPage({viewport:{width:800,height:450}}), errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.ABADDON_BASE_URL || 'http://127.0.0.1:5176',{timeout:120000});
 await page.waitForFunction(()=>document.querySelector('#loading')?.hidden===true,null,{timeout:240000});
 await page.evaluate(async()=>{const f=window.__fl;f.CAPTURE.hold=true;f.pickFaction('h');f.enterCity();document.querySelector('#command').hidden=true;document.querySelector('#intro').hidden=true;document.body.classList.remove('incmd');const gun=await import('/src/combat/guns.ts');await gun.loadWeapons();for(let i=0;i<20;i++)f.update(.05);const {cleanShop}=await import('/src/conflict/stores.ts');f.CW.link.A.s.players.me.stats.shop=cleanShop({guns:['lmg']});const r=f.CW.link.send({t:'loadout',w:['bat','pistol','lmg'],a:[]});if(!r.ok)throw Error(JSON.stringify(r));for(let i=0;i<20;i++)f.update(.05);});
 await page.keyboard.press('Digit3');await page.waitForTimeout(700);
 await page.evaluate(()=>{const f=window.__fl;for(let i=0;i<20;i++)f.update(.05);f.GUN_IN.ads=true;for(let i=0;i<20;i++)f.update(.05);f.render();});
 assert.equal(await page.locator('#soloCard').isHidden(),true);
 await page.screenshot({path:'.cache/lmg-aim.png',timeout:120000});
 await page.keyboard.down('KeyJ');await page.evaluate(()=>{window.__fl.update(.05);window.__fl.render();});await page.keyboard.up('KeyJ');
 await page.screenshot({path:'.cache/lmg-fire.png',timeout:120000});
 await page.keyboard.press('KeyR');await page.evaluate(()=>{const f=window.__fl;for(let i=0;i<45;i++)f.update(.05);f.render();});
 await page.screenshot({path:'.cache/lmg-reload.png',timeout:120000});
 assert.deepEqual(errors,[]);console.log('HX-60 aimed, firing, reload frames rendered');
} finally {await browser.close();}
