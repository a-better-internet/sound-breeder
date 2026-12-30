# Proposal: Extended drones (up to 2 minutes)

Status: **draft, critiqued and revised 2026-12-30, not approved.** §5 overrides §1-§4 where they differ. Written 2026-12-30 after LD-MVP (SPEC 6.9). User request: "an 'extended drone' option where the drones go to a full two minutes. I don't mind if it takes longer to render."

## 0. Questioning the idea first
- **Why not just add 90/120 s to `lg.len`?** `lg.len` is a 6-step gene that has shipped in SB3 codes. Adding steps would remap every existing SB3 code to a different length. CLAUDE.md forbids that.
- **Why not reuse Long drones with a toggle?** The length must live in the genome (it is the single source of truth). A UI toggle would make the same code sound different in different sessions.
- **What gets slower:**
  - Breeding is unchanged: it auditions the same 8 s excerpt, at the current ~2.7 s per breed (LD-AC7, open).
  - Only Play full and export get slower: about 3.5-4 s to prepare 120 s, with a progress label. The user accepted this.

## 1. Decisions
**ED-D1. A new category, "Extended drones".**
- It has the same ranges as Long drones, plus the new gene `lg.ext` always on.
- Every other category, Long drones included, keeps `lg.ext` off.
- The category rule beats locks, as LD-D1 does for LONG.

**ED-D2. One new gene, `lg.ext` (gene 106), in the LONG module.**
- **Curve:** a `dz` curve with an off zone, then **90 s** and **120 s**. When on, it overrides `lg.len`'s length; `lg.len` must still be on, because it enables LONG.
- **Path:** p(t), the 3 s end fade, the gate (lg.len − release) and stretch all run over the extended length.
- *Reason:* a single gene keeps every SB3 code exact, and children can move between 90 and 120 s.

**ED-D3. Codec: SB4 = SB3 + `lg.ext`.**
- `NG_SB4 = 107`. The SB4 payload is SB3's, with count 107 and gene 106 written when LONG is on.
- **Canonical form:** with `lg.ext` off a code is written as SB3 (or SB2 if LONG is off). An old LD build shows "Made by a newer Sound Breeder (SB4)".
- **Renumbering:** Stage B (not approved) becomes **SB5**, again with an exact SB4 conversion. LD-D2's frozen-count rule is unchanged.

**ED-D4. Rendering and safety are unchanged in kind.**
- The same resumable render and streaming safety are used: rider, limiter, checks per 10 s, and the late ⚠.
- With the existing ~15 ms slices, 120 s takes about 3.5-4 s on the main thread.
- The full-render queue (one at a time) stays.

**ED-D5. Memory.**
- 120 s of Float32 is 23 MB. `LONG_CACHE` becomes a byte budget of **48 MB**, instead of a count of 2: two extended sounds, or several long ones.
- Peak heap growth per full render can be up to **80 MB** (60 s measured 25 MB; this scales with the output plus work arrays).
- WAV export of 120 s is 11.5 MB (16-bit). The favourites ZIP renders its sounds one after another, so only one full Float32 buffer is held at a time.

**ED-D6. UI.**
- Tiles say "long 2:00". The player gains **60 s** and **90 s** buttons, shown when the sound is long enough.
- ←/→ stay at ±10 s; Shift+←/→ jump ±30 s.
- Progress stays as "rendering 40 %", plus an estimate ("≈ 4 s").
- Everything goes in the tooltips and the `?` overlay.

## 2. Acceptance criteria (headless Playwright)
- **ED-AC1 Codec.** 1000 random Extended genomes round-trip canonically as `SB4-`. With `lg.ext` off a code encodes `SB3-` (or `SB2-`). `SB5-` is "newer". All SB1, SB2 and SB3 fixture codes stay bit-identical. An SB3 fixture of 60 codes is recorded **before** the change, as LD-D12 did.
- **ED-AC2 Determinism.**
  - A 120 s render hashes the same with step sizes of 1 s, 7 s and one single step, and after a reload.
  - The excerpt is the exact prefix of the full sound.
- **ED-AC3 Safety.** Over 20 full Extended sounds:
  - every sample is finite and ≤ 0.891;
  - no short-term window after 10 s goes above -14 dB;
  - the late-⚠ share is logged.
