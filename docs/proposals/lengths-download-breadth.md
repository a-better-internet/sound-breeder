# Proposal: category lengths, a download button on every tile, wider sounds (draft)

User request (2027-01-01):
> please ensure the lengths of the clips are matching the categories. we don't need a 1-3 second long drum hit to be 30 seconds in length. the longer times were intended for the drones.
> add a button where you can download individual clips in the main UI
> make it so the sounds can draw from a wider breadth of sonic possibilities and characteristics

## 1. Lengths: what is wrong (measured 2027-01-01)
Fresh random sounds already fit their category's length. Median / 90th percentile / maximum, over 150 sounds each:

| Category | Median | 90 % | Max |
|---|---|---|---|
| Drums | 0.5 s | 1.5 s | 2 s |
| UI | 0.3 s | 1 s | 1.5 s |
| Impacts | 0.6 s | 1.5 s | 3 s |
| Anything | 1.0 s | 2 s | 3 s |
| Drones | 2.8 s | 4.2 s | 7.5 s |
| Textures | 2.3 s | 4 s | 8 s |
| Long drones | 15-60 s | | |
| Extended drones | 90 or 120 s | | |

Plain breeding in Drums also stays at ≤ 2 s over 10 breeds. Three paths let a long sound into a short category:
1. **Switching category keeps the grid.** After switching from Long drones to Drums, all 9 tiles are still 30-60 s drones.
2. **Picked parents are carried into the next grid (D13).** Breeding in Drums from a long drone keeps that drone in slot 1, and any later pick of it carries it again.
3. **Locks beat the category's length.** `gl.maxLen` is in the Envelope lock group. With Envelope locked from a Drones parent, Drums children run 1.8-6.1 s.

(Long drones themselves mostly sustain: of 60 sounds, none drops more than 20 dB between 0-2 s and 8-12 s.)

## 2. Decisions: lengths
- **CL-D1 The category beats locks for length** (as LD-D1 and ED-D1 already do for LONG and `lg.ext`): `gl.maxLen` is always clamped into the category's range, even when Envelope is locked. The other Envelope genes stay locked.
- **CL-D2 Carried parents must fit the category.** When breeding, a picked parent whose length is outside the category's range is a parent as normal (its genes are used), but it is **not** carried into the new grid. Its slot gets a child instead, and the parent stays in the tree. "Outside" means:
  - a long sound in a non-long category;
  - a non-long sound in Long or Extended drones;
  - otherwise, longer than the category's `gl.maxLen` cap.
