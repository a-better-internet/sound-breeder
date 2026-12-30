// Acceptance tests for the long-drone MVP (SPEC 6.9.4, LD-AC1..LD-AC13), headless Playwright + Chromium.
//   NODE_PATH=$(npm root -g) node tests/long-drones.js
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
  const browser = await chromium.launch({ args: ['--enable-precise-memory-info'] });
  const page = await newPage(browser);

  await check('LD-AC1 codec: LONG genes, 1000 long genomes round-trip, SB2 when off, messages', async () => {
    const r = await page.evaluate(() => {
      const { E } = T, G = E.GENES;
      const ids = ['lg.len', 'lg.stretch', 'lg.path', 'lg.cutTo', 'lg.fmTo', 'lg.swell'], curves = ['dz', 'exp', 'disc', 'bip', 'bip', 'bip'];
      const tableOk = ids.every((id, k) => G[100 + k].id === id && G[100 + k].curve === curves[k] && G[100 + k].mod === 'LONG')
        && G[101].a === 1 && G[101].b === 40 && G[102].a === 3 && G[103].a === 3 && G[104].a === 1 && G[105].a === 6;
      const lens = new Set(); for (let k = 0; k <= 600; k++) lens.add(E.mapGene(100, k / 600));
      let trip = 0, sb3 = 0;
      const rng = E.mulberry32(1001);
      for (let t = 0; t < 1000; t++) {
        const g = E.randomGenome('longdrones', rng), c = __SB.encode(g.q, g.seed), d = __SB.decode(c);
        if (c.startsWith('SB3-')) sb3++;
        if (__SB.encode(d.q, d.seed) === c && d.q.every((v, i) => v === __SB.canonical(g.q)[i])) trip++;
      }
      // LONG off always gives SB2-, and an SB3-framed code with LONG off re-encodes to that SB2 string
      const plain = E.randomGenome('drones', rng), c2 = __SB.encode(plain.q, plain.seed);
      const raw = atob(c2.slice(4).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((c2.length - 4 + 3) % 4));
      const b = Uint8Array.from(raw, ch => ch.charCodeAt(0)); b[0] = 106;
      let s1 = 0, s2 = 0; for (let i = 0; i < b.length - 2; i++) { s1 = (s1 + b[i]) % 255; s2 = (s2 + s1) % 255; } b[b.length - 2] = s2; b[b.length - 1] = s1;
      const c3 = 'SB3-' + btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const d3 = __SB.decode(c3), back = __SB.encode(d3.q, d3.seed);
      // SB2 framing with mask bit 15 set is damaged; SB4 is newer
      const b2 = Uint8Array.from(raw, ch => ch.charCodeAt(0)); b2[1] |= 0x80;
      let t1 = 0, t2 = 0; for (let i = 0; i < b2.length - 2; i++) { t1 = (t1 + b2[i]) % 255; t2 = (t2 + t1) % 255; } b2[b2.length - 2] = t2; b2[b2.length - 1] = t1;
      const c4 = 'SB2-' + btoa(String.fromCharCode(...b2)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const msg = c => { try { __SB.decode(c); return 'ok'; } catch (e) { return e.message; } };
      return { tableOk, lens: [...lens].sort((a, b) => a - b), trip, sb3, plainPrefix: c2.slice(0, 4), sb3off: back === c2, bit15: msg(c4), sb4: msg('SB5-AAAA'), sb1: msg('SB1-AAAA') };
    });
    const ok = r.tableOk && r.lens.join() === '0,15,20,30,40,50,60' && r.trip === 1000 && r.sb3 === 1000 && r.plainPrefix === 'SB2-' && r.sb3off
      && /damaged/.test(r.bit15) && /newer.*SB5/.test(r.sb4) && /damaged/.test(r.sb1);
    return { ok, detail: JSON.stringify(r) };
  });

  await check('LD-AC2 compatibility: SB1 and SB2 fixtures identical (hash, length, hue, re-encoded string)', async () => {
    const out = {};
    for (const f of ['sb1', 'sb2']) {
      const fx = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures', f + '.json'), 'utf8'));
      const list = Array.isArray(fx) ? fx : fx.codes || fx.entries;
      out[f] = await page.evaluate(list => {
        let bad = 0, str = 0;
        const got = __SB.fixture(list.map(e => e.code));
        // an SB2 code re-encodes to itself; an SB1 code converts to SB2 (A-D5), which must decode to the same sound
        got.forEach((g, i) => {
          const e = list[i]; if (g.hash !== e.hash || g.len !== e.len || g.hue !== e.hue) bad++;
          const d = __SB.decode(e.code), c = __SB.encode(d.q, d.seed);
          if (e.code.startsWith('SB1-') ? !c.startsWith('SB2-') || __SB.fixture([c])[0].hash !== e.hash : c !== e.code) str++;
        });
        return { n: list.length, bad, str };
      }, list);
    }
    return { ok: out.sb1.n === 120 && out.sb2.n === 120 && !out.sb1.bad && !out.sb2.bad && !out.sb1.str && !out.sb2.str, detail: JSON.stringify(out) };
  });

  await check('LD-AC3 determinism: any step sizes give one render; the excerpt is the prefix of the full sound; reload', async () => {
    const r = await page.evaluate(async () => {
      const { E } = T, gs = T.longs(3, 33), out = [];
      for (const g of gs) {
        const one = E.renderRaw(g.q, g.seed), h1 = __SB.hash(one.out.subarray(0, one.len));
        const stepped = st => { const it = E.renderGen(g.q, g.seed, st); let x = it.next(), lim = st; while (!x.done) { lim += st; x = it.next(lim); } return __SB.hash(x.value.out.subarray(0, x.value.len)); };
        const code = __SB.encode(g.q, g.seed), ex = __SB.render(code), full = await E.renderFull(code);
        let prefix = ex.len === E.EXCERPT_LEN; for (let i = 0; i < E.EXCERPT_LEN && prefix; i++) if (ex.samples[i] !== full.samples[i]) prefix = false;
        out.push({ code, same: h1 === stepped(48000) && h1 === stepped(7 * 48000), prefix, full: __SB.hash(full.samples.subarray(0, full.len)) });
      }
      return out;
    });
    const p2 = await newPage(browser);
    const again = await p2.evaluate(async codes => { const o = []; for (const c of codes) o.push((await __SB.full(c)).hash); return o; }, r.map(x => x.code));
    await p2.context().close();
    const ok = r.every(x => x.same && x.prefix) && r.every((x, i) => x.full === again[i]);
    return { ok, detail: JSON.stringify({ steps: r.map(x => x.same), prefix: r.map(x => x.prefix), reload: r.map((x, i) => x.full === again[i]) }) };
  });

  await check('LD-AC3b 10 seeded Long drones breeds repeat exactly', async () => {
    const run = async () => {
      const p = await newPage(browser, '?testseed=44');
      const g = await p.evaluate(async () => {
        __SB.ui.setSetting('category', 'longdrones'); await __SB.ui.newRandom(); const grids = [];
        for (let i = 0; i < 10; i++) { __SB.ui.togglePick(i % 9); await __SB.breed(); grids.push(__SB.state().members.map(m => m.code).join()); }
        return grids;
      });
      await p.context().close();
      return g;
    };
    const a = await run(), b = await run();
    const same = a.filter((g, i) => g === b[i]).length;
    return { ok: same === 10, detail: `${same}/10 identical` };
  });

  // LFOs are zeroed as well: lg.stretch makes them slow sweeps, which is movement, not the gate (logged in SPEC)
  await check('LD-AC4 gate: with nothing routed (and no LFO), the last 10 s keep within 12 dB of the first 10 s', async () => {
    const r = await page.evaluate(() => {
      const { E } = T, gs = T.longs(50, 404), drops = [];
      for (const g of gs) {
        const q = T.set(g.q, { 'lg.swell': 0.5, 'lg.cutTo': 0.5, 'lg.fmTo': 0.5, 'lg.path': T.disc(0, 3), 'l1.depth': 0, 'l2.depth': 0 });
        const raw = E.renderRaw(q, g.seed), N = raw.len, e = N - 3 * 48000;
        drops.push(+(T.rms(raw.out, 0, 480000) - T.rms(raw.out, e - 480000, e)).toFixed(1));
      }
      drops.sort((a, b) => a - b);
      return { worst: drops[drops.length - 1], median: drops[25], over12: drops.filter(d => d > 12).length };
    });
    return { ok: r.over12 === 0, detail: JSON.stringify(r) };
  });

  await check('LD-AC5 slow change: cutTo raises the late centroid ≥ 1 oct; rise and fall go opposite ways; path alone does nothing', async () => {
    const r = await page.evaluate(() => {
      const { E } = T, gs = T.longs(40, 505), octs = [], signs = [];
      let tried = 0, pathSame = 0, pathN = 0;
      for (const g of gs) {
        const base = { 'lg.len': 0.999, 'lg.swell': 0.5, 'lg.fmTo': 0.5, 'lg.stretch': 0 };
        const rise = E.renderRaw(T.set(g.q, { ...base, 'lg.cutTo': 1, 'lg.path': T.disc(0, 3) }), g.seed);
        const c1 = T.centroid(rise.out, 0, 480000), c6 = T.centroid(rise.out, 2400000, 2736000);
        if (!(c1 > 0) || !(c6 > 0) || c1 > 3000) continue; // only tones dark enough for a +3 oct sweep to show
        tried++;
        octs.push(Math.log2(c6 / c1));
        const fall = E.renderRaw(T.set(g.q, { ...base, 'lg.cutTo': 1, 'lg.path': T.disc(1, 3) }), g.seed);
        signs.push(Math.sign(Math.log2(c6 / c1)) !== Math.sign(Math.log2(T.centroid(fall.out, 2400000, 2736000) / T.centroid(fall.out, 0, 480000))));
        if (pathN < 5) {
          pathN++;
          const a = E.renderRaw(T.set(g.q, { ...base, 'lg.cutTo': 0.5, 'lg.path': T.disc(0, 3) }), g.seed), b = E.renderRaw(T.set(g.q, { ...base, 'lg.cutTo': 0.5, 'lg.path': T.disc(2, 3) }), g.seed);
          if (__SB.hash(a.out.subarray(0, a.len)) === __SB.hash(b.out.subarray(0, b.len))) pathSame++;
        }
        if (tried >= 8) break;
      }
      octs.sort((a, b) => a - b);
      return { tried, medianOct: +octs[octs.length >> 1].toFixed(2), opposite: signs.filter(Boolean).length, pathSame, pathN };
    });
    return { ok: r.tried >= 5 && r.medianOct >= 1 && r.opposite >= r.tried - 1 && r.pathSame === r.pathN, detail: JSON.stringify(r) };
  });

  await check('LD-AC6 safety: 200 excerpts and 50 full sounds are finite, ≤ 0.891, -18 ±1 dB; no window after 10 s above -14 dB; extremes', async () => {
    const r = await page.evaluate(async () => {
      const { E } = T, gs = T.longs(200, 1);
      let acc = 0, near = 0, bad = 0, fullBad = 0, worstST = -Infinity, late = 0, nFull = 0;
      const peakOk = (x, len) => { for (let i = 0; i < len; i++) if (!(Math.abs(x[i]) <= 0.8911)) return false; return true; };
      for (const g of gs) {
        const code = __SB.encode(g.q, g.seed), ex = __SB.render(code, 'longdrones');
        if (ex.rejected) continue;
        acc++; if (Math.abs(ex.loudness + 18) <= 1) near++; if (!peakOk(ex.samples, ex.len)) bad++;
        if (nFull < 50) {
          nFull++;
          const full = await E.renderFull(code);
          if (!peakOk(full.samples, full.len)) fullBad++;
          worstST = Math.max(worstST, T.shortTerm(full.samples, full.len, 480000));
          if (full.late) late++;
        }
      }
      // extremes sweep: swell ±6, cutTo ±3, fmTo ±1, each path, attack max
      let extBad = 0, extST = -Infinity, extN = 0;
      for (const g of T.longs(2, 99)) for (const v of [0, 1]) for (const p of [0, 1, 2]) {
        const q = T.set(g.q, { 'lg.swell': v, 'lg.cutTo': v, 'lg.fmTo': v, 'lg.path': T.disc(p, 3), 'am.attack': 1, 'lg.len': 0.5 });
        const code = __SB.encode(q, g.seed), full = await E.renderFull(code); extN++;
        if (!peakOk(full.samples, full.len)) extBad++;
        extST = Math.max(extST, T.shortTerm(full.samples, full.len, 480000));
      }
      return { acc, nearPct: Math.round(100 * near / acc), bad, nFull, fullBad, worstST: +worstST.toFixed(2), latePct: Math.round(100 * late / nFull), extN, extBad, extST: +extST.toFixed(2) };
    });
    const ok = r.bad === 0 && r.fullBad === 0 && r.nearPct >= 95 && r.worstST <= -14 && r.extBad === 0 && r.extST <= -14;
    return { ok, detail: JSON.stringify(r) };
  });

  await check('LD-AC7 performance: Long drones breed median < 1 s, p95 < 2 s; Play full tasks ≤ 50 ms; 60 s render ≤ 1.5 s', async () => {
    const p = await newPage(browser, '?testseed=7', () => { window.__lt = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push([e.startTime, e.duration]); }).observe({ entryTypes: ['longtask'] }); });
    const r = await p.evaluate(async () => {
      const { E } = T;
      __SB.ui.setSetting('category', 'longdrones'); await __SB.ui.newRandom();
      const ms = [];
      for (let i = 0; i < 12; i++) { __SB.ui.togglePick(i % 9); const t0 = performance.now(); await __SB.breed(); ms.push(performance.now() - t0); }
      ms.sort((a, b) => a - b);
      // Play full render slices, measured on fresh sounds
      let worstTask = 0;
      for (const m of __SB.state().members.slice(0, 4)) {
        if (!m.code.startsWith('SB3-')) continue;
        await new Promise(r => setTimeout(r, 50));
        const t0 = performance.now(); await E.renderFull(m.code); const t1 = performance.now();
        await new Promise(r => setTimeout(r, 50));
        for (const [s, d] of window.__lt) if (s >= t0 && s < t1) worstTask = Math.max(worstTask, d);
      }
      // 60 s with every MVP gene active
      const g = T.longs(1, 61)[0];
      const q = T.set(g.q, { 'lg.len': 0.999, 'lg.stretch': 0.7, 'lg.path': T.disc(2, 3), 'lg.cutTo': 0.8, 'lg.fmTo': 0.8, 'lg.swell': 0.8 });
      const code = __SB.encode(q, g.seed);
      const t0 = performance.now(); await E.renderFull(code); const full60 = performance.now() - t0;
      return { median: Math.round(ms[6]), p95: Math.round(ms[11]), worstTask: Math.round(worstTask), full60: Math.round(full60) };
    });
    await p.context().close();
    return { ok: r.median < 1000 && r.p95 < 2000 && r.worstTask <= 50 && r.full60 <= 1500, detail: JSON.stringify(r) };
  });

  await check('LD-AC8 memory: one full render grows the heap ≤ 40 MB; after 20 breeds and 5 full plays longBytes ≤ 48 MB (ED-D5 budget), cacheBytes ≤ 64 MB', async () => {
    const p = await newPage(browser, '?testseed=8');
    const r = await p.evaluate(async () => {
      const { E } = T;
      __SB.ui.setSetting('category', 'longdrones'); await __SB.ui.newRandom();
      const g = T.longs(1, 62)[0], code = __SB.encode(T.set(g.q, { 'lg.len': 0.999 }), g.seed);
      const h0 = performance.memory.usedJSHeapSize; let peak = h0;
      const iv = setInterval(() => { peak = Math.max(peak, performance.memory.usedJSHeapSize); }, 5);
      await E.renderFull(code, () => { peak = Math.max(peak, performance.memory.usedJSHeapSize); });
      clearInterval(iv);
      const growth = (peak - h0) / 1048576;
      for (let i = 0; i < 20; i++) {
        __SB.ui.togglePick(i % 9); await __SB.breed();
        if (i % 4 === 0) { const m = __SB.state().members.find(x => x.code.startsWith('SB3-')); if (m) await E.renderFull(m.code); }
      }
      const s = __SB.state();
      return { growthMB: +growth.toFixed(1), longMB: +(s.longBytes / 1048576).toFixed(1), cacheMB: +(s.cacheBytes / 1048576).toFixed(1) };
    });
    await p.context().close();
    return { ok: r.growthMB <= 40 && r.longMB <= 48 && r.cacheMB <= 64, detail: JSON.stringify(r) };
  });

  // a page with a long grid and sound unlocked, for the UI checks
  const ui = await newPage(browser, '?testseed=9');
  await ui.mouse.click(5, 880);
  await ui.evaluate(async () => { __SB.ui.setSetting('category', 'longdrones'); await __SB.ui.newRandom(); __SB.ui.focusSlot(0); });
  const longSlot = await ui.evaluate(() => __SB.state().members.findIndex(m => m.code.startsWith('SB3-')));
  await ui.evaluate(i => __SB.ui.focusSlot(i), longSlot);

  await check('LD-AC9 Play full: "rendering" first, starts at 0, plays the full sound, 3 dB down', async () => {
    const r = await ui.evaluate(async () => {
      const s0 = __SB.state(), id = s0.members[s0.members.findIndex(m => m.code.startsWith('SB3-'))].id, code = __SB.ui.nodes().find(n => n.id === id).code;
      const p = __SB.ui.playFull(id);
      await new Promise(r => setTimeout(r, 30));
      const during = __SB.state().lpState.join('|');
      await p;
      const s = __SB.state(), full = await __SB.full(code);
      return { during, offset: s.voiceOffset, gainDb: +(20 * Math.log10(s.voiceGain)).toFixed(2), same: __SB.voiceHash() === full.hash, sec: s.playingSec, len: full.len / 48000 };
    });
    return { ok: /rendering/.test(r.during) && r.offset === 0 && Math.abs(r.gainDb + 3) < 0.01 && r.same && r.sec === r.len, detail: JSON.stringify(r) };
  });

  await check('LD-AC10 audition: hover ≤ 3 s, grid hover sum ≤ 30 s; 10 s / ← → seek by 10 s; controls in tooltips and help', async () => {
    await ui.keyboard.press('Escape');
    await ui.hover(`.tile[data-slot="${longSlot}"] .wave`); await ui.waitForTimeout(250);
    const hoverSec = await ui.evaluate(() => __SB.state().playingSec);
    const sums = await ui.evaluate(() => {
      const { E } = T, rng = E.mulberry32(808), out = [];
      for (let gr = 0; gr < 20; gr++) { let s = 0, k = 0; while (k < 9) { const g = E.randomGenome('longdrones', rng), r = __SB.render(__SB.encode(g.q, g.seed), 'longdrones'); if (r.rejected) continue; k++; s += Math.min(3, r.len / 48000); } out.push(s); }
      out.sort((a, b) => a - b); return out[10];
    });
    await ui.click('#panelLong [data-lp=play]');
    await ui.waitForFunction(() => __SB.state().playing && __SB.state().playingSec > 10, null, { timeout: 10000 });
    await ui.click('#panelLong [data-lp=s10]'); await ui.waitForTimeout(50);
    const at10 = await ui.evaluate(() => __SB.state().voiceOffset);
    await ui.focus('#panelLong [data-lp=seek]'); await ui.keyboard.press('ArrowRight'); await ui.waitForTimeout(50);
    const right = await ui.evaluate(() => __SB.state().voiceOffset);
    await ui.keyboard.press('ArrowLeft'); await ui.waitForTimeout(50);
    const left = await ui.evaluate(() => __SB.state().voiceOffset);
    const tips = await ui.evaluate(() => [...document.querySelectorAll('#panelLong [data-lp]')].every(b => (b.title || b.getAttribute('aria-label') || '').length > 3));
    await ui.keyboard.press('Escape');
    await ui.keyboard.press('?');
    const help = await ui.evaluate(() => { const t = document.getElementById('keysList').textContent; return /seek/.test(t) && /30 s/.test(t) && /long drone plays in full/.test(t); });
    await ui.keyboard.press('Escape');
    const ok = hoverSec > 0 && hoverSec <= 3.001 && sums <= 30 && at10 === 10 && Math.abs(right - 20) < 0.3 && Math.abs(left - 10) < 0.3 && tips && help;
    return { ok, detail: JSON.stringify({ hoverSec, sums, at10, right: +right.toFixed(2), left: +left.toFixed(2), tips, help }) };
  });

  await check('LD-AC11 export: RIFF 48 kHz mono 16-bit, lg.len · 48 000 samples, equal to the full sound quantised', async () => {
    const [dl] = await Promise.all([ui.waitForEvent('download'), ui.click('#panelLong [data-lp=wav]')]);
    const buf = fs.readFileSync(await dl.path());
    const want = await ui.evaluate(async () => {
      const s = __SB.state(), m = s.members.find(x => x.code.startsWith('SB3-')), n = __SB.ui.nodes().find(x => x.id === s.members[s.members.indexOf(m)].id);
      const code = s.members.find(x => x.code.startsWith('SB3-')).code;
      const full = await __SB.engine.renderFull(code), w = __SB.engine.wavBytes(full.samples, full.len);
      let h = 0x811c9dc5; const b = new Uint8Array(w.buffer || w); for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193); }
      return { hash: (h >>> 0).toString(16), samples: full.len, sec: __SB.engine.mapGene(100, __SB.decode(code).q[100] / 65535) };
    });
    let h = 0x811c9dc5; for (let i = 0; i < buf.length; i++) { h ^= buf[i]; h = Math.imul(h, 0x01000193); }
    const hdr = buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE' && buf.readUInt32LE(24) === 48000 && buf.readUInt16LE(22) === 1 && buf.readUInt16LE(34) === 16;
    const n = (buf.length - 44) / 2;
    return { ok: hdr && n === want.sec * 48000 && n === want.samples && (h >>> 0).toString(16) === want.hash, detail: JSON.stringify({ hdr, n, want: want.sec * 48000, exact: (h >>> 0).toString(16) === want.hash }) };
  });
  await ui.context().close();

  await check('LD-AC12 categories and locks: LONG only in Long drones; a long parent bred in Drones with all locks gives SB2 children', async () => {
    const r = await page.evaluate(async () => {
      const { E } = T, rng = E.mulberry32(1212), all = E.LOCK_GROUPS.map(l => l.id);
      let leaks = 0, n = 0;
      const longP = T.longs(1, 3)[0];
      for (const cat of Object.keys(E.CAT_RANGES)) {
        if (E.isLongCat(cat)) continue; // Long and Extended drones are long by design
        for (let i = 0; i < 100; i++) {
          const g = E.randomGenome(cat, rng); n++; if (E.activeMask(g.q) & (1 << 15)) leaks++;
          const c = E.makeChild([{ q: longP.q, seed: longP.seed, w: 1 }], { mode: ['module', 'uniform', 'blend'][i % 3], adventurousness: 0.5, category: cat, locks: i % 2 ? all : [] }, rng); n++;
          if (E.activeMask(c.q) & (1 << 15)) leaks++;
          const im = E.makeImmigrant([{ q: longP.q, seed: longP.seed, w: 1 }], { mode: 'module', adventurousness: 0.5, category: cat, locks: all }, rng); n++;
          if (E.activeMask(im.q) & (1 << 15)) leaks++;
        }
      }
      __SB.ui.setSetting('category', 'drones'); __SB.ui.setSetting('locks', all);
      await __SB.ui.importCode(__SB.encode(longP.q, longP.seed));
      __SB.ui.togglePick(0); await __SB.breed();
      const kids = __SB.state().members.filter(m => m.birthGenId === __SB.state().genId && m.origin !== 'import'); // not the carried parent
      __SB.ui.setSetting('locks', []); __SB.ui.setSetting('category', 'anything');
      return { n, leaks, kids: kids.length, kidsSB2: kids.filter(m => m.code.startsWith('SB2-')).length };
    });
    return { ok: r.leaks === 0 && r.kids > 0 && r.kids === r.kidsSB2, detail: JSON.stringify(r) };
  });

  await check('LD-AC13 global: no Math.random in render/analysis; no alert/prompt; no console errors', async () => {
    const a = SRC.indexOf('4. SYNTH / RENDER'), b = SRC.indexOf('6. BREEDING');
    const mr = /Math\.random/.test(SRC.slice(a, b).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''));
    const al = /\b(alert|prompt|confirm)\s*\(/.test(SRC.replace(/\/\/.*$/gm, ''));
    return { ok: a > 0 && b > a && !mr && !al && problems.length === 0, detail: JSON.stringify({ mathRandom: mr, alerts: al, console: problems.slice(0, 5) }) };
  });

  await page.context().close();
  await browser.close();
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
