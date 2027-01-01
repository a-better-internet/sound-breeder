# Proposal: Voice families for random genomes

Status: **draft, critiqued 2026-12-30, not approved.** See §8 for the critique and the revised plan, which replaces approving VF-D1-VF-D9 now with a test-only spike first. Written 2026-12-30 against SPEC.md §6 (A1 and A2 built) and `index.html` §6 (BREEDING). Workflow (CLAUDE.md): critique by a non-editing agent, user approval, then merge into SPEC.md as amendments to A-D8, A-D10, A-AC10 and A-AC11. Nothing is built.

## 0. Problem (measured in the A2 build)
- **A-AC10 fails:** 1000 random SB2 Anything sounds fill 0.94× the 4-D grid cells of 1000 SB1 sounds (target ≥ 1.5×). Leader clusters at 0.5·M over the 35 v2 features: SB1 177, SB2 188, every module on 139. A test generator with one modal or string body and near-silent oscillators gave 255 (1.44×).
- **Cause:** `randomGenome` draws o1.level, o2.level and ns.level uniformly, then switches each module on with probability 0.35. Nearly every sound keeps a loud oscillator voice, with modules added on top. The bodies and effects colour the voice but rarely replace it.
- **A-AC11 fails** (0.97×). Only 1 tile in 9 is an immigrant, and whole-tree cell counts dilute its effect below noise.

## 1. Goals
1. Random sounds (generation 0, immigrants, New random) start from clearly different kinds of source, so coverage reaches A-AC10's target without junk.
2. Codes, the codec and rendering are untouched: every existing code renders bit-identically.
3. Breeding (crossover, mutation, locks, pool selection, novelty) behaves as today once a sound exists.
4. Each category keeps its character; families only choose *where inside* the category's ranges a random sound starts.
5. A-AC10 and A-AC11 measure what they claim, without circularity.

## 2. Decisions
**VF-D1. A family is a sampling recipe, not a gene.** `randomGenome(cat, rng)` first picks a family with **one** `rng()` call via `pickWeighted(CATEGORY_DEFS[cat].fam, rng)`. Then it runs today's per-gene loop, using the family's range and `poff` overrides on top of the category's. The family is not encoded. `randomGenome` also returns `family` as a field for test hooks and the origin label (VQ2); it never reaches the code.
*Reason:* the codec, the gene table and the renderer are untouched, so A-AC2/A-AC3 and the SB1 fixture cannot move. A family gene would be a format change, and children would inherit a label that no longer describes them after a few mutations.

**VF-D2. Precedence is lock > category > family.** For each gene, the effective range is the family range ∩ the category range. If that is empty, the category range is used alone. A family "on" for an enabler applies only if the category allows on, and a family "off" only if `offAllowed` holds in the category range. Otherwise the category wins. Family `poff` replaces the category's `poff` and `P_OFF` for that enabler.
*Reason:* categories carry the user's intent (Bells always ring, Whooshes are noise). A family must never pull a sound outside its category, so `CAT_RANGES` stays the only clamp used by children (`clampUnlocked`, `mutate`).

**VF-D3. Locks pick only a compatible family.** Each family names its **defining genes** (marked ◆ in §3). In `makeImmigrant`, a family is compatible when every locked defining gene's value (taken from the primary parent) lies inside that family's effective range. The weights are renormalised over the compatible families. If none is compatible, the family is hybrid. This needs a `locked` argument on `randomGenome`, used only for this check. It is still one `rng()` call, and the locks are applied afterwards exactly as today.
*Reason:* locking BODY with modal off, then drawing a "modal" family, would give near-silent oscillators and no body, which means silence. The rng stream length does not depend on locks, so seeded runs stay aligned.

**VF-D4. Mutation and crossover are unchanged.**
*Reason:* the family sets the starting point, and selection plus mutation take over from there. Crossover between parents of different families already gives hybrids. Mutation's switch-on (`switchOn`) draws inside the category range, which is right because a child has no family. Biasing mutation by an ancestor's family would need a stored label (rejected in VF-D1) and would weaken steering (A-AC12).

**VF-D5. Hybrid is exactly today's draw.** With `fam = { hybrid: 1 }`, the output equals today's `randomGenome` run on an rng advanced by one call. A category without a `fam` entry gets `{ hybrid: 1 }`.
*Reason:* this gives a cheap, exact regression test (VF-AC2), and an escape hatch per category.

**VF-D6. Body families never use the "voice" exciter.** In modal, string and percussive, `ex.type` is limited to [0, 0.74] (impulse, mallet, noise burst).
*Reason:* the voice exciter feeds V into the resonators (A-D2). With the oscillators near silent, V is near silent, so the body would barely sound.

