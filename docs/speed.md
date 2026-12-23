# Speed

Plots must follow the user's hand. This file has the targets, the last measurements and the rules. A plot that is fast and wrong is still wrong, so every case is also checked for correct breaks.

## Rules

1. A target may only be made stricter. Ask the user before making one looser.
2. `npm run bench` measures all cases, and fails when one is over its target or has wrong breaks. Phase 4 builds it. From then on every phase runs it at the end and adds a row to the history below.
3. A case that is more than 25% slower than in the last row needs a reason or a fix, even when it is within its target.
4. The benchmark runs alone, because other work on the computer changes the times. It is therefore not part of `npm run verify`. Rounds and points are the same on every computer, so unit tests check those.
5. A phase that adds a kind of plot adds a case here with a target.
6. Reaching the point limit must be shown to the user. It must never produce a wrong picture.

## Targets for calculation

Time from the start of the run until the scene is ready, with Python, on the development computer (Intel Core Ultra 7 155H). The median of at least seven runs after a warm-up.

"Today" was measured on 23 December 2026 at commit `631ae71` in Node 25, for the code in `src/core/math` with the formula as a **JavaScript** function. Python comes on top of it. A round is one call of the user's function with many values.

| Case | Today, without Python | Rounds today | Target, full quality |
|---|---|---|---|
| `tan(x)`, `cot(x)`, 1200 pixels wide | 4 ms | 35 | 30 ms |
| `tan(10x)`, 65 parts | 22 ms | 35 | 40 ms |
| `tan(50x)`, 319 parts | 20 ms, wrong (M11) | 6 | 80 ms |
| Parametric `(tan t, cot t)` | 3 ms | 36 | 30 ms |
| Implicit circle, grid 200 | 54 ms | 16 | 50 ms |
| Implicit `y = tan(x)`, `y = cot(x)`, grid 200 | 122 to 148 ms | 105 | 100 ms |
| Implicit `sin(x*y) = 0`, grid 400 | 1,140 ms | 113 | 300 ms |
| Implicit `tan(x*y) = 1`, grid 400 | 2,170 ms | 112 | 500 ms |
| Surface `sin(x)*cos(y)`, grid 100 | 126 ms | 5 | 80 ms |
| Surface `tan(x+y)`, grid 100 | 208 ms | 45 | 100 ms |
| Surface `sin(x)*cos(y)`, grid 200 | 500 ms | 5 | 250 ms |
| Implicit surface, sphere, grid 50 | 392 ms | 17 | 150 ms |
| Implicit surface `z = tan(x)`, grid 50 | 1,453 ms | 111 | 300 ms |
| Implicit surface, gyroid, grid 80 | 2,540 ms | 111 | 600 ms |

No case may need more than 20 rounds.

**While a slider moves**, a coarser picture is enough: at most 50 ms for one update in 2D and 100 ms in 3D. Full quality follows when the slider stops. Breaks must be correct in the coarse picture too.

## Targets for drawing

At most 16 ms per frame on the development computer, with its real graphics card for 3D:

| Case | Phase |
|---|---|
| Panning a board with 20 frames and 100 curves | 5 |
| Zooming on an implicit curve with 25,000 points | 5 |
| Orbiting a surface with 100,000 triangles | 6 |
| Orbiting four 3D frames with 100,000 triangles in total | 6 |
| Panning and orbiting 100,000 points | 14 |

An idle board draws 0 frames.

## Correct breaks

The number of parts is known for each of these, so the benchmark checks it. No line and no triangle may cross a pole or a jump.

- Graphs: `tan(k*x)` and `cot(k*x)` for k = 1, 10, 30 and 50, `sec(x)`, `1/x`, `1/x**2`, `floor(10*x)`
- `tan(1/x)` has endless poles near 0. The picture is incomplete there, the user is told, and nothing is joined across a pole
- Parametric: `(t, tan t)` and `(tan t, cot t)`
- Implicit: `y = tan(x)`, `y = cot(x)`, `tan(x*y) = 1`
- Surfaces: `tan(x+y)`, `tan(x)*cot(y)`, `1/(x*y)`, `floor(x) + floor(y)`
- Implicit surface: `z = tan(x)`

## Where the time goes

Found on 23 December 2026. Measure again before changing code.

- **Many rounds.** Breaks are found by halving, which takes up to 113 rounds. Each one becomes a call into Python. Trying several points per interval in one round needs far fewer rounds.
- **Whole refinement for places that are already clear.** Poles go through all 52 steps of the search for zeros, although the values show much earlier that they grow.
- **Small objects.** The code makes an array for each point and each grid node (`evaluate`, `waysFrom` and `largest` lead the profile). Flat number arrays and loops avoid that.

## History

One row for each phase from phase 4 on: date, commit, the slowest case compared with its target, and what changed.

| Phase | Date | Commit | Slowest case | Notes |
|---|---|---|---|---|
