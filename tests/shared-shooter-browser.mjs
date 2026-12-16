// Exercise delayed and rejected acknowledgements through the actual local input/presentation path.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM||await chromiumBinary.executablePath(),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
 const page=await browser.newPage({viewport:{width:800,height:450}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.ABADDON_BASE_URL||'http://127.0.0.1:5176',{timeout:120000});await page.waitForFunction(()=>document.querySelector('#loading')?.hidden===true,null,{timeout:240000});
 await page.evaluate(async()=>{const f=window.__fl;f.CAPTURE.hold=true;f.pickFaction('h');f.enterCity();document.querySelector('#command').hidden=true;document.querySelector('#intro').hidden=true;document.body.classList.remove('incmd');const gun=await import('/src/combat/guns.ts');await gun.loadWeapons();for(let i=0;i<20;i++)f.update(.05);const r=f.CW.link.send({t:'loadout',w:['bat','pistol','rifle'],a:[]});if(!r.ok)throw Error(JSON.stringify(r));for(let i=0;i<20;i++)f.update(.05);});
 await page.keyboard.press('Digit2');await page.waitForTimeout(800);await page.evaluate(()=>{for(let i=0;i<20;i++)window.__fl.update(.05);});
 await page.evaluate(()=>{const l=window.__fl.CW.link,send=l.send.bind(l);window.__queued=[];l.send=(c,...rest)=>{if(c.t==='shoot'){if(window.__rejectNext){window.__rejectNext=false;window.__queued.push({c,r:{ok:false,why:'too fast'}});return null;}const cb=l.onResult;l.onResult=(cmd,r)=>window.__queued.push({c:cmd,r});try{send(c,...rest);}finally{l.onResult=cb;}return null;}return send(c,...rest);};window.__rejectNext=true;});
 await page.keyboard.press('KeyJ');const waiting=await page.evaluate(()=>{const f=window.__fl;f.update(.05);return {queue:window.__queued.length,mag:f.CW.link.A.s.players.me.kit.ammo.pistol.m,kick:f.player.gs.kick,flash:!!f.scene.getObjectByName('gun_muzzle_flash')?.visible};});assert.deepEqual(waiting,{queue:1,mag:15,kick:0,flash:false});
 await page.evaluate(()=>{const l=window.__fl.CW.link,q=window.__queued.shift();l.onResult(q.c,q.r);});await page.waitForTimeout(400);await page.evaluate(()=>{for(let i=0;i<10;i++)window.__fl.update(.05);});
 await page.keyboard.press('KeyJ');const accepted=await page.evaluate(()=>{const f=window.__fl;f.update(.05);return {queue:window.__queued.length,mag:f.CW.link.A.s.players.me.kit.ammo.pistol.m,kick:f.player.gs.kick};});assert.deepEqual(accepted,{queue:1,mag:14,kick:0});
 await page.keyboard.press('Digit3');await page.evaluate(()=>{for(let i=0;i<8;i++)window.__fl.update(.05);});const beforeAck=await page.evaluate(()=>({id:window.__fl.player.gs.id,kick:window.__fl.player.gs.kick}));assert.equal(beforeAck.id,'rifle');
 await page.evaluate(()=>{const l=window.__fl.CW.link,q=window.__queued.shift();l.onResult(q.c,q.r);for(let i=0;i<3;i++)window.__fl.update(.05);});
 const afterAck=await page.evaluate(()=>{const f=window.__fl,k=f.CW.link.A.s.players.me.kit;return {id:f.player.gs.id,kick:f.player.gs.kick,pistol:k.ammo.pistol.m,rifle:k.ammo.rifle.m};});assert.deepEqual(afterAck,{id:'rifle',kick:0,pistol:14,rifle:30});assert.deepEqual(errors,[]);
 // A rapid return to the currently-authoritative slot must override an in-flight switch.
 await page.evaluate(()=>{const l=window.__fl.CW.link,send=l.send.bind(l);window.__equips=[];l.send=(c,...rest)=>{if(c.t!=='equip')return send(c,...rest);const cb=l.onResult;l.onResult=(cmd,r)=>window.__equips.push({c:cmd,r});try{send(c,...rest);}finally{l.onResult=cb;}return null;};});
 await page.keyboard.press('Digit2');await page.keyboard.press('Digit3');
 const rapid=await page.evaluate(()=>({requests:window.__equips.length,selected:window.__fl.CW.link.A.s.players.me.kit.sel}));assert.deepEqual(rapid,{requests:2,selected:2});
 await page.evaluate(()=>{const f=window.__fl,l=f.CW.link;for(const q of window.__equips)l.onResult(q.c,q.r);for(let i=0;i<10;i++)f.update(.05);});
 const returned=await page.evaluate(()=>window.__fl.player.gs.id);assert.equal(returned,'rifle');
 // Disconnect while an equip request is pending: no new commands go out, and the view recovers on reconnect.
 await page.keyboard.press('Digit2');await page.evaluate(()=>{const f=window.__fl;f.CW.link.connected=false;for(let i=0;i<3;i++)f.update(.05);});
 const disconnected=await page.evaluate(()=>({firearm:window.__fl.GUN_IN.firearm,requests:window.__equips.length}));assert.equal(disconnected.firearm,false);
 await page.keyboard.press('Digit3');assert.equal(await page.evaluate(()=>window.__equips.length),disconnected.requests);
 await page.evaluate(()=>{const f=window.__fl;f.CW.link.connected=true;for(let i=0;i<10;i++)f.update(.05);});assert.equal(await page.evaluate(()=>window.__fl.player.gs.id),'pistol');
 console.log('Delayed and rejected shooter acknowledgements:',JSON.stringify({waiting,accepted,beforeAck,afterAck,rapid,disconnected}));
} finally {await browser.close();}