**VF-D7. "Exciter-only percussion" becomes a "percussive" family: exciter + short body + noise burst.**
*Reason:* the exciter has no direct output; it only drives the modal bank and the string (A-D2). So exciter-only means a short-decay, damped modal body (knock, wood, click) with a short noise burst and optional repeats (rattles, flams).

**VF-D8. A-AC10's SB1 baseline gets its own generator.** Today's test takes the SB2 draw and resets SB2 genes to SB1 values. Under families, that would hand SB1 the near-silent oscillators of body families: more rejects, fewer cells, and an inflated ratio. The baseline becomes a frozen SB1 draw (43 genes, uniform in SB1's Anything ranges) on its own seed. Each set counts its **first 1000 accepted** sounds.
*Reason:* the ratio must measure the generator, not reject rates or a shared draw.

**VF-D9. Coverage gets two measures (A-AC10a grid, A-AC10b clusters).** Keep the 4-D grid at ≥ 1.5× (the target the user approved), and add a leader-cluster count over all 35 features.
*Reasons:*
- The grid is coarse (1296 cells, about 120 filled) and blind to timbre that centroid, flatness and harmonicity miss: modal sets, formants and ring colour. Sounds can differ greatly without changing cell.
- The cluster count sees all 35 features, but it depends on M and on order. So M is frozen at 1.57 for the test, and leaders are taken in index order.
- Requiring both stops one measure being gamed by artefacts of the other. Lowering the grid target after a miss would be moving the goalposts, so that is put to the user instead (VQ3).

**VF-D10. A-AC11 measures immigrants only, by a held-out criterion.** See VF-AC7.
*Reasons:*
- Measuring immigrant nodes removes the 8-in-9 dilution.
- The **new-cell rate** (does an immigrant land in a 4-D cell the tree has not yet visited?) is not what novelty optimises: novelty maximises the mean 35-D distance to the k = 8 nearest. So the test is not circular.
- The mean novelty score of chosen immigrants would be circular, because the novelty chooser picks the maximum by definition. It is reported, not asserted.

## 3. Family table
Ranges are normalised gene values. "on"/"off" use A-D10's terms, and "poff x" is the chance that the enabler is off. Unlisted genes use the category's ranges. ◆ marks a defining gene (VF-D3).

| Family | Sources (levels) | Body | Effect biases | Envelope |
|---|---|---|---|---|
| **osc** (oscillator/FM) | ◆o1.level [0.5, 1]; o2.level [0, 1]; ns.level [0, 0.35] | md, ks poff 0.9 | fo, rm poff 0.5; f2 poff 0.6 | category |
| **noise** | ◆ns.level [0.55, 1]; ns.type [0, 1]; o1, o2.level [0, 0.15] | md, ks poff 0.85 | ◆f2.mix poff 0.35; fo poff 0.5; rv poff 0.5; mx1.amt poff 0.5 | ns.decay [0.3, 1] |
| **modal** | ◆md.level on [0.4, 1]; o1, o2.level [0, 0.1]; ns.level [0, 0.15] | ex.type [0, 0.74]; ks poff 0.85 | rv poff 0.5; rp poff 0.7 | category |
| **string** | ◆ks.level on [0.4, 1]; o1, o2.level [0, 0.1]; ns.level [0, 0.15] | ex.type [0, 0.74]; md poff 0.85 | f2 poff 0.6; rv poff 0.55 | category |
| **perc** (percussive) | ◆md.level on [0.3, 1]; ◆o1.level [0, 0.1]; o2.level [0, 0.1]; ns.level [0.3, 1] | md.decay [0, 0.35] (≤ 0.16 s); md.damp [0.5, 1]; ex.type [0, 0.74]; ks poff 0.9 | rp.count poff 0.4; bc poff 0.6; rv poff 0.75 | am.attack [0, 0.1]; am.hold [0, 0.3]; am.sustain [0, 0.15]; ns.decay [0, 0.4] |
| **hybrid** | today's draw (VF-D5) | P_OFF 0.65 | category `poff` | category |

The oscillator families keep o1.fmDepth in its category range. "FM" is not a separate family, since that would mostly duplicate osc.

## 4. Per-category weights (`CATEGORY_DEFS[cat].fam`)
| Category | osc | noise | modal | string | perc | hybrid | Note |
|---|---|---|---|---|---|---|---|
| Anything | .20 | .15 | .15 | .15 | .10 | .25 | |
| Impacts | .10 | .25 | .20 | .05 | .25 | .15 | |
| Drones | .35 | .20 | .15 | .05 | 0 | .25 | md.decay [0.6, 1] keeps modal drones ringing |
| Long drones (6.9) | .35 | .20 | .15 | .05 | 0 | .25 | same as Drones |
| UI blips | .45 | 0 | .15 | .10 | .10 | .20 | |
| Whooshes | 0 | .60 | 0 | 0 | 0 | .40 | the category forces noise up and oscillators ≤ 0.4 |
| Alarms | .60 | 0 | .10 | 0 | 0 | .30 | |
| Creatures | .35 | .15 | 0 | .10 | 0 | .40 | formant always on |
| Bells & metal | 0 | 0 | .60 | 0 | .20 | .20 | modal always on |
| Plucks & strings | 0 | 0 | 0 | .70 | 0 | .30 | string always on |
| Drums & hats | .15 | .20 | .15 | 0 | .40 | .10 | osc gives kicks via pitch envelope |
| Glitch | .30 | .20 | .10 | .10 | .10 | .20 | |
| Textures | 0 | .60 | .10 | 0 | 0 | .30 | |

Weights are a starting point. The builder may retune them once, against VF-AC4/5/6, and must log the final table and the measurements.

## 5. Acceptance criteria
- **VF-AC1 Codes untouched.** The gene table, the codec and `renderRaw` are unchanged in the diff. The 120 SB1 fixtures stay bit-identical, and A-AC2/A-AC3 pass.
- **VF-AC2 Hybrid regression.** With every category's `fam` set to `{ hybrid: 1 }` (test flag), `randomGenome` gives the same codes as the pre-change function on an rng advanced by one call, for 1000 draws in each of the 13 categories.
- **VF-AC3 Family draw.** Over 6000 draws per category (no locks), each family's frequency is within ±2.5 points of its weight. Every genome lies inside `CAT_RANGES[cat]`, and inside its family's effective range wherever that range is non-empty.
- **VF-AC4 Category character and safety.**
  - AC1.3 holds for 200 random genomes per category.
  - The reject rate (any safety reason, silence included) per category is ≤ today's + 5 points, and ≤ 30 % for every family in Anything.
  - A-AC7 (harshness proxy) does not rise above today's level.
- **VF-AC5 Coverage, grid (A-AC10a).** The first 1000 accepted Anything SB2 sounds fill ≥ 1.5× the 4-D cells of the first 1000 accepted sounds from the frozen SB1 generator (VF-D8). Seeds 4242 and 4243 are reported; the AC holds for both.
- **VF-AC6 Coverage, clusters (A-AC10b).** On the same sets, leader clusters at 0.5 × 1.57 over the 35 features (in index order) are ≥ 1.4× SB1's.
- **VF-AC7 Novelty (replaces A-AC11).** There are 5 testseeds × 30 breeds in Anything, with the immigrant on, picking tile 0, novelty versus plain chooser. Both choosers see the same 6 candidates; plain takes the first safe, ban-clear one.
  - Pooled over the 150 immigrants of each run, the share of immigrants landing in a 4-D cell not yet occupied by that tree is **≥ 1.25×** plain's.
  - The distinct cells occupied by immigrants alone are **≥ 1.15×** plain's.
  - The mean novelty score of each run is reported, not asserted.
  - A-AC11's ν = 0 part stays as it is.
- **VF-AC8 Locks.**
  - For every single lock group and 3 random lock sets, the locked genes of 200 immigrants equal the primary parent's.
  - No immigrant draws a family whose locked defining genes fall outside that family's range.
  - The same `?testseed` gives the same codes twice.
- **VF-AC9 No regressions.**
  - A-AC9 (budget, 500 breeds) and A-AC12 (steering ≤ 0.6) pass.
  - Generation 0 is ready ≤ 1.5 s.
  - The breed-to-grid median is ≤ 1 s.
- **VF-AC10 [manual].** In Anything, the user hears the five non-hybrid families as clearly different kinds of sound (extends A-AC17).

## 6. Risks
- **The grid may still miss 1.5×.** Anything caps length at 3 s, so the log-length axis spans few bins, and families mostly move centroid, flatness and harmonicity. If it misses, the builder reports the per-family cell counts rather than retuning the test; the user decides (VQ3).
- **Silence and rejects:** body families with weak excitation (short mallet, dark `ex.tone`) can come out near silent. VF-D6 and VF-AC4 guard this; `ex.tone` may need a floor in the body families.
- **Cost:** more modal sounds (3.0 ms/s, the most expensive module) raise the mean breed cost. The A-D11 budget still caps it, but generation 0's 1.5 s margin (measured 1.05 s) shrinks. VF-AC9 checks this.
- **Seeded outputs change:** the extra `rng()` call shifts every random genome for a given testseed. No fixture covers the generator, but tests that hard-code seeded outcomes may need new values. The builder lists each one changed.
- **Anything loses some "synth" feel:** only 45 % of draws are osc or hybrid. VQ1 lets the user shift the weights.
- **Steering:** grids are more diverse, so parents may be farther from what was picked. Children are unaffected (VF-D4), but immigrants become more often useless as parents. Acceptable: there is one per grid.

## 7. Open questions for the user (each with a default)
- **VQ1. Anything weights** osc .20, noise .15, modal .15, string .15, perc .10, hybrid .25, with one builder retune allowed? *Default: yes.*
- **VQ2. Show the family** in the tile/inspector origin label (e.g. "immigrant · string"), as node metadata, not part of the code? *Default: no; test hooks only. It would mislabel children after mutation.*
- **VQ3. Coverage targets:** both grid ≥ 1.5× and clusters ≥ 1.4× required? If the grid lands at 1.3-1.5× while clusters pass, the builder reports and asks instead of lowering the target. *Default: yes.*
- **VQ4. Replace A-AC11** with VF-AC7 (immigrant-only new-cell rate ≥ 1.25× and immigrant cells ≥ 1.15×, over 5 seeds × 30 breeds)? *Default: yes.*
- **VQ5. Families apply to every random sound** (generation 0, immigrants, New random), not just immigrants? *Default: yes.*
- **VQ6. Long drones** use the Drones weights? *Default: yes.*

## 8. Critique (2026-12-30, non-editing agent) and revised plan
**Main findings**
- **Blocker: no evidence the grid target can be reached.** The 1.44× figure counted clusters, not grid cells. Of the grid's 1296 cells, about 600 can be reached at all:
  - Anything caps length at 3 s, leaving 5 of 6 length bins;
  - the 8 kHz piercing rule empties the top centroid bin;
  - accepted sounds never have flatness above 0.53.

  1.5× SB1 is 192 cells, about a third of those 600, on axes that are correlated.
- **Modal and string families break Drones and Long drones.** Every allowed exciter is a transient, so a "drone" would be a struck bell that dies away.
- **Steering (A-AC12) is at risk:** a start and a target from different families sit further apart, and module crossover of two families rebuilds today's "loud oscillator plus body" sound. This should be measured, not assumed.
- **VF-D2 contradicts itself:** a family's `poff` would override the category's.
- **VF-D3 reasoning is wrong:** normalisation makes only level ratios matter. Body families need oscillator levels of 0-0.03, not 0.1.
- **The SB1 baseline must be the old build's own `randomGenome`,** checked against git.
- **VF-AC7 is not independent of novelty:** the grid axes are among novelty's features. Call it a projection check and pair it breed by breed. It does not depend on families, so it can be approved on its own.
- **A simpler alternative to test:** a sparse source simplex. Draw (o1, o2, ns, md, ks) levels from a Dirichlet with α ≈ 0.3, with one α per category, plus the rule "no voice exciter when a body dominates". That needs about 5 constants instead of about 80 weights.
- **Missing questions:**
  - Should the grid change if neither design reaches 1.5× (Anything only, or a length axis aware of the 3 s cap)?
  - Should drone categories get body families at all?
  - Is the effect on B-AC5 accepted?
- **Order:** build only after LD-MVP lands (one builder).

**Revised plan (for the user's approval)**
1. Approve now: **VF-AC7 alone**, relabelled as a paired projection check, replacing A-AC11. Also approve the **frozen SB1 baseline**, verified against git.
2. Next, a **test-only spike** (no change to `index.html`, about one builder session). It compares families (with the critique's fixes) against the source simplex on:
   - grid and cluster counts (2 seeds);
   - A-AC12 steering;
   - reject rates;
   - generation-0 time.
3. Choose the simpler design that reaches ≥ 1.4× and keeps A-AC12. If neither reaches 1.5× on the grid, bring the data and the grid options to the user (VQ3) rather than build.

## 9. Spike results (VF-S1', 2027-01-01)
The full report and samples are in `voice-families-spike/README.md`. Measured on 800 accepted Anything sounds per seed, 2 seeds, against the real SB1 generator:

| design | leader clusters vs SB1 | 4-D grid vs SB1 | A-AC12 |
|---|---|---|---|
| today | 1.09× | 1.00× | pass |
| simplex | 1.31× | 0.98× | pass |
| families | 1.36× | 0.98× | pass |

- **Neither reaches ≥ 1.4×, so nothing is built.** By VQ3 this goes back to the user.
- The 4-D grid does not respond to the generator at all. To change coverage in a way you can hear, the measure would need to change too.
- Most rejects are quiet struck bodies. Stronger exciters for body-led sounds are the next lever.

