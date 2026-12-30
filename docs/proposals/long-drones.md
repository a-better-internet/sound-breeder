# Proposal: Long drones (up to 60 s)

Status: **approved 2026-12-30 (all defaults); merged into SPEC.md as section 6.9, which wins where they differ.** It does not change SPEC.md yet. Workflow (CLAUDE.md): user approval, then these decisions are merged into SPEC.md as a new section. Written against SPEC.md §6 (A1 built, A2 in progress) and `index.html` sections 1-6. The proposal is split into an **LD-MVP** (§3-§4) and a **Later** section (§5).

## 0. Questioning the idea first
- **Is 60 s needed, or is a loop enough?** An 8 s drone with a crossfaded loop point plays forever, but it repeats audibly. What 60 s adds is *change over time*: a pad that opens, an FM tone that thickens, a swell. That is worth building. A loop export stays a cheap later extra.
- **It goes against the breeding loop.** Nobody can judge nine minutes of audio in a grid. So the grid judges timbre from an 8 s excerpt (3 s hover, A-D16), and change over time is heard on demand. The "under 30 s per generation" goal then holds for timbre (QLD5).
- **Ruled out:**
  - stretching `gl.maxLen`: it is a shipped gene, and A-D6 forbids reinterpreting it;
  - a length set by the category alone: the same code would sound different by category.
- **Verdict:** a separate category, a small LONG module under a new prefix, breeding on an exact excerpt, and the full sound rendered on demand.

## 1. Goals
1. A **Long drones** category of 15-60 s sounds that sustain to their full length and change audibly over it.
2. Every promise of SPEC §1 and §6 holds:
   - determinism;
   - SB1 and SB2 codes exact (strings and samples);
   - safe levels;
   - nothing lost;
   - breed-to-playable < 1 s.
3. No dependency on A3 workers.

## 2. Scope
**MVP:**
- the category;
- the SB3 codec and 6 LONG genes, with the gate fix;
- a resumable render;
- breeding on the 8 s excerpt;
- Play full on demand (restarting from 0);
- streaming long safety with checks per 10 s;
- full WAV export, a seek bar with 0 / 10 / 30 s buttons and a full-length waveform.

**Later (§5):** workers, time-lapse, long features and steering, an Int16 cache, and the deferred genes.

**Non-goals:** sounds over 60 s, endless playback, stereo, melody, and any change to Drones (4-8 s), the other categories, or SB1/SB2 rendering.

## 3. LD-MVP decisions
**LD-D1. A new category, "Long drones".** Drones stays 4-8 s.
- The category uses Drones' D7 and A-D10 ranges, plus LONG always on.
- In every other category the LONG enabler (`lg.len`) has range off.
- **Locks:** LONG is not lockable outside Long drones. There the category clamp beats the lock, as an explicit exception to "lock > category" (D7, QLD9). So a long parent bred in Drones gives SB2 children.
- *Reason:* other grids keep their length, cost and listening time.

**LD-D2. Codec: SB3 = SB2 + LONG, with a frozen gene count per format.**
- **Constants:** `NG_SB2 = 100` is frozen, and `NG_SB3 = 106` is new. `encode` writes the count of the format it emits. `decodeSB2` checks `b[0] === NG_SB2` and rejects mask bit 15 explicitly, as damaged.
- **SB3 payload:** SB2's layout with count [106], a 16-bit mask whose bit 15 is LONG, and genes 100-105 when the bit is set.
- **Canonical form:**
  - LONG off is always written as `SB2-`;
  - an SB3 code with LONG off decodes as SB2 and re-encodes to the same SB2 string.
- **Messages:** an A1/A2 build shows "Made by a newer Sound Breeder (SB3)". An LD build shows the same for `SB4-`.
- **Why a new prefix, not SB2's spare mask bit:** an old build would call such a code "damaged", not "newer".
- **Stage B renumbering:** Stage B's genome (B-D1, not approved) becomes **SB4**. It must contain the LONG module and convert every SB3 code exactly, as A-D5 does for SB1.
- **Later genes** (§5) need another prefix bump, because a shipped layout is never widened silently.
- A plain voice + LONG code is about 152 characters.

