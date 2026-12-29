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
**D7. Categories restrict normalised gene values, not the mapping.** Each category is a list of [lo, hi] ranges on g. Random genomes (generation 0, immigrants, "New random") are drawn uniformly inside the ranges; children are clamped into them after mutation (reflect at bounds). Parents are never altered. Choosing "Anything" removes all clamps except the Anything baseline. *Reason:* genome codes stay category-independent; the category is stored as node metadata only. (Open question Q4.)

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

**D11. Audio unlock.** Rendering needs no AudioContext (D1), so generation 0 renders and draws on load. The AudioContext is created on the first `pointerdown`/`keydown`. Until then a non-blocking banner says "Click or press any key to enable sound"; that first click does not pick a tile. Hover does nothing audible before unlock and logs no errors.

### Features and distances
**D12. Feature vector (28 numbers), computed once per accepted render and cached on the node.** Frames: 1024-point Hann FFT, hop 512, on the normalised sound.
- Envelope (11): RMS dB relative to peak in slices bounded at 0, 10, 25, 50, 100, 200, 400, 700, 1100, 1600, 2200, 3000 ms; clipped to [-60, 0], divided by 60 (silence past the end = -60).
- Spectrum (12): energy-weighted mean log band energies, 12 log-spaced bands 50 Hz..16 kHz, dB relative to total, clipped to [-60, 0] / 60.
- Scalars (5, weight 0.5 each): log2 centroid / 14, centroid change (late half - early half, octaves / 4), mean spectral flatness, zero-crossing rate × 10, attack time (to peak) log10(ms)/3.
Distance = weighted Euclidean. The builder computes the median pairwise distance **M** of 200 random "Anything" sounds (fixed test seed) once, hard-codes it as `FEATURE_MEDIAN`, and records the value in the decision log. Thresholds are multiples of M: `TILE_MIN_DIST = 0.08·M`, `BAN_RADIUS = 0.30·M`, similarity = 100·exp(-d/M) %. *Reason:* one perceptual measure for diversity, bans and Autopilot; gene distance misses silent genes (e.g. noise tone when noise level is 0).

### Breeding
**D13. Generation composition (always 9 tiles).** Slots 1..k: the k picked parents (1-4) carried over unchanged, in pick order. Last slot: one immigrant if the toggle is on (default on). The rest are children. Tiles show a "parent" / "new" label.

**D14. Candidate loop per child slot, with hard budgets.** Make a candidate (D15-D17), render, run safety, then check distances: to every ban ≥ BAN_RADIUS, and to every *child or immigrant* already placed in this grid ≥ TILE_MIN_DIST. Children are not compared with the carried-over parents: at low adventurousness they are meant to sit close to them. Each slot gets **8 tries in all**, shared between safety and distance failures. The best try is kept if none passes all checks: the highest minimum distance among safe tries. If no try was safe, an immigrant is tried 4 times, then a built-in safe default genome. A whole breed has a **budget of 45 renders**; once it is spent, every remaining slot takes its first safe candidate, or the default genome. Each fallback is counted in `__SB.state().lastBreed.fallbacks`. Rendering yields to the browser between candidates, tiles appear as they finish, and Breed is disabled until the grid is complete. Every loop in the engine has an explicit cap. The breeding RNG is `mulberry32`, seeded from `Math.random` at boot or from the URL `?testseed=N` (tests). Breeding randomness is not part of the genome.

**D15. Parent weights.** weight = 1 + stars (0-3 stars → 1-4). Starring an unpicked tile picks it; if 4 are already picked, it shows the "Up to 4 parents" note and does not star. Unpicking clears its stars. The primary parent = highest weight, ties to the earliest pick.

**D16. Crossover modes (default: Module).**
- Uniform: each gene from a parent chosen with probability ∝ weight.
- Module: each of the 10 modules from one parent chosen ∝ weight.
- Blend: per child, α_i = weight_i·(0.25 + u_i), normalised; continuous genes = Σ α_i·g_i in *normalised* space (curves make that perceptually even); disc genes from a parent chosen ∝ α.
- One parent: the child is a copy, then mutated.
- Seed: from the parent that supplied the NOISE module (Module), else a parent ∝ weight; replaced with a fresh seed with probability 0.1·adventurousness.

**D17. Mutation**, adventurousness a ∈ [0,1] (default 0.35, step 0.05): σ = 0.005 + 0.12·a^1.5. Each unlocked continuous gene: with p = 0.25 + 0.5a add N(0, σ); independently, with p = 0.02 + 0.08a jump to uniform within its category range. Disc genes only change by a jump (p doubled) to a different bin; a disc gene whose category range holds only one bin is skipped. Reflect at range bounds, then quantise. If no gene changed, force one N(0, max(σ, 0.02)) nudge on a random unlocked continuous gene; if there is none, the child stays an unchanged copy (no further loop).

**D18. Locks.** Locked groups (D5) are copied from the primary parent into every child after crossover and are never mutated. Locks also apply to immigrants when a parent exists (the whole generation shares the locked part). Locks persist in session settings; locking everything shows "All groups locked: children will equal the parent" and disables Breed.

**D19. Bans.** Right-click, ban button or X on a tile. A banned tile cannot be picked (banning unpicks). Bans are session-wide and apply to all later breeding (most recent 200 used). Unban via the tile or tree node card.

**D20. Undo/redo covers grid-changing actions only:** breed, new random, open generation, breed from tree node, autopilot run (one step), inspector commit, code import. Undo shows the previous grid with its picks and stars; the abandoned generation stays in the tree. Redo stack is in memory; the undo chain is the persisted `prevGenId` links, except that an autopilot run's last generation stores `undoTo` = the generation before the run, and undo follows `undoTo` when it is set. Picks, stars, bans, favourites and settings are not undo steps (each is one click to reverse).

### UI and interaction
**D21. Audition.** Pointer resting on a tile for 60 ms plays it (sweeping across tiles does not fire a burst). Moving to another tile switches; leaving lets it finish. Click on the tile body toggles pick and does not restart playback. Every tile also has visible buttons: pick (checkbox), stars (cycles 0-3), ban, favourite, copy code, and a mini waveform. Touch is not a target for the first prototype, but tap plays and the pick button picks. Max 4 picks; a 5th shows an inline note "Up to 4 parents".

**D22. Keyboard map** (ignored while typing in inputs; uses `event.code` so Shift+digits work on all layouts):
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

**D28. Export/import.**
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
- **AC2.1** Breed is disabled with 0 picks; with k = 1-4 picks the new grid has the k parents unchanged (same codes) in slots 1..k, the immigrant (if on) in slot 9, children elsewhere.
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

## 6. Decision log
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
- **Open (not done in this prototype):** AC0.3 (contrast, motion) and AC1.7 / AC2.7 (by-ear criteria) are checked only manually. Lineage export of "node plus ancestors", session rename/delete, and M6 are deferred. Reviewer's alternative, not adopted yet: render a fixed pool of ~24-30 candidates, then greedily pick the most mutually distant. It costs a predictable amount and spreads the grid better, but tiles would appear only after selection. It changes D14, so it needs a spec decision.
