// 2 sample grids (18 accepted sounds) per design, rendered by the current app's renderer and WAV writer
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const DIR = process.env.SPIKE_DIR // holds sb1.html (git show 9e84176:index.html) and spike.html (index.html + spike.patch), OUT = '/home/user/sound-breeder/docs/proposals/voice-families-spike';
(async () => { const b = await chromium.launch(); const p = await (await b.newContext()).newPage(); await p.goto('file://' + DIR + '/spike.html?testseed=11'); await p.waitForFunction(() => window.__SB && __SB.state().members.length === 9);
  const { codes } = JSON.parse(fs.readFileSync(DIR + '/results.json')), list = {};
  for (const d of ['sb1', 'base', 'simplex', 'family']) {
    const dir = path.join(OUT, d); fs.mkdirSync(dir, { recursive: true });
    const got = await p.evaluate(cs => { const out = []; for (const c of cs) { if (out.length >= 18) break; const r = __SB.render(c, 'anything'); if (r.rejected) continue; out.push({ c, b: Array.from(__SB.engine.wavBytes(r.samples, r.len)) }); } return out; }, codes[d + '/4242']);
    got.forEach((x, i) => fs.writeFileSync(path.join(dir, `grid${i < 9 ? 1 : 2}-${String(i % 9 + 1)}.wav`), Buffer.from(x.b)));
    list[d] = got.map(x => x.c); console.log(d, got.length);
  }
  fs.writeFileSync(path.join(OUT, 'codes.json'), JSON.stringify(list, null, 1));
  await b.close(); })();