- **ED-AC4 Length and gate.** The WAV has 90 or 120 × 48 000 samples. With nothing routed and no LFO, the last 10 s before the fade stay within 12 dB of the first 10 s.
- **ED-AC5 Performance.**
  - A 120 s full render takes ≤ 6 s.
  - No main-thread task is > 50 ms while it renders.
  - Peak heap growth is ≤ 80 MB, and `longBytes` ≤ 48 MB after 5 full plays.
- **ED-AC6 Categories.** No other category produces `lg.ext` on, in random genomes, children or immigrants, including with every lock on.
- **ED-AC7 UI.** The 60 s and 90 s buttons seek correctly, and Shift+→ moves +30 s. The new controls appear in the tooltips and the help.

## 3. Risks
- **Listening fatigue over 2 minutes.** The rider caps loudness, and the -3 dB playback trim applies. This needs the user's manual check (as LD-AC14).
- **Memory on low-end machines** (two 23 MB buffers). The budget is a constant and easy to lower.
- **Breed speed is unchanged** but already slow (LD-AC7): that decision is separate (QED4).

## 4. Questions for the user (each with a default)
- **QED1. Lengths:** 90 s and 120 s? The alternatives are 120 s only, or 75/90/105/120. *Default: 90 and 120.*
- **QED2. A separate "Extended drones" category,** rather than adding lengths to Long drones? *Default: yes.* Each grid then keeps a predictable listening length.
- **QED3. Renumber Stage B to SB5?** *Default: yes.*
- **QED4. Long and Extended breed speed** (LD-AC7 is open at ~2.7 s): keep it for now and plan Web Workers separately? *Default: keep, and spec the workers later.*

## 5. Revisions after critique (non-editing agent, 2026-12-30)
- **Codec (the blocker).**
  - **Where gene 106 goes:** it is a *trailing* gene, not part of `OPT_MODULES.LONG` (which stays 100-105, so every SB3 code keeps its length).
  - **How SB4 decodes:** an SB4 code has count 107 and requires mask bit 15 (otherwise "damaged"). Gene 106 is read after the LONG genes and before the seed.
  - **Canonical form:**
    - an SB4 code with ext in its off zone decodes as ver 3 and re-encodes to the same SB3 string;
    - `canonical()` resets 106 to fill (inside the off zone) when LONG or ext is off;
    - `audibleMask` treats 106 as inaudible without LONG.
  - All of this goes into ED-AC1.
- **One length function.** A single `longLenOf(q)` applies the override and is used everywhere the length is read: the render, `fullLen`, progress, labels, the player and the WAV. The `dz` curve reads the gene's own list of values. An AC checks that "2:00" shows in every place.
- **Seeded streams.** Gene 106 draws nothing unless the category is Extended or a parent has ext on. `longRule` clears ext in every other category, Long drones included. New ACs:
  - seeded Long-drones breeds are identical to the LD build;
  - an Extended parent bred in Long drones with every lock on gives SB3 children.
- **Memory, restated.**
  - **Per render:** about 2.2× the output, so the AC is **≤ 55 MB** growth per 120 s render.
  - **Worst case held:** the cache plus a playing AudioBuffer plus a render in flight, about 160 MB in total with the render cache.
  - **Changes:** evict before allocating, and cache the AudioBuffer itself instead of a duplicate Float32 copy.
  - **Favourites ZIP:** it builds incrementally and warns above 4 long favourites, with an AC on the heap during a ZIP of 5 Extended sounds.
- **Long tasks.** The copy into the AudioBuffer, the one-time buffer grow, `waveCols` and `wavBytes` are sliced. ED-AC5 measures the whole `playFull` and export path, not only rendering.
- **Safety at LD-AC6's strength.**
  - The extremes sweep is included.
  - The late-⚠ share gets a calibrated, logged bound.
  - Every 10 s section must stay finite and above -60 dB until the fade.
  - The LFO-depth cap is decided for Extended (proposed: amp and cutoff LFO depth ≤ 0.6).
- **Prefixes** are assigned in build order: ED takes SB4; the deferred long genes (6.9.5) take the next prefix; Stage B moves to the one after that. Each new format converts the previous one exactly. SPEC 6.5 says so.
- **Tests to update:** gene and lock counts, the category count, "newer" moves to SB5, and the paste-box hint. A downgrade AC: an LD build opening a session with SB4 nodes shows a clear message, not an error. About 100 s more test time.
- **Player.** Seek buttons appear only below `len − 10 s`. Shift+←/→ is handled only while the player has focus.
