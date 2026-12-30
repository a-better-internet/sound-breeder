# Sound Breeder: agent instructions

**Before any work, read `SPEC.md`** (goals, decisions, reasons, acceptance criteria). **After any work, update `SPEC.md`**: record new decisions with their reasons, tick or amend acceptance criteria, and note anything left open. The original brief is in `docs/BRIEF.md`; SPEC.md wins where they differ.

## Workflow
1. Spec changes are drafted, critiqued by a second agent that does not edit, and approved by the user before building.
2. One builder at a time while the app is a single file (agents editing the same file overwrite each other).
3. After building, the `reviewer` subagent (`.claude/agents/reviewer.md`) checks the result against SPEC.md. Fix what it finds, then report what changed and what is still open.
4. For UI changes, take before/after screenshots with the pre-installed Playwright/Chromium and show them.
5. Parallel builders only after the code is split into separate files, and only with the user's approval. No agent teams without approval.

## Code rules
- The app is **one self-contained `index.html`**: inline CSS and JS, no external requests (no CDNs, web fonts or analytics). It must work opened from `file://` and offline.
- Plain modern JavaScript (ES2020+), no build step, no frameworks, no dependencies.
- Organise the script into clearly commented sections in this order: constants and gene table, seeded RNG, genome codec, synth/render, analysis and safety, breeding, storage, tree, UI, boot.
- The genome is the single source of truth for a sound. Rendering must be deterministic: the same genome code renders the same samples in any session. All randomness during rendering comes from the genome's seed, never `Math.random()`.
- Never let audio reach the speakers without loudness normalisation and the limiter.
- Never break the genome code format silently: it carries a version prefix; old codes must keep decoding or fail with a clear message.
- Keep functions small and named for what they do. Comment the why, not the what.
- No `alert()`/`prompt()` for normal flows; use in-page UI.
- Test headless with Playwright (Chromium at its default path) before reporting a change as done; check the console has no errors.

## Visual rules
- Dark theme. Background `#14121f`, panels `#1d1a2e`, raised `#262238`, borders `#332e4a`, text `#e9e6f5`, muted text `#9a94b8`, accent purple `#7c5cd6` (from the brief), accent hover `#9479e6`. Danger/ban `#d65c6f`, favourite/star `#e6b84a`.
- Shading uses alpha or `color-mix()` over these colours (shadows, highlights, accent glows); no new hues. Named derived tokens: primary gradient `#6a4bc7`, primary hover `#5f43b8`, `kbd` text `#b3aecf`, danger text `#e07a8a`.
- System font stack (`system-ui, -apple-system, Segoe UI, Roboto, sans-serif`); monospace for genome codes.
- 8 px spacing grid; 10 px corner radius on tiles and panels, 6 px on controls.
- Tile colour comes from the genome (hue from timbre genes), shown as a tint and waveform colour, never as the only carrier of state: picked, starred, banned, favourite and locked states each also have an icon or label.
- Every action has a visible control and, where the brief names one, a keyboard shortcut. Show shortcuts in tooltips and a help overlay.
- Visible focus outlines; controls reachable by keyboard; text contrast at least 4.5:1.
- Layout per the brief: grid top-left, evolution controls on the right, family tree along the bottom (expandable to full screen), inspector as a drawer.
- Motion is short (≤150 ms) and respects `prefers-reduced-motion`.
