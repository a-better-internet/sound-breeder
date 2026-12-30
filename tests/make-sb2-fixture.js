// Records 120 SB2 codes, their render hashes and their exact strings from the A2 build (LD-D12). Run once, before the
// resumable-render and LONG changes; against a later build it would record that build, so do not re-run it to "refresh".
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + path.resolve(__dirname, '..', 'index.html') + '?testseed=1');
  await p.waitForFunction(() => window.__SB && __SB.state().members.length === 9 && !__SB.state().busy);
  const fx = await p.evaluate(() => {
    const E = __SB.engine, codes = [], cats = Object.keys(E.CAT_RANGES), rng = E.mulberry32(2030);
    for (const cat of cats) for (let i = 0; i < 8; i++) { const g = E.randomGenome(cat, rng); codes.push(['random-' + cat, cat, __SB.encode(g.q, g.seed)]); }
    // a base voice with every optional module off, then each module alone, switched on with random genes
    const base = E.randomGenome('anything', rng).q;
    for (const m of E.OPT_MODULES) for (const j of m.genes) base[j] = E.SB1_FILL[j];
    const on = (q, m) => { for (const j of m.genes) q[j] = E.EN_KIND[j] === 'amt' ? 56000 : E.EN_KIND[j] ? 32768 : Math.floor(rng() * 65536); };
    const needs = { MODAL: ['EXCITER'], STRING: ['EXCITER'], MX1: ['MODSRC'], MX2: ['MODSRC'], MX3: ['MODSRC'], MX4: ['MODSRC'] };
    for (const m of E.OPT_MODULES) { const q = base.slice(); on(q, m); for (const n of needs[m.id] || []) on(q, E.OPT_MODULES.find(o => o.id === n)); codes.push(['alone-' + m.id, 'anything', __SB.encode(q, 77)]); }
    const all = base.slice(); for (const m of E.OPT_MODULES) on(all, m); codes.push(['all-on', 'anything', __SB.encode(all, 78)]);
    const all8 = all.slice(); all8[E.GI['gl.maxLen']] = 65535; all8[E.GI['rp.count']] = 65535; codes.push(['all-on-8s-16ev', 'drones', __SB.encode(all8, 79)]);
    codes.push(['all-zero', 'anything', __SB.encode(new Uint16Array(E.NG), 0)]);
    codes.push(['all-one', 'anything', __SB.encode(new Uint16Array(E.NG).fill(65535), 4294967295)]);
    const edges = [['mx-amt-min', 'mx', 0], ['mx-amt-max', 'mx', 65535], ['reso-max', ['fl.reso', 'f2.reso'], 65535], ['ks-stiff-max', ['ks.stiff'], 65535]];
    for (const [name, ids, v] of edges) { const q = all.slice(); (ids === 'mx' ? ['mx1.amt', 'mx2.amt', 'mx3.amt', 'mx4.amt'] : ids).forEach(id => { q[E.GI[id]] = v; }); codes.push([name, 'anything', __SB.encode(q, 80 + codes.length)]); }
    while (codes.length < 120) { const g = E.randomGenome('anything', rng); codes.push(['random-extra', 'anything', __SB.encode(g.q, g.seed)]); }
    return __SB.fixture(codes.map(c => c[2])).map((r, i) => ({ name: codes[i][0], cat: codes[i][1], ...r, reasonIn: __SB.render(codes[i][2], codes[i][1]).reason }));
  });
  fs.writeFileSync(path.resolve(__dirname, 'fixtures', 'sb2.json'), JSON.stringify(fx, null, 1));
  console.log('recorded', fx.length, 'codes', fx.filter(f => f.code.startsWith('SB2-')).length, 'SB2');
  await b.close();
})();
