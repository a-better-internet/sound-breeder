// Acceptance tests for category lengths and tile download (SPEC 6.13, CL-AC1'..DL-AC2'), headless Playwright + Chromium.
//   NODE_PATH=$(npm root -g) node tests/lengths-download.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const FILE = 'file://' + path.resolve(__dirname, '..', 'index.html');
const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
const results = [];
const problems = [];

function report(id, ok, detail = '') { results.push({ id, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${detail}`); }
async function check(id, fn) {
  try { const r = await fn(); report(id, r.ok, r.detail || ''); }
  catch (e) { report(id, false, 'threw: ' + (e && e.message ? e.message.split('\n')[0] : e)); }
}
async function newPage(browser, query = '?testseed=1', init = null) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) problems.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => problems.push('pageerror: ' + e.message));
  if (init) await page.addInitScript(init);
  await page.goto(FILE + query);
  await idle(page);
  await page.evaluate(() => {
    // in-page helpers shared by the checks
    const E = __SB.engine;
    window.T = {
      E,
      // a genome with the given genes forced (values in 0..1 gene space)
      set(q, genes) { q = Uint16Array.from(q); for (const [id, v] of Object.entries(genes)) q[E.GI[id]] = Math.round(v * 65535); return q; },
      disc: (i, n) => (i + 0.5) / n,
      longs(n, seed = 7, cat = 'longdrones') { const rng = E.mulberry32(seed), out = []; while (out.length < n) out.push(E.randomGenome(cat, rng)); return out; },
      rms(x, a, b) { let e = 0; for (let i = a; i < b; i++) e += x[i] * x[i]; return 10 * Math.log10(e / Math.max(1, b - a) + 1e-30); },
      // BS.1770 short-term loudness per 100 ms window, 25 ms hop (SPEC 3)
      shortTerm(x, len, from) {
        const kb = [1.53512485958697, -2.69169618940638, 1.19839281085285], ka = [1, -1.69065929318241, 0.73248077421585], ha = [1, -1.99004745483398, 0.99007225036621];
        const z = new Float64Array(len); let x1 = 0, x2 = 0, y1 = 0, y2 = 0, u1 = 0, u2 = 0, z1 = 0, z2 = 0;
        for (let n = 0; n < len; n++) {
          const s = x[n], y = kb[0] * s + kb[1] * x1 + kb[2] * x2 - ka[1] * y1 - ka[2] * y2; x2 = x1; x1 = s; y2 = y1; y1 = y;
          const w = y - 2 * u1 + u2 - ha[1] * z1 - ha[2] * z2; u2 = u1; u1 = y; z2 = z1; z1 = w; z[n] = w * w;
        }
        let mx = -Infinity;
        for (let a = from; a + 4800 <= len; a += 1200) { let e = 0; for (let i = a; i < a + 4800; i++) e += z[i]; mx = Math.max(mx, -0.691 + 10 * Math.log10(e / 4800 + 1e-30)); }
        return mx;
      },
      centroid(x, a, b) { return E.computeFeatures(x.subarray(a, b), b - a).centroid; },
    };
  });
  return page;
}
async function idle(page) {
  await page.waitForFunction(() => window.__SB && __SB.state().members.length === 9 && !__SB.state().busy, null, { timeout: 30000 });
}



const dlBytes = async (p, fn) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), fn()]); const f = await d.path(); return { name: d.suggestedFilename(), bytes: fs.readFileSync(f) }; };
(async () => {
  const browser = await chromium.launch();
  const page = await newPage(browser);

  await check("CL-AC1' + CL-AC5' 200+ breeds with Envelope locked from long and Drones parents: every child fits its category; short categories keep a hit's envelope", async () => {
    const r = await page.evaluate(() => {
      const { E } = T, rng = E.mulberry32(3030), cats = Object.keys(E.CAT_RANGES);
      const pars = [T.longs(1, 4, 'longdrones')[0], T.longs(1, 5, 'extdrones')[0], E.randomGenome('drones', rng), E.randomGenome('textures', rng)];
      let n = 0, bad = [], envBad = 0;
      const env = ['am.hold', 'am.sustain', 'am.decay', 'am.release'].map(id => E.GI[id]);
      for (const cat of cats) for (let k = 0; k < 16; k++) {
        const P = pars[k % 4], st = { mode: ['module', 'uniform', 'blend'][k % 3], adventurousness: 0.5, category: cat, locks: k % 2 ? ['ENVELOPE'] : E.LOCK_GROUPS.map(l => l.id).filter(id => id !== 'PITCH') };
        for (const c of [E.makeChild([{ q: P.q, seed: P.seed, w: 1 }], st, rng), E.makeImmigrant([{ q: P.q, seed: P.seed, w: 1 }], st, rng)]) {
          n++; if (!E.fits(c.q, cat)) bad.push(cat);
          if (['drums', 'ui', 'impacts', 'plucks'].includes(cat)) { const R = E.CAT_RANGES[cat]; for (const i of env) { const v = c.q[i] / 65535; if (v < R[2 * i] - 2e-5 || v > R[2 * i + 1] + 2e-5) { envBad++; break; } } }
        }
      }
      return { n, bad: bad.length, badCats: [...new Set(bad)], envBad };
    });
    return { ok: r.n >= 400 && r.bad === 0 && r.envBad === 0, detail: JSON.stringify(r) };
  });

  await check("CL-AC2' + CL-AC3' Long drones grid, switch to Drums: grid kept, bar and labels shown; breeding gives 9 fitting tiles; undo/redo restore each grid's category", async () => {
    const p = await newPage(browser, '?testseed=21');
    const r = await p.evaluate(async () => {
      const { E } = T;
      __SB.ui.setSetting('category', 'longdrones'); await __SB.ui.newRandom();
      const before = __SB.state().members.map(m => m.code);
      __SB.ui.setSetting('category', 'drums');
      const kept = JSON.stringify(__SB.state().members.map(m => m.code)) === JSON.stringify(before);
      const bar = document.getElementById('catBar'), barText = bar.hidden ? '' : bar.textContent, labels = document.querySelectorAll('.b-unfit').length;
      const parentId = __SB.state().members[0].id;
      __SB.ui.togglePick(0); await __SB.breed();
      const ms = __SB.state().members, allFit = ms.every(m => E.fits(__SB.decode(m.code).q, 'drums')), parentInTree = __SB.ui.nodes().some(n => n.id === parentId);
      const barAfter = document.getElementById('catBar').hidden;
      __SB.ui.undo(); const catUndo = __SB.state().settings.category;
      __SB.ui.redo(); const catRedo = __SB.state().settings.category;
      // a switch during a breed affects only the next one
      __SB.ui.togglePick(1); const b = __SB.breed(); __SB.ui.setSetting('category', 'bells'); await b;
      const genCat = __SB.ui.gens().find(g => g.id === __SB.state().genId).category;
      return { kept, barText, labels, allFit, parentInTree, barAfter, catUndo, catRedo, genCat };
    });
    await p.context().close();
    const ok = r.kept && /This grid is Long drones/.test(r.barText) && /New Drums & hats grid/.test(r.barText) && r.labels === 9 && r.allFit && r.parentInTree && r.barAfter && r.catUndo === 'longdrones' && r.catRedo === 'drums' && r.genCat === 'drums';
    return { ok, detail: JSON.stringify(r) };
  });

  await check("CL-AC4' seeded grids (no locks) match the build before this change: Long drones, Anything, Drums, Drones, Bells, Plucks", async () => {
    const mk = require('./make-ld-seeded-fixture.js'), file = path.resolve(__dirname, '..', 'index.html');
    const want = { longdrones: JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures', 'ld-seeded.json'), 'utf8')), ...JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures', 'cat-seeded.json'), 'utf8')) };
    let same = 0, all = 0; const bad = [];
    for (const [cat, w] of Object.entries(want)) { const got = await mk.seededGrids(browser, file, cat); w.forEach((g, i) => g.forEach((x, j) => { all++; if (JSON.stringify(x) === JSON.stringify(got[i][j])) same++; else bad.push(cat); })); }
    return { ok: same === all, detail: `${same}/${all} grids identical${bad.length ? ' · differ: ' + [...new Set(bad)].join(',') : ''}` };
  });

  await check("CL-D0 fits(): a 1 s cap fits the ≤ 3 s categories; Bells and Drones keep their lower bound; Keep edit keeps the grid's category; lineage round-trips it", async () => {
    const p = await newPage(browser, '?testseed=24');
    const r = await p.evaluate(async () => {
      const { E } = T, q = Uint16Array.from(E.randomGenome('drums', E.mulberry32(1)).q), i = E.GI['gl.maxLen'];
      q[i] = Math.round(0.5 / 8 * 65535); // bin 0: 1 s
      const fit = Object.fromEntries(['drums', 'plucks', 'whooshes', 'alarms', 'anything', 'bells', 'drones'].map(c => [c, E.fits(q, c)]));
      __SB.ui.setSetting('category', 'longdrones'); await __SB.ui.newRandom();
      __SB.ui.setSetting('category', 'drums');
      const id = __SB.state().members[2].id; __SB.ui.openInspector(id);
      const sl = document.querySelector('#insBody input[type=range][data-i]') || document.querySelector('[data-i] input[type=range], input[type=range][data-i]');
      sl.value = String(Math.min(65535, +sl.value + 3000 > 65535 ? +sl.value - 3000 : +sl.value + 3000)); sl.dispatchEvent(new Event('input', { bubbles: true }));
      await __SB.ui.keepEdit();
      const ed = __SB.ui.nodes().find(n => n.origin === 'edited');
      const j = __SB.engine.lineageJSON(); await __SB.ui.importLineage(JSON.parse(JSON.stringify(j)));
      const cats = new Set(__SB.ui.nodes().map(n => n.category)), gcat = __SB.ui.gens().map(g => g.category).filter(Boolean);
      return { fit, edited: ed && ed.category, importedCats: [...cats], gensWithCat: gcat.length };
    });
    await p.context().close();
    const f = r.fit, ok = f.drums && f.plucks && f.whooshes && f.alarms && f.anything && !f.bells && !f.drones && r.edited === 'longdrones' && r.importedCats.includes('longdrones') && r.gensWithCat > 0;
    return { ok, detail: JSON.stringify(r) };
  });

  await check("DL-AC1' tile button and W give Export WAV's bytes; 9 tiles give 9 names; a long drone downloads in full", async () => {
    const p = await newPage(browser, '?testseed=22');
    await p.evaluate(async () => { __SB.ui.setSetting('category', 'drums'); await __SB.ui.newRandom(); });
    // Chromium holds back the ~11th rapid download from one page (a browser policy), so only 2 tiles are downloaded;
    // the names of all 9 come from the same naming function the downloads use
    const names = new Set(await p.evaluate(() => __SB.state().members.map(m => 'sound-breeder-' + __SB.engine.wavName(__SB.ui.nodes().find(n => n.id === m.id)) + '.wav')));
    let same = true;
    for (let i = 0; i < 2; i++) {
      const a = await dlBytes(p, () => p.click(`.tile[data-slot="${i}"] .b-wav`));
      if (!names.has(a.name)) same = false;
      const id = await p.evaluate(i => __SB.state().members[i].id, i); const b = await dlBytes(p, () => p.evaluate(id => __SB.ui.exportWav(id), id));
      if (!a.bytes.equals(b.bytes) || a.name !== b.name) same = false;
    }
    await p.evaluate(() => __SB.ui.focusSlot(3));
    const k = await dlBytes(p, () => p.keyboard.press('w'));
    const id3 = await p.evaluate(() => __SB.state().members[3].id), k2 = await dlBytes(p, () => p.evaluate(id => __SB.ui.exportWav(id), id3));
    if (!k.bytes.equals(k2.bytes)) same = false;
    const first = [...names][0];
    await p.evaluate(async () => { __SB.ui.setSetting('category', 'longdrones'); await __SB.ui.newRandom(); });
    const lenS = await p.evaluate(() => __SB.engine.longLenOf(__SB.decode(__SB.state().members[0].code).q));
    const L = await dlBytes(p, () => p.click('.tile[data-slot="0"] .b-wav'));
    await p.context().close();
    const ok = names.size === 9 && same && /^sound-breeder-drums-[0-9a-f]{8}\.wav$/.test(first) && k.name.startsWith('sound-breeder-drums-') && L.bytes.length === 44 + 2 * lenS * 48000;
    return { ok, detail: JSON.stringify({ names: names.size, first, same, key: k.name, longSec: lenS, longBytes: L.bytes.length }) };
  });

  await check("DL-AC2' button is a focusable labelled button; no tile bar overflows at 1024/1280/1440 px; help lists W", async () => {
    const out = {};
    for (const w of [1024, 1280, 1440]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 } }); const p = await ctx.newPage();
      p.on('pageerror', e => problems.push('pageerror: ' + e.message));
      await p.goto(FILE + '?testseed=23'); await p.waitForFunction(() => window.__SB && !__SB.state().busy && __SB.state().members.length === 9);
      await p.evaluate(async () => { __SB.ui.setSetting('category', 'longdrones'); await __SB.ui.newRandom(); __SB.ui.toggleBan(__SB.state().members[4].id); });
      out[w] = await p.evaluate(() => [...document.querySelectorAll('.tile-bot')].filter(t => t.scrollWidth > t.clientWidth + 1).length);
      if (w === 1280) {
        out.btn = await p.evaluate(() => { const b = document.querySelector('.tile .b-wav'); b.focus(); return { tag: b.tagName, label: b.getAttribute('aria-label'), focused: document.activeElement === b, title: b.title }; });
        await p.keyboard.press('Shift+Slash'); await p.waitForTimeout(100);
        out.help = await p.evaluate(() => { return /Download the focused tile/.test(document.getElementById('keysList').textContent); });
      }
      await ctx.close();
    }
    const ok = out[1024] === 0 && out[1280] === 0 && out[1440] === 0 && out.btn.tag === 'BUTTON' && out.btn.label === 'Download WAV' && out.btn.focused && /\(W\)/.test(out.btn.title) && out.help;
    return { ok, detail: JSON.stringify(out) };
  });

  await check('CL/DL console: no errors or warnings', async () => ({ ok: problems.length === 0, detail: JSON.stringify(problems.slice(0, 5)) }));
  await page.context().close();
  await browser.close();
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
