// Records SB1 codes and their render hashes from the SB1 build (A-D5). It was run once, at commit 9e84176,
// before any engine edit; against the SB2 build it would record SB2 codes, so do not re-run it to "refresh" the fixture.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + path.resolve(__dirname, '..', 'index.html') + '?testseed=1');
  await p.waitForFunction(() => window.__SB && __SB.state().members.length === 9 && !__SB.state().busy);
  const fx = await p.evaluate(() => {
    const E = __SB.engine, out = [], codes = [];
    const cats = Object.keys(E.CAT_RANGES), rng = E.mulberry32(2026);
    for (let i = 0; i < 100; i++) { const g = E.randomGenome(cats[i % cats.length], rng); codes.push(['random-' + cats[i % cats.length], __SB.encode(g.q, g.seed)]); }
    codes.push(['default', __SB.encode(DEFAULT_GENOME.q, DEFAULT_GENOME.seed)]);
    codes.push(['all-zero', __SB.encode(new Uint16Array(43), 0)]);
    codes.push(['all-one', __SB.encode(new Uint16Array(43).fill(65535), 4294967295)]);
    // 17 boundary cases: each lock group pushed to 0 and to 1 on a mid genome, until 17
    const mid = new Uint16Array(43).fill(32768);
    let k = 0;
    for (const grp of E.LOCK_GROUPS) for (const v of [0, 65535]) {
      if (k >= 17) break;
      const q = mid.slice(); grp.genes.forEach(i => { q[i] = v; }); codes.push([`edge-${grp.id}-${v ? 1 : 0}`, __SB.encode(q, 1000 + k)]); k++;
    }
    for (const [name, code] of codes) { const r = __SB.render(code); out.push({ name, code, hash: __SB.hash(r.samples), len: r.len, reason: r.reason, hue: hueOf(code) }); }
    return out;
  });
  fs.writeFileSync(path.resolve(__dirname, 'fixtures', 'sb1.json'), JSON.stringify(fx, null, 1));
  console.log('recorded', fx.length, 'codes');
  await b.close();
})();
