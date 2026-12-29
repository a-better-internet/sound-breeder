# Sound Breeder: design brief (transcribed from Sound_Breeder_Brief.pdf, December 2026)

Evolve sounds instead of programming them. Pick the ones you like, breed them, and follow the family tree wherever it leads, with every ancestor one click away.

> Synths ask you to know what every knob does before you hear anything good. Sound Breeder asks only one question, which of these do you like?, and lets selection do the rest.

## 1. Goals
- **Taste is the only skill needed.** The user never has to touch a parameter, although power users can.
- **Fast generations.** Hearing a whole generation, choosing and breeding should take under 30 seconds, so a session covers dozens of generations.
- **Nothing is ever lost.** Every sound that has existed stays in the family tree and can be revived and bred from.
- **Tiny, shareable sounds.** A sound is a short genome code that can be pasted, shared or saved, and recreates the exact same sound anywhere.
- **One HTML file**, working offline.

## 2. Who it is for
Sound designers looking for something they cannot yet describe; musicians who find synthesis intimidating; and experienced programmers who want to escape their habits.

Typical jobs:
- Evolving an alarm for a sci-fi game that sounds like nothing in the library.
- Breeding a family of related UI sounds that share a "DNA".
- Starting from a reference sound and evolving toward it, then past it.
- Exploring for an hour and keeping the five best surprises.

## 3. Core experience
### A generation
The main view is a grid of nine sound tiles, each with a small waveform thumbnail and a colour derived from its genome. Hovering over a tile plays it, and the number keys 1 to 9 play tiles without the mouse. The first generation is random, within a chosen category.

### Choosing
| Action | Effect |
|---|---|
| Pick (click) | Makes the tile a parent. Pick one to mutate it alone, or two to four to cross them. |
| Star (1 to 3) | Weights how often a parent passes on its genes. |
| Ban (right-click) | Marks a sound as unwanted. Children are steered away from it. |
| Lock gene group | Freezes a part of the sound, such as the attack or the filter, while the rest evolves. |
| Breed (space) | Produces the next generation from the chosen parents. |
| Favourite (F) | Bookmarks a sound in the tree for later. |

### Controls that shape evolution
- **Adventurousness:** how big mutations are, from small refinements to wild jumps.
- **Crossover mode:** how parents' genes are combined (see the engine section).
- **Immigrant:** one slot per generation can be a fresh random sound, to keep diversity.
- **Category:** impacts, drones, UI blips, whooshes, alarms, creatures or anything. A category narrows the gene ranges so even random sounds stay in that family.

### The family tree
A zoomable tree view shows every generation as a row and links each sound to its parents. Clicking any ancestor plays it; branching from it starts a new line of evolution from that point. Favourites, banned sounds and hand-edited sounds are marked, so the path to a good sound is always visible.

## 4. Engine
### The genome
- The MVP uses a fixed synth structure of about 40 genes, each a number from 0 to 1, grouped into modules: two oscillators (waveform blend, pitch, FM ratio and depth), noise, filter (type, cutoff, resonance, envelope amount), amp envelope, pitch envelope, distortion, comb and delay, and two LFOs.
- Each gene has a mapping curve, such as logarithmic for frequencies and times, so that a mutation of the same size sounds like a similar amount of change anywhere in the range.
- A seed is stored with the genome so noise and randomness are reproducible. The genome plus seed recreates the exact same sound, which is what makes the short genome codes work.

### Breeding
- **Uniform crossover:** each gene comes from a random parent. This is the most exploratory option.
- **Module crossover:** whole modules are inherited together (for example, the whole filter from one parent), which keeps each part internally coherent. This is the default.
- **Blend:** genes are interpolated between parents, giving children that sit "between" them.
- **Mutation:** small random nudges to each gene, scaled by adventurousness, with a small chance of a large jump.
- Parents carry over to the next generation unchanged, so a good sound never disappears by accident.
- Children are pushed away from banned sounds by rejecting candidates that are too close to them.

### Rendering and safety
- Each candidate is rendered once (1 to 3 seconds) in an OfflineAudioContext, so auditioning is instant and nine renders take well under a second.
- Every render is loudness-normalised and passed through a limiter, so wild mutations never jump out at harmful levels.
- Children that render as silence, constant DC or heavy clipping are rejected and re-rolled automatically.

### Optional target
The user can drop in a reference sound. Its audio features (spectral shape, brightness, noisiness, envelope) become a target, and an Autopilot mode runs many generations automatically, selecting by similarity. The user then takes over by ear. This is a starting shortcut, not a replacement for taste.

### Storage
A genome is only a few hundred bytes, so tens of thousands of sounds fit in IndexedDB. Sessions, trees and favourites persist between visits, and whole lineages export as JSON.

## 5. Interface layout
- **Top:** the nine-tile generation grid, with breed, undo and generation counter.
- **Right:** adventurousness, crossover mode, immigrant toggle, category, and gene-group locks.
- **Bottom:** the family tree, which can be expanded to full screen.
- **Inspector (optional):** the selected sound's genes as sliders. Hand edits create a new "edited" node in the tree, so even manual changes keep their history.
- **Export:** WAV for one or several sounds, genome codes to copy, and lineage JSON.

## 6. Scope and milestones
| Milestone | Deliverable | Done when |
|---|---|---|
| M1 - Genome | Synth built from a genome, random grid, hover audition, loudness safety | Nine random sounds are varied, listenable and never dangerously loud. |
| M2 - Evolve | Picking, crossover modes, mutation, carry-over of parents | In ten generations a user can steer clearly toward a sound they chose. |
| M3 - Tree | Family tree, revive and branch, persistence in IndexedDB | A sound from generation 3 can be revived and bred in a new branch. |
| M4 - Steering | Stars, bans, gene locks, immigrants, categories | Locking the attack keeps it while the rest of the sound changes. |
| M5 - Share | WAV export, genome codes, Autopilot toward a reference | A pasted genome code reproduces the sound exactly. |
| M6 - Grow | Genomes that can add and remove modules | Evolution can discover structures that the fixed synth cannot make. |

## 7. Risks and open questions
- **Listening fatigue.** Keep the grid small and the sounds short, and make keyboard audition fast.
- **Harsh early generations.** Category ranges, sensible gene curves and rejection of broken sounds keep the first grid inviting.
- **Losing diversity.** Immigrants, a minimum difference between tiles and the ability to branch from old ancestors help.
- **Fixed genome limits.** A 40-gene synth can only go so far; M6 opens up structure, but crossover between different structures is harder and needs care.

## 8. Stretch ideas
- Breed the other instruments (Strike Lab objects, Mechanism Synth machines, Bubble Foundry liquids), each exposing its settings as a genome.
- Play any sound from MIDI, with pitch tracking the keyboard.
- Evolve sequences and rhythms, not only single sounds.
- Breed together: share a session link and pick parents with a friend.
