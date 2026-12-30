// Records seeded Long-drones grids (new random + two breeds) from a build, so later builds can prove their
// random streams are unchanged (ED-D3).  NODE_PATH=$(npm root -g) node tests/make-ld-seeded-fixture.js <build.html>
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
async function seededGrids(browser, file) {
  const out = [];
  for (const seed of [3, 8, 21]) {
    const p = await browser.newPage();
    await p.goto('file://' + path.resolve(file) + '?testseed=' + seed);
    await p.waitForFunction(() => window.__SB && !__SB.state().busy && __SB.state().members.length === 9);
    out.push(await p.evaluate(async () => {
      __SB.ui.setSetting('category', 'longdrones'); await __SB.ui.newRandom();
      const g = [__SB.state().members.map(m => m.code)];
      for (const k of [0, 4]) { __SB.ui.togglePick(k); await __SB.breed(); g.push(__SB.state().members.map(m => m.code)); }
      __SB.ui.setSetting('category', 'anything');
      return g;
    }));
    await p.close();
  }
  return out;
}
module.exports = { seededGrids };
if (require.main === module) (async () => {
  const b = await chromium.launch();
  const grids = await seededGrids(b, process.argv[2] || 'index.html');
  fs.writeFileSync(path.resolve(__dirname, 'fixtures', 'ld-seeded.json'), JSON.stringify(grids));
  console.log('wrote', grids.length, 'seeds');
  await b.close();
})();
