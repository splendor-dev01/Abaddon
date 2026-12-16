// Two independent WebSocket clients against the real authority; no browser or fake shot results.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import WebSocket from 'ws';
const port=9000+Math.floor(Math.random()*50), dir=mkdtempSync(join(tmpdir(),'l50-network-'));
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
  a=new Client();b=new Client();await a.connect('L50 test');await b.connect('L50 observer');
  const load=await a.send({t:'loadout',w:['bat','pistol','sniper'],a:[]});assert.equal(load.ok,true,JSON.stringify(load));
  assert.equal((await a.send({t:'equip',s:2})).ok,true); await sleep(1100);
  await until(()=>a.v?.players[a.id]?.w==='sniper' && b.v?.players[a.id]?.w==='sniper');
  const initial=a.v.players[a.id].kit.ammo.sniper.m, count=b.v.players[a.id].sh;
  assert.equal(initial,5);
  let remaining=initial;
  for(let i=0;i<5;i++) {
    if(i) await sleep(1450);
    const result=await a.send({t:'shoot',ry:0,aim:true});
    assert.equal(result.ok,true,JSON.stringify({i,result}));
    remaining--; assert.equal(result.a.m,remaining);
  }
  await until(()=>b.v?.players[a.id]?.sh>=count+5 && b.v.players[a.id].se===true);
  assert.equal(b.v.players[a.id].shW,'sniper'); assert.equal(b.v.players[a.id].kit,undefined);
  const dry=await a.send({t:'shoot',ry:0});assert.equal(dry.ok,false);assert.equal(dry.why,'empty');
  const rel=await a.send({t:'reload'});assert.equal(rel.ok,true,JSON.stringify(rel));
  await until(()=>b.v?.players[a.id]?.rl===1 && b.v.players[a.id].se===true);
  const early=await a.send({t:'shoot',ry:0});assert.equal(early.ok,false);assert.equal(early.why,'Reloading.');
  await sleep(3500);await until(()=>a.v?.players[a.id]?.kit?.ammo?.sniper?.m===5 && b.v?.players[a.id]?.se===false);
  const results=[];for(let i=0;i<8;i++)results.push(await a.send({t:'shoot',ry:0}));
  assert.ok(results.some(x=>!x.ok && x.why==='too fast'),'authority rejects an impossible burst');
  console.log('L-50 network authority and observer:',JSON.stringify({initial,observed:b.v.players[a.id].sh,empty:dry.why,reloadBlock:early.why,fullReload:5,rateRejected:results.filter(x=>!x.ok).length,privateAmmo:b.v.players[a.id].kit===undefined}));
} finally {a?.ws?.close();b?.ws?.close();proc.kill('SIGTERM');await sleep(50);rmSync(dir,{recursive:true,force:true});}
