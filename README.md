# Rubik's Cube Solver — make.fun rubiks-cube-solver-01-run-20261129

An original, dependency-free Node 22 solver (`main.ts` at the repo root) for ten
scrambled 3x3x3 cubes. It derives its cubie moves from three-dimensional sticker
geometry and generates its coordinate transitions and phase-specific breadth-first
pattern databases locally. An additional compact corner-goal database is bundled
from this solver's own complete breadth-first generation. A two-phase iterative-depth search retains the shortest
solution found under a fixed move-attempt budget, without using the clock.
It searches three axis choices and the inverse state, sharing incumbents between
the six searches. Seven independently generated pair databases prune orientations,
slice placement and phase-two permutations.
An exact joint orientation/slice neighborhood uses sixteen geometric symmetries,
168 twist orbits and packed four-bit distances through depth eight. These tables
are generated at startup, not downloaded or bundled. Endpoint caps and balanced
depth allocations prevent one difficult phase-two endpoint exhausting the search.
After the six searches, up to 48 side-quarter premove variants seek shorter paths
from both ends, followed by 192 two-quarter variants on perpendicular side axes.
Another 432 canonical two-premove variants include opposite quarters and other
second turns. From 1,392 canonical three-premove prefixes per frame, a stable
phase-one-bound ranking selects up to 32 searches per frame. All refinements
preserve the best solution from the earlier stages.
The fixed caps are 16,000,000 attempts per base frame, 250,000 per one-quarter
variant, 25,000 per two-premove variant and 50,000 per selected three-premove
variant. Premove search uses one quarter of its cap when the actual current answer
has at most sixteen moves, half for seventeen, and the full cap for longer answers.
This uses the normalized original answer length, not an estimate from a transformed
incumbent that can cancel with its premove. Premove composition preserves the
cube-group identity; no practice cube or scramble is embedded in the solver.
Orientation pair databases are generated on symmetry quotients and expanded to
direct lookup arrays. A corner-only lower bound rejects hopeless endpoints before
reconstructing their full cubie state, and child bounds avoid duplicate checks.
The exact lookup is unnecessary through residual depth two: an exhaustive check
of the generated pair bounds admits exactly 1, 5 and 55 joint coordinate states,
all of which lie inside that exact neighborhood.
An exhaustive enumeration of canonical move words finds no return to the phase-two
subgroup ending outside its move set in one through four moves; 128 such words
exist at length five. Accordingly, phase-one continuations from the subgroup with
only one through four moves left are empty and rejected. Longer returns remain
eligible; this does not impose the incomplete first-subgroup-hit restriction.
Phase-two bounds also evaluate inverse permutations using generated inverse
coordinate maps. At residual depth nine, a missing joint-neighborhood cell is
examined one move further and cached as exact distance nine or an admissible
lower bound ten. Every examined transition is charged to the same fixed work
budget. This extends the existing packed table without allocating another large
database or generating the complete depth-nine neighborhood at startup.

A second whole-set pass explores phase-one depth thirteen under a total cap of
180,000,000 additional move attempts. It deterministically prioritizes the longest
current answer, then the cube with fewer frames tried, then the input index.
Each of the six frames gets up to 4,000,000 attempts for an answer of eighteen or
more moves, 1,000,000 for seventeen, or 200,000 for fifteen/sixteen. Actual native
work is charged to the whole-set cap, including recursive budget unwind attempts.
It starts only after the first pass has solved every cube, so its cache accesses
cannot change the earlier searches. These deeper searches read the existing
exact/admissible cache bounds without generating more one-ply lookahead probes.
Every earlier answer is retained unless a strictly shorter solving sequence is
found. During these deeper native searches, an additional admissible goal bound
uses all eight corner permutations and orientations. Sixteen geometric symmetries
reduce it to 2,768 permutation classes and 2,187 twists, with 5,522,520 canonical
states and diameter eleven. Its complete breadth-first database is generated from
this solver's own moves, not obtained from an external solver or lookup table.

The bundled `corners.br` is 895,549 bytes. It stores exact distances modulo three
in two bits per cell, with each row padded to 2,188 cells and its three symbols
ranked by frequency before Brotli compression. Filled symmetry-equivalent cells
allow a single representative transform per permutation. Node's standard-library
Brotli decoder loads it, while the native constructor rebuilds the permutation
representatives and twist conjugations from this solver's own sticker geometry.
The root's exact distance is recovered by following strictly descending residues
to the solved corner state. Across one face move, exact distance changes only by
minus one, zero or plus one; the child residue therefore identifies that change
uniquely. Deep search propagates these exact distances rather than reconstructing
a cubie state or running a breadth-first corner generation at startup.

