// Structural regression checks for the live female model: runtime body attributes, rig metadata, and animation clips.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const b = readFileSync(new URL('../public/assets/characters/duo_female.glb', import.meta.url));
assert.equal(b.toString('ascii', 0, 4), 'glTF');
const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
const mesh = (name) => {
  const m = j.meshes.find((x) => x.name === name);
  assert.ok(m, `missing ${name}`);
  return m;
};
for (const p of ['duo_jacket', 'duo_tee', 'duo_pants', 'duo_shoes', 'duo_gloves', 'duo_hair', 'duo_acc', 'duo_backpack']) {
  const attrs = mesh(p).primitives[0].attributes;
  assert.ok(attrs.JOINTS_0 !== undefined && attrs.WEIGHTS_0 !== undefined, `${p} must be skinned`);
}
const body = mesh('duo_female').primitives[0].attributes;
assert.ok(body._REGION !== undefined && body._COVER !== undefined, 'body hiding attributes must survive export');
const rig = j.nodes.find((n) => n.name === 'duo_female_rig');
const meta = JSON.parse(rig.extras.abaddon);
for (const p of ['duo_jacket', 'duo_tee', 'duo_pants', 'duo_shoes', 'duo_gloves']) assert.ok(meta.cover[p]);
const clips = new Set(j.animations.map((a) => a.name));
for (const c of ['idle','walk','run','sprint','guard','punch','punch_l','kick','jump','land','hit','down','getup','draw','turn_a','turn_b']) assert.ok(clips.has(c), `missing ${c}`);
assert.ok(j.nodes.some((n) => n.name === 'Head'));
assert.ok(j.skins?.length, 'a skin and skeleton are required');
// The uncompressed authoring source also has head-height accessories (the hoop geometry),
// not just the wrist straps. This catches an accidental rebuild with the old missing-ear bug.
const raw = readFileSync(new URL('../assets-src/duo/duo_female_raw.glb', import.meta.url));
const source = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString());
const accessories = source.meshes.find((m) => m.name === 'duo_acc');
const positions = source.accessors[accessories.primitives[0].attributes.POSITION];
assert.ok(positions.max[1] > 1.45, 'head-height accessories should include the earrings');
assert.ok(source.images.some((im) => im.name === 'female_eye'), 'eye texture missing');
console.log('Female character: rig, skin, equipment, earrings, metadata and 16 clips verified.');
