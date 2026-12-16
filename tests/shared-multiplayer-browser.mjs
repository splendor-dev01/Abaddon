// One rendered observer and a separate WebSocket shooter against the real server.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import WebSocket from 'ws';
import {chromium} from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const dir=mkdtempSync(join(tmpdir(),'shared-game-')),port=9400+Math.floor(Math.random()*300);
const server=spawn(process.execPath,['--experimental-strip-types','--no-warnings','server/citywar-server.ts'],{env:{...process.env,PORT:String(port),CITYWAR_DATA:join(dir,'city.json'),CITYWAR_WAR:join(dir,'war.json')},stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,ms=12000)=>{const end=Date.now()+ms;while(Date.now()<end){const v=await fn();if(v)return v;await sleep(100);}throw Error('Timed out waiting for state');};
let ws, browser;
try {
 for(let i=0;i<100;i++){try{await fetch(`http://127.0.0.1:${port}/status`);break;}catch{await sleep(100);}}
 ws=new WebSocket(`ws://127.0.0.1:${port}`);await new Promise((ok,fail)=>{ws.on('open',ok);ws.on('error',fail);});
 let id='',view=null,n=0;const waiting=new Map();ws.on('message',raw=>{const m=JSON.parse(String(raw));if(m.t==='welcome')id=m.id;if(m.t==='state'){const v=m.v;if(v.lite&&view){const p={...view.players};for(const k in v.players)p[k]={...p[k],...v.players[k]};v.players=p;for(const k in view)if(!(k in v))v[k]=view[k];}view=v;}if(m.t==='res'){waiting.get(m.n)?.(m.r);waiting.delete(m.n);}});
 ws.send(JSON.stringify({t:'hello',token:randomBytes(16).toString('hex'),name:'Remote shooter',side:'h'}));await until(()=>id&&view?.players[id]);
 const send=c=>new Promise((resolve,reject)=>{c.n=++n;const timer=setTimeout(()=>reject(Error('command timeout')),5000);waiting.set(c.n,r=>{clearTimeout(timer);resolve(r);});ws.send(JSON.stringify({t:'cmd',c}));});
 const load=await send({t:'loadout',w:['bat','pistol','shotgun'],a:[]});assert.equal(load.ok,true,JSON.stringify(load));
 browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM || await chromiumBinary.executablePath(),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:640,height:360}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${port}/`,{timeout:120000});await page.waitForFunction(()=>document.querySelector('#loading')?.hidden===true,null,{timeout:240000});
 await page.evaluate(()=>{const f=window.__fl;f.CAPTURE.hold=true;f.pickFaction('h');f.enterCity();document.querySelector('#command').hidden=true;document.querySelector('#intro').hidden=true;document.body.classList.remove('incmd');for(let i=0;i<15;i++)f.update(.05);});
 await page.waitForFunction(()=>window.__fl.CW.link?.kind==='server'&&window.__fl.CW.link.connected&&window.__fl.CW.link.v?.players?.[window.__fl.CW.link.me],null,{timeout:30000});
 const step=async(n=3)=>page.evaluate(n=>{for(let i=0;i<n;i++)window.__fl.update(.05);},n);
 const sample=()=>page.evaluate(id=>{const f=window.__fl,r=f.FIGHTERS.find(x=>x.cw===id),p=f.CW.link.v?.players[id];return {id:r?.gs?.id,shot:r?.cwSh,rel:!!r?.gs?.rel,t:r?.gs?.rel?.t,cursor:r?.gs?.rel?.cursor,privateKit:p?.kit,serverRl:p?.rl,visible:!!r?.gs?.held};},id);
 await sleep(1100);await step(20);
 const seen=await until(async()=>{await step(3);const x=await sample();return x.id==='shotgun'&&x.visible?x:null;});assert.equal(seen.privateKit,undefined);
 for(let i=0;i<2;i++){const r=await send({t:'shoot',ry:0});assert.equal(r.ok,true,JSON.stringify(r));await sleep(950);await step(4);}
 const shotCount=view.players[id].sh;const after=await until(async()=>{await step(3);const x=await sample();return x.shot===shotCount?x:null;});
 assert.equal(view.players[id].kit.ammo.shotgun.m,5);
 assert.equal((await send({t:'reload'})).ok,true);await sleep(250);await step(3);
 const running=await until(async()=>{await step(2);const x=await sample();return x.rel?x:null;});assert.equal(running.serverRl,1);
 await sleep(700);const shot=await send({t:'shoot',ry:0});assert.equal(shot.ok,true,JSON.stringify(shot));await sleep(300);await step(4);
 const stopped=await until(async()=>{await step(3);const x=await sample();return x.serverRl===0&&!x.rel?x:null;});
 assert.equal((await send({t:'equip',s:1})).ok,true);await sleep(500);await step(6);
 const switched=await until(async()=>{await step(2);const x=await sample();return x.id==='pistol'?x:null;});assert.equal(switched.privateKit,undefined);assert.equal(switched.shot,view.players[id].sh);
 await page.evaluate(()=>window.__fl.render());assert.deepEqual(errors,[]);
 console.log('Rendered multiplayer observer and server shooter:',JSON.stringify({after,running,stopped,switched}));
} finally {ws?.close();await browser?.close();server.kill('SIGTERM');await sleep(300);rmSync(dir,{recursive:true,force:true});}
