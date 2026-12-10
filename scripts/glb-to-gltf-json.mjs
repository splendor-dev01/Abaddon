// Converts dist/assets/characters/*.glb to embedded glTF (JSON with a base64 buffer) named *.gltf.json, for hosts
// that serve JSON but not .glb (the claude.ai artifact host). Build that variant with:
//   VITE_CHAR_EXT=.gltf.json npm run build && node scripts/glb-to-gltf-json.mjs
import fs from 'node:fs';
import path from 'node:path';
const dir = path.resolve(process.argv[2] || 'dist/assets/characters');
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.glb'))) {
  const b = fs.readFileSync(path.join(dir, f));
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen;
  const binLen = b.readUInt32LE(binStart);
  const bin = b.subarray(binStart + 8, binStart + 8 + binLen);
  json.buffers[0] = {
    byteLength: json.buffers[0].byteLength,
    uri: 'data:application/octet-stream;base64,' + bin.toString('base64'),
  };
  fs.writeFileSync(path.join(dir, f.replace(/\.glb$/, '.gltf.json')), JSON.stringify(json));
  fs.unlinkSync(path.join(dir, f));
  console.log(f, '->', f.replace(/\.glb$/, '.gltf.json'));
}
