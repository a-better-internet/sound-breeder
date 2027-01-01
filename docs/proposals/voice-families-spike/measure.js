// VF-S1' spike: coverage (grid cells, leader clusters), reject rate, A-AC12 steering, first-grid time
const { chromium } = require('playwright'); const fs = require('fs');
const DIR = process.env.SPIKE_DIR // holds sb1.html (git show 9e84176:index.html) and spike.html (index.html + spike.patch), N = 1600, NA = 800, SEEDS = [4242, 777];
(async () => {
  const b = await chromium.launch(), out = {};
  const page = async (file, q = '') => { const p = await (await b.newContext()).newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const t0 = Date.now(); await p.goto('file://' + DIR + '/' + file + '?testseed=11' + q); await p.waitForFunction(() => window.__SB && __SB.state().members.length === 9 && !__SB.state().busy, null, { timeout: 120000 }); p.firstGrid = Date.now() - t0; p.errs = errs; return p; };
  const gen = (p, seed) => p.evaluate(({ N, seed }) => { const E = __SB.engine, rng = E.mulberry32(seed), c = []; for (let i = 0; i < N; i++) { const g = E.randomGenome('anything', rng); c.push(__SB.encode(g.q, g.seed)); } return c; }, { N, seed });
  const sb1 = await page('sb1.html'), codes = {};
  for (const s of SEEDS) codes['sb1/' + s] = await gen(sb1, s);
  await sb1.context().close();
  const designs = ['base', 'simplex', 'family'], pages = {};
  for (const d of designs) { pages[d] = await page('spike.html', '&vf=' + d); for (const s of SEEDS) codes[d + '/' + s] = await gen(pages[d], s); }
  // measure every set in one build (the current renderer), so only the generator differs
  const M = pages.base;
  for (const [k, cs] of Object.entries(codes)) {
    out[k] = await M.evaluate(({ cs, NA }) => {
      const E = __SB.engine, cells = new Set(), leaders = []; let rej = 0;
      const b = (v, lo, hi) => Math.max(0, Math.min(5, Math.floor((v - lo) / (hi - lo) * 6)));
      let acc = 0, seen = 0, c1000 = null;
      for (const code of cs) {
        if (acc >= NA) break; seen++;
        const r = __SB.render(code, 'anything'); if (r.rejected) { rej++; continue; } acc++;
        const f = __SB.features(code);
        cells.add([b(f[26] * 14, 6, 14.5), b(f[28], 0, 0.8), b(Math.log2(r.len / 48000), -4, 3), b(f[32], 0, 1)].join());
        const ff = Float32Array.from(f); if (!leaders.some(l => E.fdist(l, ff) <= 0.5 * 1.57)) leaders.push(ff);
      }
      return { cells: cells.size, clusters: leaders.length, reject: +(rej / seen).toFixed(3), accepted: acc };
    }, { cs, NA });
    console.log(k, JSON.stringify(out[k]));
  }
  // A-AC12 steering, same procedure as tests/acceptance.js, in each design's build
  for (const d of designs) {
    out['steer/' + d] = await pages[d].evaluate(() => {
      const E = __SB.engine, ratios = [];
      for (let run = 0; run < 5; run++) {
        const rng = E.mulberry32(100 + run), target = E.randomGenome('anything', rng), tf = __SB.features(__SB.encode(target.q, target.seed));
        let best = E.randomGenome('anything', rng); const d0 = E.fdist(__SB.features(__SB.encode(best.q, best.seed)), tf); let dd = d0;
        for (let g = 0; g < 10; g++) { let cand = best, cd = dd;
          for (let c = 0; c < 7; c++) { const ch = E.makeChild([{ ...best, w: 1 }], { mode: 'module', adventurousness: 0.35, category: 'anything', locks: [] }, rng); const code = __SB.encode(ch.q, ch.seed); if (__SB.render(code).rejected) continue; const x = E.fdist(__SB.features(code), tf); if (x < cd) { cd = x; cand = ch; } }
          best = cand; dd = cd; }
        ratios.push(dd / d0);
      }
      const mean = ratios.reduce((a, b) => a + b, 0) / 5; return { ratios: ratios.map(x => +x.toFixed(2)), mean: +mean.toFixed(2), pass: ratios.filter(x => x < 1).length >= 4 && mean <= 0.6 };
    });
    // first-grid time: 3 fresh loads
    const ts = []; for (let i = 0; i < 3; i++) { const p = await page('spike.html', '&vf=' + d); ts.push(p.firstGrid); await p.context().close(); }
    out['time/' + d] = ts.sort((a, b) => a - b)[1]; out['errs/' + d] = pages[d].errs;
    console.log(d, JSON.stringify(out['steer/' + d]), 'firstGrid', out['time/' + d], 'ms');
  }
  fs.writeFileSync(DIR + '/results.json', JSON.stringify({ out, codes }, null, 1));
  await b.close();
})();
