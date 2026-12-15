import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = process.env.ABADDON_BASE_URL || 'http://127.0.0.1:5182';
const browser = await chromium.launch({ ...(process.env.ABADDON_CHROMIUM ? { executablePath: process.env.ABADDON_CHROMIUM } : {}), args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  await page.route('**/building-stream-test', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>geometry test</title><canvas id="view"></canvas>' }));
  await page.goto(base + '/building-stream-test');
  const result = await page.evaluate(async () => {
    const { buildBuildings, buildingJob, disposeGroup } = await import('/src/world/buildings.ts');
    const square = (x, z, size) => [x,z, x+size,z, x+size,z+size, x,z+size];
    const list = Array.from({length: 57}, (_, id) => ({ id, cx: id * 35 + 10, cz: 10, h: 20 + id % 30, area: 400, rings: [square(id * 35, 0, 20)] }));
    const sync = buildBuildings(list, 'hi');
    const job = buildingJob(list, 'hi');
    let steps = 0, done = false;
    while (!done) { done = job.step(3); steps++; }
    const asyncGroup = job.finish();
    const signature = group => group.children.map(mesh => Object.fromEntries(Object.entries(mesh.geometry.attributes).map(([name, attr]) => [name, Array.from(attr.array)])));
    const a = signature(sync), b = signature(asyncGroup);
    disposeGroup(sync); disposeGroup(asyncGroup);
    return { steps, equal: JSON.stringify(a) === JSON.stringify(b), meshes: a.length };
  });
  assert.ok(result.steps > 1, 'job spreads work across steps');
  assert.ok(result.equal, 'incremental geometry exactly matches synchronous geometry');
  assert.ok(result.meshes > 0);
  console.log(`Incremental buildings: ${result.steps} steps; geometry matches synchronous (${result.meshes} batches).`);
} finally { await browser.close(); }
