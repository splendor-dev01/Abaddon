import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
function glb(path){const b=readFileSync(new URL('../public/assets/characters/'+path,import.meta.url));const n=b.readUInt32LE(12);return {j:JSON.parse(b.subarray(20,20+n).toString()),data:b.subarray(28+n)};}
for(const [source,target,gender] of [['male_villain.glb','hero_male_white.glb','male'],['duo_female.glb','hero_female_white.glb','female']]){
 const a=glb(source),b=glb(target);assert.deepEqual(b.j.animations,a.j.animations,`${gender} animation must match`);assert.deepEqual(b.j.meshes,a.j.meshes);assert.deepEqual(b.j.skins,a.j.skins);assert.deepEqual(b.j.nodes,a.j.nodes);assert.deepEqual(b.j.accessors,a.j.accessors);
 let changed=[];
 for(let i=0;i<a.j.images.length;i++){
  const im=a.j.images[i], ai=a.j.bufferViews[im.bufferView], bi=b.j.bufferViews[b.j.images[i].bufferView];
  const aa=a.data.subarray(ai.byteOffset||0,(ai.byteOffset||0)+ai.byteLength), bb=b.data.subarray(bi.byteOffset||0,(bi.byteOffset||0)+bi.byteLength);
  if(!aa.equals(bb))changed.push(im.name);
 }
 const expected=['backpack','gloves','jacket','pants','shoes',...(gender==='female'?['tee','acc']:[])].map(x=>`${gender}_${x}_basecolor`).sort();
 assert.deepEqual(changed.sort(),expected,`${gender}: only garment images should change`);
 console.log(`${gender}: rig, skin, hair, eyes, clips and original source unchanged; white garment textures present`);
}
