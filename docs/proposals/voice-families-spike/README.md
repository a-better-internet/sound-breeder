# Wider-sounds spike (VF-S1'): results

Run 2027-01-01. This was a test-only spike: `index.html` is unchanged. The two designs were tried on a patched copy (`spike.patch`) behind `?vf=base|simplex|family`.

## Designs
- **sb1:** the real SB1 generator, from `git show 9e84176:index.html` (the frozen baseline, checked against git).
- **base:** today's SB2 generator.
- **simplex:** the sparse source simplex. The five source levels (osc 1, osc 2, noise, modal, string) come from a Dirichlet with α = 0.3, so most of the level goes to one or two sources.
- **family:** voice families. It picks one of osc, noise, modal, string, voice or mix with equal odds, and the family's source dominates. *mix* is today's generator.

Both designs follow the critique's rules. When a body (modal or string) dominates, the oscillators drop to 0-3 % and the exciter is struck (impulse, mallet or noise burst), never the voice. Long and Extended drones are untouched.

## Method
- Every set was rendered by the current renderer, so only the generator differs.
- Each set is the first 800 *accepted* Anything sounds from a seeded stream, for 2 seeds (4242, 777).
- Equal accepted counts are used because the app replaces a rejected candidate. A higher reject rate therefore costs time, not variety.
- **Grid:** the 4-D grid of A-AC10 (pitch × brightness × length × noisiness, 6 bins each).
- **Clusters:** leader clusters at 0.5 × 1.57 over the 35 features, in index order (VF-D9).
- **Steering:** the A-AC12 procedure from `tests/acceptance.js`.
- **First grid:** the median of 3 fresh loads.

## Results

| design | grid cells (4242 / 777) | × SB1 | clusters (4242 / 777) | × SB1 | reject rate | A-AC12 mean (pass) | first grid |
|---|---|---|---|---|---|---|---|
| sb1 | 124 / 119 | 1.00 | 216 / 198 | 1.00 | 14 % | n/a | n/a |
| base (today) | 120 / 124 | 1.00 | 215 / 238 | 1.09 | 12 % | 0.43 (yes) | 1.37 s |
| simplex | 121 / 118 | 0.98 | 261 / 283 | **1.31** | 18 % | 0.52 (yes) | 1.19 s |
| family | 121 / 117 | 0.98 | 280 / 282 | **1.36** | 23 % | 0.53 (yes) | 1.37 s |

- **Neither design meets the decision rule** (≥ 1.4× and A-AC12 kept).
  - Families come closest on clusters, at 1.36×. The simplex reaches 1.31× with about 5 constants instead of a family table.
  - Both keep steering, though it is weaker than today's (0.52-0.53 against 0.43, where the limit is 0.6).
- **The 4-D grid does not move for any generator** (0.98-1.00×). This confirms the critique: about 600 of its 1296 cells can be reached at all. It measures the range of pitch, brightness and length, not the kind of sound.
- **Rejects are mostly "silence":** a body struck by a short impulse with no oscillator under it is very quiet. In the family design at seed 4242, 224 of 358 rejects are silence.
  - Raising exciter energy for body-led sounds would lower this and add coverage. That is a renderer-side change, not a generator one.
- **Spike bugs found on the way, and fixed before the final run:**
  - switching a body on re-drew the exciter genes, so the "no voice exciter" rule was undone;
  - the first runs counted rejected draws against the designs.

  The first two runs are in the build log below.

## Samples
There are 18 accepted sounds per design, as two grids of 9 (`<design>/grid1-1.wav` … `grid2-9.wav`). They come from seed 4242 and are rendered and normalised by the app's own renderer and limiter. Their codes are in `codes.json`: paste one into the app to open it.

## Build log
1. Run 1 (every draw counted; a body could keep the voice exciter): clusters ×1.19 simplex, ×1.16 family; rejects 23 % and 28 %.
2. Run 2 (voice exciter barred, but switchOn re-drew it): ×1.27 and ×1.26.
3. Run 3 (final, both fixed; 800 accepted each): ×1.31 and ×1.36.
