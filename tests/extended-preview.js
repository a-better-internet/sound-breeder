// Acceptance tests for the Extended-drone 20 s preview (SPEC 6.12, EP-AC1'..EP-AC4'), headless Playwright + Chromium.
//   NODE_PATH=$(npm root -g) node tests/extended-preview.js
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



(async () => {
  const browser = await chromium.launch({ args: ['--enable-precise-memory-info', '--autoplay-policy=no-user-gesture-required'] });
  const page = await newPage(browser);

  await check("EP-AC1' exact hand-off: excerpt + preview tail = first 20 s of the full sound, on forced cases (swell ±6, cutTo ±3, rise/arch, 90 and 120 s)", async () => {
    const r = await page.evaluate(async () => {
      const { E } = T, gs = T.longs(4, 51, 'extdrones'), out = [];
      const cases = [];
      for (const [k, g] of gs.entries()) {
        cases.push(g.q);
        cases.push(T.set(g.q, { 'lg.swell': k % 2 ? 1 : 0, 'lg.cutTo': k % 2 ? 0 : 1, 'lg.path': T.disc(k % 2 ? 2 : 0, 3), 'lg.ext': k < 2 ? 0.3 : 0.99, 'lg.stretch': 1 }));
      }
      for (const q of cases) {
        const code = __SB.encode(q, 77), ex = __SB.render(code);
        if (ex.rejected) { out.push('rej'); continue; }
        E.PREVIEW_CACHE.clear();
        const tail = await E.previewTail(code, () => false);
        const full = await E.renderFull(code), P = 20 * 48000, X = E.EXCERPT_LEN;
        let diff = 0, peak = 0;
        for (let i = 0; i < X; i++) if (ex.samples[i] !== full.samples[i]) diff++;
        for (let i = X; i < P; i++) { const v = tail[i - X]; if (v !== full.samples[i]) diff++; if (!(Math.abs(v) <= 0.8911)) peak++; }
        out.push({ sec: E.longLenOf(__SB.decode(code).q), tail: tail.length / 48000, diff, peak });
      }
      return out;
    });
    const real = r.filter(x => x !== 'rej');
    return { ok: real.length >= 6 && real.every(x => x.tail === 12 && x.diff === 0 && x.peak === 0) && new Set(real.map(x => x.sec)).size === 2, detail: JSON.stringify(r) };
  });

  await check("EP-AC1' hover plays 20 s with the hand-off on time; Long-drone tile still 3 s; aria and help text", async () => {
    const p = await newPage(browser, '?testseed=15', () => { window.__lt = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push([e.startTime, e.duration]); }).observe({ entryTypes: ['longtask'] }); });
    await p.mouse.click(5, 880);
    const slot = await p.evaluate(async () => { __SB.ui.setSetting('category', 'extdrones'); await __SB.ui.newRandom(); return __SB.state().members.findIndex(m => T.E.isExtCode(m.code)); });
    await p.waitForTimeout(300);
    const tStart = await p.evaluate(() => performance.now());
    await p.hover(`.tile[data-slot="${slot}"]`);
    await p.waitForFunction(() => __SB.state().previewCont, null, { timeout: 8000 });
    const a = await p.evaluate(() => ({ late: __SB.state().previewLate, sec: __SB.state().playingSec, label: document.querySelector('.tile.playing') && document.querySelector('.tile.playing').getAttribute('aria-label'), bar: !!document.querySelector('.tile.playing .pv-pos') }));
    await p.mouse.move(5, 880); // leaving the tile lets it play on (D21)
    await p.waitForTimeout(19000 - 300);
    const at19 = await p.evaluate(() => __SB.state().playing);
    await p.waitForTimeout(2000);
    const at21 = await p.evaluate(() => __SB.state().playing);
    const worst = await p.evaluate(t => Math.max(0, ...window.__lt.filter(([s]) => s >= t).map(([, d]) => d)), tStart);
    const help = await p.evaluate(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: '?' })); return /20 s preview; Esc stops/.test(document.getElementById('keysList').textContent); });
    await p.keyboard.press('Escape');
    // a Long drones tile keeps the 3 s hover
    const ld = await p.evaluate(async () => { __SB.ui.setSetting('category', 'longdrones'); await __SB.ui.newRandom(); return 0; });
    await p.waitForTimeout(300); await p.hover('.tile[data-slot="0"]'); await p.waitForTimeout(200);
    const ldSec = await p.evaluate(() => __SB.state().playingSec);
    await p.context().close();
    const ok = !a.late && a.sec === 20 && /20 s preview, Escape stops/.test(a.label) && a.bar && at19 && !at21 && worst <= 50 && help && ldSec === 3;
    return { ok, detail: JSON.stringify({ ...a, at19, at21, worstTask: Math.round(worst), help, ldSec }) };
  });

  await check("EP-AC2' aborts: a breed or Play full stops the preview render; Play full starts promptly; cache ≤ 12 MB", async () => {
    const p = await newPage(browser, '?testseed=16');
    await p.mouse.click(5, 880);
    const r = await p.evaluate(async () => {
      const { E } = T;
      __SB.ui.setSetting('category', 'extdrones'); await __SB.ui.newRandom(); await new Promise(r => setTimeout(r, 300));
      const ms = __SB.state().members, ext = ms.filter(m => E.isExtCode(m.code));
      const hover = i => document.querySelector(`.tile[data-slot="${ms.indexOf(ext[i])}"]`).dispatchEvent(new PointerEvent('pointerenter'));
      // breed right after a hover: the tail must not arrive
      E.PREVIEW_CACHE.clear(); hover(0); await new Promise(r => setTimeout(r, 120)); __SB.ui.togglePick(0); const b = __SB.breed();
      await b; const afterBreed = E.PREVIEW_CACHE.size;
      // Play full during a preview
      const ms2 = __SB.state().members, e2 = ms2.filter(m => E.isExtCode(m.code));
      document.querySelector(`.tile[data-slot="${ms2.indexOf(e2[0])}"]`).dispatchEvent(new PointerEvent('pointerenter'));
      await new Promise(r => setTimeout(r, 120));
      const t0 = performance.now(); await __SB.ui.playFull(e2[1].id); const playMs = performance.now() - t0, sec = E.longLenOf(__SB.decode(e2[1].code).q);
      __SB.ui.focusSlot(0); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      // five previews in a row: the cache keeps 3
      const h0 = performance.memory.usedJSHeapSize;
      for (const m of e2.slice(0, 5)) { await E.previewTail(m.code, () => false); }
      return { afterBreed, playMs: Math.round(playMs), sec, cacheMB: +(__SB.state().previewBytes / 1048576).toFixed(1), heapMB: +((performance.memory.usedJSHeapSize - h0) / 1048576).toFixed(1) };
    });
    await p.context().close();
    return { ok: r.afterBreed === 0 && r.playMs <= 6000 * r.sec / 120 + 300 && r.cacheMB <= 12 && r.heapMB / 5 <= 20, detail: JSON.stringify(r) };
  });

  await check("EP-AC1' late tail, re-hover and redraw: a late tail still plays to 20 s; re-hovering keeps the label; a pick keeps the preview's state", async () => {
    const p = await newPage(browser, '?testseed=17');
    await p.mouse.click(5, 880);
    const slot = await p.evaluate(async () => { __SB.ui.setSetting('category', 'extdrones'); await __SB.ui.newRandom(); return __SB.state().members.findIndex(m => T.E.isExtCode(m.code)); });
    await p.waitForTimeout(300);
    const lab = () => p.evaluate(s => { const t = document.querySelector(`.tile[data-slot="${s}"]`); return { playing: t.classList.contains('playing'), bar: !!t.querySelector('.pv-pos') }; }, slot);
    // late: the tail arrives 9 s in
    await p.evaluate(() => { T.E.TEST_FLAGS.previewDelayMs = 9000; T.E.PREVIEW_CACHE.clear(); });
    await p.hover(`.tile[data-slot="${slot}"]`);
    await p.waitForTimeout(8500);
    const mid = await p.evaluate(() => ({ playing: __SB.state().playing, cont: __SB.state().previewCont }));
    await p.waitForFunction(() => __SB.state().previewCont, null, { timeout: 15000 });
    const late = await p.evaluate(() => __SB.state().previewLate);
    await p.waitForTimeout(3000);
    const after = await p.evaluate(() => __SB.state().playing);
    await p.evaluate(() => { T.E.TEST_FLAGS.previewDelayMs = 0; });
    await p.keyboard.press('Escape');
    // re-hover the same tile twice: the second voice keeps its state when the first one's source ends
    await p.mouse.move(5, 880); await p.hover(`.tile[data-slot="${slot}"]`); await p.waitForTimeout(300);
    await p.keyboard.press(String(slot + 1)); await p.waitForTimeout(400);
    const re = await lab();
    // a pick redraws the tile
    await p.evaluate(s => __SB.ui.togglePick(s), slot); await p.waitForTimeout(100);
    const pick = await lab();
    await p.context().close();
    const ok = mid.playing && !mid.cont && late && after && re.playing && re.bar && pick.playing && pick.bar;
    return { ok, detail: JSON.stringify({ mid, late, after, re, pick }) };
  });

  await check("EP-AC2' an aborted preview render stops within one slice, safety pass included", async () => {
    const p = await newPage(browser, '?testseed=18');
    await p.mouse.click(5, 880);
    const r = await p.evaluate(async () => {
      const { E } = T; __SB.ui.setSetting('category', 'extdrones'); await __SB.ui.newRandom(); await new Promise(r => setTimeout(r, 300));
      const out = [];
      for (const wait of [150, 400, 600]) {
        E.PREVIEW_CACHE.clear();
        const ms = __SB.state().members, i = ms.findIndex(m => E.isExtCode(m.code));
        document.querySelector(`.tile[data-slot="${i}"]`).dispatchEvent(new PointerEvent('pointerenter'));
        await new Promise(r => setTimeout(r, 60 + wait));
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        const s0 = E.PV.slices; await new Promise(r => setTimeout(r, 400));
        out.push(E.PV.slices - s0);
      }
      return out;
    });
    await p.context().close();
    return { ok: r.every(d => d <= 1), detail: `slices after Esc: ${r.join(', ')}` };
  });

  await check('EP console: no errors or warnings', async () => ({ ok: problems.length === 0, detail: JSON.stringify(problems.slice(0, 5)) }));
  await page.context().close();
  await browser.close();
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
