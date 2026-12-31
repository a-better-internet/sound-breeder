// Acceptance tests for Extended drones (SPEC 6.11, ED-AC1..ED-AC7), headless Playwright + Chromium.
//   NODE_PATH=$(npm root -g) node tests/extended-drones.js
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
  const browser = await chromium.launch({ args: ['--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const page = await newPage(browser);

  await check('ED-AC1 codec: SB4 round-trips; ext off gives SB3/SB2; SB4 without LONG damaged; SB5 newer; SB1-SB3 fixtures exact', async () => {
    const r = await page.evaluate(() => {
      const { E } = T, rng = E.mulberry32(4001);
      let trip = 0, sb4 = 0, lens = new Set();
      for (let t = 0; t < 1000; t++) {
        const g = E.randomGenome('extdrones', rng), c = __SB.encode(g.q, g.seed), d = __SB.decode(c);
        if (c.startsWith('SB4-')) sb4++;
        lens.add(E.longLenOf(d.q));
        if (__SB.encode(d.q, d.seed) === c && d.q.every((v, i) => v === __SB.canonical(g.q)[i])) trip++;
      }
      // ext off → SB3; ext on without LONG → canonical drops it → SB2
      const g = E.randomGenome('extdrones', rng), off = T.set(g.q, { 'lg.ext': 0 }), noLong = T.set(g.q, { 'lg.len': 0 });
      const cOff = __SB.encode(off, 1), cNoLong = __SB.encode(noLong, 1);
      // an SB4-framed code whose ext is in its off zone re-encodes to SB3
      const c4 = __SB.encode(g.q, 2), raw = atob(c4.slice(4).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((c4.length - 4 + 3) % 4));
      const b = Uint8Array.from(raw, ch => ch.charCodeAt(0)), o = b.length - 8; b[o] = 0; b[o + 1] = 0; // gene 106 is the last gene before the seed
      const fix = (b, pre) => { let s1 = 0, s2 = 0; for (let i = 0; i < b.length - 2; i++) { s1 = (s1 + b[i]) % 255; s2 = (s2 + s1) % 255; } b[b.length - 2] = s2; b[b.length - 1] = s1; return pre + btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
      const extOff4 = fix(b, 'SB4-'), d4 = __SB.decode(extOff4), back = __SB.encode(d4.q, d4.seed);
      const b2 = Uint8Array.from(raw, ch => ch.charCodeAt(0)); b2[1] &= 0x7f; const noBit = fix(b2, 'SB4-');
      const msg = c => { try { __SB.decode(c); return 'ok'; } catch (e) { return e.message; } };
      return { trip, sb4, lens: [...lens].sort(), off: cOff.slice(0, 4), noLong: cNoLong.slice(0, 4), extOffBack: back.slice(0, 4), noBit: msg(noBit), sb5: msg('SB5-AAAA') };
    });
    const fx = {};
    for (const f of ['sb1', 'sb2', 'sb3']) {
      const list = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures', f + '.json'), 'utf8'));
      fx[f] = await page.evaluate(async list => {
        let bad = 0, str = 0, full = 0;
        const got = __SB.fixture(list.map(e => e.code));
        for (let i = 0; i < list.length; i++) {
          const e = list[i], g = got[i]; if (g.hash !== e.hash || g.len !== e.len || g.hue !== e.hue) bad++;
          const d = __SB.decode(e.code), c = __SB.encode(d.q, d.seed);
          if (e.code.startsWith('SB1-') ? !c.startsWith('SB2-') : c !== e.code) str++;
          if (e.fullHash) { const fh = await __SB.full(e.code); if (fh.hash !== e.fullHash || fh.len !== e.fullLen) full++; }
        }
        return { n: list.length, bad, str, full };
      }, list);
    }
    const fxOk = Object.values(fx).every(v => !v.bad && !v.str && !v.full) && fx.sb3.n === 60;
    const ok = r.trip === 1000 && r.sb4 === 1000 && r.lens.join() === '120,90' && r.off === 'SB3-' && r.noLong === 'SB2-' && r.extOffBack === 'SB3-' && /damaged/.test(r.noBit) && /newer.*SB5/.test(r.sb5) && fxOk;
    return { ok, detail: JSON.stringify({ ...r, fx }) };
  });

  await check('ED-AC2 determinism: 120 s with 1 s, 7 s and one step; the excerpt is the prefix; reload', async () => {
    const r = await page.evaluate(async () => {
      const { E } = T, g = T.longs(1, 21, 'extdrones')[0], q = T.set(g.q, { 'lg.ext': 0.99 });
      const one = E.renderRaw(q, g.seed), h1 = __SB.hash(one.out.subarray(0, one.len));
      const stepped = st => { const it = E.renderGen(q, g.seed, st); let x = it.next(), lim = st; while (!x.done) { lim += st; x = it.next(lim); } return __SB.hash(x.value.out.subarray(0, x.value.len)); };
      const code = __SB.encode(q, g.seed), ex = __SB.render(code), full = await E.renderFull(code);
      let prefix = true; for (let i = 0; i < E.EXCERPT_LEN && prefix; i++) if (ex.samples[i] !== full.samples[i]) prefix = false;
      return { code, len: one.len / 48000, same: h1 === stepped(48000) && h1 === stepped(7 * 48000), prefix, full: __SB.hash(full.samples.subarray(0, full.len)) };
    });
    const p2 = await newPage(browser);
    const again = await p2.evaluate(async c => (await __SB.full(c)).hash, r.code);
    await p2.context().close();
    return { ok: r.len === 120 && r.same && r.prefix && again === r.full, detail: JSON.stringify({ len: r.len, steps: r.same, prefix: r.prefix, reload: again === r.full }) };
  });

  await check('ED-AC3 safety over 20 full Extended sounds and an extremes sweep: finite, ≤ 0.891, no window above -14 dB after 10 s, every section alive', async () => {
    const r = await page.evaluate(async () => {
      const { E } = T, gs = T.longs(20, 31, 'extdrones');
      let bad = 0, worst = -Infinity, late = 0, dead = 0, n = 0;
      const scan = (full) => {
        for (let i = 0; i < full.len; i++) if (!(Math.abs(full.samples[i]) <= 0.8911)) { bad++; break; }
        worst = Math.max(worst, T.shortTerm(full.samples, full.len, 480000));
        for (let a = 0; a + 480000 <= full.len - 3 * 48000; a += 480000) if (T.rms(full.samples, a, a + 480000) < -60) { dead++; break; }
      };
      for (const g of gs) { const code = __SB.encode(g.q, g.seed); if (__SB.render(code, 'extdrones').rejected) continue; const full = await E.renderFull(code); n++; if (full.late) late++; scan(full); }
      for (const v of [0, 1]) for (const p of [0, 2]) {
        const g = gs[p], q = T.set(g.q, { 'lg.swell': v, 'lg.cutTo': v, 'lg.fmTo': v, 'lg.path': T.disc(p, 3), 'am.attack': 1, 'lg.stretch': 1, 'lg.ext': 0.99 });
        scan(await E.renderFull(__SB.encode(q, g.seed)));
      }
      return { n, bad, worstST: +worst.toFixed(2), latePct: Math.round(100 * late / n), deadSections: dead };
    });
    // late share: calibrated after the build, bound ≤ 25 %
    return { ok: r.n >= 15 && r.bad === 0 && r.worstST <= -14 && r.latePct <= 25 && r.deadSections === 0, detail: JSON.stringify(r) };
  });

  await check('ED-AC4 length and gate: WAV is 90 or 120 s × 48 000; with nothing routed and no LFO the last 10 s stay within 12 dB', async () => {
    const r = await page.evaluate(() => {
      const { E } = T, drops = [], lens = new Set();
      for (const g of T.longs(20, 41, 'extdrones')) {
        const q = T.set(g.q, { 'lg.swell': 0.5, 'lg.cutTo': 0.5, 'lg.fmTo': 0.5, 'lg.path': T.disc(0, 3), 'l1.depth': 0, 'l2.depth': 0 });
        const raw = E.renderRaw(q, g.seed), N = raw.len, e = N - 3 * 48000; lens.add(N / 48000);
        drops.push(T.rms(raw.out, 0, 480000) - T.rms(raw.out, e - 480000, e));
      }
      drops.sort((a, b) => a - b);
      const w = E.wavBytes(new Float32Array(120 * 48000), 120 * 48000);
      return { lens: [...lens].sort(), worst: +drops[drops.length - 1].toFixed(1), over12: drops.filter(d => d > 12).length, wavSamples: ((w.length || w.byteLength) - 44) / 2 };
    });
    return { ok: r.lens.every(l => l === 90 || l === 120) && r.over12 === 0 && r.wavSamples === 5760000, detail: JSON.stringify(r) };
  });

  await check('ED-AC5 performance: Play full of 120 s ≤ 6 s, no task > 50 ms (whole playFull and export path); heap ≤ 55 MB; longBytes ≤ 48 MB', async () => {
    const p = await newPage(browser, '?testseed=12', () => { window.__lt = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push([e.startTime, e.duration]); }).observe({ entryTypes: ['longtask'] }); });
    await p.mouse.click(5, 880);
    const r = await p.evaluate(async () => {
      __SB.ui.setSetting('category', 'extdrones'); await __SB.ui.newRandom();
      await new Promise(r => setTimeout(r, 300));
      const ms = __SB.state().members, m = ms.find(x => T.E.longLenOf(__SB.decode(x.code).q) === 120) || ms[0];
      // collect first, so the baseline holds no garbage from the breed; peak still counts the render's own garbage
      if (window.gc) { gc(); gc(); }
      const h0 = performance.memory.usedJSHeapSize; let peak = h0; const iv = setInterval(() => { peak = Math.max(peak, performance.memory.usedJSHeapSize); }, 5);
      const t0 = performance.now(); await __SB.ui.playFull(m.id); const tPlay = performance.now() - t0;
      clearInterval(iv); peak = Math.max(peak, performance.memory.usedJSHeapSize);
      const g0 = performance.now(); if (window.gc) { gc(); gc(); } const g1 = performance.now(), kept = performance.memory.usedJSHeapSize - h0; // the test's own GC is not the app's task
      const t1 = performance.now(); await __SB.ui.exportWav(m.id); const tExp = performance.now() - t1, t2 = performance.now();
      let worst = 0; for (const [s, d] of window.__lt) if (s >= t0 && s < t2 && !(s >= g0 - 1 && s < g1)) worst = Math.max(worst, d);
      for (const x of ms.slice(0, 5)) await T.E.renderFull(x.code);
      return { sec: T.E.longLenOf(__SB.decode(m.code).q), playMs: Math.round(tPlay), exportMs: Math.round(tExp), worstTask: Math.round(worst), heapMB: +((peak - h0) / 1048576).toFixed(1), keptMB: +(kept / 1048576).toFixed(1), longMB: +(__SB.state().longBytes / 1048576).toFixed(1) };
    });
    await p.context().close();
    const ok = r.playMs <= 6000 && r.worstTask <= 50 && r.heapMB <= 55 && r.longMB <= 48;
    return { ok, detail: JSON.stringify(r) };
  });

  await check('ED-AC6 categories, locks and streams: ext only in Extended drones; Extended parent in Long drones with all locks gives SB3', async () => {
    const r = await page.evaluate(async () => {
      const { E } = T, rng = E.mulberry32(6006), all = E.LOCK_GROUPS.map(l => l.id), P = T.longs(1, 5, 'extdrones')[0];
      let leaks = 0, n = 0;
      for (const cat of Object.keys(E.CAT_RANGES)) {
        if (cat === 'extdrones') continue;
        for (let i = 0; i < 60; i++) {
          const g = E.randomGenome(cat, rng); n++; if (E.extOn(g.q)) leaks++;
          const c = E.makeChild([{ q: P.q, seed: P.seed, w: 1 }], { mode: ['module', 'uniform', 'blend'][i % 3], adventurousness: 0.5, category: cat, locks: i % 2 ? all : [] }, rng); n++; if (E.extOn(c.q)) leaks++;
          const im = E.makeImmigrant([{ q: P.q, seed: P.seed, w: 1 }], { mode: 'module', adventurousness: 0.5, category: cat, locks: all }, rng); n++; if (E.extOn(im.q)) leaks++;
        }
      }
      __SB.ui.setSetting('category', 'longdrones'); __SB.ui.setSetting('locks', all);
      await __SB.ui.importCode(__SB.encode(P.q, P.seed)); __SB.ui.togglePick(0); await __SB.breed();
      const s = __SB.state(), kids = s.members.filter(m => m.birthGenId === s.genId && m.origin !== 'import');
      __SB.ui.setSetting('locks', []); __SB.ui.setSetting('category', 'anything');
      return { n, leaks, kids: kids.length, kidsSB3: kids.filter(k => k.code.startsWith('SB3-')).length };
    });
    return { ok: r.leaks === 0 && r.kids > 0 && r.kids === r.kidsSB3, detail: JSON.stringify(r) };
  });

  await check('ED-AC7 UI: "long 2:00", 60 s and 90 s buttons seek, Shift+→ moves 30 s; help lists them', async () => {
    const p = await newPage(browser, '?testseed=13');
    await p.mouse.click(5, 880);
    await p.evaluate(async () => {
      __SB.ui.setSetting('category', 'extdrones'); await __SB.ui.newRandom();
      const i = __SB.state().members.findIndex(m => T.E.longLenOf(__SB.decode(m.code).q) === 120); __SB.ui.focusSlot(Math.max(0, i));
    });
    const label = await p.evaluate(() => [...document.querySelectorAll('.b-long')].map(b => b.textContent));
    const places = await p.evaluate(() => [document.querySelector('#panelLong strong').textContent, document.querySelector('#panelLong .lp-time').textContent, document.querySelector('#panelLong').getAttribute('aria-label') || document.querySelector('#panelLong .lplayer').getAttribute('aria-label')]);
    await p.click('#panelLong [data-lp=play]');
    await p.waitForFunction(() => __SB.state().playing && __SB.state().playingSec > 60, null, { timeout: 20000 });
    await p.click('#panelLong [data-lp=s60]'); await p.waitForTimeout(50);
    const at60 = await p.evaluate(() => __SB.state().voiceOffset);
    const has90 = await p.evaluate(() => !!document.querySelector('#panelLong [data-lp=s90]'));
    if (has90) { await p.click('#panelLong [data-lp=s90]'); await p.waitForTimeout(50); }
    const at90 = await p.evaluate(() => __SB.state().voiceOffset);
    await p.click('#panelLong [data-lp=s30]'); await p.waitForTimeout(50);
    await p.focus('#panelLong [data-lp=seek]'); await p.keyboard.press('Shift+ArrowRight'); await p.waitForTimeout(50);
    const shift = await p.evaluate(() => __SB.state().voiceOffset);
    await p.keyboard.press('Escape'); await p.keyboard.press('?');
    const help = await p.evaluate(() => /Shift \+ ← →/.test(document.getElementById('keysList').textContent) && /60 s · 90 s/.test(document.getElementById('keysList').textContent));
    await p.context().close();
    const ok = label.some(t => t === 'long 2:00') && places.every(t => /2:00/.test(t)) && at60 === 60 && has90 && at90 === 90 && Math.abs(shift - 60) < 0.4 && help;
    return { ok, detail: JSON.stringify({ label: label.slice(0, 3), places, at60, has90, at90, shift: +shift.toFixed(2), help }) };
  });

  await check('ED-AC6b seeded Long drones grids (new random + 2 breeds, 3 seeds) match the LD build', async () => {
    const want = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures', 'ld-seeded.json'), 'utf8'));
    const got = await require('./make-ld-seeded-fixture.js').seededGrids(browser, path.resolve(__dirname, '..', 'index.html'));
    let same = 0, all = 0; want.forEach((w, i) => w.forEach((g, j) => { all++; if (JSON.stringify(g) === JSON.stringify(got[i][j])) same++; }));
    return { ok: same === all, detail: `${same}/${all} grids identical` };
  });

  await check('ED-AC6c a locked Long drone group cannot stop Extended drones children being extended', async () => {
    const r = await page.evaluate(async () => {
      const { E } = T, rng = E.mulberry32(77), all = E.LOCK_GROUPS.map(l => l.id), P = T.longs(1, 9, 'longdrones')[0], S2 = E.randomGenome('drones', rng);
      let n = 0, ext = 0;
      for (const par of [P, S2]) for (let i = 0; i < 30; i++) {
        const st = { mode: ['module', 'uniform', 'blend'][i % 3], adventurousness: 0.5, category: 'extdrones', locks: all };
        for (const c of [E.makeChild([{ q: par.q, seed: par.seed, w: 1 }], st, rng), E.makeImmigrant([{ q: par.q, seed: par.seed, w: 1 }], st, rng)]) { n++; if (E.extOn(c.q)) ext++; }
      }
      return { n, ext };
    });
    return { ok: r.ext === r.n, detail: JSON.stringify(r) };
  });

  await check('ED-AC8 a session holding an SB5 node opens with a message, not an error', async () => {
    const p = await newPage(browser, '?testseed=14');
    const r = await p.evaluate(async () => {
      const s = __SB.state(), sess = { id: 'x1', name: 'x', created: 1, updated: 1, settings: { ...__SB.state().settings }, currentGenId: null, bans: [] };
      const nodes = __SB.ui.nodes().slice(0, 3).map(n => ({ ...n, sessionId: 'x1' })); nodes.push({ ...nodes[0], id: 'zz', code: 'SB5-AAAAAAAA' });
      await __SB.activate(sess, nodes, []);
      await new Promise(r => setTimeout(r, 50));
      return { toast: document.getElementById('toast').textContent, has: __SB.ui.nodes().some(n => n.id === 'zz') };
    });
    await p.context().close();
    return { ok: /^1 sound was made by a newer Sound Breeder/.test(r.toast) && !r.has, detail: JSON.stringify(r) };
  });

  await check('ED console: no errors or warnings', async () => ({ ok: problems.length === 0, detail: JSON.stringify(problems.slice(0, 5)) }));
  await page.context().close();
  await browser.close();
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
