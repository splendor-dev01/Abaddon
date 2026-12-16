// Two independent WebSocket clients against the real authority; no browser or fake shot results.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import WebSocket from 'ws';
const port=9000+Math.floor(Math.random()*300), dir=mkdtempSync(join(tmpdir(),'p9-network-'));
const proc=spawn(process.execPath,['--experimental-strip-types','--no-warnings','server/citywar-server.ts'],{env:{...process.env,PORT:String(port),CITYWAR_DATA:join(dir,'city.json'),CITYWAR_WAR:join(dir,'war.json'),CITYWAR_TIME_SCALE:'1'},stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,ms=15000)=>{const end=Date.now()+ms;while(Date.now()<end){if(fn()) return;await sleep(50);}throw Error('Timed out waiting for server state');};
class Client {
  n=0; id=''; v=null; waiting=new Map();
  async connect(name) {
    this.ws=new WebSocket(`ws://127.0.0.1:${port}`);
    await new Promise((ok,fail)=>{this.ws.on('open',ok);this.ws.on('error',fail);});
    this.ws.on('message',b=>{const m=JSON.parse(String(b));
      if(m.t==='welcome') this.id=m.id;
      if(m.t==='state') {const v=m.v;if(v.lite&&this.v){const p={...this.v.players};for(const id in v.players)p[id]={...p[id],...v.players[id]};v.players=p;for(const k in this.v)if(!(k in v))v[k]=this.v[k];}this.v=v;}
      if(m.t==='res'){this.waiting.get(m.n)?.(m.r);this.waiting.delete(m.n);}
    });
    this.ws.send(JSON.stringify({t:'hello',token:randomBytes(16).toString('hex'),name,side:'h'}));
    await until(()=>this.id&&this.v?.players[this.id]);
  }
  send(c) {c.n=++this.n;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('command timeout')),5000);this.waiting.set(c.n,r=>{clearTimeout(timer);resolve(r);});this.ws.send(JSON.stringify({t:'cmd',c}));});}
}
let a,b;
try {
  for(let i=0;i<100;i++){try{await fetch(`http://127.0.0.1:${port}/status`);break;}catch{await sleep(100);}}
  a=new Client();b=new Client();await a.connect('P9 test');await b.connect('P9 observer');
  assert.equal((await a.send({t:'equip',s:1})).ok,true); await sleep(500);
  await until(()=>a.v?.players[a.id]?.w==='pistol' && b.v?.players[a.id]?.w==='pistol');
  const initial=a.v.players[a.id].kit.ammo.pistol.m, count=b.v.players[a.id].sh;
  const shot=await a.send({t:'shoot',ry:0,aim:true});assert.equal(shot.ok,true,JSON.stringify(shot)); assert.equal(shot.a.m,initial-1);
  await until(()=>b.v?.players[a.id]?.sh>count);
  assert.equal(b.v.players[a.id].shW,'pistol'); assert.equal(b.v.players[a.id].kit,undefined);
  const rel=await a.send({t:'reload'});assert.equal(rel.ok,true,JSON.stringify(rel));
  await until(()=>b.v?.players[a.id]?.rl===1);
  const early=await a.send({t:'shoot',ry:0});assert.equal(early.ok,false);assert.equal(early.why,'Reloading.');
  await sleep(1800);await until(()=>a.v?.players[a.id]?.kit?.ammo?.pistol?.m===initial);
  for(let i=0;i<15;i++) {
    await sleep(220);
    const result=await a.send({t:'shoot',ry:0});
    assert.equal(result.ok,true,JSON.stringify({i,result}));
  }
  await until(()=>b.v?.players[a.id]?.se === true);
  const empty=await a.send({t:'reload'});assert.equal(empty.ok,true);
  await until(()=>b.v?.players[a.id]?.rl===1 && b.v.players[a.id].se===true);
  await sleep(1800);await until(()=>b.v?.players[a.id]?.se===false);
  assert.equal(b.v.players[a.id].kit,undefined);
  console.log('P-9 network authority and observer:',JSON.stringify({initial,afterShot:shot.a.m,observedShot:b.v.players[a.id].sh,early:early.why,reloaded:a.v.players[a.id].kit.ammo.pistol.m,remoteSlideState:'empty then reloaded',privateAmmo:true}));
} finally {a?.ws?.close();b?.ws?.close();proc.kill('SIGTERM');await sleep(300);rmSync(dir,{recursive:true,force:true});}