**LD-D3. The 6 MVP genes** (off = LONG mask clear).
| # | id | curve | range | role |
|---|---|---|---|---|
| 100 | lg.len | disc[6] | 15, 20, 30, 40, 50, 60 s | declared length (enabler); ≥ 15 s so the 3 s end fade lies outside the excerpt |
| 101 | lg.stretch | exp | 1..40 | divides l1/l2/sr rates and multiplies the mod and filter envelope times (0.1 Hz → 0.0025 Hz); the amp env is not stretched |
| 102 | lg.path | disc[3] | rise, fall, arch | morph trajectory p(t) ∈ [0, 1] over lg.len, cosine-smooth, so it never changes faster than 1/(lg.len/2) per s |
| 103 | lg.cutTo | bip | ±3 oct | F1 cutoff offset × p(t) |
| 104 | lg.fmTo | bip | ±100 % | FM index (both oscillators) × p(t) |
| 105 | lg.swell | bip | ±6 dB | loudness × p(t) |

The slow layer is updated every 256 samples, linearly interpolated into the 16-sample control block. It is a branch skipped when LONG is off (A-D2).

**LD-D4. The gate lasts to full length.**
- SB2's gate is `gateN = atk + hold`, so a drone dies after about 3-5 s. With LONG on, `gateN = lg.len − release`, and the amp envelope holds its sustain until then.
- A fixed 3 s fade-out ends the sound at lg.len.
- This is the default, and it has no gene (QLD11).

**LD-D5. The render is resumable and has exact prefixes.**
- **API:** `renderRaw` becomes a render state with `step(n)`, which appends n raw samples. A one-shot render is a single step. SB1 and SB2 genomes run the same code with one step, guarded by the fixtures (LD-D12).
- **With LONG on:**
  - the loop bound and the repeater's `evT` are sized from lg.len, never from the step size or from `gl.maxLen`;
  - the early stop and the `(n & 1023)` tail checks are off;
  - p(t) and the gate use lg.len only.
- **Result:** the first `step(8 s + 96)` is bit-identical to the first samples of any longer run. The 96 samples are the limiter's 2 ms look-ahead.
- **Excerpt length:** fixed at 8 s whatever `gl.maxLen` says. `costOf` charges 8 s + `COST.LONG`, and the excerpt safety cap is 8 s.
- `COST.LONG` is **measured** by the builder, as A-D11 did, and logged.

**LD-D6. The excerpt is the breeding unit.**
- Pool selection (A-D13), novelty (A-D14), bans, thresholds and v2 features (A-D12) work on the 8 s excerpt unchanged. No recalibration is needed.
- A Long drones breed costs the same as a Drones breed, so A-D15 holds.
- The render state of the 9 shown tiles is kept after the excerpt, about ≤ 1 MB each (delay lines, reverb and resonator state). Play full then continues from 8 s instead of starting over.

**LD-D7. Safety for the excerpt (`safetyExcerpt`).** It runs D9 and A-D7 steps 1-5 and 7 on the 8 s + 96 raw samples, with these differences:
- no trim, no fade-out and no MIN_LEN padding;
- the normalise-and-limit passes fix the gain G and keep the limiter state at 8 s;
- the stored excerpt is exactly the first 384 000 safe samples of the full sound;
- hover adds its own 20 ms playback fade, as now.

Rejection works as now. *Reason:* step 6's trim and fade, and the padding, broke the prefix.

**LD-D8. Streaming long safety for the full sound.**
- **Processing:** the full sound is processed chunk by chunk in place:
  - running K-weighted short-term sums (100 ms windows, 25 ms hop);
  - fixed gain G, times a rider r(t);
  - the same limiter (2 ms look-ahead, 80 ms release) on a ring buffer, continuing the excerpt's limiter state.
- **Rider:**
  - before 8 s, r = 1, so the prefix stays exact;
  - after 8 s, r is non-causal with a 2 s look-ahead: it falls at ≤ 6 dB/s so the loudness stays ≤ -16 dB, rises at ≤ 1 dB/s, and never goes above 1;
  - with p(t) smooth (LD-D3), a quiet excerpt followed by a loud tail is pulled down in time.
- **Checks per 10 s section:** the piercing centroid, rumble, and sub excursion (existing 1 s windows).
- **Late failures:** a check that fails only after 8 s gives a ⚠ badge with the time ("piercing from 0:41"). The tile keeps its place (goal 3, QLD7). There is no score demotion, because `fillSlots` has no score to demote.
- **Memory:** only the output Float32 (11.5 MB for 60 s) plus chunk-sized work arrays. Peak heap ≤ 40 MB per full render (the naive whole-buffer pipeline was ~120 MB).

