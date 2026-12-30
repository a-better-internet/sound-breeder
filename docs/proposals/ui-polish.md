# Proposal: UI polish (shading and accents)

Status: **draft, critiqued and revised 2026-12-30, not approved.** §4 overrides §1-§3 where they differ. Written 2026-12-30. User request: "spruce up the UI. Shading, accents. Right now it looks a little basic."
There is a working prototype (CSS layered onto the live page, plus a new waveform drawer). Its before/after screenshots were shown to the user. Nothing is built yet.

## 0. Constraints kept (CLAUDE.md visual rules)
- **Palette unchanged.** Every new shade is the existing colours mixed with alpha (white highlights, black shadows, the accent at low opacity). No new hues.
- **State is never carried by colour alone:** picked, starred, banned, favourite and locked keep their icons and labels.
- **Motion:** ≤ 150 ms, and off under `prefers-reduced-motion`.
- **Text contrast:** ≥ 4.5:1 on every new background. Muted text on the lightest new surface is checked (#9a94b8 on #2c2741 is about 5.0:1).
- **Self-contained:** no web fonts, no images, CSS and canvas only.

## 1. Decisions
**UI-D1. Depth.**
- **Panels and tiles:** a soft drop shadow, a 1 px inner top highlight, and a gentle top-to-bottom sheen.
- **Page background:** two faint accent-tinted radial glows over `#14121f` (top left and bottom right).
- **Header:** a gradient, a shadow, and an accent-to-transparent bottom rule.

**UI-D2. Accents.**
- The logo's "Breeder" gets an accent gradient.
- Section headings get a 3 px accent bar.
- The primary button, the selected crossover segment and the Long-drone player get accent gradients. The primary button glows on hover.
- Locked groups get a gold inner ring as well as the existing lock icon and "locked" label.

**UI-D3. Tiles.**
- **Hover:** the tile lifts 1 px with a deeper shadow, 120 ms.
- **Picked:** an accent glow ring, in addition to the existing ✓ PARENT label.
- **Playing:** a soft bright halo, replacing the brightness filter.
- **Banned:** stays dimmed, with ✕ BANNED.

**UI-D4. Waveforms.**
- The waveform is filled as one path with a vertical gradient in the sound's hue: brighter at the centre line, fading towards the edges.
- It has a soft glow, and a faint centre line.
- The full-length (WAVE_COLS) and excerpt modes are unchanged. The drawing cost stays ≤ 2 ms per tile.

**UI-D5. Tree.** A faint dot grid on the canvas background, so pan and zoom read better. Nodes and edges are unchanged.

**UI-D6. CLAUDE.md wording.** Add to the visual rules: "Shading uses alpha mixes of the palette (shadows, highlights, accent glows); no new hues."

## 2. Acceptance criteria
- **UI-AC1.** Before/after screenshots of the main view, the Long-drone player, the inspector, the node card and the help overlay at 1440×900, shown to the user.
- **UI-AC2.** Contrast: an automated check of the text colour against the computed background, for each text style on each new surface, gives ≥ 4.5:1.
- **UI-AC3.** With `prefers-reduced-motion: reduce` emulated, no tile transforms and no transitions longer than 0 ms.
- **UI-AC4.** `drawWave` takes ≤ 2 ms median per tile, and AC3.4 (the tree draws in < 16 ms) still passes.
- **UI-AC5.** The full suite passes as before. AC4.7 (states have an icon or label) still passes.

## 3. Questions for the user
- **QUI1.** Approve the look in the "after" screenshot as the direction? *Default: yes.*
- **QUI2.** Add the dot grid in the tree? *Default: yes.*
- **QUI3.** Tile hover lift (1 px)? *Default: yes, and off under reduced motion.*

## 4. Revisions after critique (non-editing agent, 2026-12-30)
- **Contrast.**
  - Accent gradients go *darker* from the accent (`#7c5cd6` → `#6a4bc7`; hover `#7356d0` → `#5f43b8`), so white text stays ≥ 4.5:1. The prototype's lighter top measured 4.0 and 3.25.
  - `kbd` text goes to `#b3aecf`.
  - Danger text goes to `#e07a8a`, fixing a failure that existed before this change (4.11:1).
- **Tile sheen** moves into `background-image` underneath the content. The tile's own hue tint is set with `backgroundColor`.
- **Canvas labels** (waveform length, tree rows) get a small dark backing. UI-AC2 also samples canvas pixels behind each label.
- **Tree dot grid** is drawn in `drawTree` in world coordinates, so it pans and zooms with the tree. It is culled to the view, and AC3.4 is re-checked.
- **No literal hexes.** Shades are written as `color-mix()` or alpha over the CLAUDE.md variables, and the few that remain become named tokens listed in CLAUDE.md. This is a CLAUDE.md change, approved with UI-D6.
- **Details:**
  - the tile border stays 2 px;
  - hover and focus use a neutral ring, not the accent, so they don't look like "picked";
  - a playing parent keeps its picked ring;
  - banned tiles get no shadow;
  - the waveform keeps the full-length (WAVE_COLS) path and `fmtClock`;
  - UI-AC4 is measured at deviceScaleFactor 2.
- **Order:** build UI polish first (it touches only CSS, `drawWave` and `drawTree`), then Extended drones, one builder at a time.
