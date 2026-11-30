# Rubik's Cube Solver — make.fun rubiks-cube-solver-01-run-20261129

An original, dependency-free Node 22 solver (`main.ts` at the repo root) for ten
scrambled 3x3x3 cubes. It derives its cubie moves from three-dimensional sticker
geometry and generates its coordinate transitions and breadth-first pattern
databases locally. A two-phase iterative-depth search retains the shortest
solution found under a fixed move-attempt budget, without using the clock.
It searches three axis choices and the inverse state, sharing incumbents between
the six searches. Seven independently generated pair databases prune orientations,
slice placement and phase-two permutations.
An exact joint orientation/slice neighborhood uses sixteen geometric symmetries,
168 twist orbits and packed four-bit distances through depth eight. These tables
are generated at startup, not downloaded or bundled. Endpoint caps and balanced
depth allocations prevent one difficult phase-two endpoint exhausting the search.
After the six searches, up to 48 side-quarter premove variants seek shorter paths
from both ends, with a fixed 250,000-attempt budget for each variant.

Run `node main.ts` with input at `/input/<id>/cube.txt`; solutions are written to
`/output/<id>/solution.txt`. For local testing only, `MAKEFUN_INPUT_DIR` and
`MAKEFUN_OUTPUT_DIR` replace those mount paths. No package installation, network,
external solver or pre-existing lookup table is needed.

Built for the make.fun bounty "Build the best Rubik's Cube solver, 29 November 2026":
https://make.fun

Score: 1,000 x mean of per-instance points (0–1,000 each); a prize needs a score
strictly above the house baseline two-phase 1.0.0.

Practice scores are not final standings: the scored cubes are drawn after the
entry deadline. Move definitions and scoring follow the published kit; the solver
implementation is independently written rather than copied from the house bot
or another entry.