**LD-D9. Play full on demand.**
- **Triggers:** the Play full button (also in the node card), `R` on a long tile, and export.
- **Rendering:** the full sound renders in main-thread slices of ≤ 30 ms each, continuing from the kept state (LD-D6). A progress label shows "rendering 40 %". This takes about 0.5-1.2 s (QLD10).
- **Playback:** it then plays from 0 (MVP: no hand-off from the excerpt), with a **fixed -3 dB playback trim** applied on the voice gain, against listening fatigue (QLD6). The samples, the hash and the export are unaffected.
- **Hover** stays at 3 s.

**LD-D10. Memory.**
- A `LONG_CACHE` keeps the 2 most recent full sounds as Float32 (≤ 23 MB); excerpts stay in the 64 MB render cache.
- Each node keeps waveform min/max columns (≤ 2 KB); IndexedDB stores codes only (D27).

**LD-D11. UI.**
- Tiles show a "long 0:45" label and the excerpt waveform. After a full render they show the full-length waveform.
- The node card and inspector have a player with a seek bar, "0 / 10 s / 30 s" buttons and `←`/`→` (±10 s, while the player has focus). Seeking past the rendered part waits with a label.
- WAV export writes the full sound: 16-bit, 48 kHz, lg.len·48 000 samples.
- Every control has its shortcut in the tooltip, appears in the `?` overlay and is reachable with Tab. Motion is ≤ 150 ms.

**LD-D12. Fixture first.**
- **What:** before any engine edit, the builder records `tests/fixtures/sb2.json`: 120 SB2 codes covering each module alone, all modules on, all 12 categories and boundary genes, with their hashes and lengths.
- **When and why:** it is committed alone, because both the resumable render and LONG touch the shared loop.

**LD-D13. Order of work.** Build after A2 has passed. There is no worker dependency (QLD8). The only change to A2's code is `COST.LONG` in `costOf`.

## 4. LD-MVP acceptance criteria (headless Playwright, Chromium)
- **LD-AC1 Codec.** The gene table matches LD-D3; 1000 random long genomes round-trip canonically.
  - LONG off encodes `SB2-`, and an SB3 code with LONG off re-encodes to that SB2 string.
  - `SB2-` with mask bit 15 is "damaged"; `SB4-` is "newer"; the D8 messages hold.
- **LD-AC2 Compatibility.** All 120 SB1 and 120 SB2 fixture codes decode with identical hash, length and hue, and **re-encode to their identical strings**.
- **LD-AC3 Determinism.**
  - A full render hashes the same twice, after a reload, and with step sizes of 1 s, 7 s and one single step.
  - The safe excerpt equals the first 384 000 samples of the safe full sound, bit for bit.
  - 10 seeded breeds repeat exactly.
- **LD-AC4 Gate.** With swell 0, path rise and cutTo/fmTo 0, the RMS of the last 10 s (before the end fade) is within 12 dB of section 1, over 50 random Long drones.
- **LD-AC5 Slow change.**
  - cutTo +3 oct with path rise: the centroid of section 6 is ≥ 1 octave above section 1.
  - path rise vs fall: opposite signs of centroid shift.
  - With cutTo, fmTo and swell at 0, the render hashes equal to the same genome with path changed (path has no effect when nothing is routed).
- **LD-AC6 Safety.** Over 200 excerpts and 50 full sounds (testseed 1):
  - every sample is finite, the peak is ≤ 0.891, and ≥ 95 % of excerpts are within ±1 dB of -18;
  - no short-term window after 10 s exceeds -14 dB;
  - an extremes sweep (swell ±6, cutTo ±3, fmTo ±1, each path, attack max) stays within those limits.
  - The share of tiles that get a late ⚠ is **calibrated after the build**, logged, and becomes a regression bound.
- **LD-AC7 Performance.**
  - Long drones breed-to-grid: median < 1 s, p95 < 2 s. During Play full rendering, no main-thread task is > 50 ms (longtask observer).
  - A 60 s full render with every MVP gene active takes ≤ 1.5 s.
- **LD-AC8 Memory.** Peak `performance.memory.usedJSHeapSize` growth is ≤ 40 MB during one full render. After 20 breeds and 5 full plays, `state().longBytes ≤ 23 MB` and `cacheBytes ≤ 64 MB`.
- **LD-AC9 Play full.** With a stubbed AudioContext, Play full:
  - shows "rendering…" until the buffer exists;
  - starts at offset 0;
  - plays a buffer whose samples equal the full sound;
  - sets the voice gain at -3 dB below the volume.
