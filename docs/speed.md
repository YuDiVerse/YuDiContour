# Speed

Plots must follow the user's hand. This file has the targets, the last measurements and the rules. A plot that is fast and wrong is still wrong, so every case is also checked for correct breaks.

## Rules

1. A target may only be made stricter. Ask the user before making one looser.
2. `npm run bench` measures all cases, and fails when one is over its target or has wrong breaks. Every phase runs it at the end and adds a row to the history below.
3. A case that is more than 25% slower than in the last row needs a reason or a fix, even when it is within its target.
4. The benchmark runs alone, because other work on the computer changes the times. Look at the load first: with another project's tests running, every case took twice as long and four failed. It is therefore not part of `npm run verify`. Rounds and points are the same on every computer, so unit tests check those.
5. A phase that adds a kind of plot adds a case here with a target.
6. Reaching the point limit must be shown to the user. It must never produce a wrong picture.

## Targets for calculation

Time from the start of the run until the scene is ready, with Python, on the development computer (Intel Core Ultra 7 155H). The median of at least seven runs after a warm-up.

"Before" was measured at commit `631ae71` in Node 25, with the formula as a **JavaScript** function. "Now" is the last row of the history, in the browser and with Python. A round is one call of the user's function with many values.

| Case | Before, without Python | Rounds before | Now | Rounds now | Target, full quality |
|---|---|---|---|---|---|
| `tan(x)`, `cot(x)`, 1200 pixels wide | 4 ms | 35 | 3 ms | 10 | 30 ms |
| `tan(10x)`, 65 parts | 22 ms | 35 | 7 ms | 10 | 40 ms |
| `tan(50x)`, 319 parts | 20 ms, wrong | 6 | 36 ms | 10 | 80 ms |
| Parametric `(tan t, cot t)` | 3 ms | 36 | 2 ms | 10 | 30 ms |
| Implicit circle, grid 200 | 54 ms | 16 | 6 ms | 6 | 50 ms |
| Implicit `y = tan(x)`, `y = cot(x)`, grid 200 | 122 to 148 ms | 105 | 10 to 12 ms | 8 | 100 ms |
| Implicit `sin(x*y) = 0`, grid 400 | 1,140 ms | 113 | 44 ms | 11 | 300 ms |
| Implicit `tan(x*y) = 1`, grid 400 | 2,170 ms | 112 | 99 ms | 11 | 500 ms |
| Surface `sin(x)*cos(y)`, grid 100 | 126 ms | 5 | 8 ms | 2 | 80 ms |
| Surface `tan(x+y)`, grid 100 | 208 ms | 45 | 21 ms | 17 | 100 ms |
| Surface `sin(x)*cos(y)`, grid 200 | 500 ms | 5 | 30 ms | 2 | 250 ms |
| Implicit surface, sphere, grid 50 | 392 ms | 17 | 26 ms | 6 | 150 ms |
| Implicit surface `z = tan(x)`, grid 50 | 1,453 ms | 111 | 45 ms | 7 | 300 ms |
| Implicit surface, gyroid, grid 80 | 2,540 ms | 111 | 228 ms | 7 | 600 ms |

No case may need more than 20 rounds.

**While a slider moves**, a coarser picture is enough: at most 50 ms for one update in 2D and 100 ms in 3D. Full quality follows when the slider stops. Breaks must be correct in the coarse picture too. In the real app a drag must change the picture at least 20 times a second in 2D and 10 times in 3D.

## Targets for drawing

At most 16 ms per frame on the development computer, with its real graphics card for 3D:

| Case | Phase | Before | Now | Slow ones now |
|---|---|---|---|---|
| Panning a board with 20 frames and 100 curves | 5 | 39 ms | 7.7 ms | 9.8 ms |
| Zooming on an implicit curve with 25,000 points | 5 | 13 ms | 6.0 ms | 7.6 ms |
| Orbiting a surface with 100,000 triangles | 6 | | | |
| Orbiting four 3D frames with 100,000 triangles in total | 6 | | | |
| Panning and orbiting 100,000 points | 14 | | | |

The time is from one picture to the next in the real app, at a pixel ratio of 2 and without the limit of 60 pictures a second. "Now" is the median. "Slow ones" is the 95th percentile. "Before" is the renderer of phase 4.

An idle board draws 0 frames.

## Correct breaks

The number of parts is known for each of these, so the benchmark checks it. No line and no triangle may cross a pole or a jump.

- Graphs: `tan(k*x)` and `cot(k*x)` for k = 1, 10, 30 and 50, `sec(x)`, `1/x`, `1/x**2`, `floor(10*x)`
- `tan(1/x)` has endless poles near 0. The picture is incomplete there, the user is told, and nothing is joined across a pole
- Parametric: `(t, tan t)` and `(tan t, cot t)`
- Implicit: `y = tan(x)`, `y = cot(x)`, `tan(x*y) = 1`
- Surfaces: `tan(x+y)`, `tan(x)*cot(y)`, `1/(x*y)`, `floor(x) + floor(y)`
- Implicit surface: `z = tan(x)`

## What made it fast

- **Few rounds.** Each round is a call into Python. The search for a break tries several points in each interval at once, and guesses where a zero or a pole is from the values it has. It stops as soon as a pole is clear.
- **Flat number arrays** in place of an array for each point.
- **Quick checks on the grid** find the few cells that need more work.
- **Curves are drawn with WebGL.** All curves of a picture go to the graphics card at once. Grid lines are rectangles on whole pixels, because strokes are slow.
- **Only what the screen can show is drawn.** Curves are cut to the visible part, and points nearer than a part of a pixel are left out.
- **Shaders are kept.** The old 3D renderer removed every object for each picture, so the graphics card compiled its programs again. Objects are now removed two pictures later. Phase 6 replaces this.

Nearest to their targets are `tan(50x)` (48% of the time allowed) and the slider of `tan(x*y) = t` on a grid of 400 (24 pictures a second, 20 are needed). Measure again before changing code.

## History

One row for each phase from phase 4 on: date, commit, the slowest case compared with its target, and what changed.

| Phase | Date | Commit | Slowest case | Notes |
|---|---|---|---|---|
| 4 | 23 December 2026 | `74209f3` | `tan(50x)`: 36 ms of 80 ms | First row. New search for breaks, flat arrays, Python in a worker. At most 17 rounds. Drafts at most 31 ms in 2D and 59 ms in 3D |
| 5 | 23 December 2026 | `6228d59` | `tan(50x)`: 38 ms of 80 ms | First drawing cases, both at less than half of the target. The circle (7.9 ms) and the sphere (33 ms) were over 25% slower than in phase 4. The code of phase 4, measured in turns with the new one, was as slow that day (medians 12.3 and 11.6 ms, 36.8 and 38.0 ms), so the computer was the reason |
