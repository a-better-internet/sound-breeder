# Sound Breeder

Evolve sounds instead of programming them. Open `index.html` in a browser (it works offline, from `file://`), hover the nine tiles to listen, click the ones you like and press **Space** to breed. Press **?** for every shortcut.

Sounds come from a 100-gene synth: oscillators, noise, two filters, a formant filter, modal resonators (bells, bars, glass), a plucked string, an event repeater, ring modulation, a frequency shifter, a bit-crusher, a reverb and a mod matrix. Every sound is a short `SB2-` code. Older `SB1-` codes still play exactly as they did. Long sounds (up to 8 s) only occur in Drones, Textures and Bells & metal; hovering their tiles plays a 3 s preview.

- `SPEC.md`: goals, decisions with reasons, acceptance criteria, decision log
- `CLAUDE.md`: code and visual rules for agents working on this repo
- `docs/BRIEF.md`: the original design brief
- `tests/fixtures/sb1.json`: 120 SB1 codes and their render hashes, recorded before the SB2 engine (`tests/make-sb1-fixture.js`); SB1 codes must keep matching it
- `tests/acceptance.js`: Playwright checks for the acceptance criteria (`NODE_PATH=$(npm root -g) node tests/acceptance.js`, or `FULL=1` for the long run)