The bound rejects a child only when no raw solution shorter than the incumbent
can remain. It is not a phase-one subgroup distance and is not applied to the
initial, base-frame or premove searches. All tables come from this implementation;
no cube-specific answers or practice scrambles ship. Development verification
checks all 6,053,616 filled cells, 108,965,088 neighbor transitions, descending
root recovery, and physical sticker conjugations. The decoded packed payload's
SHA-256 is a58c3278af940fadcb41563a9cfd0d56ee051628bd0bd73c6924bbf6739018fa.
Attempt counts are derived from remaining-work balances at depth boundaries
rather than maintained with a second store in every search transition.

A selective final pass gets at most 20,000,000 further move attempts, with
2,000,000 per call. It records each oriented state's incumbent, actual work,
requested work and exhausted goal during the preceding deep pass. It revisits
only states whose incumbent improved, states not yet searched, or interrupted
states for which the new allowance exceeds the prior one. It skips unchanged
goals already explored with a larger allowance. Within each final call, a strict
improvement permits another depth-thirteen search using only the remaining work.
There are at most two calls per candidate; earlier answers are never replaced
by an equal-length or longer sequence. All scheduling uses fixed work counts,
not elapsed time, input identity, practice answers or external data.

A final additive pass explores phase-one depth fourteen, retaining the complete
earlier answer set. It shares a cap of 20,000,000 move attempts across the ten
cubes, with at most 2,000,000 per call and six axis/inverse frames per cube.
Longest current answers are considered first, with tried-frame count and input
index resolving ties. Exact corner-goal propagation prunes impossible suffixes.
A strict improvement permits continued search inside the same remaining cap;
equal-length and longer answers are rejected. The original native kernel is
unchanged, and older kernels without anytime support retain the earlier path.

A further fixed 20,000,000-attempt pass ranks side-quarter premoves by their
admissible phase-one bound and the current solution length. It searches phase one
at depth thirteen with at most 500,000 attempts per variant and continues after
strict improvements. It preserves all earlier answers, using exact cube-group
composition in both directions and all three axis frames.

A last additive pass considers forty canonical two-quarter side prefixes in
both directions and all three axis frames. It retains the complete single-prefix
depth-thirteen search, then explores phase one at depth fourteen with a separate
20,000,000-attempt whole-set cap and 500,000 attempts per call. It uses the same
bound-ranked, longest-first order and accepts only strictly shorter answers.
Older public solver functions retain their original search and work budgets.

`solver.c` is the original freestanding C implementation of the same two-phase
search and exact-neighborhood BFS. Its compiled `solver.wasm` has no imports and
runs through Node's built-in WebAssembly API. The large neighborhood is generated
directly in WebAssembly memory, not duplicated in JavaScript or shipped as data.
The compact precomputed corner-only table remains inside the one-MiB entry cap;
all larger phase-one and phase-two databases are generated at startup.
`main.ts` retains the base reference JavaScript search and owns geometry, table setup,
coordinate frames, incumbent sharing, premove composition and input/output.
The development compiler is WASI SDK 34; it is not needed when the entry runs.

To rebuild with that SDK's `clang`:

```sh
clang solver.c -O3 -nostdlib -o solver.wasm \
  -Wl,--no-entry,--export-all,--export=__heap_base,--stack-first \
  -Wl,-z,stack-size=1048576,--initial-memory=2097152,--max-memory=536870912
```

Run `node main.ts` with input at `/input/<id>/cube.txt`; solutions are written to
`/output/<id>/solution.txt`. For local testing only, `MAKEFUN_INPUT_DIR` and
`MAKEFUN_OUTPUT_DIR` replace those mount paths. No package installation, network,
external solver or external lookup-table installation is needed.

Built for the make.fun bounty "Build the best Rubik's Cube solver, 29 November 2026":
https://make.fun

Score: 1,000 x mean of per-instance points (0–1,000 each); a prize needs a score
strictly above the house baseline two-phase 1.0.0.

Practice scores are not final standings: the scored cubes are drawn after the
entry deadline. Move definitions and scoring follow the published kit; the solver
implementation is independently written rather than copied from the house bot
or another entry.
