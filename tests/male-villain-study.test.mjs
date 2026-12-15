import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const b = readFileSync(new URL('../character-preview/male_villain_working.glb', import.meta.url));
assert.equal(b.toString('ascii', 0, 4), 'glTF');
const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
const names = new Set(j.animations.map((a) => a.name));
for (const clip of ['idle','walk','run','sprint','guard','punch','punch_l','kick','jump','land','hit','down','getup','draw','turn_a','turn_b']) assert.ok(names.has(clip), `missing ${clip}`);
const rig = j.nodes.find((node) => node.name === 'duo_male_rig');
assert.ok(rig?.extras?.abaddon, 'missing game rig metadata');
const meta = JSON.parse(rig.extras.abaddon);
for (const part of ['duo_tee','duo_jacket','duo_pants','duo_shoes','duo_gloves']) assert.ok(meta.cover[part]);
const body = j.meshes.find((m) => m.name === 'duo_male');
assert.ok(body.primitives[0].attributes._REGION !== undefined && body.primitives[0].attributes._COVER !== undefined);
assert.ok(j.skins?.length);
const meshIndex = j.meshes.indexOf(body);
assert.ok(j.nodes.some((node) => node.mesh === meshIndex && Number.isInteger(node.skin) && j.skins[node.skin]), 'body must be bound to a valid skin');
for (const primitive of body.primitives) {
  assert.ok(primitive.attributes.JOINTS_0 !== undefined && primitive.attributes.WEIGHTS_0 !== undefined, 'body must have joints and weights');
}
const idle = j.animations.find((clip) => clip.name === 'idle');
const idleTargets = new Set(idle.channels.map((channel) => j.nodes[channel.target.node].name));
for (const bone of ['Hips', 'Spine1', 'LeftArm', 'RightArm', 'LeftFoot', 'RightFoot']) assert.ok(idleTargets.has(bone), `idle missing ${bone}`);
assert.ok(idle.samplers.some((sampler) => (j.accessors[sampler.input].max?.[0] || 0) >= 2), 'idle must contain a breathing loop');
const hipTranslation = (name) => {
  const clip = j.animations.find((a) => a.name === name);
  const channel = clip.channels.find((c) => c.target.path === 'translation' && j.nodes[c.target.node].name === 'Hips');
  assert.ok(channel, `${name} needs hip translation`);
  return clip.samplers[channel.sampler].output;
};
assert.notEqual(hipTranslation('punch'), hipTranslation('punch_l'), 'mirrored punches must retain independent grounded translations');
console.log('Male villain study: rig, body cover metadata and 16 clips present (not a gameplay certification).');
