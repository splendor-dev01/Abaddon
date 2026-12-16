// Two independent WebSocket clients against the real authority; no browser or fake shot results.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import WebSocket from 'ws';
const port=9000+Math.floor(Math.random()*300), dir=mkdtempSync(join(tmpdir(),'s12-network-'));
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
  a=new Client();b=new Client();await a.connect('S12 test');await b.connect('S12 observer');
  const load=await a.send({t:'loadout',w:['bat','pistol','shotgun'],a:[]});assert.equal(load.ok,true,JSON.stringify(load));
  assert.equal((await a.send({t:'equip',s:2})).ok,true);await sleep(800);
  await until(()=>a.v?.players[a.id]?.w==='shotgun' && b.v?.players[a.id]?.w==='shotgun');
  assert.equal(a.v.players[a.id].kit.ammo.shotgun.m,7); const count=b.v.players[a.id].sh;
  for(let i=0;i<7;i++){if(i)await sleep(950);const r=await a.send({t:'shoot',ry:0});assert.equal(r.ok,true,JSON.stringify({i,r}));assert.equal(r.a.m,6-i);}
  await until(()=>b.v?.players[a.id]?.sh>=count+7);assert.equal(b.v.players[a.id].kit,undefined);
  const reload=await a.send({t:'reload'});assert.equal(reload.ok,true);
  await until(()=>b.v?.players[a.id]?.rl===1);
  await until(()=>a.v?.players[a.id]?.kit?.ammo?.shotgun?.m>=2,2500);
  const mid=a.v.players[a.id].kit.ammo.shotgun.m;assert.ok(mid>=2&&mid<7,JSON.stringify(mid));
  const interrupted=await a.send({t:'shoot',ry:0});assert.equal(interrupted.ok,true,JSON.stringify(interrupted));
  assert.ok(interrupted.a.m>=1 && interrupted.a.m<7,JSON.stringify(interrupted));
  await until(()=>b.v?.players[a.id]?.rl===0);await until(()=>a.v?.players[a.id]?.kit?.rel===0);
  const after=a.v.players[a.id].kit.ammo.shotgun;assert.equal(after.m,interrupted.a.m);
  const reload2=await a.send({t:'reload'});assert.equal(reload2.ok,true);
  await until(()=>a.v?.players[a.id]?.kit?.ammo?.shotgun?.m===7,6500);
  await until(()=>b.v?.players[a.id]?.rl===0);
  console.log('S-12 network authority:',JSON.stringify({shots:7,mid,afterInterrupt:after,full:7,privateAmmo:b.v.players[a.id].kit===undefined}));
} finally {a?.ws?.close();b?.ws?.close();proc.kill('SIGTERM');await sleep(300);rmSync(dir,{recursive:true,force:true});}
