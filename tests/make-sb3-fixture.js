// Records 60 SB3 (Long drones) codes from the LD build, with excerpt hashes and, for 12 of them, full-sound hashes
// (SPEC 6.11, as LD-D12 did for SB2). Run once, before the Extended-drones change; never re-run to "refresh".
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + path.resolve(__dirname, '..', 'index.html') + '?testseed=1');
  await p.waitForFunction(() => window.__SB && __SB.state().members.length === 9 && !__SB.state().busy);
  const fx = await p.evaluate(async () => {
    const E = __SB.engine, rng = E.mulberry32(3030), codes = [];
    for (let i = 0; i < 36; i++) { const g = E.randomGenome('longdrones', rng); codes.push(['random', __SB.encode(g.q, g.seed)]); }
    const base = E.randomGenome('longdrones', rng);
    const set = (o) => { const q = Uint16Array.from(base.q); for (const [id, v] of Object.entries(o)) q[E.GI[id]] = Math.round(v * 65535); return q; };
    for (let k = 0; k < 6; k++) codes.push(['len-' + k, __SB.encode(set({ 'lg.len': 0.2 + (k + 0.5) / 6 * 0.8 }), 100 + k)]);
    for (const path of [0, 1, 2]) for (const v of [0, 1]) codes.push([`path${path}-ext${v}`, __SB.encode(set({ 'lg.path': (path + 0.5) / 3, 'lg.cutTo': v, 'lg.fmTo': v, 'lg.swell': v }), 200 + path * 2 + v)]);
    codes.push(['stretch-min', __SB.encode(set({ 'lg.stretch': 0 }), 301)], ['stretch-max', __SB.encode(set({ 'lg.stretch': 1 }), 302)]);
    while (codes.length < 60) { const g = E.randomGenome('longdrones', rng); codes.push(['random-extra', __SB.encode(g.q, g.seed)]); }
    const fixture = __SB.fixture(codes.map(c => c[1]));
    const out = [];
    for (let i = 0; i < codes.length; i++) {
      const e = { name: codes[i][0], ...fixture[i] };
      if (i % 5 === 0) { const f = await __SB.full(codes[i][1]); e.fullHash = f.hash; e.fullLen = f.len; }
      out.push(e);
    }
    return out;
  });
  fs.writeFileSync(path.resolve(__dirname, 'fixtures', 'sb3.json'), JSON.stringify(fx, null, 1));
  console.log('recorded', fx.length, 'codes', fx.filter(f => f.code.startsWith('SB3-')).length, 'SB3', fx.filter(f => f.fullHash).length, 'full');
  await b.close();
})();
