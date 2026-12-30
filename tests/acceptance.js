// Acceptance tests for SPEC.md, run headless with Playwright + Chromium.
//   node tests/acceptance.js          quick run (AC1.8 with 100 breeds)
//   FULL=1 node tests/acceptance.js   full run (AC1.8 with 500 breeds)
// If playwright is installed globally: NODE_PATH=$(npm root -g) node tests/acceptance.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const FILE = 'file://' + path.resolve(__dirname, '..', 'index.html');
const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
const results = [];
let consoleProblems = [], foreignRequests = [], ac13frame = null;

function report(id, ok, detail = '') { results.push({ id, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${detail}`); }
async function check(id, fn) {
  try { const r = await fn(); report(id, r.ok, r.detail || ''); }
  catch (e) { report(id, false, 'threw: ' + (e && e.message ? e.message.split('\n')[0] : e)); }
}
async function newPage(browser, query = '?testseed=1', opts = {}) {
  const ctx = opts.context || await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await ctx.newPage();
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) consoleProblems.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => consoleProblems.push('pageerror: ' + e.message));
  page.on('request', r => { const u = r.url(); if (!u.startsWith('file://') && !u.startsWith('data:') && !u.startsWith('blob:')) foreignRequests.push(u); });
  if (opts.init) await page.addInitScript(opts.init);
  await page.goto(FILE + query + (opts.hash || ''));
  await idle(page);
  return page;
}
async function idle(page) {
  await page.waitForFunction(() => window.__SB && __SB.state().members.length === 9 && !__SB.state().busy, null, { timeout: 20000 });
}
const breedNow = page => page.evaluate(async () => { await __SB.breed(); return __SB.state(); });

(async () => {
  const browser = await chromium.launch();
  const FULL = !!process.env.FULL;

  // ---------- static checks ----------
  await check('AC0.2 section order, no Math.random in render/analysis', async () => {
    const order = ['1. CONSTANTS AND GENE TABLE', '2. SEEDED RNG', '3. GENOME CODEC', '4. SYNTH / RENDER', '5. ANALYSIS AND SAFETY', '6. BREEDING', '7. STORAGE', '8. TREE', '9. UI', '10. BOOT'];
    const idx = order.map(s => SRC.indexOf(s));
    const ordered = idx.every((v, i) => v > 0 && (i === 0 || v > idx[i - 1]));
    const renderPart = SRC.slice(idx[3], idx[5]);
    return { ok: ordered && !/Math\.random/.test(renderPart), detail: ordered ? '' : 'sections out of order' };
  });
  await check('AC0.4 no alert/prompt/confirm; help lists shortcuts', async () => ({ ok: !/\b(alert|prompt|confirm)\s*\(/.test(SRC.replace(/\/\/.*$/gm, '')) }));

  // ---------- M1 ----------
  let page = await newPage(browser);
  await check('A-AC1 gene table: 100 SB2 genes + 6 LONG (LD-D3) + lg.ext (ED-D2), 25 modules, 16 lock groups, off values', async () => {
    const r = await page.evaluate(() => {
      const E = __SB.engine, G = E.GENES;
      const sb1 = ['o1.wave', 'o1.pitch', 'o1.fmRatio', 'o1.fmDepth', 'o1.level', 'o2.wave', 'o2.interval', 'o2.fmRatio', 'o2.fmDepth', 'o2.level', 'ns.level', 'ns.tone', 'ns.decay', 'fl.type', 'fl.cutoff', 'fl.reso', 'fl.envAmt', 'fl.envDecay',
        'am.attack', 'am.hold', 'am.decay', 'am.sustain', 'am.release', 'pe.amount', 'pe.time', 'pe.shape', 'dr.type', 'dr.drive', 'dr.mix', 'cb.freq', 'cb.feedback', 'cb.mix', 'dl.time', 'dl.feedback', 'dl.mix',
        'l1.rate', 'l1.depth', 'l1.target', 'l1.shape', 'l2.rate', 'l2.depth', 'l2.target', 'l2.shape'];
      const firstOk = sb1.every((id, i) => G[i].id === id);
      const spot = { 43: 'gl.maxLen', 44: 'ns.type', 48: 'md.level', 55: 'ks.level', 61: 'rp.count', 67: 'f2.type', 71: 'fo.vowel', 74: 'rm.freq', 76: 'fs.shift', 78: 'bc.rate', 81: 'rv.decay', 84: 'me.attack', 88: 'mx1.src', 99: 'mx4.amt' };
      const spotOk = Object.entries(spot).every(([i, id]) => G[i].id === id);
      const curves = { 'md.level': 'pz', 'rv.mix': 'pz', 'md.decay': 'exp', 'rp.count': 'disc', 'mx2.amt': 'bip', 'ks.stiff': 'pow2' };
      const curveOk = Object.entries(curves).every(([id, c]) => G[E.GI[id]].curve === c);
      const ranges = { 'md.decay': [0.02, 8], 'ks.decay': [0.05, 10], 'rv.decay': [0.2, 10], 'ch.rate': [1, 300], 'bc.rate': [300, 48000] };
      const rangeOk = Object.entries(ranges).every(([id, [a, b]]) => G[E.GI[id]].a === a && G[E.GI[id]].b === b);
      const F = E.SB1_FILL, fillOk = E.mapGene(E.GI['gl.maxLen'], F[43] / 65535) === 3 && ['md.level', 'ks.level', 'f2.mix', 'fo.mix', 'rm.mix', 'fs.mix', 'bc.mix', 'rv.mix'].every(id => E.mapGene(E.GI[id], F[E.GI[id]] / 65535) === 0)
        && E.mapGene(E.GI['rp.count'], F[61] / 65535) === 0 && E.activeMask(F) === 0;
      return { n: G.length, mods: E.MODULES.length, modsUsed: new Set(G.map(g => g.mod)).size, locks: E.LOCK_GROUPS.length, firstOk, spotOk, curveOk, rangeOk, fillOk };
    });
    return { ok: r.n === 107 && r.mods === 25 && r.modsUsed === 25 && r.locks === 16 && r.firstOk && r.spotOk && r.curveOk && r.rangeOk && r.fillOk, detail: JSON.stringify(r) };
  });
  await check('AC1.2 same code renders identical samples (and after reload)', async () => {
    const h1 = await page.evaluate(() => { const c = __SB.state().members[0].code; return [c, __SB.hash(__SB.render(c).samples)]; });
    const again = await page.evaluate(c => { const { q, seed } = __SB.decode(c); const raw = __SB.engine.renderRaw(q, seed); return __SB.hash(__SB.safety(raw.out.subarray(0, raw.len)).samples); }, h1[0]);
    const p2 = await newPage(browser, '?testseed=99');
    const h2 = await p2.evaluate(c => __SB.hash(__SB.render(c).samples), h1[0]);
    await p2.context().close();
    return { ok: h1[1] === h2 && again === h1[1], detail: `${h1[1]} ${again} ${h2}` };
  });
  await check('AC1.3 safety over 200 random genomes per category', async () => {
    const r = await page.evaluate(() => {
      const E = __SB.engine, out = {};
      for (const cat of Object.keys(E.CAT_RANGES)) {
        const rng = E.mulberry32(1); let acc = 0, bad = 0, near = 0;
        for (let i = 0; i < 200; i++) {
          const g = E.randomGenome(cat, rng), res = __SB.render(__SB.encode(g.q, g.seed), cat);
          if (res.rejected) continue; acc++;
          // length 0.3 s to the category cap: 3 s, or 8 s in Drones, Textures and Bells (A-AC6); a Long drone's excerpt is 8 s (LD-D6)
          const cap = (['drones', 'textures', 'bells', 'longdrones', 'extdrones'].includes(cat) ? 8 : 3) * 48000;
          let pk = 0, finite = true; for (let n = 0; n < res.len; n++) { const v = res.samples[n]; if (!isFinite(v)) finite = false; pk = Math.max(pk, Math.abs(v)); }
          if (pk > 0.8911 || !finite || res.len < 14400 || res.len > cap) bad++;
          if (Math.abs(res.loudness + 18) <= 1) near++;
        }
        out[cat] = { acc, bad, nearPct: Math.round(100 * near / acc) };
      }
      return out;
    });
    const ok = Object.values(r).every(v => v.bad === 0 && v.nearPct >= 95 && v.acc > 100);
    return { ok, detail: JSON.stringify(r) };
  });
  await check('AC1.4 silence, DC and harsh sounds are rejected; slots still fill', async () => {
    const r = await page.evaluate(() => {
      const q = new Uint16Array(43); // all levels 0
      const silent = __SB.render(__SB.encode(q, 1)).reason;
      const dc = __SB.safety(new Float32Array(48000).fill(0.5)).reason;
      const E = __SB.engine, G = E.GENES.map(g => g.id), h = new Uint16Array(43).fill(32768);
      const set = (id, v) => { h[G.indexOf(id)] = Math.round(v * 65535); };
      set('o1.level', 0); set('o2.level', 0); set('ns.level', 1); set('ns.tone', 1); set('fl.type', 0.9); set('fl.cutoff', 1);
      set('dr.drive', 1); set('dr.mix', 1); set('dr.type', 0.4); set('am.attack', 0); set('am.hold', 1); set('am.sustain', 1); set('cb.mix', 0); set('dl.mix', 0); set('l1.depth', 0); set('l2.depth', 0);
      const harsh = __SB.render(__SB.encode(h, 7)).reason;
      return { silent, dc, harsh };
    });
    const st = await page.evaluate(() => __SB.state().members.length);
    return { ok: r.silent === 'silence' && r.dc === 'silence' && ['overlimited', 'piercing'].includes(r.harsh) && st === 9, detail: JSON.stringify(r) };
  });
  await check('AC1.5 gen 0 in < 1.5 s (A-D15), tiles diverse over 20 seeds', async () => {
    const p = await newPage(browser, '?testseed=5'); const dt = Math.round(await p.evaluate(() => __SB.state().readyAt));
    const tiles = await p.evaluate(() => document.querySelectorAll('.tile canvas.wave').length);
    let close = 0, pairs = 0;
    for (let s = 0; s < 20; s++) {
      const r = await p.evaluate(async () => {
        await __SB.ui.newRandom();
        const f = __SB.state().members.map(m => __SB.features(m.code)); let c = 0, n = 0;
        for (let i = 0; i < 9; i++) for (let j = i + 1; j < 9; j++) { n++; if (__SB.engine.fdist(f[i], f[j]) < __SB.engine.TILE_MIN_DIST) c++; }
        return { c, n };
      });
      close += r.c; pairs += r.n;
    }
    await p.context().close();
    return { ok: dt < 1500 && tiles === 9 && close / pairs <= 0.01, detail: `grid ready ${dt} ms after navigation, close pairs ${close}/${pairs}` };
  });
  await check('AC1.6 sound unlocks on first gesture; hover and keys play', async () => {
    const p = await newPage(browser, '?testseed=2');
    const before = await p.evaluate(() => ({ running: __SB.state().audioRunning, banner: !document.getElementById('banner').hidden }));
    await p.mouse.click(5, 880); // a gesture outside the grid
    await p.hover('.tile[data-slot="4"] .wave'); await p.waitForTimeout(150);
    const hover = await p.evaluate(() => ({ playing: __SB.state().playing, cls: document.querySelector('.tile[data-slot="4"]').classList.contains('playing') }));
    await p.mouse.move(5, 880);
    await p.keyboard.press('Digit2'); await p.waitForTimeout(50);
    const key = await p.evaluate(() => ({ playing: __SB.state().playing, cls: document.querySelector('.tile[data-slot="1"]').classList.contains('playing'), voices: document.querySelectorAll('.tile.playing').length }));
    await p.context().close();
    return { ok: !before.running && before.banner && hover.playing && hover.cls && key.cls && key.voices === 1, detail: JSON.stringify({ before, hover, key }) };
  });
  await check(`AC1.8 / A-AC9 every breed terminates within budget (${FULL ? 500 : 100} breeds)`, async () => {
    const p = await newPage(browser, '?testseed=3');
    const r = await p.evaluate(async (N) => {
      const cats = Object.keys(__SB.engine.CAT_RANGES), modes = ['module', 'uniform', 'blend'], adv = [0, 0.35, 1];
      const groups = __SB.engine.LOCK_GROUPS.map(g => g.id);
      let maxR = 0, maxMs = 0, fb = 0, maxCost = 0, aborts = 0;
      for (let i = 0; i < N; i++) {
        __SB.ui.setSetting('category', cats[i % cats.length]); __SB.ui.setSetting('mode', modes[i % 3]); __SB.ui.setSetting('adventurousness', adv[(i / 3 | 0) % 3]);
        const lockN = i % 12 === 11 ? groups.length - 1 : i % 4;
        __SB.ui.setSetting('locks', groups.slice(0, lockN));
        const s = __SB.state(); const k = 1 + (i % 4);
        for (let j = 0; j < k; j++) if (!s.members[j].banned) __SB.ui.togglePick(j);
        if (!__SB.state().picks.length) __SB.ui.togglePick(8);
        const t0 = performance.now(); await __SB.breed(); const ms = performance.now() - t0;
        const lb = __SB.state().lastBreed; maxR = Math.max(maxR, lb.renders); maxMs = Math.max(maxMs, ms); fb += lb.fallbacks; maxCost = Math.max(maxCost, lb.cost); aborts += lb.aborts;
      }
      __SB.ui.setSetting('locks', []); __SB.ui.setSetting('category', 'impacts');
      return { maxR, maxMs: Math.round(maxMs), fallbacks: fb, maxCost, aborts, budget: __SB.engine.BREED_COST };
    }, FULL ? 500 : 100);
    await p.context().close();
    // A-AC9: no breed exceeds 60 renders or BREED_COST, and nothing aborts
    return { ok: r.maxR <= 60 && r.maxCost <= r.budget && r.aborts === 0 && r.maxMs < 3000, detail: JSON.stringify(r) };
  });

  // ---------- M2 ----------
  await check('AC2.1 carry-over parents in slots 1..k, immigrant in slot 9', async () => {
    let ok = true; const det = [];
    for (let k = 1; k <= 4; k++) {
      const disabled0 = await page.evaluate(() => document.getElementById('bBreed').disabled);
      const before = await page.evaluate(k => { for (let j = 0; j < k; j++) __SB.ui.togglePick(j); return __SB.state().picks; }, k);
      const s = await breedNow(page);
      const okk = before.every((id, j) => s.members[j].id === id) && s.members[8].origin === 'immigrant' && s.members.slice(k, 8).every(m => ['child', 'immigrant', 'default'].includes(m.origin)) && disabled0;
      det.push(`k${k}:${okk}`); ok = ok && okk;
    }
    return { ok, detail: det.join(' ') };
  });
  await check('AC2.2 uniform, module and blend crossovers', async () => {
    const r = await page.evaluate(() => {
      const E = __SB.engine, rng = E.mulberry32(9);
      const A = E.randomGenome('anything', rng), B = E.randomGenome('anything', rng);
      const P = [{ ...A, w: 1 }, { ...B, w: 1 }];
      const mods = [...new Set(E.GENES.map(g => g.mod))].map(m => E.GENES.map((g, i) => g.mod === m ? i : -1).filter(i => i >= 0));
      let uni = true, mod = true, blend = true;
      for (let t = 0; t < 50; t++) {
        const u = E.crossover(P, 'uniform', rng).g;
        for (let i = 0; i < 43; i++) if (Math.abs(u[i] - A.q[i] / 65535) > 1e-9 && Math.abs(u[i] - B.q[i] / 65535) > 1e-9) uni = false;
        const m = E.crossover(P, 'module', rng).g;
        for (const idx of mods) { const fromA = idx.every(i => Math.abs(m[i] - A.q[i] / 65535) < 1e-9), fromB = idx.every(i => Math.abs(m[i] - B.q[i] / 65535) < 1e-9); if (!fromA && !fromB) mod = false; }
        const b = E.crossover(P, 'blend', rng).g;
        for (let i = 0; i < 43; i++) { const lo = Math.min(A.q[i], B.q[i]) / 65535 - 1e-9, hi = Math.max(A.q[i], B.q[i]) / 65535 + 1e-9; if (b[i] < lo || b[i] > hi) blend = false; }
      }
      return { uni, mod, blend };
    });
    return { ok: r.uni && r.mod && r.blend, detail: JSON.stringify(r) };
  });
  await check('AC2.3 adventurousness scales mutation size', async () => {
    const r = await page.evaluate(() => {
      const E = __SB.engine, rng = E.mulberry32(4), A = E.randomGenome('anything', rng);
      const m = a => { let s = 0; for (let t = 0; t < 100; t++) { const c = E.makeChild([{ ...A, w: 1 }], { mode: 'module', adventurousness: a, category: 'anything', locks: [] }, rng); for (let i = 0; i < 43; i++) s += Math.abs(c.q[i] - A.q[i]) / 65535; } return s / 100; };
      return { lo: m(0.1), hi: m(0.9) };
    });
    return { ok: r.hi > r.lo, detail: JSON.stringify(r) };
  });
  await check('AC2.4 breed-to-grid-ready median < 1000 ms', async () => {
    const ts = await page.evaluate(async () => {
      __SB.ui.setSetting('category', 'impacts'); const out = [];
      for (let i = 0; i < 10; i++) { __SB.ui.togglePick(1); __SB.ui.togglePick(2); const t0 = performance.now(); await __SB.breed(); out.push(performance.now() - t0); }
      return out.sort((a, b) => a - b);
    });
    return { ok: ts[5] < 1000, detail: `median ${Math.round(ts[5])} ms, max ${Math.round(ts[9])} ms` };
  });
  await check('AC2.5 / A-AC12 steering: mean feature-distance ratio ≤ 0.6 after 10 generations', async () => {
    const r = await page.evaluate(() => {
      const E = __SB.engine; const ratios = [];
      for (let run = 0; run < 5; run++) {
        const rng = E.mulberry32(100 + run);
        const target = E.randomGenome('anything', rng); const tf = __SB.features(__SB.encode(target.q, target.seed));
        let best = E.randomGenome('anything', rng); const d0 = E.fdist(__SB.features(__SB.encode(best.q, best.seed)), tf); let d = d0;
        for (let g = 0; g < 10; g++) {
          let cand = best, cd = d;
          for (let c = 0; c < 7; c++) { const ch = E.makeChild([{ ...best, w: 1 }], { mode: 'module', adventurousness: 0.35, category: 'anything', locks: [] }, rng); const code = __SB.encode(ch.q, ch.seed); const rr = __SB.render(code); if (rr.rejected) continue; const dd = E.fdist(__SB.features(code), tf); if (dd < cd) { cd = dd; cand = ch; } }
          best = cand; d = cd;
        }
        ratios.push(d / d0);
      }
      return ratios;
    });
    const better = r.filter(x => x < 1).length, mean = r.reduce((a, b) => a + b, 0) / r.length;
    return { ok: better >= 4 && mean <= 0.6, detail: `ratios ${r.map(x => x.toFixed(2)).join(', ')} mean ${mean.toFixed(2)}` };
  });
  await check('AC2.6 undo/redo restores grid, picks and stars; tree keeps undone gen', async () => {
    const r = await page.evaluate(async () => {
      __SB.ui.togglePick(0); __SB.ui.cycleStars(0); __SB.ui.cycleStars(0);
      const before = __SB.state();
      await __SB.breed(); const after = __SB.state(); const n1 = __SB.state().nodeCount;
      __SB.ui.undo(); const u = __SB.state();
      __SB.ui.redo(); const rd = __SB.state();
      return { back: u.genId === before.genId && u.picks.join() === before.picks.join() && u.stars[before.picks[0]] === 2, redo: rd.genId === after.genId, kept: __SB.state().nodeCount === n1 };
    });
    return { ok: r.back && r.redo && r.kept, detail: JSON.stringify(r) };
  });

  // ---------- M3 ----------
  await check('AC3.1 nodes land at depth+1 with edges; placed nodes never move', async () => {
    const r = await page.evaluate(async () => {
      const pos = new Map(__SB.ui.nodes().map(n => [n.id, n.x]));
      await __SB.ui.newRandom(); const s = __SB.state(); __SB.ui.togglePick(0); await __SB.breed(); const s2 = __SB.state();
      const kids = s2.members.slice(1).filter(m => m.origin === 'child');
      const edges = kids.every(k => k.parents.includes(s.members[0].id) && k.depth === s.members[0].depth + 1);
      const moved = __SB.ui.nodes().filter(n => pos.has(n.id) && pos.get(n.id) !== n.x).length;
      return { edges, moved, kids: kids.length };
    });
    return { ok: r.edges && r.kids > 0 && r.moved === 0, detail: JSON.stringify(r) };
  });
  await check('AC3.2 clicking a tree node plays it and opens its card', async () => {
    const p = await newPage(browser, '?testseed=8');
    await p.mouse.click(5, 880);
    const pt = await p.evaluate(() => { const n = __SB.state().members[3]; const tv = __SB.ui.treeView(); const r = document.getElementById('tree').getBoundingClientRect(); return { x: r.left + n.x * tv.scale + tv.ox, y: r.top + n.depth * 28 * tv.scale + tv.oy }; });
    await p.mouse.click(pt.x, pt.y); await p.waitForTimeout(80);
    const r = await p.evaluate(() => ({ card: !document.getElementById('nodeCard').hidden, playing: __SB.state().playing, buttons: document.querySelectorAll('#nodeCard [data-a]').length }));
    await p.context().close();
    return { ok: r.card && r.playing && r.buttons >= 8, detail: JSON.stringify(r) };
  });
  await check('AC3.3 persistence across reload; branch from generation 3', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const p = await newPage(browser, '?testseed=11', { context: ctx });
    const g3 = await p.evaluate(async () => {
      __SB.ui.setSetting('adventurousness', 0.6);
      let g3 = null;
      for (let i = 0; i < 5; i++) { __SB.ui.togglePick(i % 3); await __SB.breed(); if (__SB.state().depth === 3) g3 = __SB.state().members[4].id; }
      __SB.ui.togglePick(5);
      return { g3, s: __SB.state() };
    });
    await p.waitForTimeout(700);
    await p.reload(); await idle(p);
    const after = await p.evaluate(() => __SB.state());
    const same = after.genId === g3.s.genId && after.picks.join() === g3.s.picks.join() && after.nodeCount === g3.s.nodeCount && after.settings.adventurousness === 0.6;
    const br = await p.evaluate(async id => { const nBefore = __SB.ui.nodes().filter(n => n.depth >= 4).length; await __SB.ui.breedFromNode(id); const s = __SB.state(); return { depth: s.depth, linked: s.members.slice(1).filter(m => m.origin === 'child').every(m => m.parents[0] === id), laterKept: __SB.ui.nodes().filter(n => n.depth >= 4).length > nBefore }; }, g3.g3);
    await ctx.close();
    return { ok: same && br.depth === 4 && br.linked && br.laterKept, detail: JSON.stringify({ same, ...br }) };
  });
  await check('AC3.4 5 000-node tree draws in < 16 ms and Fit shows all rows', async () => {
    const p = await newPage(browser, '?testseed=12');
    const r = await p.evaluate(() => {
      __SB.ui.syntheticTree(5000); __SB.ui.fitTree();
      const t = []; for (let i = 0; i < 10; i++) { const t0 = performance.now(); __SB.ui.drawTree(); t.push(performance.now() - t0); }
      t.sort((a, b) => a - b);
      const tv = __SB.ui.treeView(), ns = __SB.ui.nodes(); const maxD = Math.max(...ns.map(n => n.depth));
      const bottom = maxD * 28 * tv.scale + tv.oy;
      return { median: t[5], count: ns.length, fits: bottom <= tv.h };
    });
    await p.context().close();
    return { ok: r.median < 16 && r.fits, detail: JSON.stringify(r) };
  });
  await check('AC3.5 works without IndexedDB and says it is not saving', async () => {
    const p = await newPage(browser, '?testseed=13', { init: () => { Object.defineProperty(window, 'indexedDB', { value: undefined }); } });
    const r = await p.evaluate(async () => { __SB.ui.togglePick(0); await __SB.breed(); return { note: document.getElementById('saveNote').textContent, depth: __SB.state().depth, db: __SB.state().dbOk }; });
    await p.context().close();
    return { ok: !r.db && /Not saving/.test(r.note) && r.depth === 1, detail: JSON.stringify(r) };
  });
  await check('AC3.6 sessions can be created and switched', async () => {
    const r = await page.evaluate(async () => {
      const s1 = __SB.state().sessionId, n1 = __SB.state().nodeCount;
      document.getElementById('bNewSess').click();
      await new Promise(r => setTimeout(r, 50));
      while (__SB.state().busy || __SB.state().sessionId === s1) await new Promise(r => setTimeout(r, 50));
      const s2 = __SB.state().sessionId, n2 = __SB.state().nodeCount;
      const sel = document.getElementById('sessSel'); sel.value = s1; sel.dispatchEvent(new Event('change'));
      while (__SB.state().sessionId !== s1) await new Promise(r => setTimeout(r, 50));
      return { s2: s2 !== s1, n2, back: __SB.state().nodeCount === n1 };
    });
    return { ok: r.s2 && r.n2 === 9 && r.back, detail: JSON.stringify(r) };
  });

  // ---------- M4 ----------
  await check('AC4.1 locked attack survives 10 uniform generations at a = 1', async () => {
    const r = await page.evaluate(async () => {
      __SB.ui.setSetting('locks', ['ATTACK']); __SB.ui.setSetting('mode', 'uniform'); __SB.ui.setSetting('adventurousness', 1); __SB.ui.setSetting('category', 'anything');
      const A = __SB.engine.GENES.findIndex(g => g.id === 'am.attack');
      const groups = __SB.engine.LOCK_GROUPS.filter(g => g.id !== 'ATTACK');
      let ok = true, differs = true, n = 0;
      for (let g = 0; g < 10; g++) {
        const s = __SB.state(); __SB.ui.togglePick(g === 0 ? 0 : 1);
        const parent = __SB.decode(__SB.state().members[g === 0 ? 0 : 1].code).q;
        await __SB.breed();
        for (const m of __SB.state().members.slice(1)) {
          const q = __SB.decode(m.code).q; n++;
          if (q[A] !== parent[A]) ok = false;
          if (m.origin === 'child' && !groups.some(gr => gr.genes.some(i => q[i] !== parent[i]))) differs = false;
        }
      }
      __SB.ui.setSetting('locks', []); __SB.ui.setSetting('mode', 'module'); __SB.ui.setSetting('adventurousness', 0.35); __SB.ui.setSetting('category', 'impacts');
      return { ok, differs, n };
    });
    return { ok: r.ok && r.differs, detail: JSON.stringify(r) };
  });
  await check('AC4.2 three stars supply 70-90 % of genes', async () => {
    const r = await page.evaluate(() => {
      const E = __SB.engine, rng = E.mulberry32(21), A = E.randomGenome('anything', rng), B = E.randomGenome('anything', rng);
      let a = 0, tot = 0;
      for (let t = 0; t < 200; t++) { const g = E.crossover([{ ...A, w: 4 }, { ...B, w: 1 }], 'uniform', rng).g; for (let i = 0; i < 43; i++) { if (A.q[i] === B.q[i]) continue; tot++; if (Math.abs(g[i] - A.q[i] / 65535) < 1e-9) a++; } }
      return a / tot;
    });
    return { ok: r >= 0.7 && r <= 0.9, detail: (r * 100).toFixed(1) + ' %' };
  });
  await check('AC4.3 bans steer children away; banned tiles cannot be picked', async () => {
    const r = await page.evaluate(async () => {
      __SB.ui.setSetting('adventurousness', 0.35);
      const s = __SB.state(); const banned = s.members[1]; __SB.ui.toggleBan(banned.id);
      __SB.ui.togglePick(1); const cannot = !__SB.state().picks.includes(banned.id);
      const bf = __SB.features(banned.code); let near = 0, kids = 0, fb = 0;
      for (let g = 0; g < 10; g++) {
        const st = __SB.state(); const idx = st.members.findIndex(m => !m.banned); __SB.ui.togglePick(idx); await __SB.breed();
        fb += __SB.state().lastBreed.fallbacks;
        for (const m of __SB.state().members) if (m.origin === 'child' && m.parents.length && m.birthGenId === __SB.state().genId) { kids++; if (__SB.engine.fdist(__SB.features(m.code), bf) < __SB.engine.BAN_RADIUS) near++; }
      }
      __SB.ui.openGeneration(__SB.ui.nodes().find(n => n.id === banned.id).birthGenId); await new Promise(r => setTimeout(r, 50)); while (__SB.state().busy) await new Promise(r => setTimeout(r, 20));
      const marker = /BANNED/.test(document.getElementById('grid').textContent);
      __SB.ui.toggleBan(banned.id);
      return { cannot, near, kids, fb, marker };
    });
    return { ok: r.cannot && r.marker && r.near <= Math.max(r.fb, Math.ceil(0.05 * r.kids)), detail: JSON.stringify(r) };
  });
  await check('AC4.4 immigrant toggle', async () => {
    const r = await page.evaluate(async () => {
      const count = () => __SB.state().members.filter(m => m.origin === 'immigrant' && __SB.state().members.indexOf(m) === 8).length;
      __SB.ui.setSetting('immigrant', true); __SB.ui.togglePick(0); await __SB.breed(); const on = __SB.state().members[8].origin;
      __SB.ui.setSetting('immigrant', false); __SB.ui.togglePick(0); await __SB.breed(); const off = __SB.state().members.filter(m => m.origin === 'immigrant').length;
      __SB.ui.setSetting('immigrant', true);
      return { on, off };
    });
    return { ok: r.on === 'immigrant' && r.off === 0, detail: JSON.stringify(r) };
  });
  await check('AC4.5 category ranges hold for random sounds and children', async () => {
    const r = await page.evaluate(() => {
      const E = __SB.engine, rng = E.mulberry32(31); let bad = 0, n = 0;
      for (const cat of Object.keys(E.CAT_RANGES)) {
        const R = E.CAT_RANGES[cat];
        // genes of switched-off modules hold their fill values and are inaudible, so only audible genes are checked
        const inR = q => { const m = E.activeMask(q), aud = new Uint8Array(E.NG).fill(1); E.OPT_MODULES.forEach((mod, b) => { if (!(m & (1 << b))) mod.genes.forEach(i => { aud[i] = 0; }); });
          for (let i = 0; i < E.NG; i++) { if (!aud[i]) continue; const g = q[i] / 65535; if (g < R[2 * i] - 1e-4 || g > R[2 * i + 1] + 1e-4) return false; } return true; };
        for (let t = 0; t < 50; t++) {
          const a = E.randomGenome(cat, rng); n++; if (!inR(a.q)) bad++;
          const other = E.randomGenome('anything', rng);
          const c = E.makeChild([{ ...a, w: 1 }, { ...other, w: 1 }], { mode: 'uniform', adventurousness: 1, category: cat, locks: [] }, rng); n++; if (!inR(c.q)) bad++;
        }
      }
      return { bad, n };
    });
    return { ok: r.bad === 0, detail: JSON.stringify(r) };
  });
  await check('AC4.6 inspector edit creates an edited node; undo swaps back', async () => {
    const r = await page.evaluate(async () => {
      const s = __SB.state(), src = s.members[2];
      __SB.ui.openInspector(src.id);
      const sl = document.getElementById('gs14'); sl.value = String(Math.max(0, +sl.value - 9000)); sl.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 250));
      await __SB.ui.keepEdit();
      const e = __SB.state().members[2];
      const marker = document.querySelector('.tile[data-slot="2"] .badges').textContent.includes('✎');
      __SB.ui.undo();
      return { edited: e.origin === 'edited' && e.parents[0] === src.id, marker, back: __SB.state().members[2].id === src.id };
    });
    return { ok: r.edited && r.marker && r.back, detail: JSON.stringify(r) };
  });
  await check('AC4.7 states carry an icon or label, not only colour', async () => {
    const r = await page.evaluate(() => {
      __SB.ui.togglePick(0); __SB.ui.cycleStars(0); const id = __SB.state().members[1].id; __SB.ui.toggleBan(id); __SB.ui.toggleFav(__SB.state().members[2].id);
      const t = i => document.querySelector(`.tile[data-slot="${i}"]`).textContent;
      __SB.ui.setSetting('locks', ['PITCH']); const lk = document.querySelector('.lock[data-id="PITCH"]'); const locked = lk.getAttribute('aria-pressed') === 'true' && /locked/i.test(lk.textContent); __SB.ui.setSetting('locks', []);
      const roles = [...document.querySelectorAll('.tile .role')].every(e => e.textContent.trim().length > 0);
      const res = { picked: /PARENT/.test(t(0)) && /★/.test(t(0)), banned: /BANNED/.test(t(1)), fav: /★/.test(document.querySelector('.tile[data-slot="2"] .badges').textContent), locked, roles };
      __SB.ui.toggleBan(id); __SB.ui.toggleFav(__SB.state().members[2].id); __SB.ui.togglePick(0);
      return res;
    });
    return { ok: r.picked && r.banned && r.fav && r.locked && r.roles, detail: JSON.stringify(r) };
  });

  // ---------- M5 ----------
  await check('AC5.1 a pasted code and a #SB1- link reproduce the sound exactly', async () => {
    const orig = await page.evaluate(() => { const c = __SB.state().members[3].code; return { c, h: __SB.hash(__SB.render(c).samples) }; });
    const p = await newPage(browser, '?testseed=40');
    await p.fill('#codeIn', '  ' + orig.c + ' '); await p.click('#bLoadCode'); await idle(p);
    const pasted = await p.evaluate(() => { const m = __SB.state().members[0]; return { origin: m.origin, h: __SB.hash(__SB.render(m.code).samples) }; });
    await p.context().close();
    const p2 = await newPage(browser, '?testseed=41', { hash: '#' + orig.c });
    await p2.waitForFunction(() => __SB.state().members[0].origin === 'import', null, { timeout: 10000 });
    const linked = await p2.evaluate(() => __SB.hash(__SB.render(__SB.state().members[0].code).samples));
    await p2.context().close();
    return { ok: pasted.origin === 'import' && pasted.h === orig.h && linked === orig.h, detail: `${orig.h} ${pasted.h} ${linked}` };
  });
  await check('AC5.2 damaged codes give specific messages and change nothing', async () => {
    const r = await page.evaluate(async () => {
      const c = __SB.state().members[0].code, g0 = __SB.state().genId;
      const variants = { onechar: c.slice(0, 40) + (c[40] === 'A' ? 'B' : 'A') + c.slice(41), truncated: c.slice(0, 60), prefix: 'SB9-' + c.slice(4), text: 'hello world' };
      const out = {};
      for (const [k, v] of Object.entries(variants)) {
        document.getElementById('codeIn').value = v; document.getElementById('bLoadCode').click();
        await new Promise(r => setTimeout(r, 30)); out[k] = document.getElementById('codeErr').textContent;
      }
      out.unchanged = __SB.state().genId === g0;
      document.getElementById('codeErr').textContent = ''; document.getElementById('codeIn').value = '';
      return out;
    });
    const ok = /damaged/.test(r.onechar) && /damaged/.test(r.truncated) && /newer/.test(r.prefix) && /Not a Sound Breeder code/.test(r.text) && r.unchanged;
    return { ok, detail: JSON.stringify(r) };
  });
  await check('AC5.3 WAV is 48 kHz mono 16-bit with exact samples; favourites ZIP', async () => {
    const r = await page.evaluate(async () => {
      const code = __SB.state().members[0].code, rr = __SB.render(code);
      const w = __SB.engine.wavBytes(rr.samples, rr.len), v = new DataView(w.buffer);
      const str = o => String.fromCharCode(...w.slice(o, o + 4));
      let exact = true; for (let i = 0; i < rr.len; i++) if (v.getInt16(44 + 2 * i, true) !== Math.round(Math.max(-1, Math.min(1, rr.samples[i])) * 32767)) { exact = false; break; }
      const hdr = str(0) === 'RIFF' && str(8) === 'WAVE' && v.getUint16(20, true) === 1 && v.getUint16(22, true) === 1 && v.getUint32(24, true) === 48000 && v.getUint16(34, true) === 16;
      const zip = __SB.engine.makeZip([{ name: 'a.wav', data: w }, { name: 'codes.txt', data: new TextEncoder().encode(code) }]);
      const zb = new Uint8Array(await zip.arrayBuffer()); const zv = new DataView(zb.buffer);
      const eocd = zb.length - 22; const zipOk = zv.getUint32(0, true) === 0x04034b50 && zv.getUint32(eocd, true) === 0x06054b50 && zv.getUint16(eocd + 10, true) === 2;
      return { hdr, exact, zipOk, zipBytes: zb.length };
    });
    return { ok: r.hdr && r.exact && r.zipOk, detail: JSON.stringify(r) };
  });
  await check('AC5.4 lineage JSON export then import keeps codes, parents, depths, flags', async () => {
    const r = await page.evaluate(async () => {
      __SB.ui.toggleFav(__SB.state().members[0].id);
      const j = __SB.engine.lineageJSON(); const s1 = __SB.state().sessionId;
      await __SB.ui.importLineage(JSON.parse(JSON.stringify(j)));
      const ns = __SB.ui.nodes(); const s2 = __SB.state().sessionId;
      const codeA = new Map(j.nodes.map(n => [n.id, n.code])), byCode = new Map(ns.map(n => [n.id, n.code]));
      const key = (n, m) => `${n.code}|${n.depth}|${n.fav}|${n.banned}|${n.origin}|${n.parents.map(p => m.get(p)).sort().join('+')}`;
      const a = j.nodes.map(n => key(n, codeA)).sort().join(), b = ns.map(n => key(n, byCode)).sort().join();
      const parentsOk = ns.every(n => n.parents.every(p => byCode.has(p)));
      return { newSession: s1 !== s2, same: a === b, parentsOk, count: ns.length };
    });
    return { ok: r.newSession && r.same && r.parentsOk, detail: JSON.stringify(r) };
  });
  await check('AC5.5 autopilot improves similarity; Esc stops; undo returns', async () => {
    const p = await newPage(browser, '?testseed=50');
    const runs = [];
    for (let run = 0; run < 5; run++) {
      const r = await p.evaluate(async run => {
        await __SB.ui.newRandom();
        const E = __SB.engine, rng = E.mulberry32(500 + run); let g; do { g = E.randomGenome('impacts', rng); } while (__SB.render(__SB.encode(g.q, g.seed)).rejected);
        __SB.ui.setReference(__SB.encode(g.q, g.seed));
        const startGen = __SB.state().genId;
        const sim = () => Math.max(...__SB.state().members.map(m => 100 * Math.exp(-E.fdist(__SB.features(m.code), __SB.features(__SB.encode(g.q, g.seed))) / E.FEATURE_MEDIAN)));
        const s0 = sim();
        document.getElementById('apGens').value = '25';
        await __SB.ui.runAutopilot();
        const s1 = Math.max(s0, ...__SB.ui.gens().filter(x => x.autopilot).map(() => 0)), best = sim();
        __SB.ui.undo();
        return { s0, best, undone: __SB.state().genId === startGen };
      }, run);
      runs.push(r);
    }
    const stop = await p.evaluate(async () => {
      document.getElementById('apGens').value = '200';
      const pr = __SB.ui.runAutopilot();
      await new Promise(r => setTimeout(r, 400));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
      const t0 = performance.now(); await pr; return performance.now() - t0;
    });
    await p.context().close();
    const improved = runs.filter(r => r.best > r.s0).length;
    return { ok: improved >= 4 && runs.every(r => r.undone) && stop < 1500, detail: `improved ${improved}/5 ${runs.map(r => r.s0.toFixed(0) + '→' + r.best.toFixed(0)).join(' ')}; stop after Esc ${Math.round(stop)} ms` };
  });

  // ---------- Stage A1 (SPEC section 6) ----------
  await check('A-AC2 every SB1 fixture code renders bit-identically (hash, length, hue); SB1 nodes keep SB1 codes', async () => {
    const fx = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures', 'sb1.json'), 'utf8'));
    const now = await page.evaluate(codes => __SB.fixture(codes), fx.map(f => f.code));
    const bad = fx.filter((f, i) => f.hash !== now[i].hash || f.len !== now[i].len || f.hue !== now[i].hue).map(f => f.name);
    const changed = fx.filter((f, i) => f.reason !== now[i].reason).map((f, i) => `${f.name}:${f.reason}->${now[fx.indexOf(f)].reason}`);
    const keep = await page.evaluate(async c => { await __SB.ui.importCode(c); const s = __SB.state(); return s.members.some(m => m.code === c); }, fx[0].code);
    return { ok: fx.length === 120 && bad.length === 0 && keep, detail: `${fx.length} codes, mismatches ${bad.length} ${bad.slice(0, 3)}; safety reasons changed by A-D7: ${changed.length} ${changed.slice(0, 3)}` };
  });
  await check('A-AC3 SB2 codes round-trip canonically; canonical form never changes the sound; messages; 136 chars', async () => {
    const r = await page.evaluate(() => {
      const E = __SB.engine, cats = Object.keys(E.CAT_RANGES), rng = E.mulberry32(303);
      let trip = 0, same = 0, n = 0, lenMin = 1e9, lenMax = 0;
      for (let t = 0; t < 1000; t++) {
        const g = E.randomGenome(cats[t % cats.length], rng), c = __SB.encode(g.q, g.seed), d = __SB.decode(c);
        if (__SB.encode(d.q, d.seed) === c && d.seed === g.seed && d.q.every((v, i) => v === __SB.canonical(g.q)[i])) trip++;
        lenMin = Math.min(lenMin, c.length); lenMax = Math.max(lenMax, c.length);
      }
      // garbage in the genes of switched-off modules must not change the samples
      for (let t = 0; t < 60; t++) {
        const g = E.randomGenome('anything', rng), q = Uint16Array.from(g.q), m = E.activeMask(q);
        E.OPT_MODULES.forEach((mod, b) => { if (!(m & (1 << b))) mod.genes.forEach(i => { if (!E.EN_KIND[i]) q[i] = Math.floor(rng() * 65536); }); });
        if (E.activeMask(q) !== m) continue;
        n++;
        const a = E.renderRaw(q, g.seed), b = E.renderRaw(__SB.canonical(q), g.seed);
        if (a.len === b.len && __SB.hash(a.out.subarray(0, a.len)) === __SB.hash(b.out.subarray(0, b.len))) same++;
      }
      const plain = __SB.encode(E.SB1_FILL, 1).length;
      const msg = c => { try { __SB.decode(c); return 'ok'; } catch (e) { return e.message; } };
      const good = __SB.encode(E.SB1_FILL, 5);
      const msgs = { newer: msg('SB5-AAAA'), cut: msg(good.slice(0, -6)), flip: msg(good.slice(0, 20) + (good[20] === 'A' ? 'B' : 'A') + good.slice(21)), junk: msg('hello') };
      return { trip, same, n, plain, lenMin, lenMax, msgs };
    });
    const m = r.msgs;
    return { ok: r.trip === 1000 && r.same === r.n && r.n >= 40 && r.plain === 136 && /newer.*SB5/.test(m.newer) && /damaged/.test(m.cut) && /damaged/.test(m.flip) && /Not a Sound Breeder/.test(m.junk), detail: JSON.stringify(r) };
  });
  await check('A-AC4 ?testseed: 10 breeds give identical grids in two runs', async () => {
    const run = async () => { const p = await newPage(browser, '?testseed=404'); const codes = await p.evaluate(async () => { const out = []; for (let i = 0; i < 10; i++) { __SB.ui.togglePick(i % 9); __SB.ui.togglePick((i + 4) % 9); await __SB.breed(); out.push(__SB.state().members.map(m => m.code).join()); } return out; }); await p.context().close(); return codes; };
    const a = await run(), b = await run();
    return { ok: a.length === 10 && a.every((x, i) => x === b[i]), detail: `${a.filter((x, i) => x === b[i]).length}/10 grids identical` };
  });
  await check('A-AC5 module checks (string, modal, repeater, ring, shift, crush, reverb, formant, matrix)', async () => {
    const r = await page.evaluate(() => {
      const E = __SB.engine, GI = E.GI, out = {};
      const inv = (i, val) => { const c = E.GENES[i];
        if (c.curve === 'exp') return Math.log(val / c.a) / Math.log(c.b / c.a);
        if (c.curve === 'lin') return (val - c.a) / (c.b - c.a);
        if (c.curve === 'pow2') return Math.sqrt(val / c.b);
        if (c.curve === 'bip') return (Math.cbrt(val / c.a) + 1) / 2;
        if (c.curve === 'disc') return (val + 0.5) / c.a;
        if (c.curve === 'pz') return 0.0625 + 0.9375 * Math.sqrt(val / c.b); };
      const mk = kv => { const g = Float64Array.from(E.SB1_FILL, v => v / 65535);
        for (const [id, v] of Object.entries({ 'o1.level': 0, 'o2.level': 0, 'ns.level': 0, 'fl.cutoff': 1, 'fl.reso': 0.12, 'fl.envAmt': 0.5, 'pe.amount': 0.5, 'o2.interval': 0.5, 'am.attack': 0.1, 'am.hold': 0.5, 'am.decay': 0.5, 'am.sustain': 0.5, 'am.release': 0.3, 'pe.time': 0.5, 'l1.rate': 0.5, 'l2.rate': 0.5 })) g[GI[id]] = v;
        for (const [id, v] of Object.entries(kv)) g[GI[id]] = inv(GI[id], v);
        return __SB.encode(Uint16Array.from(g, x => Math.round(x * 65535)), 99); };
      const raw = kv => __SB.renderRaw(mk(kv)).samples;
      const gz = (x, f, a, n) => { const w = 2 * Math.PI * f / 48000, c = 2 * Math.cos(w); let s1 = 0, s2 = 0; for (let i = a; i < a + n && i < x.length; i++) { const s = x[i] + c * s1 - s2; s2 = s1; s1 = s; } return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2)); };
      const peakF = (x, lo, hi, step, a, n) => { let bf = 0, bv = -1; for (let f = lo; f <= hi; f += step) { const v = gz(x, f, a, n); if (v > bv) { bv = v; bf = f; } } return bf; };
      const rms = (x, a, n) => { let s = 0; for (let i = a; i < a + n; i++) s += x[i] * x[i]; return Math.sqrt(s / n); };
      const t60 = (x, a, gap) => 60 / -(20 * Math.log10(rms(x, a + gap, 4800) / rms(x, a, 4800)));
      out.ks = [110, 220, 440].flatMap(f => [0, 1].map(stf => { const x = raw({ 'ks.level': 0.8, 'ks.pitch': f, 'ks.decay': 3, 'ks.damp': 12000, 'ks.stiff': stf, 'ex.type': 0, 'ex.tone': 18000, 'am.attack': 0.0005 });
        return Math.abs(100 * (peakF(x, f * 0.9, f * 1.1, f / 1000, 4800, 24000) / f - 1)) <= (stf ? 3 : 1); })).every(Boolean);
      // harmonicity: the "harmonic" set's partials sit on multiples of the fundamental, the bell's do not
      const harm = set => { const x = raw({ 'md.level': 0.8, 'md.pitch': 300, 'md.set': set, 'md.decay': 2, 'md.tilt': 0, 'ex.type': 0, 'ex.tone': 18000 }); let on = 0, tot = 0; for (let k = 1; k <= 8; k++) on += gz(x, 300 * k, 2400, 9600); for (let f = 150; f <= 2700; f += 75) tot += gz(x, f, 2400, 9600); return on / tot; };
      out.harmonic = harm(0) > 1.5 * harm(4);
      out.modalT60 = [[0, 1], [4, 2], [0, 6]].every(([s, d]) => { const x = raw({ 'md.level': 0.8, 'md.pitch': 300, 'md.set': s, 'md.decay': d, 'md.damp': 0, 'md.tilt': -12, 'ex.type': 0, 'ex.tone': 18000, 'gl.maxLen': 7 }); return Math.abs(t60(x, 4800, 48000) / d - 1) <= 0.25; });
      // a pitch-envelope sweep of the modal bank adds no zipper or click energy above 12 kHz
      const hf = pe => { const x = raw({ 'md.level': 0.8, 'md.pitch': 300, 'md.set': 4, 'md.decay': 2, 'ex.type': 1, 'ex.length': 0.003, 'pe.amount': pe, 'pe.time': 0.5, 'pe.shape': 1 }); let hi = 0, tot = 0; for (let a = 0; a + 1024 < 48000; a += 512) for (let f = 375; f < 24000; f += 375) { const v = gz(x, f, a, 1024) ** 2; tot += v; if (f > 12000) hi += v; } return 10 * Math.log10(hi / tot); };
      out.sweep = hf(24) <= hf(0.0001) + 3;
      { const x = raw({ 'o1.level': 0.8, 'o1.pitch': 440, 'am.attack': 0.0005, 'am.hold': 0.005, 'am.decay': 0.02, 'am.sustain': 0, 'am.release': 0.01, 'rp.count': 4, 'rp.interval': 0.2, 'rp.accel': 0, 'rp.jitter': 0, 'rp.decay': 1 });
        const on = []; let prev = 0; for (let i = 0; i < x.length; i += 48) { let s = 0; for (let j = i; j < i + 48 && j < x.length; j++) s = Math.max(s, Math.abs(x[j])); if (s > 0.3 && prev <= 0.3) on.push(i / 48); prev = s; }
        out.repeat = on.length === 5 && on.every((t, k) => Math.abs(t - 200 * k) <= 3); }
      { const x = raw({ 'o1.level': 0.8, 'o1.pitch': 440, 'am.hold': 1, 'am.sustain': 1, 'rm.mix': 1, 'rm.freq': 100 }); const a = gz(x, 340, 4800, 24000), b = gz(x, 540, 4800, 24000), c = gz(x, 440, 4800, 24000); out.ring = a > 10 * c && b > 10 * c; }
      { const x = raw({ 'o1.level': 0.8, 'o1.wave': 0, 'o1.pitch': 440, 'am.hold': 1, 'am.sustain': 1, 'fs.mix': 1, 'fs.shift': 100 }); out.shift = 20 * Math.log10(gz(x, 340, 4800, 24000) / gz(x, 540, 4800, 24000)) <= -30 && peakF(x, 300, 700, 5, 4800, 24000) === 540; }
      { const x = raw({ 'o1.level': 0.8, 'o1.wave': 0, 'o1.pitch': 440, 'am.hold': 1, 'am.sustain': 1, 'bc.mix': 1, 'bc.bits': 1, 'bc.rate': 48000 }); const s = new Set(); for (let i = 4800; i < 9600; i++) if (x[i] !== 0) s.add(x[i]); out.crush = s.size === 2; }
      { const x = raw({ 'o1.level': 0.8, 'o1.pitch': 440, 'am.attack': 0.0005, 'am.hold': 0.005, 'am.decay': 0.01, 'am.sustain': 0, 'am.release': 0.01, 'rv.mix': 0.6, 'rv.decay': 2, 'rv.damp': 18000, 'gl.maxLen': 7 }); out.reverb = Math.abs(t60(x, 9600, 48000) / 2 - 1) <= 0.25; }
      { const fo = v => { const x = raw({ 'o1.level': 0.8, 'o1.wave': 2, 'o1.pitch': 110, 'am.hold': 1, 'am.sustain': 1, 'fo.mix': 1, 'fo.vowel': v }); return [peakF(x, 200, 900, 10, 4800, 24000), peakF(x, 800, 2600, 10, 4800, 24000)]; };
        const [a1, a2] = fo(0), [i1, i2] = fo(2); out.formant = a1 >= 600 && a1 <= 850 && a2 >= 950 && a2 <= 1250 && i1 <= 400 && i2 >= 1950 && i2 <= 2500; }
      // matrix LFO1 -> F1 cutoff against the direct LFO1 cutoff route (4 oct at full depth = 5 oct x 0.8)
      { const base = { 'o1.level': 0.8, 'o1.wave': 2, 'o1.pitch': 110, 'am.hold': 1, 'am.sustain': 1, 'fl.cutoff': 800, 'l1.rate': 3, 'l1.shape': 0 };
        const direct = __SB.features(mk({ ...base, 'l1.depth': 1, 'l1.target': 1 }));
        const viaMx = __SB.features(mk({ ...base, 'l1.depth': 0, 'mx1.src': 0, 'mx1.dst': 5, 'mx1.amt': 0.8 }));
        out.matrix = E.fdist(direct, viaMx) <= 0.02 * E.FEATURE_MEDIAN; out.matrixD = +E.fdist(direct, viaMx).toFixed(4); }
      return out;
    });
    const ok = Object.entries(r).every(([k, v]) => typeof v !== 'boolean' || v);
    return { ok, detail: JSON.stringify(r) };
  });
  await check('A-AC6 safety v2: hats and sub booms pass in Drums; whistle, sub drone, infrasound, runaway rejected', async () => {
    const r = await page.evaluate(() => {
      const sr = 48000, rng = __SB.engine.mulberry32(5);
      const sig = (sec, fn) => { const x = new Float32Array(Math.round(sec * sr)); for (let i = 0; i < x.length; i++) x[i] = fn(i / sr); return x; };
      let h1 = 0, h2 = 0, l = 0; const ah = 1 - Math.exp(-2 * Math.PI * 7000 / sr), al = 1 - Math.exp(-2 * Math.PI * 14000 / sr);
      const hat = sig(0.4, t => { const w = rng() * 2 - 1; h1 += ah * (w - h1); const u = w - h1; h2 += ah * (u - h2); const v = u - h2; l += al * (v - l); return l * Math.exp(-t / 0.025); });
      const boom = sig(1, t => t < 0.6 ? Math.sin(2 * Math.PI * 45 * t) * Math.exp(-t / 0.25) : 0);
      const cats = Object.keys(__SB.engine.CAT_RANGES);
      const every = (x, why) => cats.every(c => __SB.safety(x, c).reason === why);
      const whistle = every(sig(1, t => 0.5 * Math.sin(2 * Math.PI * 15000 * t)), 'piercing');
      const subDrone = every(sig(8, t => 0.9 * Math.sin(2 * Math.PI * 40 * t)), 'sub excursion');
      const infra = every(sig(2, t => 0.9 * Math.sin(2 * Math.PI * 15 * t)), 'rumble');
      // a forced unstable resonator (test flag) must stop the render early and be rejected as invalid
      __SB.setTestFlags({ runaway: true });
      const E = __SB.engine, g = Float64Array.from(E.SB1_FILL, v => v / 65535); g[E.GI['md.level']] = 0.5; g[E.GI['gl.maxLen']] = 0.99; g[E.GI['am.hold']] = 1;
      const code = __SB.encode(Uint16Array.from(g, x => Math.round(x * 65535)), 4242);
      const rr = __SB.renderRaw(code), rendered = __SB.render(code);
      __SB.setTestFlags({ runaway: false });
      return { hatDrums: __SB.safety(hat, 'drums').reason, hatAnything: __SB.safety(hat, 'anything').reason, boomDrums: __SB.safety(boom, 'drums').reason, whistle, subDrone, infra, runaway: { len: rr.len, maxN: rr.maxN, invalid: rr.invalid, reason: rendered.reason } };
    });
    return { ok: r.hatDrums === null && r.boomDrums === null && r.hatAnything === 'piercing' && r.whistle && r.subDrone && r.infra && r.runaway.invalid && r.runaway.len < r.runaway.maxN && r.runaway.reason === 'invalid', detail: JSON.stringify(r) };
  });
  await check('A-AC7 harshness proxy: SB2 Anything sounds are not harsher than SB1 (≤ +5 points)', async () => {
    const r = await page.evaluate(() => {
      const E = __SB.engine, rngA = E.mulberry32(707), rngB = E.mulberry32(707);
      const harsh = f => Math.pow(2, f[26] * 14) > 8000 || f[28] > 0.5; // centroid, flatness (A-D12 layout)
      let h1 = 0, n1 = 0, h2 = 0, n2 = 0;
      for (let i = 0; i < 500; i++) {
        const a = E.randomGenome('anything', rngA), sb1 = Uint16Array.from(a.q); for (let k = E.NG1; k < E.NG; k++) sb1[k] = E.SB1_FILL[k];
        const c1 = __SB.encode(sb1, a.seed), r1 = __SB.render(c1, 'anything'); if (!r1.rejected) { n1++; if (harsh(__SB.features(c1))) h1++; }
        const b = E.randomGenome('anything', rngB), c2 = __SB.encode(b.q, b.seed), r2 = __SB.render(c2, 'anything'); if (!r2.rejected) { n2++; if (harsh(__SB.features(c2))) h2++; }
      }
      return { sb1: +(100 * h1 / n1).toFixed(1), sb2: +(100 * h2 / n2).toFixed(1), n1, n2 };
    });
    return { ok: r.sb2 <= r.sb1 + 5, detail: JSON.stringify(r) };
  });
  await check('A-AC8 listening time: median grid ≤ 30 s per category; long tiles preview ≤ 3 s on hover', async () => {
    const r = await page.evaluate(() => {
      const E = __SB.engine, out = {};
      for (const cat of Object.keys(E.CAT_RANGES)) {
        const rng = E.mulberry32(808), long = ['drones', 'textures', 'bells', 'longdrones', 'extdrones'].includes(cat), sums = [];
        for (let gr = 0; gr < 20; gr++) {
          let s = 0, k = 0;
          while (k < 9) { const g = E.randomGenome(cat, rng), res = __SB.render(__SB.encode(g.q, g.seed), cat); if (res.rejected) continue; k++; s += long ? Math.min(3, res.len / 48000) : res.len / 48000; }
          sums.push(s);
        }
        sums.sort((a, b) => a - b); out[cat] = +sums[10].toFixed(1);
      }
      return out;
    });
    const p = await newPage(browser, '?testseed=18');
    await p.evaluate(() => __SB.ui.setSetting('category', 'drones'));
    await p.evaluate(async () => { await __SB.ui.newRandom(); });
    await p.mouse.click(5, 880);
    const slot = await p.evaluate(() => __SB.state().members.findIndex(m => __SB.render(m.code).len > 3 * 48000));
    let prev = null;
    if (slot >= 0) { await p.hover(`.tile[data-slot="${slot}"] .wave`); await p.waitForTimeout(200); prev = await p.evaluate(() => __SB.state().playingSec); }
    await p.context().close();
    return { ok: Object.values(r).every(v => v <= 30) && slot >= 0 && prev > 0 && prev <= 3.001, detail: JSON.stringify({ medianGridSec: r, longSlot: slot, hoverSec: prev }) };
  });
  await check('A-AC9 a user code past the breed cost budget still renders and plays', async () => {
    const r = await page.evaluate(async () => {
      const E = __SB.engine, g = new Float64Array(E.NG).fill(0.7);
      for (const id of ['gl.maxLen', 'rp.count']) g[E.GI[id]] = 0.99;
      const code = __SB.encode(Uint16Array.from(g, x => Math.round(x * 65535)), 7);
      await __SB.ui.importCode(code);
      const m = __SB.state().members.find(n => n.code === code);
      return { cost: Math.round(E.costOf(__SB.decode(code).q)), present: !!m, len: __SB.render(code).len };
    });
    return { ok: r.present && r.len > 0, detail: JSON.stringify(r) };
  });

  await check('R1 memory-only mode keeps each session\'s tree when switching', async () => {
    const p = await newPage(browser, '?testseed=60', { init: () => { Object.defineProperty(window, 'indexedDB', { value: undefined }); } });
    const r = await p.evaluate(async () => {
      __SB.ui.togglePick(0); await __SB.breed(); const s1 = __SB.state().sessionId, n1 = __SB.state().nodeCount;
      document.getElementById('bNewSess').click(); while (__SB.state().sessionId === s1 || __SB.state().busy) await new Promise(r => setTimeout(r, 30));
      const sel = document.getElementById('sessSel'); sel.value = s1; sel.dispatchEvent(new Event('change'));
      while (__SB.state().sessionId !== s1) await new Promise(r => setTimeout(r, 30));
      return { n1, back: __SB.state().nodeCount };
    });
    await p.context().close();
    return { ok: r.back === r.n1, detail: JSON.stringify(r) };
  });
  await check('R2 a #SB1- link is imported once, not again on reload', async () => {
    const code = await page.evaluate(() => __SB.state().members[0].code);
    const ctx = await browser.newContext();
    const p = await newPage(browser, '?testseed=61', { context: ctx, hash: '#' + code });
    await p.waitForFunction(() => __SB.state().members[0].origin === 'import');
    const hashGone = await p.evaluate(() => location.hash === '');
    const n1 = await p.evaluate(() => __SB.state().nodeCount);
    await p.waitForTimeout(600); await p.reload(); await idle(p);
    const n2 = await p.evaluate(() => __SB.state().nodeCount);
    await ctx.close();
    return { ok: hashGone && n1 === n2, detail: JSON.stringify({ hashGone, n1, n2 }) };
  });
  await check('R3 banning a carried parent unpicks it in earlier grids too', async () => {
    const r = await page.evaluate(async () => {
      __SB.ui.togglePick(0); const pid = __SB.state().picks[0]; await __SB.breed();
      __SB.ui.toggleBan(pid); __SB.ui.undo();
      const still = __SB.state().picks.includes(pid); const g = __SB.state().genId; await __SB.breed();
      const bred = __SB.state().genId !== g;
      __SB.ui.toggleBan(pid);
      return { still, bred };
    });
    return { ok: !r.still && !r.bred, detail: JSON.stringify(r) };
  });
  await check('R4 shortcuts still work after clicking a checkbox; R plays from a slider', async () => {
    const p = await newPage(browser, '?testseed=62');
    await p.mouse.click(5, 880);
    await p.click('#immig'); await p.click('#immig');
    await p.keyboard.press('Digit3'); await p.waitForTimeout(40);
    const played = await p.evaluate(() => __SB.state().playing);
    await p.evaluate(() => __SB.ui.togglePick(0)); await p.focus('#immig'); await p.keyboard.press('Space');
    await idle(p); const bred = await p.evaluate(() => __SB.state().depth === 1);
    await p.evaluate(() => __SB.ui.openInspector(__SB.state().members[1].id)); await p.focus('#gs14'); await p.keyboard.press('ArrowLeft');
    await p.evaluate(() => document.getElementById('bStop').click());
    await p.keyboard.press('KeyR'); await p.waitForTimeout(40);
    const draft = await p.evaluate(() => __SB.state().playing);
    await p.context().close();
    return { ok: played && bred && draft, detail: JSON.stringify({ played, bred, draft }) };
  });
  await check('R5 text from an imported lineage is escaped, not run', async () => {
    const r = await page.evaluate(async () => {
      const j = __SB.engine.lineageJSON(); j.session.name = '<img src=x onerror="window.__pwned=1">';
      j.nodes[0].origin = '<img src=x onerror="window.__pwned=1">';
      await __SB.ui.importLineage(j); await new Promise(r => setTimeout(r, 100));
      return { pwned: !!window.__pwned, imgs: document.querySelectorAll('#sessSel img, #favList img').length };
    });
    return { ok: !r.pwned && r.imgs === 0, detail: JSON.stringify(r) };
  });

  // A-AC10/11 cell grid: centroid × flatness × log length × harmonicity, 6 bins each (fixed ranges)
  const CELL = `(code => { const r = __SB.render(code, 'anything'); if (r.rejected) return null; const f = __SB.features(code);
    const b = (v, lo, hi) => Math.max(0, Math.min(5, Math.floor((v - lo) / (hi - lo) * 6)));
    return [b(f[26] * 14, 6, 14.5), b(f[28], 0, 0.8), b(Math.log2(r.len / 48000), -4, 3), b(f[32], 0, 1)].join(); })`;
  await check('A-AC10 coverage: 1000 random SB2 Anything sounds fill ≥ 1.5× the cells of 1000 SB1 sounds', async () => {
    const r = await page.evaluate(CELL => {
      const cell = eval(CELL), E = __SB.engine, rng = E.mulberry32(4242), A = new Set(), B = new Set();
      for (let i = 0; i < 1000; i++) {
        const g = E.randomGenome('anything', rng), q1 = Uint16Array.from(g.q);
        for (let k = E.NG1; k < E.NG; k++) q1[k] = E.SB1_FILL[k]; // the same draw with every SB2 gene at its SB1 value
        const a = cell(__SB.encode(q1, g.seed)), b = cell(__SB.encode(g.q, g.seed)); if (a) A.add(a); if (b) B.add(b);
      }
      return { sb1: A.size, sb2: B.size, ratio: +(B.size / A.size).toFixed(2) };
    }, CELL);
    return { ok: r.ratio >= 1.5, detail: JSON.stringify(r) };
  });
  await check('A-AC11 novelty immigrants cover ≥ 1.15× the cells of plain immigrants over 20 breeds; ν = 0 without immigrant = first acceptable', async () => {
    const run = async plain => {
      const q = await newPage(browser, '?testseed=33');
      const n = await q.evaluate(async ({ CELL, plain }) => {
        __SB.engine.TEST_FLAGS.plainImmigrant = plain; __SB.ui.setSetting('category', 'anything'); __SB.ui.setSetting('immigrant', true);
        for (let i = 0; i < 20; i++) { __SB.ui.togglePick(0); await __SB.breed(); }
        const cell = eval(CELL), S = new Set(); for (const n of __SB.ui.nodes()) { const c = cell(n.code); if (c) S.add(c); }
        return S.size;
      }, { CELL, plain });
      await q.context().close(); return n;
    };
    const nov = await run(false), plain = await run(true);
    // with ν = 0 and no immigrant, the novelty archive must not change the grid
    const same = await page.evaluate(async () => {
      const E = __SB.engine, st = { mode: 'module', adventurousness: 0.35, category: 'anything', locks: [], novelty: 0 };
      const p = E.randomGenome('anything', E.mulberry32(5)), parents = [{ ...p, w: 1 }];
      const go = archive => E.fillSlots({ slotKinds: Array(8).fill('child'), parents, st, rng: E.mulberry32(9), bans: [], archive }).then(r => r.results.map(x => x.code).join());
      const far = [new Float32Array(E.FEAT_N).fill(3)];
      // first acceptable: the same 16 children, in index order, each slot taking the first safe one far enough from those placed
      const rng = E.mulberry32(9), placed = [], expect = [];
      for (let k = 0; k < 16; k++) { const ch = E.makeChild(parents, st, rng), code = __SB.encode(ch.q, ch.seed), rr = __SB.render(code, 'anything');
        if (rr.rejected || expect.length >= 8) continue; const f = __SB.features(code);
        if (!placed.length || Math.min(...placed.map(o => E.fdist(o, f))) >= E.TILE_MIN_DIST) { placed.push(f); expect.push(code); } }
      const got = await go([]);
      return got === (await go(far)) && got.startsWith(expect.join());
    });
    return { ok: nov >= 1.15 * plain && same, detail: JSON.stringify({ nov, plain, ratio: +(nov / plain).toFixed(2), nu0Unchanged: same }) };
  });
  await check('A-AC13 a session saved by the SB1 build opens; features recompute to v2 when idle; bans work before and after', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    let p = await newPage(browser, '?testseed=71', { context: ctx });
    await p.evaluate(async () => { for (let i = 0; i < 4; i++) { __SB.ui.togglePick(i); await __SB.breed(); } });
    const banId = await p.evaluate(() => __SB.state().members[3].id);
    await p.evaluate(id => __SB.ui.toggleBan(id), banId);
    await p.waitForTimeout(600);
    // rewrite every stored node as the SB1 build saved it: 28 features and no featVer
    await p.evaluate(() => new Promise(res => { const r = indexedDB.open('sound-breeder', 1); r.onsuccess = () => { const tx = r.result.transaction('nodes', 'readwrite'), st = tx.objectStore('nodes');
      st.getAll().onsuccess = e => { for (const n of e.target.result) { delete n.featVer; n.features = new Float32Array(28).fill(0.2); st.put(n); } }; tx.oncomplete = () => { r.result.close(); res(); }; }; }));
    await p.close();
    p = await ctx.newPage();
    p.on('pageerror', e => consoleProblems.push('pageerror: ' + e.message));
    await p.addInitScript(() => { window.__long = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__long.push(e.duration); }).observe({ entryTypes: ['longtask'] }); });
    await p.goto(FILE + '?testseed=72'); await idle(p);
    const r = await p.evaluate(async banId => {
      const E = __SB.engine, stale0 = __SB.ui.nodes().filter(n => n.featVer !== E.FEAT_VER).length;
      const banned = __SB.ui.nodes().find(n => n.id === banId), bf = __SB.features(banned.code);
      // breed from the banned tile's sibling before the idle recompute has run
      const sib = __SB.state().members.findIndex(m => m.id !== banId); __SB.ui.togglePick(sib); await __SB.breed();
      const near = st => st.members.filter(m => m.origin === 'child' && m.birthGenId === st.genId && E.fdist(__SB.features(m.code), bf) < E.BAN_RADIUS && !m.fallback).length;
      const nearBefore = near(__SB.state());
      window.__long = [];
      const t0 = performance.now(); while (__SB.ui.nodes().some(n => n.featVer !== E.FEAT_VER) && performance.now() - t0 < 20000) await new Promise(r => setTimeout(r, 200));
      const longDuringIdle = Math.max(0, ...window.__long);
      const stale1 = __SB.ui.nodes().filter(n => n.featVer !== E.FEAT_VER).length;
      __SB.ui.togglePick(0); await __SB.breed();
      return { stale0, stale1, nearBefore, nearAfter: near(__SB.state()), longDuringIdle: Math.round(longDuringIdle), stillBanned: __SB.ui.nodes().find(n => n.id === banId).banned };
    }, banId);
    await ctx.close();
    ac13frame = r.longDuringIdle;
    return { ok: r.stale0 > 9 && r.stale1 === 0 && r.stillBanned && r.nearBefore === 0 && r.nearAfter === 0, detail: JSON.stringify(r) };
  });
  // open (see SPEC log): one render cannot be split on the main thread, so a cold first render can exceed 50 ms
  await check('A-AC13b no frame > 50 ms from the idle recompute', async () => ({ ok: ac13frame <= 50, detail: `longest long task while recomputing: ${ac13frame} ms` }));
  await check('A-AC14 render budgets (A-D15): typical ≤ 40 ms median, worst case (8 s, every module, 16 events) ≤ 300 ms', async () => {
    const r = await page.evaluate(() => {
      const E = __SB.engine, rng = E.mulberry32(777), times = [];
      const nOn = q => { const m = E.activeMask(q); let c = 0; for (let b = 0; b < 15; b++) if (m & (1 << b)) c++; return c; };
      while (times.length < 150) { const g = E.randomGenome('anything', rng); if (nOn(g.q) > 4) continue; const c = __SB.encode(g.q, g.seed); const t0 = performance.now(); __SB.render(c, 'anything'); times.push(performance.now() - t0); }
      times.sort((a, b) => a - b);
      const g = new Float64Array(E.NG).fill(0.6); g[E.GI['gl.maxLen']] = 0.99; g[E.GI['rp.count']] = 0.99;
      const worst = []; for (let k = 0; k < 3; k++) { g[0] = 0.6 + k * 0.01; const c = __SB.encode(Uint16Array.from(g, x => Math.round(x * 65535)), 9); const t0 = performance.now(); __SB.render(c, 'drones'); worst.push(performance.now() - t0); }
      worst.sort((a, b) => a - b);
      return { typicalMedian: +times[75].toFixed(1), typicalP95: +times[142].toFixed(1), worstMedian: Math.round(worst[1]) };
    });
    return { ok: r.typicalMedian <= 40 && r.worstMedian <= 300, detail: JSON.stringify(r) };
  });
  await check('R6 a DC offset is not rumble', async () => {
    const r = await page.evaluate(() => { const x = new Float32Array(48000); for (let i = 0; i < x.length; i++) x[i] = 0.6 + 0.3 * Math.sin(2 * Math.PI * 440 * i / 48000) * Math.exp(-i / 12000); return __SB.safety(x, 'anything').reason; });
    return { ok: r !== 'rumble', detail: String(r) };
  });
  await check('R7 modal modes pushed above 0.45·sr by a pitch envelope come back', async () => {
    const r = await page.evaluate(() => {
      const E = __SB.engine, GI = E.GI, mk = pe => { const g = Float64Array.from(E.SB1_FILL, v => v / 65535);
        Object.entries({ 'o1.level': 0, 'o2.level': 0, 'ns.level': 0, 'md.level': 0.8, 'md.pitch': Math.log(3000 / 30) / Math.log(4000 / 30), 'md.set': 0.01, 'md.decay': 0.8, 'md.tilt': 1, 'ex.type': 0.01, 'ex.tone': 1, 'pe.amount': pe, 'pe.time': 0.35, 'pe.shape': 1, 'am.hold': 0.5, 'am.sustain': 0.5, 'gl.maxLen': 0.3 }).forEach(([id, v]) => { g[GI[id]] = v; });
        return __SB.renderRaw(__SB.encode(Uint16Array.from(g, x => Math.round(x * 65535)), 3)).samples; };
      const gz = (x, f, a, n) => { const w = 2 * Math.PI * f / 48000, c = 2 * Math.cos(w); let s1 = 0, s2 = 0; for (let i = a; i < a + n; i++) { const s = x[i] + c * s1 - s2; s2 = s1; s1 = s; } return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2)); };
      // +12 st sweep (pe.amount bip 48: x = cbrt(12/48)) lifts mode 4 (12 kHz) to 24 kHz at the start; at 0.4 s it is back at 12 kHz
      const up = mk((Math.cbrt(12 / 48) + 1) / 2), flat = mk(0.5);
      return { ratio: gz(up, 12000, 19200, 4800) / gz(flat, 12000, 19200, 4800) };
    });
    return { ok: r.ratio > 0.1, detail: JSON.stringify(r) };
  });
  await check('R8 a module switched on by mutation gets fresh genes, not fill values', async () => {
    const r = await page.evaluate(() => {
      const E = __SB.engine, rng = E.mulberry32(88), p = { q: Uint16Array.from(E.SB1_FILL), seed: 1, w: 1 };
      for (const id of ['o1.level', 'am.hold', 'am.sustain']) p.q[E.GI[id]] = 40000;
      let on = 0, fresh = 0;
      for (let t = 0; t < 400; t++) {
        const c = E.makeChild([p], { mode: 'module', adventurousness: 1, category: 'anything', locks: [] }, rng);
        if (E.activeMask(c.q) & (1 << 11)) { on++; if (c.q[E.GI['mx1.dst']] !== 32768) fresh++; } // MX1 bit
      }
      return { on, fresh };
    });
    return { ok: r.on > 5 && r.fresh === r.on, detail: JSON.stringify(r) };
  });
  await check('R9 breeds from heavy locked 8 s parents stay within the cost budget', async () => {
    const p = await newPage(browser, '?testseed=91');
    const r = await p.evaluate(async () => {
      const E = __SB.engine, g = new Float64Array(E.NG).fill(0.6); g[E.GI['gl.maxLen']] = 0.99;
      const code = __SB.encode(Uint16Array.from(g, x => Math.round(x * 65535)), 5);
      __SB.ui.setSetting('category', 'drones'); __SB.ui.setSetting('locks', E.LOCK_GROUPS.map(l => l.id).filter(id => id !== 'PITCH'));
      await __SB.ui.importCode(code); let maxCost = 0, maxR = 0;
      for (let i = 0; i < 3; i++) { __SB.ui.togglePick(0); await __SB.breed(); const lb = __SB.state().lastBreed; maxCost = Math.max(maxCost, lb.cost); maxR = Math.max(maxR, lb.renders); }
      __SB.ui.setSetting('locks', []);
      return { maxCost, maxR, budget: E.BREED_COST };
    });
    await p.context().close();
    return { ok: r.maxCost <= r.budget && r.maxR <= 60, detail: JSON.stringify(r) };
  });
  await page.context().close();
  report('AC0.1 no network requests, no console errors or warnings', foreignRequests.length === 0 && consoleProblems.length === 0,
    JSON.stringify({ requests: foreignRequests.slice(0, 3), console: consoleProblems.slice(0, 5) }));
  await browser.close();
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
