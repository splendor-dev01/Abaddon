// Two independent WebSocket clients against the real authority; no browser or fake shot results.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {Authority} from '../src/conflict/rules.ts';
import {cleanShop} from '../src/conflict/stores.ts';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import WebSocket from 'ws';
const port=9000+Math.floor(Math.random()*1000), dir=mkdtempSync(join(tmpdir(),'rk9-network-'));
const token=randomBytes(16).toString('hex');
const seed=new Authority({h:{x:-982,z:10081},v:{x:-406,z:2046}},null,Date.now()/1000);seed.cmd('p1',{t:'join',name:'RK9 test',side:'h'});seed.s.players.p1.stats.shop=cleanShop({guns:['rpg']});
writeFileSync(join(dir,'city.json'),JSON.stringify({state:seed.save(),tokens:{[token]:'p1'},nextP:2}));
const proc=spawn(process.execPath,['--experimental-strip-types','--no-warnings','server/citywar-server.ts'],{env:{...process.env,PORT:String(port),CITYWAR_DATA:join(dir,'city.json'),CITYWAR_WAR:join(dir,'war.json'),CITYWAR_TIME_SCALE:'1'},stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,ms=15000)=>{const end=Date.now()+ms;while(Date.now()<end){if(fn()) return;await sleep(50);}throw Error('Timed out waiting for server state');};
class Client {
  n=0; id=''; v=null; waiting=new Map();
  async connect(name, savedToken) {
    this.ws=new WebSocket(`ws://127.0.0.1:${port}`);
    await new Promise((ok,fail)=>{this.ws.on('open',ok);this.ws.on('error',fail);});
    this.ws.on('message',b=>{const m=JSON.parse(String(b));
      if(m.t==='welcome') this.id=m.id;
      if(m.t==='state') {const v=m.v;if(v.lite&&this.v){const p={...this.v.players};for(const id in v.players)p[id]={...p[id],...v.players[id]};v.players=p;for(const k in this.v)if(!(k in v))v[k]=this.v[k];}this.v=v;}
      if(m.t==='res'){this.waiting.get(m.n)?.(m.r);this.waiting.delete(m.n);}
    });
    this.ws.send(JSON.stringify({t:'hello',token:savedToken||randomBytes(16).toString('hex'),name,side:'h'}));
    await until(()=>this.id&&this.v?.players[this.id]);
  }
  send(c) {c.n=++this.n;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('command timeout')),5000);this.waiting.set(c.n,r=>{clearTimeout(timer);resolve(r);});this.ws.send(JSON.stringify({t:'cmd',c}));});}
}
let a,b;
try {
  for(let i=0;i<100;i++){try{await fetch(`http://127.0.0.1:${port}/status`);break;}catch{await sleep(100);}}
  a=new Client();b=new Client();await a.connect('RK9 test',token);await b.connect('RK9 observer');
  const unowned=await b.send({t:'loadout',w:['bat','pistol','rpg'],a:[]});assert.equal(unowned.ok,false);assert.match(unowned.why,/Buy the RK-9/);
  const load=await a.send({t:'loadout',w:['bat','pistol','rpg'],a:[]});assert.equal(load.ok,true,JSON.stringify(load));
  assert.equal((await a.send({t:'equip',s:2})).ok,true); await sleep(1100);
  await until(()=>a.v?.players[a.id]?.w==='rpg' && b.v?.players[a.id]?.w==='rpg');
  const initial=a.v.players[a.id].kit.ammo.rpg.m,count=b.v.players[a.id].sh;assert.equal(initial,1);
  const pos=a.v.players[a.id];const target={x:pos.x+300,z:pos.z};
  const shot=await a.send({t:'shoot',ry:1.57,x:target.x,z:target.z});assert.equal(shot.ok,true,JSON.stringify(shot));assert.equal(shot.a.k,'rpg');assert.equal(shot.a.m,0);assert.ok(shot.a.shell);assert.ok(Math.hypot(shot.a.x-pos.x,shot.a.z-pos.z)<=150.15);
  await until(()=>b.v?.players[a.id]?.sh>=count+1 && b.v?.havoc?.shells?.some(q=>q.id===shot.a.shell) && b.v.players[a.id].se===true);
  const shell=b.v.havoc.shells.find(q=>q.id===shot.a.shell);assert.equal(shell.by,a.id);assert.equal(b.v.players[a.id].kit,undefined);assert.ok(Math.abs(shell.x-shot.a.x)<.11 && Math.abs(shell.z-shot.a.z)<.11);
  const dry=await a.send({t:'shoot',ry:0,x:target.x,z:target.z});assert.equal(dry.ok,false);assert.equal(dry.why,'empty');
  const rel=await a.send({t:'reload'});assert.equal(rel.ok,true);await until(()=>b.v?.players[a.id]?.rl===1);
  const early=await a.send({t:'shoot',ry:0,x:target.x,z:target.z});assert.equal(early.ok,false);assert.equal(early.why,'Reloading.');
  await until(()=>!b.v?.havoc?.shells?.some(q=>q.id===shot.a.shell),10000);
  await sleep(3800);await until(()=>a.v?.players[a.id]?.kit?.ammo?.rpg?.m===1 && b.v?.players[a.id]?.se===false);
  console.log('RK-9 network authority:',JSON.stringify({initial,shot:shot.a,observerProjectile:true,clampedDistance:Math.hypot(shot.a.x-pos.x,shot.a.z-pos.z),dry:dry.why,reloadBlock:early.why,fullReload:1,privateAmmo:b.v.players[a.id].kit===undefined}));
} finally {a?.ws?.close();b?.ws?.close();proc.kill('SIGTERM');await sleep(1000);rmSync(dir,{recursive:true,force:true});}