- **CL-D3 Switching category starts a new random grid in the new category** (QCL1 default), as one undoable step: Undo brings back the old grid, and the tree keeps everything. If the grid has unsaved picks or stars, a toast says "New Drums grid · Undo to go back". *(Alternative, if QCL1 says so: keep the grid, and label each tile that doesn't fit "from Long drones · 0:30", not by colour alone, with a hint "3 sounds don't fit Drums".)*
- **CL-D4 Imports and pasted codes** keep their own length: they are the user's own choice. They are labelled as in CL-D3 when they don't fit.
- **CL-D5 Length table unchanged:** the caps above stay (Drums ≤ 2 s, UI ≤ 1.5 s, Impacts ≤ 3 s). *(QCL2: tighten any of them?)*

## 3. Decisions: download button
- **DL-D1** Every tile gets a **download button** (⤓, labelled "WAV"), next to Code, with the tooltip "Download WAV (W)". `W` downloads the focused tile.
  - A long drone downloads its whole sound, rendered with the player's progress text on the tile. Favourites ZIP and Export WAV stay as they are.
- **DL-D2 File name:** `sound-breeder-<category>-<first 8 chars of code>.wav`, where the category is the one the sound was made in, or `import`. It is the same safety-processed WAV as Export WAV (16-bit, 48 kHz, mono).
- **DL-D3** The node card and the inspector already have export. The tree is unchanged.

## 4. Wider sounds
This is the pending **voice-families** work (`docs/proposals/voice-families.md`). It was critiqued on 2026-12-30 and its revised plan has been awaiting approval since. The critique found no evidence that the grid-coverage target can be reached. It proposed a test-only spike before building, comparing:
- voice families: a random sound first picks a kind, such as oscillator, noise, modal body, string or formant voice, then draws genes for that kind;
- a sparse "source simplex": a random sound gives most of its level to one or two sources, instead of mixing all five.

**Proposed now (VF-S1):** run that spike as the next step. It is test-only, with no change to `index.html`. It measures:
- coverage;
- steering (A-AC12);
- reject rate;
- first-grid time;

on 2 seeds. I then bring you the numbers and the design that wins, with audio examples (a sample grid of each, as WAVs), before anything is built. Drone categories keep sustained sources only; every exciter is a transient, so a "drone" from a struck body would just die away.

## 5. Acceptance criteria
- **CL-AC1:** 200 breeds across the categories, including Envelope locked from a long or Drones parent: every **new** child (not imports) is inside its category's length range. No Long or Extended sound appears in a child slot of a non-long category.
- **CL-AC2:** breeding in Drums with a long drone picked gives 9 tiles, all ≤ 2 s; the long parent stays in the tree with its lineage edge.
- **CL-AC3:** switching category gives a new grid whose 9 tiles all fit the new category. Undo restores the previous grid exactly, with its picks. Under the QCL1 alternative, the labels and hint are shown instead.
- **CL-AC4:** unchanged elsewhere:
  - seeded grids in Long drones match `tests/fixtures/ld-seeded.json`;
  - the SB1-SB3 fixtures are exact;
  - seeded grids in other categories without locks are unchanged.

  (CL-D1 only changes results when Envelope is locked, and CL-D2 only when a parent doesn't fit.)
- **DL-AC1:** each tile's download button and `W` produce a WAV whose samples equal Export WAV's for that node. For a long drone it is the full length. The file name follows DL-D2.
- **DL-AC2:** the button is reachable by keyboard, has a visible focus ring and tooltip, and passes the contrast test (UI-AC2). It is listed in help.
- **VF-S1:** the spike report (numbers and sample WAVs) is in `docs/proposals/voice-families.md` §9. No app change.

## 6. Questions for the user
- **QCL1** On switching category, should the grid be kept, with the mismatched tiles labelled, or should a new random grid in the new category start at once (Undo brings the old one back)? *Default: new random grid at once.* Your request suggests the grid should always match its category.
- **QCL2** Keep the length caps (Drums ≤ 2 s, UI ≤ 1.5 s, Impacts ≤ 3 s), or tighten them? *Default: keep.*
- **QVF** Run the wider-sounds spike now (test-only, results and sample grids before building)? *Default: yes.*

## 7. Revisions after critique (binding; supersede §2-§5 where they differ)
The critique (2027-01-01) found four problems that would ship as bugs:
- DL-D2's file names collide: the first 8 chars of a code are the same for most sounds;
- generating a grid on a category switch breaks undo (generations store no category), Autopilot, busy breeds, arrow-key use of the dropdown, redo and six test files;
- "fits the category" is undefined;
- the length table was wrong: the UI cap is 2 s, not 1.5 s.

**Lengths**
- **CL-D0 `fits(q, cat)`, one definition.** A sound fits if:
  - in Long drones, LONG is on and `lg.ext` is off;
  - in Extended drones, `lg.ext` is on;
  - in every other category, LONG is off and its `gl.maxLen` cap is inside the category's range. The cap is what sets a sound's length: envelope, repeats, delay and reverb are all cut at it.

  The caps per category:

  | Cap | Categories |
  |---|---|
  | ≤ 2 s | Drums, UI |
  | ≤ 3 s | Impacts, Whooshes, Alarms, Creatures, Plucks, Glitch, Anything |
  | 2-6 s | Bells |
  | 4-8 s | Drones, Textures |
  | 15-60 s | Long drones |
  | 90-120 s | Extended drones |

  A trimmed sound can be shorter than its cap. That is fine: a lower bound is not enforced for short sounds.
- **CL-D1' The category beats locks for length.** In `longRule`, which covers children, immigrants and the default, `gl.maxLen` is clamped to the nearest bound of the category's range, both ends, even when Envelope is locked. Long categories are skipped, because there the gene is silent.
  - **With QCL3's default,** the envelope's hold, decay and release are clamped the same way in short categories (Drums, UI, Impacts, Plucks). A locked drone envelope then still gives a hit in Drums, not a 2 s tone chopped off. Attack stays locked.
  - D7 and D18 are amended: "locked genes are kept unless the category's length rules override them".
- **CL-D2' Carried parents must fit.** A picked parent that doesn't fit the breed's category is used for its genes, but is not carried into the grid. Its slot becomes a child; the immigrant count stays 1. The tree keeps the lineage edge.
  - `makeGeneration` keeps a `carried` list separate from `parentIds`. D13 and AC2.1 are amended.
  - Exempt: Import, whose slot 1 is the import itself, and Keep edit (CL-D4).
  - "Breed from this" on an unfit node gives a grid without that node, as intended.
  - Autopilot: if no start pick fits, its best match is not carried, and it still stops after 8 generations without improvement.
- **CL-D3' No grid is generated on a category switch.** Each generation stores its `category`, and Undo, Redo and open restore it (D20 is amended). The dropdown means "the next breed or new grid".
  - When the grid's category differs from the dropdown, a one-line bar over the grid reads "This grid is Long drones · [New Drums grid (N)] · Space breeds into Drums".
  - Tiles that don't fit the dropdown's category carry a text label, "from Long drones · 0:30", not colour alone.
  - Picks are kept, so cross-category breeding still works.
  - No test or seed changes.
- **CL-D4' Imports, pasted codes and Keep edit** keep their own length. They are labelled "doesn't fit Drums · 0:30" when they don't fit.

**Download**
- **DL-D1'** Every tile gets a ⤓ button, labelled "WAV" (icon only when the tile is under 300 px wide), with the tooltip "Download WAV (W)".
  - `W` downloads the focused tile: not the inspector draft, not a pending tile, and it ignores key repeat.
  - A long drone renders first, with progress keyed by code. A second click while it renders is ignored.
  - A download aborts an Extended preview.
- **DL-D2' File name:** `sound-breeder-<category>-<8-hex fnv1a of the code>.wav`. The category is the breed's own, stored on the node from the generation snapshot, and kept in lineage export and import; `sound` if unknown.
  - 9 tiles always give 9 different names.
  - Export WAV and the favourites ZIP use the same scheme, which fixes their near-collision too.

**Wider sounds (VF-S1')**
- A test-only spike on a patched temporary copy of `index.html` (`__SB` cannot replace the internal `randomGenome`). It compares voice families with the critique's fixes against the source simplex, on:
  - grid cells and cluster counts, 2 seeds;
  - A-AC12 steering;
  - reject rate;
  - first-grid time;

  against the frozen SB1 baseline checked against git.
- Decision rule (voice-families §8): the simpler design that reaches ≥ 1.4× and keeps A-AC12.
- Report and 2 sample grids (18 WAVs per design) go in `docs/proposals/voice-families-spike/` and §9 of voice-families.md. Nothing is built before you hear them and approve.

**Criteria (replace §5)**
- **CL-AC1':** 200 breeds across the categories, including Envelope locked from long and Drones parents: every new child fits (CL-D0), and no long sound is in a child slot of a non-long category.
- **CL-AC2':** breeding in Drums with a long drone picked gives 9 tiles, all fitting. The long parent stays in the tree with its edge.
- **CL-AC3':**
  - after a switch, the grid is unchanged, the bar shows, and unfit tiles carry the label;
  - Undo, Redo and open restore each grid's own category;
  - switching during a breed or Autopilot changes only the next one.
- **CL-AC4':** seeded grids in Long drones (`ld-seeded.json`) and in every category with no locks and no unfit picks are identical to today. The SB1-SB3 fixtures are exact.
- **CL-AC5':** a locked drone envelope in Drums gives children whose hold, decay and release are inside Drums' ranges (QCL3 default).
- **DL-AC1':**
  - each tile's button and `W` give the same samples as Export WAV;
  - a long drone downloads at full length;
  - 9 tiles give 9 different names.
- **DL-AC2':**
  - keyboard reachable, with a visible focus ring;
  - contrast ≥ 4.5:1, also on banned tiles;
  - no overflow at 1024, 1280 and 1440 px wide;
  - listed in help.

**Questions (replace §6)**
- **QCL1'** On a category switch, should the grid stay, with a bar offering a new grid (the revised default), or should a new grid start at once? *Default: stay, with the bar.*
- **QCL2'** The long-ish categories are Bells (2-6 s) and Textures and Drones (4-8 s). Keep them, or cap Bells and Textures at 3 s because "longer times were intended for the drones"? *Default: keep, since bells and textures ring out by nature.*
- **QCL3** When Envelope is locked from a long parent, should short categories still force their own hold, decay and release? *Default: yes*, so a drum always sounds like a hit.
- **QVF** Run the wider-sounds spike now (test-only; numbers and sample grids before building)? And is there a kind of sound you feel is missing (voices, metallic, glitchy, acoustic-like, noisy), so the spike can aim at it? *Default: run it, aimed at coverage in general.*
