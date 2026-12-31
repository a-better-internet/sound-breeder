# Proposal: 20 s preview for Extended drones (draft)

User request (2026-12-31): "make it so you can have a longer 20 second preview on extended drone mode".

## 1. What exists today
- Every long drone (Long and Extended) is **bred, safety-checked and stored on its first 8 s** (the excerpt, LD-D5, `EXCERPT_LEN`).
- **Hover / 1-9 plays 3 s** of that excerpt (`PREVIEW_SEC`, A-AC8: "long tiles preview ≤ 3 s on hover"). Play all plays 1.5 s per tile.
- **Play full** renders the whole sound (≈ 3.7 s for 2:00) with the streaming safety (`safetyLong`), which keeps the excerpt's gain and limiter state, then rides the level from 8 s on.

## 2. Two ways to get 20 s

**Option A (recommended): a 20 s preview rendered on top of the 8 s excerpt.** Breeding, the excerpt and codes do not change.
- **Rendering:** for an Extended tile, the preview is the full sound's first 20 s: the same `renderGen` stopped at 20 s plus a margin, through `safetyLong`, sliced like Play full. This takes about 0.6 s per tile.
- **Exactness:** the rider in `safetyLong` looks ahead (its fall limit runs backwards), so a prefix render can differ from the full sound in its last seconds. The margin is 4 s, and the preview plays the first 20 s of that render. If the full sound is already cached, its first 20 s are used instead.
  - Either way the audio is normalised and limited (CLAUDE.md).
  - The test checks that the preview matches the full sound's first 20 s within −60 dB.
- **Pre-rendering:** after a grid is ready, previews are pre-rendered in the idle time for the 9 Extended tiles, in slot order. That is about 5 s of sliced background work, and it stops as soon as a breed starts. Hovering a tile whose preview isn't ready plays its 8 s excerpt at once; the preview takes over on the next hover.
- **Memory:** 20 s is 3.84 MB, so 9 tiles take ≈ 35 MB. These go in their own `PREVIEW_CACHE` (budget 36 MB, current grid only, cleared when the grid changes), on top of `LONG_CACHE`'s 48 MB.
- **Cost:** none to breed speed. A preview starts in ≤ 100 ms once it is ready.

**Option B: breed Extended drones on a 20 s excerpt.** Every Extended candidate is rendered and safety-checked for 20 s.
- **Simpler:** hover just plays more of the excerpt.
- **Cost:**
  - breeds get about 2.5× slower in this category (today's Long-drones median is 2.7 s, so about 6-7 s);
  - more breeds would fall back to the default sound;
  - the 2:00 render changes, because the excerpt's gain is measured over 20 s, not 8 s. This is allowed now, because no SB4 fixture has shipped yet, but it is a codec-adjacent change.
- **Not recommended.**

## 3. Proposed decisions (Option A)
- **EP-D1 Scope:** Extended drones only. Long drones keep the 3 s hover. *(QEP1)*
- **EP-D2 What plays:** in Extended drones, hover / 1-9 plays up to 20 s of the preview. Moving off the tile, or pressing Esc, stops it as today. Play all stays at 1.5 s per tile. *(QEP2)*
- **EP-D3 Rendering:** as Option A above. The preview is a cache entry derived from the code, never stored in the genome; codes are unchanged.
- **EP-D4 Label:** the tile badge reads "long 2:00 · 20 s preview" once the preview is ready. Until then it reads "long 2:00 · preview rendering…", and the tooltip says so.
- **EP-D5 A-AC8 exception:** Extended drones are exempt from "≤ 3 s on hover". Their median grid listening time becomes ≤ 180 s, by the user's choice.
- **EP-D6 Safety:** the preview passes the same checks as the full sound's first 20 s. A late failure between 8 and 20 s shows the same ⚠ badge the full sound would.

## 4. Acceptance criteria
- **EP-AC1:** in Extended drones, hovering a tile whose preview is ready plays 20 s (±0.05 s), starting ≤ 100 ms after the hover delay. It is normalised and limited: |s| ≤ 0.891, finite.
- **EP-AC2:** the preview matches the first 20 s of `renderFull` within −60 dB RMS difference. It is identical when the full sound is cached.
- **EP-AC3:** pre-rendering 9 previews: no main-thread task > 50 ms; a breed started during it is not delayed by more than 50 ms; `PREVIEW_CACHE` ≤ 36 MB.
- **EP-AC4:** Long drones and every other category are unchanged:
  - hover is 3 s;
  - seeded grids match `tests/fixtures/ld-seeded.json`;
  - the SB1-SB3 fixtures are exact.
- **EP-AC5:** the badge, tooltip and help overlay describe the 20 s preview. No console errors.

## 5. Questions for the user
- **QEP1** Extended drones only, or Long drones too? *Default: Extended only.*
- **QEP2** Should hover / 1-9 play the 20 s, or should hover stay 3 s and a separate "Preview 20 s" button (and key) play the 20 s? *Default: hover plays 20 s.*
- **QEP3** Option A (render on top, breed speed kept) or Option B (breed on 20 s, slower breeds)? *Default: A.*

## 6. Revisions after critique (binding; supersede §2-§4 where they differ)
The critique (2026-12-31) found Option A feasible but under-specified: no hover-stop rule, no queue or cancel rule, a false ⚠ claim, about 200 MB of allocation churn, a click at 20 s, and an unclear scope. Option B is withdrawn: changing the excerpt would change the samples of already-built SB4 codes. **Recommended now: render on hover, hand off at 8 s.**
- **EP-D1' Scope:** applies to any tile whose genome has `lg.ext` on (90 or 120 s), in any category. Every other tile is unchanged (3 s hover).
- **EP-D2' Playback:**
  - **Start:** hover or 1-9 starts the exact 8 s excerpt at once, as now. Only that tile's first 24 s then render in slices (≈ 0.6-0.8 s), and samples 8-20 s are scheduled to start exactly at 8 s on the same clock (SPEC 6.9.5's "seamless hand-off"). The total is 20 s with a 20 ms end fade. If the render misses 8 s, the excerpt fades out over 20 ms and the rest starts with a 20 ms fade-in.
  - **Level:** it uses Play full's −3 dB trim.
  - **Stopping:** it plays on after the pointer leaves (D21). Esc, Stop, another tile, a breed or Play full stop it, and the tooltip says "Esc stops".
  - **Unchanged:** Play all stays 1.5 s per tile, and the tree and node-card Play stay as now.
