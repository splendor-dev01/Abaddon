// Geometry preflight, not a substitute for navigation and visual playtesting.
import fs from 'node:fs';
import { makeWalls } from '../../src/conflict/walls.ts';
import { SNIPER_CONFIGS, sniperTargetAt } from '../../src/conflict/sniper-contracts.ts';

const walls = makeWalls(JSON.parse(fs.readFileSync('public/data/nyc-midtown.json', 'utf8')));
let failed = false;
for (const c of SNIPER_CONFIGS) {
  const issues = [];
  const roof = walls.roofAt(c.vantage.x, c.vantage.z);
  if (roof === null) issues.push('vantage is not over a building');
  else if (Math.abs(c.vantage.y - (roof + 1.6)) > 2) issues.push(`vantage height ${c.vantage.y} does not match roof ${roof} + eye height`);
  if (!walls.inDistrict(c.arrival.x, c.arrival.z, 0) || walls.depth(c.arrival.x, c.arrival.z) > 0.4) issues.push('arrival is not in accessible street space');
  if (Math.hypot(c.arrival.x - c.vantage.x, c.arrival.z - c.vantage.z) > 45) issues.push('arrival is too far from the vantage');
  let blocked = 0, embedded = 0;
  for (let i = 0; i <= 120; i++) {
    const t = sniperTargetAt(c, i * 12 / 120, 0);
    const targetRoof = walls.roofAt(t.x, t.z);
    // A target can be on a roof, but its feet cannot be inside the building volume.
    if (targetRoof !== null && t.y < targetRoof - 0.2) embedded++;
    if (!walls.clear3D(c.vantage.x, c.vantage.y, c.vantage.z, t.x, t.y + 0.9, t.z)) blocked++;
  }
  if (embedded) issues.push(`target inside a building at ${embedded}/121 route samples`);
  if (blocked) issues.push(`blocked sightline at ${blocked}/121 route samples`);
  console.log(`${c.id}: ${issues.length ? 'FAIL — ' + issues.join('; ') : 'geometry preflight passed'}`);
  failed ||= issues.length > 0;
}
if (failed) process.exitCode = 1;