- **LD-AC10 Audition.**
  - Hover plays ≤ 3 s, and the median summed hover length of 20 grids is ≤ 30 s.
  - The seek buttons and `←`/`→` move playback by 10 s.
  - Every new control is in the tooltips and the `?` overlay.
- **LD-AC11 Export.** The WAV is a valid RIFF, 48 kHz, mono, 16-bit, of lg.len·48 000 samples, equal to the full buffer quantised.
- **LD-AC12 Categories and locks.** No other category produces LONG on, in random genomes or children. With every group locked, a long parent bred in Drones still gives SB2 children.
- **LD-AC13 Global.** AC0.1-AC0.4 hold. No console errors. No `Math.random` in the render and analysis sections.
- **LD-AC14 (manual, user)** Long grids are varied. Play full makes the change audible. Nothing grows uncomfortable over 60 s at default volume.
- **Test time:** the LD suite adds about 90 s (dominated by the 50 full renders). It runs with the full suite.

## 5. Later (separate approval)
- **Workers (A3):** full renders of the 9 tiles in the background; `full(code)` jobs below excerpt jobs, cancelled by a new breed; worker and main hashes equal.
- **Seamless hand-off:** excerpt → full at 8 s via `start(t0 + 8, 8)`, made possible by the exact prefix.
- **Time-lapse audition (`L`):** four 2.5 s glimpses (0 / 33 / 66 / 90 %) of the real full buffer, about 10 s.
- **Long features (12):** loudness and centroid of 6 sections, relative to section 1. Used for similarity, Autopilot and a steering AC (ratio ≤ 0.7 after 10 generations), and for a brightness strip on tiles.
- **Int16 long cache** (5.76 MB per 60 s, the exact export data), allowing about 8 cached sounds.
- **Deferred genes** (next prefix): a slow LFO (0.005-0.5 Hz) with a target, a seeded random walk, `lg.setTo` (modal set morph), `lg.vowelTo`, up to 4 sections or a wander path, and `lg.spaceTo`. Also loop-point export and stereo width.

## 6. Risks
- **The resumable refactor touches every SB1/SB2 render.** Mitigated by the fixtures first (strings and hashes), a single-step path, and the frozen `renderSB1` idea from the A1 review.
- **Prefix exactness is subtle:** any use of the step size or `gl.maxLen` inside the loop breaks it. LD-AC3 tests three step sizes.
- **The excerpt cannot show minute-scale change,** so steering by evolution is weak until long features (Later).
- **Late ⚠ badges** on sounds already shown: bounded gene ranges and the rider keep them rare, and the rate is measured.
- **Renumbering Stage B to SB4** (with LONG) must be applied in SPEC §6.5. Memory (9 kept states, 2 full buffers) is covered by LD-AC8; the file grows ~250 lines, one builder.

## 7. Open questions for the user (each with a proposed default)
- **QLD1. Length range** 15, 20, 30, 40, 50, 60 s? *Default: yes.*
- **QLD2. Separate category** "Long drones" (13th), with Drones unchanged at 4-8 s? *Default: yes.*
- **QLD3. Prefix:** long drones take `SB3-`; Stage B moves to `SB4-` and includes LONG? *Default: yes.*
- **QLD4. Continuous 60 s render** rather than a looped 8 s sound (loop export later)? *Default: continuous.*
- **QLD5. Listening goal:** "under 30 s per generation" covers timbre (3 s hovers); change over time is heard with Play full on chosen tiles? *Default: yes.*
- **QLD6. Loudness over time:**
  - the gain is fixed by the first 8 s;
  - after 8 s, a rider with 2 s look-ahead falls ≤ 6 dB/s and rises ≤ 1 dB/s, never above that gain;
  - the swell is limited to ±6 dB;
  - full playback is trimmed by a fixed -3 dB.
  *Default: yes.*
- **QLD7. Late failures:** a tile failing a check only after 8 s keeps its place with a ⚠ badge and the time? *Default: badge, not replace.*
- **QLD8. Order:** build after A2, with no worker dependency (workers Later)? *Default: yes.*
- **QLD9. Locks:** LONG cannot be locked outside Long drones (the category wins there)? *Default: not lockable.*
- **QLD10. Wait:** a ~1 s "rendering…" wait before Play full is acceptable in the MVP? *Default: yes.*
- **QLD11. Sustain:** long drones hold to their full length by default (gate = length − release), with no gene for it? *Default: yes.*
