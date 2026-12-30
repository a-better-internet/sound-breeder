// UI polish acceptance tests (SPEC 6.10, UI-AC2..UI-AC4), headless Playwright + Chromium.
//   NODE_PATH=$(npm root -g) node tests/ui.js
const { chromium } = require('playwright');
const path = require('path');
const FILE = 'file://' + path.resolve(__dirname, '..', 'index.html');
const results = [], problems = [];
function report(id, ok, detail = '') { results.push({ id, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${detail}`); }
async function check(id, fn) { try { const r = await fn(); report(id, r.ok, r.detail || ''); } catch (e) { report(id, false, 'threw: ' + e.message.split('\n')[0]); } }
async function open(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: opts.dpr || 1, reducedMotion: opts.reduced ? 'reduce' : 'no-preference' });
  const p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error') problems.push(m.text()); }); p.on('pageerror', e => problems.push(e.message));
  await p.goto(FILE + '?testseed=1');
  await p.waitForFunction(() => window.__SB && __SB.state().members.length === 9 && !__SB.state().busy);
  return p;
}
// WCAG relative luminance and contrast
const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

async function contrastOn(p, minN, extra) {
    // for each text sample: the text colour from CSS, the background as the most common pixel colour in its box
    const boxes = await p.evaluate(extra => {
      const sel = ['header .btn', 'header .gen', '.btn.primary', '.seg button', '.tile .role', '.tile .num', '.tile-bot .btn', '.b-banned', '#panel h2', '#panel .hint', '.lock span', '.treebar h2', '.legend', 'kbd', '.b-prev', '.b-long', '.b-warn'];
      const out = [];
      for (const s of sel) for (const el of [...document.querySelectorAll(s)].slice(0, 4)) {
        const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || el.closest('[hidden]')) continue;
        const c = getComputedStyle(el).color.match(/[\d.]+/g).map(Number);
        if (c[3] !== undefined && c[3] < 1) continue; // translucent text is decorative
        if (el.closest('.tile.banned') && !el.matches('.b-banned')) continue; // banned tiles are dimmed on purpose (D21)
        out.push({ s, x: r.x, y: r.y, w: r.width, h: r.height, c: c.slice(0, 3) });
      }
      // waveform length labels: white text on its backing in the canvas' top right
      document.querySelectorAll('.tile:not(.banned) .wave').forEach((cv, i) => { if (i > 3) return; const r = cv.getBoundingClientRect(); out.push({ s: 'wave label', x: r.right - 40, y: r.top, w: 40, h: 14, c: [233, 230, 245] }); });
      // tree row label 0 on its backing, over the dot grid
      const tc = document.getElementById('tree').getBoundingClientRect(), tv = __SB.ui.treeView();
      if (extra && tv.oy > 8 && tv.oy < tc.height - 8) out.push({ s: 'tree row label', x: tc.x + 2, y: tc.y + tv.oy - 6, w: 8, h: 12, c: [143, 137, 173] });
      return out;
    }, extra);
    const png = await p.screenshot();
    const { PNG } = (() => { try { return require('pngjs'); } catch (e) { return {}; } })();
    let img;
    if (PNG) img = PNG.sync.read(png);
    else { // decode with the page itself if pngjs is not installed
      const data = await p.evaluate(async b64 => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); return { w: im.width, h: im.height, d: Array.from(x.getImageData(0, 0, im.width, im.height).data) }; }, png.toString('base64'));
      img = { width: data.w, height: data.h, data: data.d };
    }
    const fails = [];
    for (const b of boxes) {
      const counts = new Map();
      for (let y = Math.round(b.y); y < b.y + b.h; y++) for (let x = Math.round(b.x); x < b.x + b.w; x++) {
        if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue;
        const i = 4 * (y * img.width + x), key = (img.data[i] >> 2) + ',' + (img.data[i + 1] >> 2) + ',' + (img.data[i + 2] >> 2);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      if (!counts.size) continue; // off screen
      const bg = [...counts.entries()].sort((a, c) => c[1] - a[1])[0][0].split(',').map(v => v * 4 + 2);
      const cr = ratio(b.c, bg);
      if (cr < 4.5) fails.push(`${b.s} ${cr.toFixed(2)}`);
    }
    return { ok: boxes.length > minN && fails.length === 0, n: boxes.length, sels: [...new Set(boxes.map(b => b.s))], detail: `${boxes.length} samples [${[...new Set(boxes.map(b => b.s))].filter(x => /b-|tree/.test(x)).join(',')}]; below 4.5: ${fails.slice(0, 8).join('; ') || 'none'}` };
  }
(async () => {
  const browser = await chromium.launch();
  const p = await open(browser);
  await p.evaluate(async () => { await __SB.ui.newRandom(); __SB.ui.togglePick(1); });
  await p.evaluate(() => __SB.ui.toggleBan(__SB.state().members[7].id));
  await p.mouse.click(5, 880);

  await check('UI-AC2 text contrast ≥ 4.5:1 on the new surfaces (pixel-sampled), canvas labels included', () => contrastOn(p, 30, true));

  await check('UI-AC2b badges on tinted tiles: preview (Drones), long and banned (Long drones)', async () => {
    const res = [];
    for (const cat of ['drones', 'longdrones']) {
      const q = await open(browser);
      await q.evaluate(async c => { __SB.ui.setSetting('category', c); await __SB.ui.newRandom(); __SB.ui.toggleBan(__SB.state().members[2].id); }, cat);
      await q.mouse.click(5, 880); await q.waitForTimeout(100);
      res.push(await contrastOn(q, 10, false)); await q.context().close();
    }
    const sels = new Set(res.flatMap(r => r.sels));
    return { ok: res.every(r => r.ok) && ['.b-prev', '.b-long', '.b-banned'].every(x => sels.has(x)), detail: res.map(r => r.detail).join(' | ') };
  });

  await check('UI-AC3 reduced motion: no tile lift, no transitions', async () => {
    const q = await open(browser, { reduced: true });
    await q.hover('.tile[data-slot="0"]'); await q.waitForTimeout(50);
    const r = await q.evaluate(() => { const t = document.querySelector('.tile[data-slot="0"]'), cs = getComputedStyle(t); return { transform: cs.transform, dur: cs.transitionDuration, btn: getComputedStyle(document.querySelector('.btn')).transitionDuration }; });
    await q.context().close();
    const zero = d => d.split(',').every(v => parseFloat(v) === 0);
    return { ok: r.transform === 'none' && zero(r.dur) && zero(r.btn), detail: JSON.stringify(r) };
  });

  await check('UI-AC4 drawWave ≤ 2 ms median per tile at DPR 2; tree draws < 16 ms with 5 000 nodes', async () => {
    const q = await open(browser, { dpr: 2 });
    const r = await q.evaluate(() => {
      const cv = document.querySelectorAll('.tile .wave'), ms = [];
      const members = __SB.state().members;
      for (let k = 0; k < 90; k++) { const i = k % 9, code = members[i].code, res = __SB.render(code); const t0 = performance.now(); drawWave(cv[i], { ...res, code }, 200); ms.push(performance.now() - t0); }
      ms.sort((a, b) => a - b);
      __SB.ui.syntheticTree(5000); __SB.ui.fitTree(); const tt = [];
      for (let k = 0; k < 15; k++) { const t0 = performance.now(); __SB.ui.drawTree(); tt.push(performance.now() - t0); }
      tt.sort((a, b) => a - b);
      return { wave: +ms[45].toFixed(2), tree: +tt[7].toFixed(2) };
    });
    await q.context().close();
    return { ok: r.wave <= 2 && r.tree < 16, detail: JSON.stringify(r) };
  });

  report('UI no console errors', problems.length === 0, JSON.stringify(problems.slice(0, 3)));
  await browser.close();
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
