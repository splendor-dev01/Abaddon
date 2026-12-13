// Measures every car class in the game's own physics (src/vehicles/sim.ts) and writes the showroom ratings:
// top speed, 0-100 km/h, 100-0 km/h stopping distance, and the steady cornering grip on a 40 m circle.
// Run: npx tsx scripts/vehicles/rate.ts  (the test suite checks the file is up to date with the specs)
import { writeFileSync } from 'node:fs';
import { CLASSES } from '../../src/vehicles/specs.ts';
import { measureAll } from '../../src/vehicles/ratings-measure.ts';

const out = measureAll(CLASSES);
const file = new URL('../../src/vehicles/ratings.json', import.meta.url);
writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
console.log(out);
