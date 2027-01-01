# Sound Breeder: specification

Status: **approved by the user with all proposed defaults** (2026-12-29). Source brief: `docs/BRIEF.md`. Where this file and the brief differ, this file wins.

## 1. Goals
1. Taste is the only skill needed: listen, pick, breed. Parameters are optional (inspector).
2. Fast generations: hear nine tiles, choose and breed in under 30 s; breed-to-playable in under 1 s.
3. Nothing is ever lost: every sound shown in a grid stays in the family tree and can be revived and bred. (Narrower than the brief's "every sound that has existed": candidates rejected by safety or diversity checks are never shown and are not kept.)
4. Tiny shareable sounds: a versioned genome code recreates the exact same samples in the same browser engine, and a near-identical sound in other engines (D2).
5. One self-contained `index.html`, offline, from `file://`, no dependencies (see CLAUDE.md).

## 2. Prototype scope
| Milestone | In first prototype? | Notes |
|---|---|---|
| M1 Genome | Yes | Gene table, JS synth, safety pipeline, random grid, hover/keyboard audition. |
| M2 Evolve | Yes | Pick 1-4, three crossover modes, mutation, carry-over, undo/redo. |
| M3 Tree | Yes | Canvas tree, revive/branch, IndexedDB persistence, sessions. |
| M4 Steering | Yes | Stars, bans, locks, immigrant, categories, basic inspector (hand edits). |
| M5 Share | Yes, simplified | WAV export, genome codes (copy/paste/URL hash), lineage JSON, Autopilot by feature distance only. |
| M6 Grow | **Deferred** | Variable structure breaks the fixed code format, crossover and features; needs its own spec once M1-M5 feel right. |

Also deferred: picking parents from different generations at once, stereo, MIDI, sequences, shared sessions, Web Worker rendering, oversampling. Build in milestone order; each milestone's ACs must pass before the next starts.

## 3. Decisions

### Engine
**D1. Rendering is our own JS DSP loop, not Web Audio nodes inside OfflineAudioContext.** Mono Float32, 48 000 Hz, at most 3.0 s (144 000 samples), Float64 internal maths. Rendering stops early once the gate has ended and the amp envelope, comb and delay tails are all below -70 dB (saves time on short sounds); a long drone tail is cut at 3.0 s by the fade-out. AudioBuffers for playback are created explicitly at 48 000 Hz whatever the AudioContext rate. *Reason:* the brief wants "exact same sound anywhere"; Web Audio node implementations (BiquadFilter, oscillators, resampling) differ across browsers and versions, while a JS loop is bit-exact in a given JS engine and near-identical across engines. A JS loop is also fast (~10-30 ms per sound). OfflineAudioContext is used only to decode reference files. (Open question Q1.)

**D2. Determinism.** Render input is only the quantised genome and its seed. All render randomness comes from `mulberry32(seed)` instances created per render (separate streams: noise, S&H LFO, start phases). No `Math.random`, `Date` or global state in the render path. Oscillators use a 4096-point sine table with linear interpolation. *Guarantee:* bit-exact in the same JS engine (verified by hash); near-identical across engines, because `tan`, `tanh`, `exp` and `pow` can differ in the last bit between engines (JavaScriptCore uses the system maths library).

**D3. Gene values are quantised to 16 bits (0..65535) everywhere.** The genome is a `Uint16Array(43)`; every breeding operation quantises its result before it is stored or rendered. *Reason:* the code then round-trips exactly, and 16 bits leaves small mutations and blends unaffected by rounding. Gene value g = q/65535. (Open question Q2: 8-bit would halve code length.)

**D4. Gene table (43 genes, 10 modules).** Curves: `lin(a,b)` = a+g(b-a); `exp(a,b)` = a(b/a)^g; `pow2(b)` = b*g^2 (bias towards 0); `bip(a)` = a(2g-1)^3 (fine control near the centre); `disc[n]` = bin floor(g*n), clamped to n-1.

| # | id | module | curve | mapped range / values |
|---|---|---|---|---|
| 0 | o1.wave | OSC1 | lin | 0..3: sine→tri→saw→square, crossfade between neighbours |
| 1 | o1.pitch | OSC1 | exp | 30..4000 Hz |
| 2 | o1.fmRatio | OSC1 | disc[16] | 0.25,0.5,1,1.5,2,2.5,3,3.5,4,5,6,7,1.414,2.76,3.14,4.83 |
| 3 | o1.fmDepth | OSC1 | pow2 | index 0..12 (sine modulator at ratio×pitch, phase modulation) |
| 4 | o1.level | OSC1 | lin | 0..1 |
| 5 | o2.wave | OSC2 | lin | as o1.wave |
| 6 | o2.interval | OSC2 | bip | ±24 semitones relative to o1.pitch (cubic: mostly near unison/detune) |
| 7 | o2.fmRatio | OSC2 | disc[16] | as o1.fmRatio |
| 8 | o2.fmDepth | OSC2 | pow2 | 0..12 |
| 9 | o2.level | OSC2 | lin | 0..1 |
| 10 | ns.level | NOISE | pow2 | 0..1 |
| 11 | ns.tone | NOISE | exp | one-pole lowpass 200..20000 Hz on white noise |
| 12 | ns.decay | NOISE | exp | 5 ms..3 s noise-only envelope (multiplies amp env) |
| 13 | fl.type | FILTER | disc[3] | LP, BP, HP (TPT state-variable filter) |
| 14 | fl.cutoff | FILTER | exp | 40..18000 Hz |
| 15 | fl.reso | FILTER | exp | Q 0.5..18 |
| 16 | fl.envAmt | FILTER | bip | ±6 octaves |
| 17 | fl.envDecay | FILTER | exp | 5 ms..2 s |
| 18 | am.attack | AMP | exp | 0.5 ms..1.5 s (linear rise) |
| 19 | am.hold | AMP | exp | 5 ms..1.5 s gate length after attack |
| 20 | am.decay | AMP | exp | 10 ms..3 s (exponential, -60 dB at stated time) |
| 21 | am.sustain | AMP | lin | 0..1 |
| 22 | am.release | AMP | exp | 10 ms..2 s after gate end |
| 23 | pe.amount | PENV | bip | ±48 semitones start offset, decaying to 0 |
| 24 | pe.time | PENV | exp | 2 ms..2 s |
| 25 | pe.shape | PENV | lin | 0 exponential … 1 linear |
| 26 | dr.type | DRIVE | disc[3] | soft (tanh), hard clip, wavefold |
| 27 | dr.drive | DRIVE | lin | 0..36 dB pre-gain |
| 28 | dr.mix | DRIVE | lin | 0..1 dry/wet |
| 29 | cb.freq | SPACE | exp | 40..4000 Hz feedback comb (fractional delay) |
| 30 | cb.feedback | SPACE | lin | -0.95..0.95 |
| 31 | cb.mix | SPACE | pow2 | 0..1 |
| 32 | dl.time | SPACE | exp | 10..600 ms |
| 33 | dl.feedback | SPACE | lin | 0..0.85 (6 kHz one-pole LP in loop) |
| 34 | dl.mix | SPACE | pow2 | 0..0.7 |
| 35 | l1.rate | LFO1 | exp | 0.1..40 Hz |
| 36 | l1.depth | LFO1 | pow2 | 0..1 (pitch ±12 st, cutoff ±4 oct, amp 0-100 % tremolo, FM index ±100 %) |
| 37 | l1.target | LFO1 | disc[4] | pitch, cutoff, amp, FM depth (both oscillators) |
| 38 | l1.shape | LFO1 | disc[4] | sine, triangle, square, sample-and-hold (seeded) |
| 39-42 | l2.rate, l2.depth, l2.target, l2.shape | LFO2 | as LFO1 | as LFO1 |

Signal chain: (osc1 + osc2 + noise×noiseEnv) → filter (cutoff × 2^(envAmt·fenv + LFO)) → drive → × amp env → comb → delay → DC blocker (20 Hz HP) → safety (D9). Saw and square use polyBLEP; aliasing from FM and drive is accepted for the prototype. Pitch envelope and pitch LFO affect both oscillators. Cutoff is clamped to 20 Hz..0.45·sr.

**D5. Modules vs lock groups.** Crossover modules are the 10 in D4 (OSC1, OSC2, NOISE, FILTER, AMP, PENV, DRIVE, SPACE, LFO1, LFO2). Lock groups are what users think in, so they differ slightly:
PITCH (1, 6) · OSC1 timbre (0, 2-4) · OSC2 timbre (5, 7-9) · NOISE (10-12) · FILTER (13-17) · ATTACK (18) · ENVELOPE (19-22) · PITCH ENV (23-25) · DRIVE (26-28) · SPACE (29-34) · MOVEMENT (35-42).

**D6. Tile colour.** hue = (o1.wave·40 + fl.cutoff·160 + ns.level·100 + o1.fmDepth·60) mod 360; waveform stroke `hsl(h 60% 65%)`, tile tint same hue at 14 % alpha over `#262238`. State is never colour-only.

### Categories
**D7. Categories restrict normalised gene values, not the mapping.** Each category is a list of [lo, hi] ranges on g. Random genomes (generation 0, immigrants, "New random") are drawn uniformly inside the ranges; children are clamped into them after mutation (reflect at bounds). Parents are never altered. Choosing "Anything" removes all clamps except the Anything baseline. *Reason:* genome codes stay category-independent; the category is stored as node metadata only. (Open question Q4.) *Amended 2027-01-01 (CL-D1'):* children, immigrants and the default are fitted to the category's length: `gl.maxLen` always, and in Drums, UI blips, Impacts and Plucks also hold, sustain, decay and release, even when their group is locked.

Baseline (applies to every category unless overridden): fl.reso [0,0.85], cb.feedback [0.1,0.9], dl.feedback [0,0.8], dr.drive [0,0.6], o1.pitch [0,0.8], o1.fmDepth [0,0.7], o2.fmDepth [0,0.7]; everything else [0,1]. *Reason:* the full ranges (4 kHz saw fundamentals, FM index 12, +36 dB drive) make "Anything" grids shrill; the inspector can still reach the full range.

**Precedence:** lock > category clamp. A locked group is copied from the primary parent even if it lies outside the current category's range; inspector edits are never clamped.

| Category | Overrides (g ranges) |
|---|---|
| Impacts | am.attack [0,0.2], am.hold [0,0.35], am.sustain [0,0.2], am.decay [0.25,0.8], am.release [0.2,0.6], ns.level [0.3,1], ns.decay [0.1,0.6], o1.pitch [0.05,0.55], pe.amount [0.15,0.5], pe.time [0.1,0.5], l1.depth [0,0.3], l2.depth [0,0.3] |
| Drones | am.attack [0.6,1], am.hold [0.85,1], am.sustain [0.6,1], am.release [0.6,1], o1.pitch [0.05,0.5], ns.level [0,0.4], pe.amount [0.45,0.55], l1.rate [0,0.55] |
| UI blips | am.attack [0,0.3], am.hold [0,0.4], am.decay [0.1,0.55], am.sustain [0,0.3], am.release [0.1,0.45], o1.pitch [0.5,0.9], ns.level [0,0.25], o1.fmDepth [0,0.5], o2.fmDepth [0,0.5], dr.drive [0,0.3], cb.mix [0,0.3], dl.mix [0,0.3], dl.feedback [0,0.4], pe.amount [0.3,0.7] |
| Whooshes | ns.level [0.6,1], o1.level [0,0.4], o2.level [0,0.4], am.attack [0.55,0.9], am.hold [0.4,0.8], am.release [0.5,0.85], ns.decay [0.7,1], fl.type [0,0.66] (LP/BP), fl.reso [0.3,0.8], l1.target [0.25,0.49] (cutoff), l1.rate [0.1,0.45], l1.depth [0.5,1] |
| Alarms | o1.pitch [0.55,0.85], o1.wave [0.3,1], am.attack [0,0.3], am.hold [0.8,1], am.sustain [0.7,1], ns.level [0,0.15], l1.target [0,0.24] (pitch), l1.shape [0,0.74], l1.rate [0.4,0.78], l1.depth [0.5,1] |
| Creatures | o1.pitch [0.15,0.6], fl.type [0.34,0.66] (BP), fl.reso [0.5,0.85], o1.fmDepth [0.2,0.7], l2.shape [0.75,1] (S&H), l2.target [0,0.49], l2.rate [0.45,0.8], l2.depth [0.3,0.8], dr.mix [0.2,0.8], am.attack [0.2,0.6], am.hold [0.3,0.75] |
| Anything | baseline only (default category) |

### Genome code
**D8. Code format `SB1-<base64url>`** (no padding). Payload bytes: `[43]` gene count (1 byte) · 43 × uint16 big-endian · seed uint32 BE · Fletcher-16 checksum of all preceding bytes (2 bytes) = 93 bytes → 128 characters including the prefix. Decoding ignores surrounding whitespace and fails with a clear message for: missing/unknown prefix ("Not a Sound Breeder code"), `SB2`+ ("Made by a newer Sound Breeder (SB2)"), wrong length or gene count, checksum mismatch ("Code is damaged or incomplete"). Every future format bumps the prefix and keeps an SB1 decoder. A node's canonical stored form is its code string.

### Safety pipeline
**D9. Every render passes these steps before it can be played, drawn or exported:**
1. Reject if any sample is non-finite or |raw peak| > 1000.
2. DC blocker (20 Hz one-pole high-pass), then a 1 ms fade-in. (The 20 ms fade-out is applied in step 6, after trimming.)
3. Loudness = maximum over 100 ms windows (25 ms hop) of the BS.1770 K-weighted mean square, in dB. K-weighting at 48 kHz: shelf b=[1.53512485958697, -2.69169618940638, 1.19839281085285], a=[1, -1.69065929318241, 0.73248077421585]; high-pass b=[1,-2,1], a=[1, -1.99004745483398, 0.99007225036621].
4. Normalise to **-18 dB** (K-weighted, short-term). Reject if the needed gain is > +30 dB (near-silence; also catches "constant DC", which the DC blocker turns to silence).
5. Look-ahead peak limiter: ceiling **-1 dBFS (0.891)**, 2 ms look-ahead with linear attack across it, 80 ms release; then a hard clamp at the ceiling as a last guard. Reject as `overlimited` (the brief's "heavy clipping": the sound only reaches -18 dB by being crushed) if gain reduction exceeds 6 dB on more than 10 % of samples above -40 dB. The builder checks this rule against M1 data so sharp impacts are not rejected wholesale, and records any threshold change in the decision log.
6. Trim trailing audio below -60 dB re peak; length floor 0.3 s, ceiling 3.0 s; apply the 20 ms fade-out at the new end. Reject if the part above -40 dB re peak is shorter than 30 ms (a click).
7. Reject if the energy-weighted spectral centroid is above 8 kHz (piercing) or more than 50 % of energy is below 40 Hz (rumble).

Loudness in AC1.3 is measured on the final buffer (after limiting and trimming). Rejected candidates are re-rolled (D14) and never enter the tree. **User-supplied genomes** (pasted codes, `#SB1-` URLs, inspector edits, lineage imports) are never rejected: they always render through steps 2-6, normalised and limited, and show a ⚠ badge with the reason if a check failed. *Reason:* a code must always recreate its sound. *Reason:* the brief's "trim to 1-3 s" is relaxed so UI blips are not padded with silence; long tails stay up to 3 s.

**D10. Live output guard.** One voice at a time: source → voice gain (for fades) → user volume gain (default 0.7, max 1.0) → destination. No DynamicsCompressorNode: every buffer is already limited to -1 dBFS, and the compressor's soft knee and automatic make-up gain would colour the sound. Starting a new sound fades the previous one out over 5 ms.

**D11. Audio unlock.** Rendering needs no AudioContext (D1), so generation 0 renders and draws on load. The AudioContext is created on the first `pointerdown`/`keydown`. Until then a non-blocking banner says "Click or press any key to enable sound"; that first click does not pick a tile. Hover does nothing audible before unlock and logs no errors. *Amended 2027-01-01 (DL-D1'):* a first click on a tile's WAV or Code button goes through, because neither picks nor plays.

### Features and distances
**D12. Feature vector (28 numbers), computed once per accepted render and cached on the node.** Frames: 1024-point Hann FFT, hop 512, on the normalised sound.
- Envelope (11): RMS dB relative to peak in slices bounded at 0, 10, 25, 50, 100, 200, 400, 700, 1100, 1600, 2200, 3000 ms; clipped to [-60, 0], divided by 60 (silence past the end = -60).
- Spectrum (12): energy-weighted mean log band energies, 12 log-spaced bands 50 Hz..16 kHz, dB relative to total, clipped to [-60, 0] / 60.
- Scalars (5, weight 0.5 each): log2 centroid / 14, centroid change (late half - early half, octaves / 4), mean spectral flatness, zero-crossing rate × 10, attack time (to peak) log10(ms)/3.
Distance = weighted Euclidean. The builder computes the median pairwise distance **M** of 200 random "Anything" sounds (fixed test seed) once, hard-codes it as `FEATURE_MEDIAN`, and records the value in the decision log. Thresholds are multiples of M: `TILE_MIN_DIST = 0.08·M`, `BAN_RADIUS = 0.30·M`, similarity = 100·exp(-d/M) %. *Reason:* one perceptual measure for diversity, bans and Autopilot; gene distance misses silent genes (e.g. noise tone when noise level is 0).

### Breeding
**D13. Generation composition (always 9 tiles).** Slots 1..k: the k picked parents (1-4) carried over unchanged, in pick order. Last slot: one immigrant if the toggle is on (default on). The rest are children. Tiles show a "parent" / "new" label. *Amended 2027-01-01 (CL-D2'):* a picked parent that doesn't fit the breed's category (CL-D0) is used for its genes but not carried; its slot gets a child. Import is exempt.

**D14. Candidate loop per child slot, with hard budgets.** Make a candidate (D15-D17), render, run safety, then check distances: to every ban ≥ BAN_RADIUS, and to every *child or immigrant* already placed in this grid ≥ TILE_MIN_DIST. Children are not compared with the carried-over parents: at low adventurousness they are meant to sit close to them. Each slot gets **8 tries in all**, shared between safety and distance failures. The best try is kept if none passes all checks: the highest minimum distance among safe tries. If no try was safe, an immigrant is tried 4 times, then a built-in safe default genome. A whole breed has a **budget of 45 renders**; once it is spent, every remaining slot takes its first safe candidate, or the default genome. Each fallback is counted in `__SB.state().lastBreed.fallbacks`. Rendering yields to the browser between candidates, tiles appear as they finish, and Breed is disabled until the grid is complete. Every loop in the engine has an explicit cap. The breeding RNG is `mulberry32`, seeded from `Math.random` at boot or from the URL `?testseed=N` (tests). Breeding randomness is not part of the genome.

**D15. Parent weights.** weight = 1 + stars (0-3 stars → 1-4). Starring an unpicked tile picks it; if 4 are already picked, it shows the "Up to 4 parents" note and does not star. Unpicking clears its stars. The primary parent = highest weight, ties to the earliest pick.

**D16. Crossover modes (default: Module).**
- Uniform: each gene from a parent chosen with probability ∝ weight.
- Module: each of the 10 modules from one parent chosen ∝ weight.
- Blend: per child, α_i = weight_i·(0.25 + u_i), normalised; continuous genes = Σ α_i·g_i in *normalised* space (curves make that perceptually even); disc genes from a parent chosen ∝ α.
- One parent: the child is a copy, then mutated.
- Seed: from the parent that supplied the NOISE module (Module), else a parent ∝ weight; replaced with a fresh seed with probability 0.1·adventurousness.

**D17. Mutation**, adventurousness a ∈ [0,1] (default 0.35, step 0.05): σ = 0.005 + 0.12·a^1.5. Each unlocked continuous gene: with p = 0.25 + 0.5a add N(0, σ); independently, with p = 0.02 + 0.08a jump to uniform within its category range. Disc genes only change by a jump (p doubled) to a different bin; a disc gene whose category range holds only one bin is skipped. Reflect at range bounds, then quantise. If no gene changed, force one N(0, max(σ, 0.02)) nudge on a random unlocked continuous gene; if there is none, the child stays an unchanged copy (no further loop).

**D18. Locks.** Locked groups (D5) are copied from the primary parent into every child after crossover and are never mutated. Locks also apply to immigrants when a parent exists (the whole generation shares the locked part). Locks persist in session settings; locking everything shows "All groups locked: children will equal the parent" and disables Breed. *Amended 2027-01-01:* the category's length rules (CL-D1') override locks, as LONG and `lg.ext` already do (LD-D1, ED-D1).

**D19. Bans.** Right-click, ban button or X on a tile. A banned tile cannot be picked (banning unpicks). Bans are session-wide and apply to all later breeding (most recent 200 used). Unban via the tile or tree node card.

**D20. Undo/redo covers grid-changing actions only:** breed, new random, open generation, breed from tree node, autopilot run (one step), inspector commit, code import. Undo shows the previous grid with its picks and stars; the abandoned generation stays in the tree. Redo stack is in memory; the undo chain is the persisted `prevGenId` links, except that an autopilot run's last generation stores `undoTo` = the generation before the run, and undo follows `undoTo` when it is set. Picks, stars, bans, favourites and settings are not undo steps (each is one click to reverse). *Amended 2027-01-01 (CL-D3'):* each generation stores its category; undo, redo and open restore it in the dropdown.

### UI and interaction
**D21. Audition.** Pointer resting on a tile for 60 ms plays it (sweeping across tiles does not fire a burst). Moving to another tile switches; leaving lets it finish. Click on the tile body toggles pick and does not restart playback. Every tile also has visible buttons: pick (checkbox), stars (cycles 0-3), ban, favourite, copy code, and a mini waveform. Touch is not a target for the first prototype, but tap plays and the pick button picks. Max 4 picks; a 5th shows an inline note "Up to 4 parents".

**D22. Keyboard map** (ignored while typing in inputs; uses `event.code` so Shift+digits work on all layouts): *Added 2027-01-01:* `W` downloads the focused tile as WAV.
`1`-`9` play tile and focus it · `Shift+1`-`9` pick/unpick · `Enter` pick focused · `S` cycle stars · `X` ban · `F` favourite · `Space` breed · `N` new random generation · `P` play all (1-9 in order, each capped at 1.5 s, 150 ms gaps) · `R` replay focused · `Esc` stop sound / close overlay / stop Autopilot · `Ctrl/Cmd+Z` undo · `Ctrl/Cmd+Shift+Z` or `Ctrl+Y` redo · `[` `]` adventurousness ∓0.05 · `M` cycle crossover mode · `I` immigrant toggle · `T` tree full screen · `E` inspector · `?` help overlay (matched on `event.key`, the only key not matched on `event.code`). Space is handled globally (prevents default) except in text fields, selects and sliders.

**D23. Layout.** Header: title, generation counter "Gen N", Breed, Undo, Redo, New random, Session menu, volume, help. Grid 3×3 top-left; right panel: adventurousness slider, crossover segmented control, immigrant toggle, category select, lock toggles (11, each with lock icon + label), favourites list, reference/Autopilot block. Tree along the bottom (~30 % height), expandable to full screen. Inspector is a drawer from the right.

**D24. Inspector (basic).** The focused sound's 43 genes as sliders grouped by module, showing mapped value + unit. Edits re-render a draft (debounced 150 ms) playable with R. "Keep edit" creates a node `origin:'edited'` whose parent is the source, swaps it into the current grid slot (one undo step) and marks it with a pencil in the tree. "Discard" reverts.

### Tree
**D25. Tree rows = lineage depth**, not time: depth(child) = max depth(parents) + 1; random/imported roots have depth 0. A branch from gen 3 adds nodes to row 4 next to the original gen 4. Carried-over parents are drawn once, in their birth row. The header counter shows the depth of the current grid, labelled "Gen N" with the tooltip "lineage depth", so it is not a count of breeds. *Reason:* keeps edges short and shows families; chronology is in the undo chain. (Open question Q3.)

**D26. Tree layout and rendering.** Canvas; row height 28 px and min node spacing 14 px at zoom 1; nodes are 5 px dots in genome hue. A new node's x = mean x of its parents (roots: next free x in row 0), then nodes in the row are pushed right of their neighbours to keep spacing. **Placed nodes never move**, so the tree stays stable while it grows. Edges parent→child at 35 % alpha; the path from the current grid back to roots is drawn in accent `#7c5cd6`; nodes not on any shown grid since the last 3 breeds are drawn at 60 % alpha. Markers: favourite = gold star, banned = red ✕, edited = pencil, immigrant = ring, autopilot generation = small "A". Wheel/pinch zoom 0.2-4×, drag to pan, buttons Fit / Follow latest (on by default) / Full screen. Draws only visible nodes; must stay smooth at 5 000 nodes (tested with synthetic nodes). Hover shows a tooltip (depth, origin, code prefix). Click plays and selects a node; the node card has: Play, Breed from this (new generation: node as sole parent), Open its generation (shows its birth grid for picking: revive), Favourite, Ban/Unban, Copy code, Export WAV.

### Storage and export
**D27. IndexedDB `sound-breeder`, version 1.** Stores:
- `sessions` {id, name, created, updated, settings {adventurousness, mode, immigrant, category, locks[], volume}, currentGenId, bans[nodeId]}
- `nodes` {id, sessionId, code, parents[nodeId], depth, birthGenId, origin: random|child|immigrant|edited|import|autopilot|default, category, fav, banned, x (tree), features Float32Array(28), created}; index on sessionId
- `generations` {id, sessionId, depth, prevGenId, members[9 nodeId], picks[nodeId], stars {nodeId: n}, mode, adventurousness, autopilot bool, created}; index on sessionId
Writes happen in one transaction per generation; settings writes debounced 500 ms. Rendered buffers are not stored; an in-memory LRU keeps 300. If IndexedDB is unavailable, the app runs from memory and shows "Not saving: storage unavailable". The last open session id lives in `localStorage`. Sessions: New and switch only in the first prototype (rename and delete are deferred).

**D28. Export/import.** *Amended 2027-01-01 (DL-D2'):* WAV names are `sound-breeder-<category>-<8-hex FNV-1a of the code>.wav`, with `fav-NN-` before them in the ZIP. Lineage export keeps each node's and generation's category.
- Code: copy button on tiles and node cards; a "Paste code" field imports a sound as an `import` root and opens a generation with it in slot 1 and 8 mutants (one undo step). `index.html#SB1-…` loads the code the same way on boot.
- WAV: 16-bit PCM, 48 kHz, mono, the exact normalised and limited buffer (TPDF dither off for determinism). "Export favourites" downloads one store-only ZIP (hand-written, ~60 lines) with one WAV per favourite plus `codes.txt`.
- Lineage JSON: `{format:"sound-breeder-lineage", version:1, exported, session, nodes:[{id, code, parents, depth, origin, fav, banned}], generations:[…]}` (no features; they are recomputed on import). Export the whole session (node-plus-ancestors export is deferred). Importing JSON creates a new session; invalid files get an in-page error.

### Autopilot (simplified M5)
**D29.** Reference: drag a file onto the page or use "Load reference". Decode with `OfflineAudioContext(1, 144000, 48000).decodeAudioData` (resamples), mix to mono, trim leading silence below -50 dB, keep the first 3 s, run steps 2-6 of D9, compute features. The reference is shown as a "Target" card with a play button; tiles then show similarity %. Run: start parents = current picks, or the 2 most similar tiles if none are picked. Each generation: breed with current settings (locks, bans, category, immigrant respected), pick the 2 most similar tiles (best 3★, second 1★) and continue. Defaults: 25 generations (range 5-200). Autopilot breeds with the same per-breed render budget (D14), and each grid is drawn before the next breed starts. Stop on Stop/`Esc`, on reaching the count, or after 8 generations without improvement in best similarity. The grid and tree update every generation; generations are flagged `autopilot`; the whole run is one undo step. The reference is kept in memory only (not persisted, not in JSON).

### Testability
**D30.** `window.__SB` exposes read-only helpers for Playwright: `encode(genome, seed)`, `decode(code)`, `render(code) → {samples, rejected, reason}`, `features(code)`, `hash(samples)` (FNV-1a over the Float32 bytes), `state()` (current gen, picks, settings), `breed()`, `safety(samples)` (run D9 on a raw buffer) and `setTestFlags({noMutation})`. No other globals.

## 4. Acceptance criteria
Global (checked at every milestone)
- **AC0.1** Only `index.html` (with docs). Loading it from `file://` in headless Chromium makes no network requests (Playwright request log has only the file URL) and logs no console errors or warnings across all AC scripts.
- **AC0.2** Script sections appear in the CLAUDE.md order with section comments; no `Math.random` in the render/analysis sections (grep).
- **AC0.3** Colours, fonts, radii and spacing match CLAUDE.md visual rules; focus outlines visible; text contrast ≥ 4.5:1; transitions ≤ 150 ms and disabled under `prefers-reduced-motion`.
- **AC0.4** Every action in D22 has a visible control with its shortcut in the tooltip; `?` opens a help overlay listing all shortcuts; no `alert`/`prompt`/`confirm` calls.

M1 Genome
- **AC1.1** The gene table in code matches D4 (43 genes, ids, modules, curves, ranges).
- **AC1.2** Rendering the same code twice, and after a page reload, gives identical `hash(samples)`.
- **AC1.3** For 200 random genomes per category (with `?testseed=1`), every accepted render has peak ≤ 0.891, no non-finite samples, length 0.3-3.0 s, and at least 95 % have short-term K-weighted loudness within ±1 dB of -18 dB.
- **AC1.4** A silent genome (all levels 0) is rejected as `silence`; a raw buffer with constant DC fed through the safety pipeline (via `__SB`) is rejected as `silence`; maximally driven bright noise is rejected as `clipping` or `piercing`; a grid slot still fills when its candidates are rejected.
- **AC1.5** On load, generation 0 shows 9 tiles, each with a waveform thumbnail and genome hue, within 1 s. Over 20 test seeds, at most 1 % of tile pairs are closer than TILE_MIN_DIST, and the fallback counter is accurate.
- **AC1.8** Every engine loop terminates: across 500 scripted breeds over all categories, modes, a ∈ {0, 0.35, 1} and every lock combination including "all but one group", no breed exceeds 45 renders or 3 s.
- **AC1.6** Before any gesture no AudioContext is running and the enable-sound banner is shown; after one click, hovering a tile for ≥ 60 ms starts playback, and keys 1-9 play the matching tile. Only one voice plays at a time.
- **AC1.7** Manual (user): nine random sounds in each category are varied, listenable and never uncomfortably loud at default volume.

M2 Evolve
- **AC2.1** Breed is disabled with 0 picks; with k = 1-4 picks the new grid has the k parents unchanged (same codes) in slots 1..k, the immigrant (if on) in slot 9, children elsewhere. *(CL-D2': only parents that fit the category are carried.)*
- **AC2.2** Uniform, Module and Blend each produce children whose genes come from the parents as defined in D16 (unit check via `__SB` with adventurousness 0 and mutation disabled by a test flag).
- **AC2.3** Higher adventurousness gives larger mean gene change per child (a = 0.1 vs 0.9 over 100 children, mean |Δg| strictly larger).
- **AC2.4** Breed-to-grid-ready (all 9 rendered and drawn) median < 1000 ms over 10 breeds in headless Chromium.
- **AC2.5** Steering proxy: with a hidden target genome, picking each generation the child closest to it in *feature* space, the feature distance to the target after 10 generations is lower than at the start in at least 4 of 5 runs (Module mode, a = 0.35). The builder records the measured mean ratio in the decision log; a ratio worse than 0.8 is reported to the user as a tuning issue.
- **AC2.6** Undo after a breed restores the previous grid with its picks and stars; redo returns; the undone generation is still in the tree.
- **AC2.7** Manual (user): in ten generations the user can steer clearly toward a sound they chose.

M3 Tree
- **AC3.1** Each breed adds the new children to row depth+1 with edges to their parents; placed nodes' positions never change when more generations are added.
- **AC3.2** Clicking a tree node plays it; node card actions (D26) all work.
- **AC3.3** **Done-when:** after 5 generations, reload the page; the same grid, picks, settings and tree come back. Open a generation-3 sound with "Breed from this"; the new generation has depth 4, its children link to that node, and the original later generations are still present.
- **AC3.4** With 5 000 synthetic nodes the tree stays responsive (pan/zoom frame < 16 ms) and Fit shows all rows.
- **AC3.5** With IndexedDB blocked (stubbed), the app works and shows the not-saving notice.
- **AC3.6** Sessions can be created and switched; each keeps its own tree.

M4 Steering
- **AC4.1** **Done-when:** lock ATTACK, set Uniform and a = 1, breed 10 generations: every child and immigrant has `am.attack` exactly equal to the primary parent's; each child differs from the parent in ≥ 1 other group.
- **AC4.2** Stars: over 200 Uniform children of two parents with 3★ and 0★, the 3★ parent supplies 70-90 % of genes (expected 80 %).
- **AC4.3** Bans: after banning a tile and breeding from its sibling, at most 5 % of children over 10 generations fall within BAN_RADIUS of the banned sound, and each of them is counted as a fallback; banned tiles cannot be picked; bans show ✕ on tile and tree.
- **AC4.4** Immigrant toggle on gives exactly one `immigrant` tile per generation; off gives none.
- **AC4.5** Each category's random tiles and clamped children have genes inside its D7 ranges.
- **AC4.6** Inspector: changing a slider updates the draft sound; "Keep edit" adds an `edited` node with the source as parent, swaps the tile, shows the pencil marker; undo swaps back.
- **AC4.7** All states (picked, stars, banned, favourite, locked, parent/new) have an icon or text label, not just colour.

M5 Share
- **AC5.1** **Done-when:** a code copied from a tile and pasted (new session or after reload) produces a tile whose `hash(samples)` equals the original's; the URL `#SB1-…` route does the same. A code that fails a safety check still plays (normalised and limited) with a ⚠ badge.
- **AC5.2** Damaged codes (one character changed, truncated, `SB9-` prefix, random text) give the specific in-page messages from D8 and change nothing.
- **AC5.3** WAV export is a valid RIFF/WAVE, 48 kHz, mono, 16-bit, whose samples equal the rendered buffer quantised to 16 bits; Export favourites produces a ZIP that unzips to one WAV per favourite plus `codes.txt`.
- **AC5.4** Lineage JSON export then import gives a new session with identical codes, parents, depths and flags.
- **AC5.5** Autopilot with a reference made from a known genome's render: after 25 generations the best similarity is higher than at the start in ≥ 4 of 5 runs; Stop/Esc halts within one generation; one undo returns to the grid before the run.

## 5. Open questions (resolved)
The user approved every proposed default on 2026-12-29.
- **Q1. Own synth vs Web Audio nodes.** The brief names OfflineAudioContext rendering. Our own JS synth (D1) gives bit-exact codes in the same browser engine and near-identical sound elsewhere. Web Audio nodes would differ more between browsers and versions. *Default: own JS synth.*
- **Q3. Tree rows.** Rows = lineage depth (branches from old ancestors sit beside the original line), or rows = time (every breed a new row, long edges back to old ancestors). *Default: depth.*
- **Q4. Category strength.** Should a category keep constraining children while breeding (stay in "impacts" unless you switch to Anything), or only shape random sounds and immigrants? *Default: constrains children too.*
- **Q6. Sound length.** Trim silence so short blips are short (0.3-3 s), instead of the brief's fixed 1-3 s. *Default: trim.*
- **Q7. First-launch category.** "Anything" makes the harshest first grid. *Default: Impacts on first launch (the last choice is remembered after that).*

Decided without the user (scope or engineering): 16-bit genes / 128-character codes (was Q2); crossing parents from different generations at once is deferred (was Q5); user-supplied codes always play, normalised and limited, never rejected (D9).

## 6. Stage A (SB2 synth): approved; Stage B (M6 Grow): approval deferred

Status: **Stage A approved by the user on 2026-12-29 (all defaults); Stage B approval deferred (QB4).** Each "supersedes" note takes effect as its step is built. Stage A is built in three steps (A1, A2, A3), each passing its ACs before the next starts. Stage B is specified here, but it is approved separately, after A1 and A2 are built and heard (QB4).

### 6.1 Goals
1. Reach families the 43-gene synth cannot: bells, glass and metal (inharmonic partials), plucked and struck strings, rattles, bounces and ratchets (repeated events), vowels and talking tones, hi-hats and sub booms, lo-fi, ring and shifter tones, roomy tails, chaotic and glitchy movement, and long drones and textures.
2. Keep every promise of sections 1-5: taste is the only skill, generations under 30 s (one listen through a grid stays ≤ 30 s, A-D16; tiles with `lg.ext` on are excepted by the user's choice, EP-D5'), breed-to-playable under 1 s, nothing lost, exact codes, safe levels.
3. Every SB1 code stays bit-identical (same engine) in the SB2 build.
4. Stage B (M6, brief done-when): "evolution can discover structures that the fixed synth cannot make".

Honest limit: no synth covers "all sounds". Speech, recorded material, music and polyphony stay out of scope (6.2). The aim is to cover the main families of short synthetic and physical-model sound design.

### 6.2 Scope and steps
| Step | Contents | Runs on |
|---|---|---|
| **A1** | 100-gene genome and modules (6.3), SB2 code, SB1 fixture and mapping, safety v2, categories v2, cost-budgeted D14 loop | main thread |
| **A2** | Features v2, pool-based grid selection, novelty search, recalibrated thresholds | main thread |
| **A3** | Web Worker rendering, **only if** the A-D15 budget is missed after A2 | workers + fallback |
| **B** | M6 Grow: lanes-and-chains SB6 genome (renumbered from SB3 by QLD3, then by ED-D3), innovation-id crossover, structural mutation, limits (6.5); approved later | as A |

Deferred: stereo, oversampling (ring, shifter and crush alias by design), wavetables, granular, sample playback, MIDI, sequences. In B: free graphs with feedback between modules, structural editing in the inspector, code compression.

### 6.3 Stage A decisions

**A-D1. Gene table SB2, 100 genes [A1] (supersedes D4).** Genes 0-42 are SB1's genes with the same ids, curves and ranges, in the same order (D4 table unchanged). Genes 43-99 are new. New curve `pz(b)`: 0 when g < 0.0625 (module bypassed, no CPU), else b·((g-0.0625)/0.9375)². "Off" is the value the SB1 mapping writes; `·` means silent while its module is off (written as 0.5).
| # | module | genes: id curve range | off |
|---|---|---|---|
| 43 | GLOBAL | gl.maxLen disc[8] 1, 1.5, 2, 3, 4, 5, 6, 8 s (render and trim ceiling) | bin 3 (3 s) |
| 44 | NOISE (ext.) | ns.type disc[4] white (SB1), pink, crackle (~40 seeded impulses/s, random sizes), dust (~800/s); ns.tone low-pass applies to all | white |
| 45-47 | EXCITER | ex.type disc[4] impulse, mallet (raised cosine), noise burst, voice (the post-amp voice V feeds the resonators); ex.length exp 0.2..60 ms; ex.tone exp 300..18000 Hz (one-pole LP) | · |
| 48-54 | MODAL | md.level pz 0..1; md.pitch exp 30..4000 Hz; md.set disc[8] ratio sets: harmonic, stiff string, free bar, plate, bell, glass, membrane, odd (tube); md.stretch bip ±0.3 (ratio_k^(1+x)); md.decay exp 0.02..8 s (T60 of mode 1); md.damp lin 0..1 (T60_k = decay·ratio_k^(-2·damp)); md.tilt lin -12..+6 dB/oct | md.level 0 |
| 55-60 | STRING | ks.level pz 0..1; ks.pitch exp 30..2000 Hz; ks.decay exp 0.05..10 s (T60, sets loop gain); ks.damp exp 500..18000 Hz (loop one-pole LP); ks.pos lin 0.02..0.5 (pluck-position comb on the excitation); ks.stiff pow2 0..1 (loop allpass dispersion) | ks.level 0 |
| 61-66 | REPEAT | rp.count disc[16] 1..16 events; rp.interval exp 15 ms..1 s; rp.accel bip ±1 (each next interval ×2^accel); rp.jitter pow2 0..0.5 of interval (seeded); rp.decay lin 0.2..1 (event k level = decay^k); rp.pitch bip ±12 st per event, cumulative | count 1 |
| 67-70 | FILTER2 | f2.type disc[4] LP, BP, HP, notch (TPT SVF); f2.cutoff exp 40..18000 Hz; f2.reso exp Q 0.5..18; f2.mix pz 0..1 | f2.mix 0 |
| 71-73 | FORMANT | fo.vowel lin 0..4 (a-e-i-o-u morph, 3 parallel band-passes, fixed Q); fo.size exp 0.6..1.6 (formant scale); fo.mix pz 0..1 | fo.mix 0 |
| 74-75 | RING | rm.freq exp 1..5000 Hz (sine carrier; < 20 Hz is tremolo); rm.mix pz 0..1 | rm.mix 0 |
| 76-77 | SHIFT | fs.shift bip ±2000 Hz (Hilbert pair of 2×4 allpasses, fixed coefficients); fs.mix pz 0..1 | fs.mix 0 |
| 78-80 | CRUSH | bc.rate exp 300..48000 Hz (sample-and-hold); bc.bits lin 1..16 (step 2^(1-bits)); bc.mix pz 0..1 | bc.mix 0 |
| 81-83 | REVERB | rv.decay exp 0.2..10 s (RT60); rv.damp exp 1000..18000 Hz; rv.mix pz 0..0.6. Two input allpasses (4.8, 7.1 ms, g 0.6) into an 8-line FDN, Hadamard matrix, prime delays 23-61 ms, mono in/out | rv.mix 0 |
| 84-87 | MODSRC | me.attack exp 1 ms..2 s, me.decay exp 10 ms..4 s (mod envelope, retriggered by events); sr.rate exp 0.1..50 Hz (smooth random: seeded steps, cosine-interpolated); ch.rate exp 1..300 Hz (logistic map, r = 3.99, linearly interpolated) | · |
| 88-99 | MATRIX | 4 slots mxN.src disc[8], mxN.dst disc[16], mxN.amt bip ±1; slot inactive when \|2g-1\| < 1/64 | amt 0.5 |

Matrix sources: LFO1, LFO2, amp env, filter env, mod env, smooth random, chaos, event ramp (k/(count-1) at event k). LFOs, random and chaos are bipolar; envelopes and ramp are 0..1. Targets, with their span at |amt| = 1:
- pitch (oscillators and modal bank, not the string) ±24 st; o2 interval ±12 st;
- FM index (both) ±100 %; wave (both) ±1.5; noise level ±100 %;
- F1 cutoff ±5 oct; F1 reso ±0.5 g; F2 cutoff ±5 oct; vowel ±2; drive ±18 dB;
- ring freq ±3 oct; shift ±500 Hz; crush rate ±3 oct; comb freq ±2 oct; delay time ±20 %;
- amp (tremolo or gate) 0-100 %.

Modulation runs at the control rate (16 samples), as in SB1. **QA1 decided:** LFO1 and LFO2 keep their SB1 fixed targets (needed for the exact mapping), and the matrix adds 4 routes on top.

**A-D2. Signal chain [A1] (supersedes the chain paragraph of D4).**
1. Voice V = (osc1 + osc2 + noise·noiseEnv) → F1 → drive → × amp env × amp mod. This is SB1's path, unchanged, with the same order of float operations.
2. Body: exciter E → modal bank M and string K; Y = V + md.level·M + ks.level·K. The resonators come after the amp envelope, so bells and strings ring past it.
3. Shape: F2 → formant → ring → shift → crush, each crossfaded by its mix.
4. Space: comb → delay → reverb → DC blocker → safety (A-D6).

Every new stage, matrix route and repeater action is **skipped by a branch** when off; it is never added as 0. Early stop (D1) also requires the resonator, string and reverb energies below -70 dB. New randomness uses new `mulberry32` streams (seed XOR new constants); SB1's three streams are untouched. In the new modules' recursive states, values with |x| < 1e-20 are flushed to 0 once per control block. This is deterministic and avoids slow denormal arithmetic in long tails.

**A-D3. Resonators [A1].**
- **Modal bank:** 8 coupled-form (rotating-phasor) resonators: s ← r·R(ω)·s + x, with cos ω and sin ω from the 4096-point table, updated every control block. This form keeps amplitude and stability under pitch modulation (the modal bank is a matrix and pitch-envelope target). Modes above 0.45·sr are muted at that block. The pole radius comes from the mode's T60: r = 10^(-3/(SR·T60_k)). Its clamp follows the longest T60 (md.decay max 8 s): r ≤ 1 − 6.91/(SR·8) ≈ 0.99998.
- **String:** Karplus-Strong with a fractional delay (linear interpolation), the loop one-pole LP and a 1-stage dispersion allpass. Loop gain g = 10^(-3·P/(SR·T60)) for period P, clamped ≤ 0.99998. The delay length is compensated for the LP and allpass phase delay at the fundamental, so tuning is accurate. **The string pitch is fixed for the whole sound:** it is not a target of pitch envelope, matrix, LFO or repeater pitch steps. Changing a ringing delay line clicks, and a smooth retune needs a second interpolating read that is out of scope.

**A-D4. Repeater [A1].** Events at t₀ = 0, t_k = t_{k-1} + interval·2^(accel·(k-1))·(1 + jitter·u_k), stopped at gl.maxLen. Each event restarts the amp envelope from its current level (the attack ramps to decay^k), restarts the noise, filter, pitch and mod envelopes and the exciter, and adds rp.pitch·k to the pitch offset (not to the string). With count 1 the code takes SB1's path.

**A-D5. SB1→SB2 mapping and compatibility [A1] (amends D8). QA8 decided.**
- `decode` accepts `SB1-` and `SB2-`. SB1 maps to SB2 by copying genes 0-42 and writing the "off" column for 43-99 (constant `SB1_FILL`).
- The render loop bound is gl.maxLen in samples: 144 000 for SB1, as before. The per-sample `ay < 1e6` runaway check stays as it is.
- **Fixture first:** before any engine edit, the builder records 120 SB1 codes and their `hash(samples)` from the current build in `tests/fixtures/sb1.json`. It covers 100 random codes over all categories, the default genome, all-zero, all-one and 17 boundary cases. The fixture is committed in its own commit; the SB2 build must reproduce every hash and length.
- A node keeps the code it was created with: SB1 nodes stay SB1 strings (tile, tree, copy and export show SB1). Their children are SB2. *Reason:* a shared code keeps working when copied again.

**A-D6. SB2 code [A1] (amends D8; QA9).** `SB2-<base64url>`. Payload:
- `[100]` gene count, then a 2-byte active-module mask over the 15 optional modules (EXCITER, MODAL, STRING, REPEAT, FILTER2, FORMANT, RING, SHIFT, CRUSH, REVERB, MODSRC, MX1-MX4);
- genes 0-44 always, as uint16 BE;
- then the genes of each masked module in table order;
- seed uint32 BE and Fletcher-16.

A module's bit is set when its enabler is on. EXCITER is set when MODAL or STRING is; MODSRC when an active slot uses one of its sources. Unmasked modules decode to `SB1_FILL` values. Encoding is **canonical**: the genes of switched-off modules are reset to their fill values. The sound is exactly the same, but switching a module off forgets its settings. A plain SB2 sound (no new module on) is 136 characters (99 bytes); with modal + exciter on, ~165; at most 283.

The D8 messages stay, plus: an `SB3`+ code in an A build gives "Made by a newer Sound Breeder (SB3)". Future rule: never reorder or reinterpret a shipped gene; new genes need a new prefix and an off value.

**A-D7. Safety v2 [A1] (supersedes D9 steps 6-7; normalisation to -18 dB and the -1 dBFS limiter unchanged).**
- **Length:** ceiling = the genome's gl.maxLen (≤ 8 s), floor 0.3 s, trimmed and faded as D9 step 6. The `MAX_LEN` buffer becomes 384 000 samples.
- **`piercing`:**
  - Every category except Drums & hats and Glitch keeps D9's centroid > 8 kHz rule.
  - In Drums & hats and Glitch: reject if the centroid is > 14 kHz, or if more than 50 % of the energy is above 6 kHz with spectral flatness < 0.15 (tonal) and the sound lasts > 0.4 s above -40 dB.
  - The category is that of the breed. User codes are never rejected (D9), so they only get a ⚠ badge.
- **`rumble`** (all categories): reject if more than 50 % of the energy is below 20 Hz, or more than 80 % is below 30 Hz.
- **New `sub excursion`:** reject if, after normalisation and limiting, the < 60 Hz component (two one-pole LPs) has an RMS above -10 dBFS over any 500 ms window. Short sub booms pass; long full-scale sub drones do not.
- **Unchanged:** non-finite and peak > 1000 (`invalid`), silence and constant DC, `overlimited` (25 %), `click`.

**A-D8. Sparse random genomes and mutation [A1] (amends D7, D17).**
- **Enablers** are md.level, ks.level, rp.count, f2.mix, fo.mix, rm.mix, fs.mix, bc.mix, rv.mix and the 4 mx.amt.
- **Random genomes** (gen 0, immigrants, New random) set each enabler to off with probability `P_OFF = 0.65` (a category may change it). Otherwise they draw uniformly in range above the dead zone.
- **Mutation:** a jump on an off enabler lands in [0.0625, 0.4], so a module switches on gently. A jump on an on enabler turns it off with probability 0.5. D17's forced nudge picks only audible genes, never genes of a switched-off module.

*Reason:* 100 uniform genes would switch most modules on at once and give mush.

**A-D9. Modules, locks and hue [A1] (supersedes D5; amends D6).**
- **Crossover modules (23):** SB1's 10, plus GLOBAL, EXCITER, MODAL, STRING, REPEAT, FILTER2, FORMANT, COLOUR (ring, shift, crush), REVERB, MODSRC and MX1-MX4. ns.type belongs to NOISE.
- **Lock groups (15):** SB1's 11 (gl.maxLen joins ENVELOPE, reverb joins SPACE, MODSRC and the matrix join MOVEMENT), plus BODY (exciter, modal, string), REPEAT, FILTER 2 (F2, formant) and COLOUR.
- **Hue:** D6's formula + md.level·50 + ks.level·30 + bc.mix·70. The added terms are 0 for SB1 codes, so their hue is unchanged.

**A-D10. Categories v2 [A1] (amends the D7 table).**
- **Baseline additions:** gl.maxLen [0, 0.49] (≤ 3 s), md.decay [0, 0.85], ks.decay [0, 0.85], rv.decay [0, 0.8], bc.bits [0.2, 1].
- **Long sounds:** only Drones, Textures and Bells & metal may reach 8 s (QA2).
- **Terms:** "on" = the enabler's range starts at 0.3 (always on, also in children). "off" = range [0, 0]. "P_OFF x" replaces 0.65 for that enabler alone.

| Category | New-gene overrides (old D7 overrides kept) |
|---|---|
| Impacts | md.level P_OFF 0.4 and ks.level P_OFF 0.4 (each); rp.count [0, 0.18] (≤ 3 events); rv.mix [0, 0.5] |
| Drones | gl.maxLen [0.5, 1] (4-8 s); rp.count off; rv.mix and f2.mix P_OFF 0.3; md.decay [0.6, 1]; sr.rate [0, 0.5] |
| UI blips | gl.maxLen [0, 0.25] (≤ 2 s); rp.count [0, 0.31] (≤ 5); rv.mix [0, 0.3]; md.decay [0, 0.5] |
| Whooshes | gl.maxLen [0.25, 0.49]; rp.count off; f2.mix on; fo.mix P_OFF 0.5; fs.mix P_OFF 0.5 |
| Alarms | gl.maxLen [0.25, 0.49]; rp.count [0, 0.5]; rm.mix P_OFF 0.5 |
| Creatures | fo.mix on; mx1.amt on with mx1.src [0.625, 0.874] (random, chaos); ch.rate [0, 0.7] |
| **Bells & metal** (new) | md.level on [0.5, 1]; md.set [0.25, 0.74] (bar, plate, bell, glass); ex.type [0, 0.49] (impulse, mallet); md.decay [0.4, 0.95]; o1.level, o2.level [0, 0.3]; ns.level [0, 0.2]; gl.maxLen [0.37, 0.87] (2-6 s) |
| **Plucks & strings** (new) | ks.level on [0.5, 1]; ex.type [0, 0.74]; ks.decay [0.3, 0.85]; o1.level, o2.level [0, 0.3]; gl.maxLen [0.25, 0.49] |
| **Drums & hats** (new) | ns.level [0.3, 1]; am.attack [0, 0.15]; am.hold [0, 0.35]; gl.maxLen [0, 0.37]; o1.pitch [0, 0.45]; pe.amount [0.5, 0.85]; md.level P_OFF 0.5; rp.count [0, 0.12]; relaxed piercing (A-D7) |
| **Glitch** (new) | bc.mix on; rp.count [0.3, 1]; mx1.amt and mx2.amt on with src [0.625, 1] (random, chaos, ramp); rm.mix, fs.mix P_OFF 0.4; gl.maxLen [0, 0.49]; relaxed piercing |
| **Textures** (new) | ns.type [0.5, 1] (crackle, dust); ns.level [0.4, 1]; gl.maxLen [0.5, 1]; rv.mix on; am.attack [0.3, 1]; mx1.amt on with mx1.src [0.625, 0.749] (smooth random) |
| Anything | baseline only |

**A-D11. Cost-budgeted breeding [A1] (amends D14).**
- The builder measures each module's render cost (µs per 1000 samples, including safety with up to 6 limiter passes and features) and hard-codes it as `COST[module]`. A candidate's estimated cost is Σ COST over its active modules × gl.maxLen, computed from the genome alone.
- A breed stops making new candidates when 60 renders, or `BREED_COST` (estimated cost equal to 1.2 s on one thread), would be exceeded. The remaining slots take the D14 fallbacks.
- There is **no wall-clock cap** inside a breed, so `?testseed` runs repeat exactly. A 6 s wall-clock **safety abort** exists only for runaway cases; it counts as a fallback in `lastBreed.aborts`.
- User-supplied codes are never refused for cost (D9). They render even if slow, with a "rendering…" state.

**A-D12. Features v2 [A2] (supersedes D12).** 35 numbers:
- 14 envelope slices over 0..8000 ms: D12's bounds plus 4000, 5500 and 8000 ms;
- 12 spectral bands as in D12;
- D12's 5 scalars, plus 4 new ones at weight 0.5:
  - onset rate: spectral-flux peaks per second / 20, clipped to 1;
  - harmonicity: the highest normalised autocorrelation peak at 60-2000 Hz lag, computed by FFT (IFFT of the power spectrum) on the 3 loudest 1024-point frames, not on the whole buffer;
  - modulation depth: envelope energy at 4-40 Hz over total;
  - spectral spread: octaves / 6.

`FEATURE_MEDIAN`, TILE_MIN_DIST and BAN_RADIUS are recalibrated as in D12 and logged. Nodes store `featVer: 2`. Older nodes are recomputed lazily: banned nodes first, then favourites, then the newest, at most 4 nodes per idle tick and within 8 ms. The novelty archive and similarity use v2 nodes only. Until a banned node is recomputed, the breed recomputes it on demand.

**A-D13. Pool-based grid selection [A2] (supersedes D14's per-slot loop; settles the reviewer's open alternative).**
1. In index order, the breeding RNG makes 2 × nChildren child candidates (≤ 16), plus 6 immigrant candidates if the immigrant toggle is on, within the A-D11 budget.
2. Render them all; results are kept by candidate index, so render order never changes the outcome.
3. Drop unsafe candidates and those within BAN_RADIUS of a ban.
4. Fill slots in order:
   - Plain child slots take the first candidate ≥ TILE_MIN_DIST from the tiles placed so far.
   - Novelty slots take the most novel such candidate (A-D14).
   - If nothing qualifies, take the safe candidate with the best minimum distance.
   - If none is safe, run one top-up batch for the unfilled slots (within the budget), then the D14 fallbacks.
5. Tiles show placeholders until the batch lands (QA6). On the main thread, the engine yields to the browser between candidates only, never inside a render.

**A-D14. Novelty search [A2] (amends D13).**
- **Archive:** v2 features of the session's accepted nodes (newest 3000 plus all favourites), kept in memory.
- **novelty(f):** mean distance to the k = 8 nearest of archive ∪ tiles already placed in this grid.
- **Immigrant:** chosen from its 6 candidates as the safe, ban-clear one with the highest novelty. Locks still apply (D18).
- **Children:** a "Novelty" setting ν ∈ [0, 1], **default 0**: by default, novelty only chooses the immigrant (QA5). It has a slider in the right panel, and `V` cycles 0 / 0.25 / 0.5. round(ν·nChildren) child slots take the most novel acceptable child.
- **Autopilot** ignores ν.

*Reason:* novelty search pushes immigrants into regions the tree has not visited, without weakening steering.

**A-D15. Performance budget and plan.** Budgets in headless Chromium on the test machine, each **including** safety (≤ 6 limiter passes) and features:
- a typical render (≤ 3 s, ≤ 4 modules on) ≤ 40 ms;
- the worst case (8 s, every module on, 16 events) ≤ 300 ms;
- breed-to-grid median < 1 s and p95 < 2 s;
- generation 0 < 1.5 s.

Plan:
- bypass off modules; stop early on all tails; keep the control rate at 16;
- mute modes above Nyquist; compute features over at most 8 s with hop 512.

If the budget is still missed after A2:
- first shrink the child pool from 2× to 1.5× the child slots;
- then build A3 (A-D16b).

**A-D16. Listening time [A1] (amends D21).** Per-category caps keep a grid's total length ≤ 30 s (9 × ≤ 3 s) everywhere except Drones, Textures and Bells & metal. In those three, hover and number-key audition play a 3 s preview with a 20 ms fade. The play button, `R` and export use the full sound. A tile longer than 3 s shows its full length and a "preview" label. *Amended 2026-12-31 (EP-D5'):* a tile whose genome has `lg.ext` on plays a 20 s preview instead.

**A-D16b. Web Workers [A3, only if needed] (QA7 decided).**
- Sections 1-5 move into their own `<script id="engine">`. Its text starts a pool of blob-URL workers (min(4, hardwareConcurrency − 1), at least 1). This keeps one file and the section order.
- A worker returns {samples (transferred), len, reason, features}.
- If workers cannot start, rendering falls back silently to the main thread (A-D13 step 5). `__SB.state().renderer` reports `workers` or `main`.

**A-D17. Memory, UI and test hooks [A1-A2] (amend D22, D24, D27, D30).**
- **Memory:** the render cache is limited by bytes (64 MB), not entries; an 8 s sound is 1.5 MB.
- **Inspector:** modules are collapsible groups, collapsed with an "off" badge when bypassed. The matrix is 4 rows of source select · target select · amount slider. The Novelty slider and all new controls are reachable with Tab, show their shortcut in the tooltip, and are listed in the `?` help overlay (`V`).
- **`__SB`** adds `novelty(code)`, `cost(code)` and `fixture()`, and `state()` reports renderer, fallbacks and aborts.

### 6.4 Stage A acceptance criteria
- ✓ **A-AC1 [A1]** The gene table in code matches A-D1 (100 genes, ids, modules, curves, ranges, off values).
- ✓ **A-AC2 [A1]** All 120 fixture SB1 codes decode in the SB2 build with identical `hash(samples)`, length and hue. The safety reason differs only where A-D7 changed a rule. Copying an SB1 node gives its original SB1 string.
- ✓ **A-AC3 [A1]** SB2 encode/decode round-trips exactly (canonical form) for 1000 random genomes, and canonicalisation never changes `hash(samples)`. Damaged codes give the D8 messages; `SB3-` gives the "newer" message. A plain SB2 code (no new module on) is 136 characters.
- ✓ **A-AC4 [A1]** Determinism: the same code hashes the same twice and after reload. With `?testseed`, 10 breeds give identical grids in two runs. No `Math.random` in the render and analysis sections (grep).
- ✓ **A-AC5 [A1]** Module checks, each module alone, via `__SB`:
  - KS at 110/220/440 Hz: pitch within ±1 % (stiff 0) and ±3 % (stiff 1).
  - Modal "bell" set: less harmonic than the "harmonic" set, and T60 within ±25 % of md.decay.
  - A pitch-envelope sweep of the modal bank is click-free: no sample-to-sample step > 4× the median step.
  - Repeater count n, jitter 0: n onsets, intervals per A-D4 ±3 ms.
  - Ring 440 × 100 Hz: peaks at 340/540 Hz.
  - Shift +100 Hz on a 440 Hz tone: peak at 540 Hz, image ≥ 30 dB down.
  - Crush bits 1: two levels.
  - Reverb: RT60 within ±25 %.
  - Formant "a" vs "i": band maxima in the expected F1/F2 bands.
  - A matrix LFO1→F1 cutoff route and the direct LFO1 cutoff route at the nearest equal depth: features within 0.02·M.
- ✓ **A-AC6 [A1]** Safety:
  - AC1.3 holds for 200 random genomes in each of 12 categories, with length 0.3 s to the category cap.
  - Drums & hats: a hat genome (HP noise, 80 ms) and a 45 Hz, 0.6 s sub boom are accepted.
  - A 15 kHz, 1 s sine is `piercing` in every category; an 8 s full-scale 40 Hz drone is `sub excursion`; a 15 Hz sine is `rumble`.
  - A forced runaway stops rendering early.
- ✓ **A-AC7 [A1]** Harshness proxy: the share of 500 random Anything sounds with centroid > 8 kHz or mean flatness > 0.5 is at most SB1's share + 5 points (same testseed).
- ✓ **A-AC8 [A1]** Listening time: the median summed tile length of 20 random grids is ≤ 30 s in every category. In Drones, Textures and Bells, hover plays ≤ 3 s. *(EP-D5': tiles with `lg.ext` on play ≤ 20.0 s and are left out of the 30 s sum.)*
- ✓ **A-AC9 [A1]** Budget: across 500 scripted breeds (AC1.8 set, all 12 categories), no breed exceeds 60 renders or `BREED_COST`, and aborts = 0. A user code over the cost cap still renders and plays.
- **A-AC10 [A2]** Coverage: 1000 random Anything SB2 sounds fill ≥ 1.5× as many cells as 1000 SB1 sounds. Both sets use v2 features, in a fixed 4-D grid (centroid × flatness × log length × harmonicity, 6 bins each).
- **A-AC11 [A2]** Novelty, a non-circular check: from the same testseed, 20 breeds with novelty immigrants occupy ≥ 1.15× as many A-AC10 grid cells (counted over the whole tree) as 20 breeds with plain random immigrants. With ν = 0 and the immigrant off, the grid equals first-acceptable selection.
- **A-AC12 [A2]** Steering under SB2 (replaces AC2.5's soft threshold): mean feature-distance ratio ≤ **0.6** after 10 generations (Module mode, a = 0.35, ν = 0; SB1 measured 0.38).
- **A-AC13 [A2]** A session saved by the SB1 build opens. Features recompute to v2 within the idle budget (no frame > 50 ms from recompute). Bans work before and after the recompute.
- **A-AC14 [A2]** Performance per A-D15.
- **A-AC15 [A3, if built]** Blob workers start from `file://` in headless Chromium. Worker and main-thread hashes are equal. With workers blocked (stubbed), the app works and `state().renderer === 'main'`.
- ✓ (A1) **A-AC16 [all]** Earlier ACs still pass, with AC1.1 → A-AC1, AC1.3 lengths per A-D7, AC1.8 caps per A-D11, AC2.5 → A-AC12.
- **A-AC17 [A1, manual, open]** The user hears recognisable members of each new category, and nothing is uncomfortable at default volume.

### 6.5 Stage B decisions (M6 Grow; approval deferred)
*Renumbered 2026-12-30 (QLD3), again by ED-D3 (QED3, prefixes in build order):* Extended drones took SB4 and the deferred long genes (6.9.5) take SB5, so Stage B's code is **SB6**. It must contain the LONG module and `lg.ext` (6.9, 6.11) and convert every SB3 and SB4 code exactly.


**B-D1. Representation: core + lanes + mods (not a free graph).** An SB6 genome has:
- a fixed **core**: root pitch, amp env (5), pitch env (3), repeater (6), gl.maxLen and seed. Locks, categories and features rely on one pitch, envelope and event pattern.
- **1-4 lanes**: each lane is 1-2 sources followed by an ordered chain of 0-6 processors. A lane has a level and a combine mode: sum, ring (× lane 1), or FM (its audio phase-modulates lane 1's first OSC, with an index gene).
- a **master chain** of 0-4 processors.
- **0-4 mod sources** and **0-8 mod connections** {source, target instance, target gene, amount}.

Each module instance has a 32-bit **innovation id**: the high 16 bits are a random session tag, drawn when the session is created; the low 16 bits are a session counter, persisted. Ids are unique within a session; across sessions they collide only if the tags collide, and a type check catches it. Copies inherit the id. *Reason:* lanes and chains cover series, parallel and cross-modulated structures in a fixed render order, without loop detection or routing UI.

**B-D2. Module library (append-only; a shipped type's gene list is frozen).** Genes reuse A-D1 curves and ranges. Source pitch becomes `tune`, bip ±48 st relative to the root. The STRING tune stays fixed per sound (A-D3).
| type | role | genes |
|---|---|---|
| 1 OSC · 2 NOISE · 3 MODAL · 4 STRING | source | as A-D1 (with exciter genes inside MODAL/STRING) plus level |
| 5 FILTER | proc | type disc[4], cutoff, reso, envAmt, mix |
| 6 FORMANT · 7 DRIVE · 8 RING · 9 SHIFT · 10 CRUSH · 11 COMB · 12 DELAY | proc | their A-D1 / D4 genes, each with a mix |
| 13 REVERB | master only, ≤ 1 | decay, damp, mix |
| 14 VCA | proc | attack, decay, sustain, release |
| 15 LFO · 16 MODENV · 17 RAND · 18 CHAOS | mod source | rate, shape / attack, decay / rate / rate |
Unknown type ids fail with "Made by a newer Sound Breeder (module N)".

**B-D3. SB6 code and conversion.**
- **Layout:** `SB6-<base64url>`: library version, core genes, seed, lanes, master, mod sources, connections. Each module is written as type (1 byte) · id (4) · gene count (1) · uint16 genes. CRC-32 at the end. Typical length 250-450 characters, at most ~900.
- **Old codes:** SB1 and SB2 decode and render with the SB2 renderer, bit-exact.
- **Conversion:** `sb2ToSb3()` converts an SB2 parent only when it is bred with Grow on. Carried-over parents keep their SB2 codes.
- **Target: exact conversion.** The SB6 renderer gives the canonical SB2-shaped structure the same per-sample operation order, so toggling Grow does not move children away from their parents. If exactness proves infeasible, conversion must stay within 0.02·M (¼ of TILE_MIN_DIST) for 200 SB2 fixtures; this is decided at B approval.

**B-D4. Crossover (supersedes D16 for SB6).**
- **Alignment:** module instances of all parents are aligned by innovation id and type (same id, different type = disjoint).
- **Skeleton:** the child takes the primary parent's lanes, order and connections (D15).
- **Matched instances** mix by mode: Uniform per gene, Module per instance, Blend interpolated.
- **Grafting:** disjoint modules of other parents are grafted with p = 0.2·(their weight / total), into the lane with the most shared ids at the same relative position, if limits allow.

*Reason:* NEAT-style historical markings let different structures cross without guessing homology. The primary skeleton keeps children coherent.

**B-D5. Structural mutation.** Per child, with p_s = 0.05 + 0.25·a, apply one operator (two when a > 0.7). Weights, for n modules:
| operator | weight |
|---|---|
| add processor | 3, and 0 at the limit |
| remove processor | 3 + max(0, n − 12) (anti-bloat) |
| duplicate module (new id, nudged) | 2 |
| swap adjacent processors | 2 |
| replace type | 1 |
| add/remove lane | 1 |
| add/remove/reroute mod connection | 3 |
| change combine mode | 1 |
New modules start gentle: mix 0.15-0.4, genes inside the category ranges. D17 gene mutation then runs on every instance.

**B-D6. Limits and cost.**
- **Limits:** ≤ 4 lanes, ≤ 2 sources per lane, ≤ 6 processors per lane, ≤ 4 master processors, ≤ 20 modules, ≤ 2 resonators, ≤ 1 reverb, ≤ 4 mod sources, ≤ 8 connections. An operator that would break a limit is skipped.
- **Cost:** machine-made candidates whose A-D11 cost estimate exceeds the 300 ms worst case are discarded before rendering. User-supplied SB6 codes are never refused; they render slowly if they must.
- **Rendering:** per module in 16-sample blocks, in a fixed order. Each instance's random streams are seeded from seed XOR hash(id), so adding a module never shifts the others' noise.

**B-D7. The rest with variable structure.**
- **Audio-based features:** features, bans, similarity, novelty and Autopilot are audio-based and unchanged.
- **Locks:** core groups as before. Type locks copy matched instances' genes from the primary. A new "Structure" lock disables B-D5.
- **Categories:** core ranges, per-type gene ranges, and structure priors (allowed types, starting structure).
- **Inspector:** a read-only structure strip (lanes as rows of module chips), with gene sliders per instance.
- **Tree:** the tooltip shows module count; a "+" / "−" marker shows a structure change from the primary parent.
- **Grow** setting: off by default, `G`, listed in the help overlay. When off, children stay SB2.

### 6.6 Stage B acceptance criteria
- **B-AC1** A-AC2 and A-AC3 still pass in the B build.
- **B-AC2** SB6 round-trips exactly for 1000 random structures. Damaged codes and unknown module types give clear messages. Innovation ids are unique within a session over 10 000 creations.
- **B-AC3** Fuzz: 5000 structural operators never exceed B-D6 limits or the cost cap, and every loop is capped. 500 random max-size genomes meet the AC1.3 invariants. A user code over the cap still renders.
- **B-AC4** Crossover with mutation off: every module id comes from a parent; the skeleton equals the primary's; matched instances obey the mode (as AC2.2).
- **B-AC5** Done-when (brief M6): of 2000 Grow sounds (50 scripted generations plus random Grow genomes), ≥ 3 % fall in A-AC10 grid cells that 10 000 random SB2 sounds never reach.
- **B-AC6** Conversion per B-D3: exact hashes, or within 0.02·M for 200 fixtures. Toggling Grow does not raise the mean child-to-parent distance by more than 5 %.
- **B-AC7** Locks: with Structure locked, children keep the primary's ids and order; type locks hold.
- **B-AC8** A-D15 budgets hold with Grow at maximum limits. B-AC9 (manual): Grow finds sounds the user judges new, without more harsh tiles than Stage A.

### 6.7 Risks
- **SB1 bit-exactness is fragile:** a refactor of the SB1 inner loop changes float order. Mitigation: fixture committed first; new code only in bypass branches; A-AC2 runs on every change.
- **A bigger space steers slower:** mitigated by sparse enablers, priors, ν = 0 for children, and the hard A-AC12 threshold.
- **CPU at long lengths:** mitigated by cost budget, length caps per category, preview audition, and A3 if needed. Blob workers may be blocked on `file://` in some browsers, hence the fallback.
- **Novelty favours noise and extremes:** it only picks among safe in-category immigrants by default.
- **Canonical codes forget the settings of switched-off modules:** accepted for shorter codes (QA9); the sound never changes.
- **Cross-engine drift grows** with more `tan`, `exp` and `cos` calls: still "near-identical" (D2).
- **Stage B:** bloat, opaque structures, code length. Mitigated by limits, anti-bloat weights, structure strip, opt-in Grow and later approval.
- **File size** grows to roughly 3 500 lines; one builder. Splitting needs user approval (CLAUDE.md).

### 6.8 Open questions for the user (each with a proposed default)
Decided in this draft, not asked: QA1 (A-D1: LFO fixed targets plus matrix), QA7 (A-D16b: workers only if needed, with fallback), QA8 (A-D5: SB1 nodes keep SB1 codes).
- **QA2. Long sounds** only in Drones, Textures and Bells & metal (up to 8 s, previewed at 3 s); every other category ≤ 3 s? *Default: yes.*
- **QA3. Relaxed high-frequency rule** (hi-hats, metallic ticks) only in Drums & hats and Glitch; Anything and the rest keep the 8 kHz rule? *Default: yes.*
- **QA4. Five new categories** (Bells & metal, Plucks & strings, Drums & hats, Glitch, Textures; 12 in all)? *Default: add all.*
- **QA5. Novelty for immigrants only**, with children's novelty available but at 0 by default? *Default: yes.*
- **QA6. Pool selection:** tiles appear together after one batch, instead of one by one? *Default: yes.*
- **QA9. Code length:** 16-bit genes, with a module mask so only active modules are written (exact; 136 characters with no new module, ~165 with two, 283 max). The cost: switching a module off forgets its settings. *Default: yes.*
- **QB1. Structure form:** lanes and chains, not a free graph? *Default: yes.*
- **QB2. Grow** opt-in per session, off by default? *Default: yes.*
- **QB4. Stage B approval** later, after A1 and A2 are built and heard? *Default: yes.*

### 6.9 Long drones (LD-MVP): approved
Status: **approved by the user on 2026-12-30 (all defaults, QLD1-QLD11).** Drafted, critiqued by a non-editing agent and revised; the source is `docs/proposals/long-drones.md`. Section 6.9.5 ("Later") is not approved.

#### 6.9.0 Questioning the idea first
- **Is 60 s needed, or is a loop enough?** An 8 s drone with a crossfaded loop point plays forever, but it repeats audibly. What 60 s adds is *change over time*: a pad that opens, an FM tone that thickens, a swell. That is worth building. A loop export stays a cheap later extra.
- **It goes against the breeding loop.** Nobody can judge nine minutes of audio in a grid. So the grid judges timbre from an 8 s excerpt (3 s hover, A-D16), and change over time is heard on demand. The "under 30 s per generation" goal then holds for timbre (QLD5).
- **Ruled out:**
  - stretching `gl.maxLen`: it is a shipped gene, and A-D6 forbids reinterpreting it;
  - a length set by the category alone: the same code would sound different by category.
- **Verdict:** a separate category, a small LONG module under a new prefix, breeding on an exact excerpt, and the full sound rendered on demand.

#### 6.9.1 Goals
1. A **Long drones** category of 15-60 s sounds that sustain to their full length and change audibly over it.
2. Every promise of SPEC §1 and §6 holds:
   - determinism;
   - SB1 and SB2 codes exact (strings and samples);
   - safe levels;
   - nothing lost;
   - breed-to-playable < 1 s.
3. No dependency on A3 workers.

#### 6.9.2 Scope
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

#### 6.9.3 LD-MVP decisions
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
- **Messages:** an A1/A2 build shows "Made by a newer Sound Breeder (SB3)". An LD build shows the same for `SB4-` when a code is pasted. *Amended by ED (2026-12-30):* a session saved with SB4 nodes and reopened in the already-shipped LD build cannot be fixed after the fact; from the ED build on, nodes of a newer format are hidden on opening a session, with a message (ED-AC8).
- **Why a new prefix, not SB2's spare mask bit:** an old build would call such a code "damaged", not "newer".
- **Stage B renumbering:** Stage B's genome (B-D1, not approved) becomes **SB4** (*superseded by ED-D3: now SB6*). It must contain the LONG module and convert every SB3 code exactly, as A-D5 does for SB1.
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

#### 6.9.4 LD-MVP acceptance criteria (headless Playwright, Chromium)
- **LD-AC1 Codec.** The gene table matches LD-D3; 1000 random long genomes round-trip canonically.
  - LONG off encodes `SB2-`, and an SB3 code with LONG off re-encodes to that SB2 string.
  - `SB2-` with mask bit 15 is "damaged"; `SB5-` is "newer" (was `SB4-` before ED); the D8 messages hold.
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
  - Hover plays ≤ 3 s, and the median summed hover length of 20 grids is ≤ 30 s. *(Except tiles with `lg.ext` on: 20 s, EP-D5'.)*
  - The seek buttons and `←`/`→` move playback by 10 s.
  - Every new control is in the tooltips and the `?` overlay.
- **LD-AC11 Export.** The WAV is a valid RIFF, 48 kHz, mono, 16-bit, of lg.len·48 000 samples, equal to the full buffer quantised.
- **LD-AC12 Categories and locks.** No other category produces LONG on, in random genomes or children. With every group locked, a long parent bred in Drones still gives SB2 children.
- **LD-AC13 Global.** AC0.1-AC0.4 hold. No console errors. No `Math.random` in the render and analysis sections.
- **LD-AC14 (manual, user)** Long grids are varied. Play full makes the change audible. Nothing grows uncomfortable over 60 s at default volume.
- **Test time:** the LD suite adds about 90 s (dominated by the 50 full renders). It runs with the full suite.

#### 6.9.5 Later (separate approval)
- **Workers (A3):** full renders of the 9 tiles in the background; `full(code)` jobs below excerpt jobs, cancelled by a new breed; worker and main hashes equal.
- **Seamless hand-off:** excerpt → full at 8 s via `start(t0 + 8, 8)`, made possible by the exact prefix.
- **Time-lapse audition (`L`):** four 2.5 s glimpses (0 / 33 / 66 / 90 %) of the real full buffer, about 10 s.
- **Long features (12):** loudness and centroid of 6 sections, relative to section 1. Used for similarity, Autopilot and a steering AC (ratio ≤ 0.7 after 10 generations), and for a brightness strip on tiles.
- **Int16 long cache** (5.76 MB per 60 s, the exact export data), allowing about 8 cached sounds.
- **Deferred genes** (next prefix): a slow LFO (0.005-0.5 Hz) with a target, a seeded random walk, `lg.setTo` (modal set morph), `lg.vowelTo`, up to 4 sections or a wander path, and `lg.spaceTo`. Also loop-point export and stereo width.

#### 6.9.6 Risks
- **The resumable refactor touches every SB1/SB2 render.** Mitigated by the fixtures first (strings and hashes), a single-step path, and the frozen `renderSB1` idea from the A1 review.
- **Prefix exactness is subtle:** any use of the step size or `gl.maxLen` inside the loop breaks it. LD-AC3 tests three step sizes.
- **The excerpt cannot show minute-scale change,** so steering by evolution is weak until long features (Later).
- **Late ⚠ badges** on sounds already shown: bounded gene ranges and the rider keep them rare, and the rate is measured.
- **Renumbering Stage B to SB4** (with LONG) must be applied in SPEC §6.5. Memory (9 kept states, 2 full buffers) is covered by LD-AC8; the file grows ~250 lines, one builder.

#### 6.9.7 Questions (all decided 2026-12-30: user approved every default)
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

### 6.10 UI polish: approved
Status: **approved by the user on 2026-12-30 (defaults QUI1-QUI3).** The source is `docs/proposals/ui-polish.md`; its §4 revisions are binding.
- **UI-D1 Depth:**
  - panels and tiles get soft shadows, a 1 px inner highlight and a sheen as a background image under the content;
  - the page background gets two faint accent glows;
  - the header gets a gradient, a shadow and an accent bottom rule.
- **UI-D2 Accents:**
  - the logo gets a gradient, and section headings an accent bar;
  - the primary button and the selected segment get gradients *darker* than the accent (white text ≥ 4.5:1);
  - locked groups get a gold inner ring.
- **UI-D3 Tiles:**
  - the border stays 2 px;
  - hover lifts the tile 1 px with a neutral ring (no lift under reduced motion);
  - picked gets an accent glow, which a playing parent keeps;
  - playing gets a halo;
  - banned stays dimmed, with no shadow.
- **UI-D4 Waveforms:**
  - a hue gradient fills one path, with a soft glow;
  - the length label sits on a dark backing;
  - the full-length (WAVE_COLS) path and `fmtClock` are kept.
- **UI-D5 Tree:** a dot grid drawn in world coordinates, culled to the view.
- **UI-D6:** shades are alpha or `color-mix()` over the palette variables. The named tokens are listed in CLAUDE.md. `kbd` text is `#b3aecf`, and danger text `#e07a8a` (this fixes a 4.11:1 contrast failure from before).
- **UI-AC1-AC5** as in the proposal:
  - screenshots;
  - contrast ≥ 4.5:1 for DOM text and for canvas labels (pixel-sampled);
  - reduced motion;
  - `drawWave` ≤ 2 ms median at DPR 2, and AC3.4;
  - the full suite and AC4.7.

### 6.11 Extended drones (SB4): approved
Status: **approved by the user on 2026-12-30 (defaults QED1-QED4: 90 and 120 s; a separate category; prefixes in build order; breed speed kept for now).** The source is `docs/proposals/extended-drones.md`; its §5 revisions are binding.
- **ED-D1 The category:** "Extended drones" = the Long drones ranges + `lg.ext` on. Everywhere else ext is off, and the category beats locks.
- **ED-D2 The gene:** `lg.ext` (gene 106) has a `dz` curve: off, then 90 or 120 s, overriding `lg.len`'s length. One `longLenOf(q)` is used everywhere the length is read.
- **ED-D3 Codec, SB4 = SB3 + a trailing gene 106:**
  - count 107; bit 15 is required (otherwise "damaged");
  - ext off ⇒ the code is written as SB3;
  - `canonical()` resets 106 when LONG or ext is off;
  - prefixes are assigned in build order: the deferred long genes (6.9.5) take the next prefix, then Stage B.
- **ED-D4 Rendering and safety:** the same render and streaming safety as Long drones. A 120 s sound takes about 4 s; the copy into the AudioBuffer, `waveCols` and `wavBytes` are sliced. The LFO depth cap for Extended is amp and cutoff depth ≤ 0.6.
- **ED-D5 Memory:**
  - `LONG_CACHE` holds a 48 MB byte budget and evicts before it allocates;
  - growth is ≤ 55 MB per 120 s render;
  - the favourites ZIP is built incrementally, with a warning above 4 long sounds.
- **ED-D6 UI:**
  - the label reads "long 2:00";
  - 60 s and 90 s buttons appear only below len − 10 s;
  - Shift+←/→ moves ±30 s, inside the player only;
  - progress shows an estimate.
- **ED-AC1-AC7** as in the proposal and §5:
  - codec, canonical form and downgrade;
  - determinism and the prefix;
  - safety with the sweep and a calibrated late share;
  - length and gate;
  - performance of the whole Play-full and export path, and memory;
  - categories, locks and seeded streams;
  - UI.

  An SB3 fixture is recorded first.

### 6.12 Extended-drone 20 s preview: approved
Status: **approved by the user on 2026-12-31 (defaults QEP1-QEP3: Extended only; hover plays it; it plays on after the pointer leaves).** The source is `docs/proposals/extended-preview.md`; its §6 revisions are binding (Option B, breeding on 20 s, was withdrawn: it would change the samples of existing SB4 codes).
- **EP-D1' Scope:** any tile whose genome has `lg.ext` on (90 or 120 s), in any category. Every other tile keeps the 3 s hover.
- **EP-D2' Playback:**
  - **Start:** hover or 1-9 starts the exact 8 s excerpt at once. The tile's first 24 s render in slices (`previewTail`), and samples 8-20 s start exactly at 8 s on the audio clock, through the same gain node.
  - **Length and level:** 20 s with a 20 ms end fade, at Play full's −3 dB trim. A late render fades the excerpt out and the rest in, over 20 ms each.
  - **Stopping:** it plays on after the pointer leaves (D21). Esc, Stop, another tile, a breed or Play full stop it.
  - **Unchanged:** Play all (1.5 s), and Play in the tree and the node card.
- **EP-D3' One long render at a time:**
  - a preview render stops between slices on any stop, a breed, Autopilot or a running full render;
  - Play full never waits behind it;
  - `renderGen`'s new `capN` keeps the work buffer at 24 s, and only the 12 s tail is kept;
  - `PREVIEW_CACHE` holds the last 3 tails (≤ 7 MB); a cached full sound is used directly;
  - nothing is pre-rendered.
- **EP-D4' Safety:** the tail comes from `safetyLong`, like the full sound. A preview never writes `n.late`.
- **EP-D5' Listening time:** A-D16, A-AC8, goal 2 and LD-AC10 are amended: tiles with `lg.ext` on play ≤ 20.0 s on hover and 1-9, and are left out of the 30 s sum.
- **EP-D6' UI:**
  - while it plays, the waveform label reads "first 20 s of 2:00", with a position bar under the waveform;
  - the tile's `aria-label`, the `b-long` tooltip and the help overlay name the 20 s preview and that Esc stops it.
- **EP-AC1'-AC4'** as in the proposal: `tests/extended-preview.js`.

### 6.13 Category lengths and tile download: approved
Status: **approved by the user on 2027-01-01 (defaults QCL1'-QCL3, QVF).** The source is `docs/proposals/lengths-download-breadth.md`; its §7 is binding.
- **CL-D0 `fits(q, cat)`:**
  - Long drones: LONG on, `lg.ext` off;
  - Extended drones: `lg.ext` on;
  - every other category: LONG off, and the `gl.maxLen` cap inside the category's bins. Categories capped at ≤ 3 s accept any shorter cap (no lower bound); Bells (2-6 s), Drones and Textures (4-8 s) keep theirs.
- **CL-D1' Length beats locks:** `longRule` clamps `gl.maxLen` (by bin, to the nearest allowed bin) and, in Drums, UI blips, Impacts and Plucks, hold, sustain, decay and release (QCL3).
  - *Deviation:* sustain was added to QCL3's list, because a locked drone sustain with a short hold still gives a held tone.
- **CL-D2' Unfit parents are not carried** (D13 amended). Import is exempt.
- **CL-D3' A switch keeps the grid** (QCL1').
  - Each generation stores its category; undo, redo and open restore it.
  - A bar over the grid reads "This grid is X · New Y grid · Space breeds into Y".
  - Unfit tiles carry a text label ("from X · 0:30", or "doesn't fit Y · 0:30" for imports and edits), which replaces their "long" badge and is in the tile's `aria-label`.
- **CL-D4'** Imports, pasted codes and Keep edit keep their length. An edit takes its grid's category, not the dropdown's.
- **CL-D5'** Lengths are kept as they are (QCL2').
- **DL-D1'** Each tile has a ⤓ WAV button (icon only under 300 px) and `W`. A long drone downloads in full, a repeat click is ignored while it renders, and a download stops an Extended preview. At ≤ 260 px the Fav label is icon-only too, so the tile bar fits at 1024 px (it already overflowed there before).
- **DL-D2'** File names use `<category>-<fnv1a of the code>`, so 9 tiles give 9 names. Export WAV and the ZIP use the same scheme.
- **CL-AC1'-DL-AC2'** are in `tests/lengths-download.js`. The seeded-grid fixture `tests/fixtures/cat-seeded.json` (Anything, Drums, Drones, Bells, Plucks) was recorded from the build before this change.

## 7. Decision log
- **2026-12-29** Spec drafted from `docs/BRIEF.md`: scope M1-M5 (Autopilot simplified to feature distance), M6 deferred; decisions D1-D30 proposed. `FEATURE_MEDIAN` to be calibrated and recorded here by the M1 builder.
- **2026-12-29** Critique pass folded in: hard render budgets and capped loops (D14, D17, AC1.8); no tile-distance check against carried-over parents; user codes never rejected (D9); determinism reworded to same-engine bit-exact (D2); compressor removed from live output (D10); autopilot undo via `undoTo` (D20); safer Anything baseline and 8 kHz piercing limit (D7, D9); early render stop (D1); lock > category precedence; scope trimmed (session rename/delete, ancestor-only export); AC1.5, AC2.5, AC3.4 and AC4.3 made testable. Q2 and Q5 decided without the user; Q7 added.
- **2026-12-29** User approved the spec with all defaults (Q1 own JS synth, Q3 rows by depth, Q4 categories constrain children, Q6 trim, Q7 Impacts on first launch). Building M1-M5 with a single builder.
- **2026-12-29** First prototype built (`index.html`) with Playwright acceptance tests (`tests/acceptance.js`); all 34 automated checks pass. Builder decisions:
  - `FEATURE_MEDIAN` = **1.66** (measured: median pairwise distance of 200 accepted random "Anything" sounds, testseed 1; 5th percentile 0.85). So `TILE_MIN_DIST` = 0.133 and `BAN_RADIUS` = 0.50.
  - `overlimited` threshold raised from 10 % to **25 %** of loud samples with > 6 dB gain reduction. M1 data: at 10 %, 19 % of UI blips and 10 % of impacts were rejected, mostly short clean transients.
  - Category tweaks after listening data: Impacts `am.hold` [0,0.45] and `am.release` [0.3,0.8] (impacts were all stuck at the 0.3 s floor); UI blips `am.hold` [0.1,0.4], `am.release` [0.15,0.45] and `fl.cutoff` [0.45,1] (cut-off-below-pitch blips rendered as silence).
  - Normalise → limit → re-measure runs up to 6 passes (spec gave no number) so limited sounds still land within ±1 dB of -18.
  - Constant or near-constant input (AC RMS < 1e-4) is classed `silence` before the DC blocker; otherwise the blocker's start-up transient survives.
  - Immigrants and fallback sounds have no parents but sit in their generation's row (depth = the grid's depth), not row 0, so each grid reads as one row.
  - When the per-breed render budget (45) is spent, remaining slots get the default genome without further renders (keeps the hard cap of AC1.8).
  - Tree Fit may zoom out below 0.2× when the tree is too deep to fit at 0.2× (wheel zoom then goes down to the Fit scale), so AC3.4's "Fit shows all rows" holds for 5 000 nodes.
  - Tile waveforms are scaled to the sound's own length (at least 0.25 s) with a duration label, instead of a fixed 3 s scale on which short sounds were unreadable.
  - Measured: generation 0 ready in ~200-350 ms; breed median ~60 ms; steering proxy mean feature-distance ratio 0.38 after 10 generations; 3★ vs 0★ parent supplies 80.7 % of genes.
- **2026-12-29** Reviewer pass (read-only agent against this spec). Fixed:
  - Fallback slots reuse the best safe candidate rejected earlier, else the default genome moved into the category, with locks applied and a per-slot seed. Six renders are reserved so this stays inside the 45-render budget.
  - Memory-only mode keeps every session's tree when switching sessions.
  - Text from lineage files is HTML-escaped, and imported origins and settings are validated; a crafted file can no longer run script.
  - A `#SB1-` link is cleared after import, so a reload does not import it again.
  - Shortcuts work after clicking checkboxes; on sliders only Space, arrows, Home/End and Page keys are left to the slider, so R plays the inspector draft.
  - A ban unpicks the sound in every generation, and breeding ignores banned picks.
  - Debounced saves capture the session or generation they belong to.
  - Session switch, new session and lineage import are refused while breeding or during Autopilot.
  - Keep edit is refused while busy, and an edit opened from the tree says which tile it will replace.
  - Only a primary-button first press swallows the following click.
  - Replay and Stop buttons added (visible controls for R and Esc); tiles have a play/pick/ban tooltip.
  - Primary-button hover is `#6a4bc7`, because white on `#9479e6` is only 3.4:1. Tree row labels are `#8f89ad`.
  - Tests tightened (AC1.5 in-page 1 s, AC3.1, AC4.1 incl. fallbacks, AC4.3 markers, AC4.7 locks and roles, AC5.4 parent identity), plus regressions R1-R5. 39/39 pass, including the full 500-breed AC1.8 run.
  - **D30 deviation:** `window.__SB` also exposes `engine` and `ui` helpers that mutate state. Playwright needs them to drive the criteria. They are test hooks, not a user API.
- **2026-12-29** Section 6 (then numbered 7) drafted (not approved): Stage A (SB2 100-gene fixed synth, bit-exact SB1 mapping, relaxed safety, features v2, novelty search, pool selection, workers, 5 new categories) and Stage B (M6 Grow: lanes-and-chains SB3 genome, innovation-id crossover, structural mutation, limits). Awaiting critique by a non-editing agent and user approval of QA1-QA9, QB1-QB4.
- **2026-12-29** Section 6 revised after a read-only critique, still awaiting approval. Changes: Stage A split into A1/A2/A3 (workers only if the budget is missed), and B approval deferred. Other categories ≤ 3 s, long sounds only in Drones/Textures/Bells with a 3 s preview. Coupled-form modal bank with a T60-derived pole clamp; string pitch fixed. Cost-estimate breed budget, with no wall-clock cap except a safety abort, and user codes never refused for cost. Novelty for immigrants only (ν = 0) and AC2.5 tightened to ≤ 0.6. Lazy v2 feature recompute (bans first). Masked canonical SB2 codes (136-283 chars). Piercing relaxed only in Drums & hats and Glitch, plus a sub-excursion check and a harshness proxy AC. 8-line FDN, denormal flush, chaos ≤ 300 Hz, mutation fixes. Non-circular novelty and coverage ACs. Session-counter innovation ids and anti-bloat removal weight. Decided QA1, QA7 and QA8. Sections renumbered: proposal = 6, decision log = 7.
- **Open (not done in this prototype):** AC0.3 (contrast, motion) and AC1.7 / AC2.7 (by-ear criteria) are checked only manually. Lineage export of "node plus ancestors", session rename/delete, and M6 are deferred. Reviewer's alternative, not adopted yet: render a fixed pool of ~24-30 candidates, then greedily pick the most mutually distant. It costs a predictable amount and spreads the grid better, but tiles would appear only after selection. It changes D14, so it needs a spec decision.
- **2026-12-29** User approved section 6 with all defaults (QA2-QA6, QA9, QB1, QB2, QB4). Stage A approved; Stage B's spec is kept but its approval is deferred until A1/A2 are built and heard. Building A1.
- **2026-12-29** Step A1 built (single builder). The SB1 fixture (120 codes) was committed first, before any engine edit (A-D5). All 120 render bit-identically, with the same length and hue (A-AC2). The suite has 47 checks, all passing after the AC1.5 amendment below. A2 and A3 are not built. Builder decisions and deviations, with reasons:
  - **24 crossover modules, not 23:** the A-D9 list itself names 24 (10 + 10 + MX1-MX4).
  - **Sub excursion (A-D7)** is the < 80 Hz component (two one-pole LPs) with an RMS above **-16 dBFS** in any **1 s** window (250 ms hop). The spec's < 60 Hz, -10 dBFS and 500 ms let an 8 s full-scale 40 Hz drone pass (it measured -14.7 dBFS after K-weighted normalisation) and would reject a 0.6 s sub boom. The new setting separates the two by about 7 dB.
  - **Rumble** uses 2-pole Butterworth LPs at 25 and 35 Hz (standing for "below 20/30 Hz") on the **raw** signal, before the DC blocker and normalisation. One-pole cascades pass only 41 % of a 15 Hz sine's energy. Judged after gain, infrasound came out as `overlimited`, not `rumble`.
  - **The relaxed piercing centroid is 16 kHz, not 14 kHz:** a synthetic hat (noise high-passed at 7 kHz) has its centroid at 15.2 kHz. The 15 kHz whistle is still rejected by the tonal rule (more than 50 % of the energy above 6 kHz, flatness < 0.15, longer than 0.4 s).
  - **A-AC5 click test:** a decaying sound has a near-zero median step, so "no step > 4× the median step" cannot pass for any sound. The test is now: energy above 12 kHz with the sweep is ≤ that without the sweep + 3 dB. Measured -34.3 dB with the sweep and -30.8 dB without, so the sweep adds no zipper energy.
  - **Extra category ranges:**
    - Bells: pe.amount [0.4, 0.6] and am.sustain [0, 0.3], so bells do not glide or drone under the voice.
    - Plucks: am.sustain [0, 0.3] and am.hold [0, 0.5].
    - Drums: am.sustain, am.decay, am.release and ns.decay kept short.
    - Textures: am.hold [0.6, 1], am.sustain [0.5, 1] and ns.decay [0.7, 1], so the noise lasts.
  - **DSP details:**
    - Modal amplitudes are normalised to Σ = 2, and the "voice" exciter is scaled by (1 − r) per mode (unity resonant gain).
    - The mallet has area 1 and the noise burst 1.7/√L.
    - String dispersion uses allpass c = −0.8·stiff, with phase-delay compensation for the LP and allpass at f0. Measured pitch is within 0.1 % at stiffness 0 and 1.
    - Crush is a mid-rise quantiser gated to 0 below 1e-5, so silent tails stay silent.
    - Formant bands have Q 8 and gains 1 / 0.6 / 0.35.
    - The shifter uses the polyphase Hilbert pair; the image is 50 dB down.
    - For SB2-only paths, the early stop also tracks the string, comb, delay and reverb writes, the modal state and pending events.
  - **COST (A-D11), measured** with a sustained 8 s tone, including safety and features, in ms per second of gl.maxLen:
    - base 7.5;
    - modal 3.0, reverb 1.7, each matrix slot 1.0 (filter retunes), mod sources 1.0, shifter 0.5;
    - all other modules 0.2-0.4.

    `BREED_COST` stays 1200. The worst case (every module, 8 s, 16 events) renders in 133 ms; the slowest random render measured was 315 ms (Textures).
  - **Measured over 100 scripted breeds:** at most 39 renders and cost 1029 per breed, 0 aborts, slowest breed 1.44 s. Breed median 268 ms (was 63 ms with SB1). Generation 0 is ready about 1.03 s after navigation, so AC1.5's limit is amended from 1 s to A-D15's 1.5 s. Steering ratio mean 0.39 (SB1: 0.38).
  - **A-AC7 harshness proxy:** 0 % for both SB1 and SB2 among accepted Anything sounds, because the 8 kHz rule already removes them. The proxy is weak, and the A-AC17 listening check matters more.
  - **A-AC8 listening time:** median grid 4.6-23.8 s in every category (previews counted at 3 s).
  - **A-AC9:** checked through AC1.8 with 60-render and cost caps, plus a code costing 157 ms that imports and plays.
  - **Test hooks:** `__SB.fixture(codes)` computes fixture entries from codes, because a page opened from file:// cannot fetch the JSON; the test reads it in Node. `TEST_FLAGS.runaway` forces an unstable resonator for A-AC6. `state()` reports `renderer: 'main'`, fallbacks, aborts, cacheBytes and playingSec.
  - **A1 keeps D14's per-slot fill loop;** pool selection is A2.
  - **Still open:** A-AC17 (manual listening check by the user); A2 and A3.
- **2026-12-29** The reviewer's A1 findings, all fixed. The suite is now 51 checks, with regressions R6-R9.
  - **DC as rumble:** a DC offset counted as infrasound. A 5 Hz high-pass now runs before the rumble check (R6).
  - **Fill values on switch-on:** a module switched on by mutation, or by a category that keeps it always on, started from fill values. For example, a new matrix route was always "mod env → vowel", and Bells children all had md.level at 1.0. `switchOn()` now draws the module's genes (and the shared exciter and mod sources, if they were off) afresh inside the category range (R8).
  - **Modes above 0.45·sr** had their state erased. They are now muted but keep ringing at that limit, so they come back when the pitch falls (R7).
  - **Cost budget:**
    - It could be exceeded through heavy locked defaults. The reserve now covers two locked defaults.
    - Cost is charged once per distinct code in a breed, whatever the cache holds, so seeded runs no longer depend on cache contents.
    - Fallback slots past the budget repeat the default already made (R9, with every group locked to an 8 s parent).
  - **Fallback badge:** a fallback default that fails safety now shows the ⚠ badge, as user codes do.
  - **Low strings:** the early stop now inspects the whole string buffer, because the period of a low string exceeds the 1024-sample window.
  - **Denormals:** the flush now also covers the formant, Hilbert and reverb-allpass states.
  - **References** keep 3 s (D29) instead of growing to the new 8 s buffer.
  - **Not adopted, still open:**
    - A matrix row with source/target selects is shown as generic gene rows, with selects for the discrete genes.
    - A spare reused under budget pressure can sit in a slot of the other kind (child or immigrant).
    - The reviewer's alternative was to freeze the SB1 voice as a separate `renderSB1` so later SB2 work cannot disturb bit-exactness. It is not adopted yet, because the fixture test guards every change, but it is worth doing before Stage B.
- **2026-12-30** Step A2 built (single builder), then reviewed. The A2 review's fixes are included. Results:
  - **Built as specified:**
    - **features v2 (A-D12):** 35 numbers, `featVer: 2`;
    - **pool-based selection (A-D13);**
    - **novelty (A-D14):** a Novelty slider with `V` cycling 0 / 0.25 / 0.5; the immigrant is chosen for novelty; Autopilot ignores ν;
    - **idle recompute of older features**, plus on-demand recomputes, which are now stored.
  - **Measured constants:** `FEATURE_MEDIAN` = **1.57** (was 1.66). TILE_MIN_DIST and BAN_RADIUS stay at 0.08·M and 0.30·M.
  - **Builder decisions and deviations, with reasons:**
    - **Harmonicity:** frames are zero-padded to 2048, so the autocorrelation is linear and lags reach 60 Hz (the review found the first version circular).
    - **Modulation depth:** divided by total envelope energy, DC included. RMS is taken over 20 ms windows with a 10 ms hop, so a steady tone scores near 0.
    - **Immigrant candidates are made before the children,** so 8 s children cannot spend the cost budget before an immigrant exists.
    - **Each slot uses its own kind first,** with the top-up batch next and spares of the other kind only as a last resort, immigrant slot first. This fixes the A1 note that spares could cross slot kinds.
    - **D14's 4 immigrant tries come back** before the locked default.
    - **All-random grids** (generation 0 and New random) use 12 candidates, not 2 × 9, to stay inside generation 0's 1.5 s.
    - **The archive includes banned nodes,** since every node rendered is "visited".
    - **Idle recompute skips sounds estimated above cost 45** (heavy 8 s sounds); these are recomputed on demand.
    - **A loaded session's first breeds can differ under `?testseed`,** because the archive grows as idle recompute progresses. Fresh sessions are fully deterministic.
  - **Performance:**
    - typical render median 20 ms (p95 48 ms);
    - worst case 120 ms;
    - breed-to-grid median 0.3-0.6 s on a fresh page and **0.86 s** late in the test suite, with a large tree (max 0.99 s). That is within 1 s but with little margin; A1 took 0.25 s, before the pool rendered about 20 candidates. Yields use a MessageChannel, not setTimeout, which costs 4 ms per yield;
    - generation 0 about 1.05 s.

    Workers (A3) are not needed for A-D15.
  - **Not met, reported to the user** (the tests stay strict and fail):
    - **A-AC10 coverage: 0.94×** (SB2 120 cells against SB1 128; 0.88× before the harmonicity fix), not ≥ 1.5×.
      - Diagnosis: random SB2 genomes add modules on top of an oscillator voice. The four grid statistics hardly move, and turning every module on makes sounds *more* alike (86 cells).
      - Counting clusters at 0.5·M across all 35 features gives SB1 177 and SB2 188. A random body-only voice (modal or string, oscillators near silent) gives 255.
      - So the generator, not the synth, limits coverage. A fix ("voice families" in random genomes) is a spec change awaiting the user.
    - **A-AC11 novelty: 0.97×** (39 cells against 40), not ≥ 1.15×. Its second part, that ν = 0 gives first-acceptable selection, passes. Only 1 tile in 9 is an immigrant, so its effect on whole-tree cell counts is diluted below noise. The AC's measure is in question.
    - **A-AC13b:** a single render cannot be split on the main thread. A cold first render of a sound with many modules took 57-93 ms (60 ms in the final run), against the 50 ms frame limit. The functional part (A-AC13) passes. Fixing it needs A3 workers or the resumable render proposed for long drones.
  - **Test fix:** AC4.3 and A-AC13 counted the carried-over parent (the user's pick) as a new child. Under v2 features it sat inside its banned sibling's radius. They now count only nodes born in the current generation.
  - **Suite:** 56 checks, 53 pass. The 3 failures are A-AC10, A-AC11 and A-AC13b, above. The 120 SB1 fixtures are still bit-identical.
  - **Long drones (user request, 2026-12-29):** drafted and critiqued, and the critique folded in, in `docs/proposals/long-drones.md`. Awaiting the user's answers to QLD1-QLD11; nothing built.
- **2026-12-30** User approved the long-drone proposal with all defaults (QLD1-QLD11), merged here as 6.9; Stage B renumbered SB4. The user also asked for a "voice families" spec (fixes A-AC10); being drafted in `docs/proposals/voice-families.md`, then critique, then user approval. Building LD-MVP (single builder), starting with the SB2 fixture (LD-D12).
- **2026-12-30** LD-MVP built (single builder) and reviewed; the review's fixes are included. `tests/long-drones.js` passes **13/14**.
  - **Passing:** LD-AC1-6 and LD-AC8-13 (LD-AC3 also has a 10-breed repeat, LD-AC3b). The SB1 and SB2 fixtures are bit-exact. A2's seeded breeds are unchanged (9/9 grids identical to the A2 build).
  - **LD-AC6 safety:** 100 % of excerpts are within ±1 dB of -18. The worst short-term window after 10 s is -15.9 dB. **Late ⚠ share: 12 % of full sounds (calibrated; regression bound ≤ 20 %).**
  - **LD-AC8 memory:** heap growth 25 MB per full render; longBytes 8 MB.
  - **LD-AC7 fails (open, needs the user):**
    - a Long drones breed takes **2.7 s median and 3.5 s p95**, against targets of < 1 s and < 2 s;
    - a 60 s full render takes **1.8 s**, against ≤ 1.5 s;
    - the worst Play-full task is 51 ms, against ≤ 50 ms.

    **Cause:** an 8 s excerpt with Drones' modules costs 200-400 ms to render and make safe, and a grid needs about 10 of them. The assumption in LD-D6, "costs the same as a Drones breed", was wrong: Drones sounds stop early, at about 2 s, while excerpts never do. For the same reason the cost budget does not bound real time here, and in AC1.8 Long drones breeds take 2-4 fallbacks, because the budget allows about 9 renders. COST.LONG = 0.3 is measured as cost and kept low on purpose: charging the true time would leave grids short.

    **Options for the user:**
    - (a) render excerpts in a pool of Web Workers (Blob URL, works from file://); expected 2-4× faster on multicore;
    - (b) breed on a 4 s excerpt;
    - (c) accept about 3 s for this category.
  - **Deviations:**
    - **No kept render state:** Play full re-renders from 0, so it also re-renders the first 8 s (LD-D6). The review suggests keeping the suspended generator for the 9 tiles shown; this is not done yet.
    - **Slow layer:** p(t) is computed every 16-sample control block, not every 256 samples (smoother, cheap).
    - **Bipolar LONG genes:** centre values snap to 0 (|v| < 1e-6), because the cubic curve maps code 32768 to 3e-15, not 0.
    - **LD-AC4 test:** it zeroes both LFO depths. With LFOs left on, 1 of 50 sounds dropped 13 dB, from a stretched cutoff LFO sweep; that is movement, not the gate. Capping LFO depth in Long drones is left open.
    - **Rendering form:** the renderer is a generator (`renderGen`). One-shot renders use a plain copy compiled from the same source (RENDER_PLAIN), because the generator form is about 20 % slower.
    - **Breed rendering:** breeds render long excerpts in ~15 ms slices (`renderCodeSliced`).
    - **Crossover:** without a long parent, crossover skips the LONG genes, so seeded streams are unchanged.
    - **Full renders:** they are serialised.
    - **Tile waveform:** after Play full, a tile keeps 256 min/max columns of the full sound (WAVE_COLS, in memory only).
    - **Long drones pool:** 1.5× child slots (A-D15's first remedy).
  - **Main suite:** A-AC1, AC1.3, A-AC3 and A-AC8 were updated for LD: 106 genes, 25 modules, 16 lock groups; 8 s excerpt cap; `SB4-` is "newer"; long hover is ≤ 3 s. The main suite passes 52/56. Failing: A-AC10, A-AC11 and A-AC13b (open since A2), and AC1.8, which fails on Long drones time and fallbacks (same cause as LD-AC7).
  - **Still open:**
    - uncached long excerpts render synchronously (200-400 ms) when the inspector edits one or the tree plays one;
    - LD-AC7 measures `renderFull`, not the whole `playFull` path;
    - LD-AC14 is a manual check by the user.
- **2026-12-30** Voice families: critiqued (`docs/proposals/voice-families.md` §8). The critique blocks approving VF-D1-VF-D9 as they stand. Revised plan:
  1. approve VF-AC7 alone (paired) and the frozen SB1 baseline;
  2. run a test-only spike comparing families with a sparse "source simplex";
  3. take grid-target questions to the user with the data.

  Awaiting the user's approval. Nothing built.
- **2026-12-30** User approved UI polish (6.10) and Extended drones (6.11) with all defaults. Build order: UI polish, then Extended drones, one builder at a time.
- **2026-12-30** Built UI polish (6.10) and Extended drones (6.11, SB4); reviewer pass done and its findings fixed.
  - **UI polish:** as UI-D1-D6. Review fixes: tile badges (`preview`, `banned`) get a dark backing and `--kbd-t`/`--danger-t` text (they measured ~3.6:1 on tinted tiles); a banned tile dims its waveform and controls, not its badge, and keeps the playing halo; tree row labels get a dark backing over the dot grid; the page glow is painted on `body` only. `tests/ui.js` 5/5 (UI-AC2 now pixel-samples `.b-prev`, `.b-long`, `.b-banned` on Drones and Long-drones grids and the tree row label). Screenshots: grid, Extended player, help overlay.
  - **Extended drones:** gene 106 `lg.ext` (dz, values 90/120 s; the `dz` curve now takes per-gene values), `extOn`, `longLenOf` used for render length, labels, player, progress and WAV; SB4 = SB3 + trailing gene 106, written only when ext is on; SB4 without LONG is "damaged"; SB5+ is "newer". Category `extdrones`, LFO depths ≤ 0.6. No RNG draw for gene 106 outside Extended, so seeded Long-drones grids match the LD build (fixture `tests/fixtures/ld-seeded.json`, 9/9).
  - **Memory and speed:** full sounds render straight into an `AudioBuffer` (no copy before playback); `LONG_CACHE` keeps a 48 MB byte budget and evicts before allocating; WAV, CRC and waveform columns are sliced; the favourites ZIP turns each long WAV into a Blob at once, with a warning above 4 long sounds. Play full of a 120 s sound: ~3.7 s, no task > 50 ms, heap growth ~32-41 MB. Progress shows an estimate, including the safety pass.
  - **Review fixes:** the category beats locks (a locked Long drone group no longer keeps Extended children unextended, or long-category children short; ED-AC6c); the 30 s button keeps its LD rule; nodes of a newer format are hidden on opening a session, with a message (ED-AC8). §6.5 renumbered: Stage B is now SB6 (SB5 is reserved for the deferred long genes).
  - **Tests:** `tests/extended-drones.js` 11/11 (ED-AC1-AC8 plus 6b/6c; dead sections 0, 120 s Play full ≤ 6 s). SB1/SB2/SB3 fixtures exact, including 12 full-sound hashes. Main suite 52/56 and `tests/long-drones.js` 13/14, the same failures as the LD build: AC1.8 and LD-AC7 (long breed time, median 2.7 s; AC1.8 fallbacks 46/100 now that breeds include Extended), A-AC10, A-AC11, A-AC13b. Test updates: A-AC1/A-AC3 (107 genes, SB5 "newer"); AC1.3/A-AC8/LD-AC12 treat Extended drones as long; LD-AC8 uses the 48 MB budget (ED-D5 supersedes the 2-entry cache).
  - **Still open:** no heap test for the favourites ZIP itself; the player's 60/90 s buttons wrap to a second row in the narrow panel; the items still open from LD (uncached long excerpts in the inspector and tree, LD-AC7 breed time, LD-AC14 manual check); A-AC10, A-AC11, A-AC13b open since A2.
- **2026-12-31** User approved the 20 s Extended preview (6.12, defaults QEP1-QEP3). Built.
  - **Build:**
    - hover and 1-9 on a tile with `lg.ext` on play the 8 s excerpt, then hand off sample-exactly at 8 s to a 12 s tail rendered in slices (`previewTail`: 24 s through `safetyLong`, one reused 24 s scratch buffer, one render at a time);
    - `renderGen` gets a `capN` argument;
    - `PREVIEW_CACHE` keeps 3 tails;
    - Play full, Esc, Stop, another tile, a breed or Autopilot stop it.
  - **Review fixes:**
    - a late tail no longer ends the preview at 8 s;
    - the excerpt starts 20 ms ahead, so the hand-off cannot overlap;
    - an old voice's end no longer clears a new preview's label;
    - an aborted render also stops its safety pass (throws between slices);
    - with no tail coming, the UI falls back to an honest 8 s;
    - a tile redraw keeps the playing state and label;
    - Play full stops a playing preview;
    - the tile tooltip mentions 20 s and Esc.
  - **Tests:** `tests/extended-preview.js` 6/6:
    - the hand-off is exact on 7 forced cases;
    - hover plays 20 s and ends by 21 s, with no task > 50 ms;
    - a forced late tail plays on;
    - re-hover and redraw keep the state;
    - aborts stop within one slice;
    - the cache holds 6.6 MB;
    - Long-drone tiles keep 3 s.
  - **Open:**
    - the click-free fade and the no-overlap scheduling are by construction and not measured (an `OfflineAudioContext` test would cover them);
    - an uncached excerpt still renders synchronously on hover (the same LD open item);
    - during the preview the waveform shows the 8 s excerpt under a 20 s position bar.
  - **Full suites after the preview:** main 53/56 (A-AC13b passed this run; AC1.8, A-AC10, A-AC11 still fail as before), `long-drones.js` 13/14 (LD-AC7 breed time, as before), `ui.js` 5/5, `extended-drones.js` 10/11.
  - **ED-AC5 heap: fixed (2026-12-31).**
    - **Cause:** `safetyLong` allocated a fresh 3.8 MB (`subRmsDb`) and 2 MB (`isRumble`) buffer for every 10 s section, about 69 MB of garbage per 2-minute render. Peak heap growth depended on when the GC ran: 48-75 MB.
    - **Fix:** both take an optional scratch buffer, and `safetyLong` reuses one pair (only `ps[0]` needs resetting). Results are unchanged: every SB1/SB2/SB3 fixture matches, including the 12 full-sound hashes.
    - **Measured:** peak growth is now 34-36 MB in every run. 22 MB is kept, which is the sound itself.
    - **Test:** ED-AC5 collects garbage before its baseline, reports what is kept after a second GC, and leaves the test's own GC out of the long-task check. The 55 MB bound is unchanged. `extended-drones.js` is 11/11 on repeated runs.
- **2027-01-01** The user reported drum hits lasting 30 s and asked for a download button and wider sounds.
  - **Cause:** long sounds reached short categories through three paths: a switch kept the grid, picked parents were carried, and locks kept the length. Plain breeding already stayed in range.
  - **Process:** the proposal was drafted, critiqued and revised (§7); the user approved the defaults.
  - **Built:** 6.13.
  - **Review fixes:**
    - Keep edit took the dropdown's category;
    - open restored unchecked categories, and ran during a breed;
    - the ≤ 3 s categories wrongly required a 2 s cap;
    - the bin clamp could drop an allowed bin;
    - the unfit label was missing from the `aria-label` and could overflow;
    - Fav announced its state twice;
    - the bar was rebuilt on every refresh, losing focus;
    - the help check was vacuous.

    Also fixed, though older than this change: a deferred inspector waveform draw after the drawer closed.
  - **Chromium note:** the browser holds back rapid downloads after about 10 from one page ("allow multiple downloads"). DL-AC1' downloads 3 tiles and checks all 9 names through `wavName`.
  - **Tests:** `tests/lengths-download.js` 7/7, including 448 bred children that all fit and 54/54 seeded grids identical to the previous build.
  - **Next:** the wider-sounds spike (VF-S1').
  - **Full suites after 6.13:**
    - main 52/56 (AC1.8, A-AC10, A-AC11, A-AC13b: all open before);
    - `long-drones.js` 13/14 (LD-AC7, open);
    - `extended-drones.js` 11/11, `extended-preview.js` 6/6, `ui.js` 5/5.
    - AC1.8's fallbacks rose from 46 to 97 per 100 breeds, as the critique predicted. That script breeds into a different category each time, so its parents no longer fit and are not carried, leaving more child slots per breed. Fallbacks are safe first candidates and not part of the pass rule. AC1.8 still fails on its slowest breed (3.9 s, against 3.4-4.4 s before).
- **2027-01-01 Wider-sounds spike (VF-S1').** Test-only; `index.html` is unchanged. The report is in `docs/proposals/voice-families-spike/` and voice-families §9.
  - Against the real SB1 generator (800 accepted sounds, 2 seeds), leader clusters: today 1.09×, simplex 1.31×, families 1.36×.
  - The 4-D grid stays at about 1.0× for all three, and all three keep A-AC12.
  - Neither design reaches the 1.4× rule, so nothing is built (VQ3). It goes back to the user with the 18 sample WAVs per design.
