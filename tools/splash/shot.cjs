const { chromium } = require('playwright');
(async () => {
  const P = JSON.parse(process.argv[2] || '{}'); const out = process.argv[3] || 'out.png';
  const w = P.w || 1600, h = P.h || 900;
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: w, height: h } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://127.0.0.1:5400/render.html#' + encodeURIComponent(JSON.stringify(P)));
  await p.waitForFunction(() => window.__done, null, { timeout: 280000 });
  await p.screenshot({ path: out, omitBackground: P.layer === 'earth' });
  if (errs.length) console.log(errs.slice(0, 4).join('\n'));
  await b.close();
})();