- **EP-D3' One long render at a time:**
  - a preview job is aborted between slices by any of: another hover, Play full, export, a breed, a grid change, or Autopilot;
  - Play full and export never wait behind a preview;
  - nothing is pre-rendered in the background;
  - previews reuse one scratch buffer and keep a `slice()` copy of 20 s (3.84 MB).
  - A `PREVIEW_CACHE` keeps the last 3 previews (≤ 12 MB). If the full sound is cached, its first 20 s are used instead.
  - If the excerpt was evicted, it is re-rendered with `renderCodeSliced`.
- **EP-D4' Safety:** samples 8-20 s go through `safetyLong` like the full sound (normalised and limited). A preview never writes `n.late`; only the full render does.
- **EP-D5' A-AC8, A-D16, goal 2, LD-D9 and LD-AC10 amended:** tiles with `lg.ext` on play ≤ 20.0 s on hover and 1-9, and are left out of the 30 s grid-listening sum. The `b-long` tooltip and the help overlay say "hover plays 20 s".
- **EP-D6' UI:**
  - while the 20 s plays, the waveform label reads "first 20 s of 2:00", with a thin position marker;
  - the tile's `aria-label` names the 20 s preview;
  - there is no "rendering" badge.
- **EP-AC1':** hovering an `lg.ext` tile plays 20.0 s (±0.05 s). Hash equality across the hand-off: excerpt + continuation = the first 20 s of `renderFull`, sample-exact when the render is on time. It is tested on forced cases (swell ±6, cutTo ±3, rise and arch, 90 and 120 s). No click: the last 20 ms ramp to 0. |s| ≤ 0.891.
- **EP-AC2':** no main-thread task > 50 ms during a preview. No preview slice runs after a breed or Play full starts, and Play full pressed during a preview starts within one slice. Heap growth ≤ 20 MB per preview, and `PREVIEW_CACHE` ≤ 12 MB.
- **EP-AC3':** tiles without `lg.ext` are unchanged:
  - hover is 3 s;
  - `ld-seeded.json` grids match;
  - the SB1-SB3 fixtures are exact.
- **EP-AC4':** tooltip, help and aria text updated; no console errors.
- **Questions now:**
  - **QEP1** Should it also apply to Long drones? *Default: no.* At 15-20 s the end fade falls inside the preview, and Long drones run up to 60 s.
  - **QEP2** Should hover play the 20 s, or should hover stay 3 s and a separate "Preview 20 s" button and key play it? *Default: hover.*
  - **QEP3** Should leaving the tile stop the 20 s, or should it play on until Esc, Stop or another tile? *Default: plays on* (today's rule).
