# Speed

Plots must follow the user's hand. This file has the targets, the last measurements and the rules. A plot that is fast and wrong is still wrong, so every case is also checked for correct breaks.

## Rules

1. A target may only be made stricter. Ask the user before making one looser.
2. `npm run bench` measures all cases, and fails when one is over its target or has wrong breaks. Every phase runs it at the end and adds a row to the history below.
3. A case that is more than 25% slower than in the last row needs a reason or a fix, even when it is within its target.
4. The benchmark runs alone and with the charger connected, because other work on the computer and the battery change the times. Look at the load first: with another project's tests running, every case took twice as long and four failed. Let the computer rest for ten minutes after the full checks too: the graphics chip shares its power and its cooling with the processor, and right after them every drawing case took about 50% longer. It is therefore not part of `npm run verify`. Rounds and points are the same on every computer, so unit tests check those.
5. A phase that adds a kind of plot adds a case here with a target.
6. Reaching the point limit must be shown to the user. It must never produce a wrong picture.

## Targets for calculation

Time from the start of the run until the scene is ready, with Python, on the development computer (Intel Core Ultra 7 155H). The median of at least seven runs after a warm-up.

"Before" was measured at commit `631ae71` in Node 25, with the formula as a **JavaScript** function. "Now" is the last row of the history, in the browser and with Python. A round is one call of the user's function with many values.

| Case | Before, without Python | Rounds before | Now | Rounds now | Target, full quality |
|---|---|---|---|---|---|
| `tan(x)`, `cot(x)`, 1200 pixels wide | 4 ms | 35 | 3 ms | 10 | 30 ms |
| `tan(10x)`, 65 parts | 22 ms | 35 | 8 ms | 10 | 40 ms |
| `tan(50x)`, 319 parts | 20 ms, wrong | 6 | 37 ms | 10 | 80 ms |
| Parametric `(tan t, cot t)` | 3 ms | 36 | 4 ms | 10 | 30 ms |
| Implicit circle, grid 200 | 54 ms | 16 | 7 ms | 6 | 50 ms |
| Implicit `y = tan(x)`, `y = cot(x)`, grid 200 | 122 to 148 ms | 105 | 11 ms | 9 | 100 ms |
| Implicit `sin(x*y) = 0`, grid 400 | 1,140 ms | 113 | 44 ms | 11 | 300 ms |
| Implicit `tan(x*y) = 1`, grid 400 | 2,170 ms | 112 | 83 ms | 12 | 500 ms |
| Surface `sin(x)*cos(y)`, grid 100 | 126 ms | 5 | 9 ms | 2 | 80 ms |
| Surface `tan(x+y)`, grid 100 | 208 ms | 45 | 21 ms | 17 | 100 ms |
| Surface `sin(x)*cos(y)`, grid 200 | 500 ms | 5 | 27 ms | 2 | 250 ms |
| Implicit surface, sphere, grid 50 | 392 ms | 17 | 20 ms | 6 | 150 ms |
| Implicit surface `z = tan(x)`, grid 50 | 1,453 ms | 111 | 43 ms | 7 | 300 ms |
| Implicit surface, gyroid, grid 80 | 2,540 ms | 111 | 192 ms | 7 | 600 ms |

No case may need more than 20 rounds.

The functions that teach, from phase 8 on. "Before" is their first version. Those with 0 rounds draw no plot that is sampled for the screen, and calculate everything inside of Python.

| Case | Before | Now | Rounds now | Target, full quality |
|---|---|---|---|---|
| Derivative of `tan(x)` | – | 3 ms | 3 | 30 ms |
| Grid of a matrix, half of the way from the identity | – | 1 ms | 0 | 15 ms |
| Vector field `(-y, x)`, 60 by 60 arrows | – | 2 ms | 0 | 20 ms |
| Vector field in 3D, 12 by 12 by 12 arrows | – | 1 ms | 0 | 20 ms |
| Slope field `y' = x*y`, 80 by 80 lines | – | 2 ms | 0 | 20 ms |
| Solution of `y' = -x*y` | – | 7 ms | 0 | 40 ms |
| Sum of 1,000 rectangles | – | 6 ms | 0 | 40 ms |
| Area between `sin(x)` and `cos(x)` | – | 5 ms | 0 | 30 ms |
| Ten level curves of `x**2 + y**2`, grid 200 | 55 rounds | 35 ms | 6 | 120 ms |
| 3,600 columns under a paraboloid | – | 28 ms | 0 | 100 ms |

Other coordinates, from phase 19 on. The target is that of the same plot with straight axes. For an own mapping, asking Python for places counts as a round too.

| Case | Before | Now | Rounds now | Target, full quality |
|---|---|---|---|---|
| `r = tan(θ)` in a polar frame | – | 4 ms | 10 | 30 ms |
| `v = tan(u)` in an own mapping, and its grid | 55 rounds | 4 ms | 13 | 30 ms |
| Surface in spherical coordinates, grid 100 | – | 30 ms | 3 | 80 ms |

**While a slider moves**, a coarser picture is enough: at most 50 ms for one update in 2D and 100 ms in 3D. Full quality follows when the slider stops. Breaks must be correct in the coarse picture too. In the real app a drag must change the picture at least 20 times a second in 2D and 10 times in 3D.

## Targets for drawing

At most 16 ms per frame on the development computer, with its real graphics card for 3D:

| Case | Phase | Before | Now | Slow ones now |
|---|---|---|---|---|
| Panning a board with 20 frames and 100 curves | 5 | 39 ms | 12.1 ms | 15.0 ms |
| Zooming on an implicit curve with 25,000 points | 5 | 13 ms | 5.6 ms | 8.7 ms |
| Orbiting a surface with 100,000 triangles | 6 | – | 7.3 ms | 8.9 ms |
| Orbiting four 3D frames with 100,000 triangles in total | 6 | – | 10.7 ms | 12.6 ms |
| Orbiting 100,000 transparent triangles | 6 | – | 9.8 ms | 11.2 ms |
| Panning four frames with 14,400 arrows in total | 8 | 140 ms | 7.0 ms | 8.8 ms |
| Panning four frames with 800 rectangles in total | 8 | – | 9.4 ms | 10.7 ms |
| Orbiting 1,728 arrows in 3D | 8 | – | 6.5 ms | 7.9 ms |
| Orbiting 3,600 columns | 8 | 36 ms | 7.4 ms | 9.0 ms |
| Panning 100,000 points | 14 | – | 8.9 ms | 10.9 ms |
| Zooming on 100,000 points with a sign for each group | 14 | – | 9.0 ms | 11.6 ms |
| Orbiting 100,000 points in 3D | 14 | – | 9.6 ms | 11.0 ms |
| Panning four frames with 200 formulas in total | 18 | 18.5 ms | 7.2 ms | 9.1 ms |
| Zooming on 200 formulas, where all of them grow | 18 | – | 7.0 ms | 12.8 ms |
| Panning four frames with bent grids | 19 | 14.0 ms, slow ones 20.0 ms | 8.0 ms | 9.9 ms |
| Orbiting 200 formulas around a glass surface | 18 | – | 12.8 ms | 14.9 ms |
| Dragging a vector in a frame with 100 curves | 20 | 15.8 ms, slow ones 18.4 ms | 5.4 ms | 7.0 ms |
| Dragging a vector beside a surface with 100,000 triangles | 20 | – | 8.6 ms | 9.5 ms |
| Playing 100 objects that move, turn and change their colour | 21 | 10.7 ms, slow ones 16.5 ms | 7.1 ms | 9.1 ms |
| Playing a surface with 20,000 triangles that changes | 21 | – | 10.1 ms | 12.2 ms |
| Playing 100 curves that change | 21 | 15.7 ms, slow ones 20.6 ms | 9.7 ms | 13.7 ms |
| Playing 100 formulas that become others | 22 | 14.8 ms, slow ones 19.4 ms | 10.1 ms | 14.5 ms |
| Playing 50 formulas that become others in 3D | 22 | 22.5 ms, slow ones 25.9 ms | 13.0 ms | 15.4 ms |
| Playing a space that moves with 100 curves | 22 | 15.1 ms, slow ones 21.7 ms | 8.0 ms | 9.5 ms |
| Playing a view that moves with 100 curves | 22 | 10.7 ms, slow ones 13.2 ms | 6.7 ms | 7.9 ms |
| Playing polar axes that become round, with 20 curves | 22 | – | 9.0 ms | 11.8 ms |
| Playing a camera around 100,000 triangles | 22 | – | 7.7 ms | 8.5 ms |

The time is from one picture to the next in the real app, at a pixel ratio of 2 and without the limit of 60 pictures a second. "Now" is the median. "Slow ones" is the 95th percentile. "Before" is the renderer of phase 4, which did not draw the code of a 3D frame. For the cases of phases 8, 18, 19, 21 and 22 it is the first version of what they draw. An animation is measured while it plays for the first time.

An idle board draws 0 frames.

## Target for the help of the editor

The time from a key to the list of names, in the real app and with NumPy, after the first question. At most 100 ms in the middle of all measurements.

| | Now | Target |
|---|---|---|
| Middle | 34 ms | 100 ms |
| Slow ones (95th percentile) | 142 ms, the slowest after `text.` | – |
| The first one, with the help loaded | 40 ms | – |
| After `pd.`, `sp.`, `table.` and `table.groupby('age').` | 22 to 38 ms | – |

Help must never delay a run or a slider. So two sliders are also measured while the editor asks for names all the time: `y = tan(t*x)` changes the picture 55 times a second, and 54 times without the questions. `z = tan(x + t*y)` does it 29 times, and 32 times without. They have the same targets as every slider.

## Correct breaks

The number of parts is known for each of these, so the benchmark checks it. No line and no triangle may cross a pole or a jump.

- Graphs: `tan(k*x)` and `cot(k*x)` for k = 1, 10, 30 and 50, `sec(x)`, `1/x`, `1/x**2`, `floor(10*x)`
- `tan(1/x)` has endless poles near 0. The picture is incomplete there, the user is told, and nothing is joined across a pole
- Parametric: `(t, tan t)` and `(tan t, cot t)`
- Implicit: `y = tan(x)`, `y = cot(x)`, `tan(x*y) = 1`
- Surfaces: `tan(x+y)`, `tan(x)*cot(y)`, `1/(x*y)`, `floor(x) + floor(y)`
- Implicit surface: `z = tan(x)`
- The derivative of `tan(x)`
- `r = tan(θ)` in a polar frame, and `v = tan(u)` in an own mapping. Unit tests also check `tan(k*x)` for k = 1, 3 and 10 in polar and logarithmic frames

For the other functions that teach, the benchmark checks the maths: every arrow is at a right angle to its place, every line of a slope field has its slope, the solution is `5*exp(-x**2/2)`, areas have the size of the integral, and every column has its height.

## What made it fast

- **Few rounds.** Each round is a call into Python. The search for a break tries several points in each interval at once, and guesses where a zero or a pole is from the values it has. It stops as soon as a pole is clear.
- **Flat number arrays** in place of an array for each point.
- **Quick checks on the grid** find the few cells that need more work.
- **Curves are drawn with WebGL.** All curves of a picture go to the graphics card at once. Grid lines are rectangles on whole pixels, because strokes are slow.
- **Only what the screen can show is drawn.** Curves are cut to the visible part, and points nearer than a part of a pixel are left out.
- **Ten level curves share their calls.** They are searched side by side, and one call has the questions of all. While a slider moves, more than three curves use a grid of 100.
- **Many arrows are drawn with WebGL**, each as one rectangle. A path of the canvas with thousands of small shapes takes more time for each shape the more there are.
- **Columns have no hidden walls.** Between two neighbours only the step is drawn. Before, a pixel was painted up to 120 times.
- **Turning a 3D frame changes only the camera.** Geometry stays on the graphics card. Only the order of transparent triangles changes, by counting instead of comparing, which takes about 1 ms for 100,000.
- **Formulas are painted once.** A canvas fills the outlines of 200 formulas in 18 ms. While the board moves they are copied from one sheet instead. In a zoom, where the size changes in every picture, the nearest size on the sheet is stretched, and at rest every formula is drawn sharp. New ones get 3 ms of each picture at most. While a colour changes in an animation, the copy stays in use as long as red, green and blue differ by at most 8 of 255, and they are painted anew together. At rest the colour is exact.
- **A changing curve leaves out the points of its straight pieces.** What is left out lies less than a fifth of the usual detail beside the line, so nobody sees it, and the graphics card gets far fewer points.
- **The signs of a changing formula are copied too.** Most of them keep their shape and only move, so each one is painted once. Only a sign that becomes another one is filled in every picture.
- **A curve that comes again is thinned once.** While a space, a view or the board moves, the same points come in every picture at another place. What nobody would see is left out the first time, for a size that is good up to twice as near.
- **The slanted grid of a moving space is drawn with WebGL**, like a bent one. As strokes over the whole frame it took a fifth to a quarter of the time.
- **Playing needs no Python and no new plot.** Python says once what changes. Every picture is calculated from the start and the end of a step.
- **3D pictures are kept.** All 3D frames share one hidden canvas. A picture that did not change is copied to the board and not drawn again.
- **No blur above the board.** The blurred background of the toolbar and the panels cost 2 to 3 ms for every picture.
- **No clipping to round corners.** That took a third of the time of a picture with 20 frames. A frame with only the board behind it is clipped to a rectangle, and its corners get the background again.

Nearest to its target are panning 20 frames (76% of the time allowed, and 94% to 97% for the slow ones) and orbiting four 3D frames (67% to 78%, and 79% to 93%). Since phase 22 the slow pictures of 50 changing formulas in 3D (96%), of 200 formulas in 3D (93%) and of the zoom on 200 formulas (76% to 106%) belong to them. After them come orbiting 100,000 transparent triangles (61% and 70%) and 100,000 points (60% and 69%). Measure again before changing code.

## Pages

Lighthouse 13, with the build as the local Cloudflare serves it. At least 90 is wanted for speed, accessibility and best practice. The phone is a simulated one with a slow processor and connection. Its speed is the middle of five measurements in a browser that was already warm, because the first one in a new browser says too little: the start page got 69 there. The board and the start page were measured on 27 December 2026 (90 to 92, and 94 or 95), the shared board on 25 December. The browser needs a real graphics card, with the settings of `bench/run.ts`: without one the start page gets 65, because the processor draws its 3D scene.

| Page | Speed, phone | Speed, desktop | Accessibility | Best practice |
|---|---|---|---|---|
| Start page | 95 | 99 | 100 | 100 |
| Shared board | 100 (one measurement) | 100 | 100 | 100 |
| Board | 91 | 99 | 100 | 100 |

The board has nothing to spare: the first thing that one sees waits for 338 KB of code. The help of the editor is not a part of it: it loads when somebody starts to write. Neither is MathJax, with 330 KB, which comes with the first formula, nor the texts of all functions, which come with the editor. Look here first when more code loads with it.

## History

One row for each phase from phase 4 on: date, commit, the slowest case compared with its target, and what changed.

| Phase | Date | Commit | Slowest case | Notes |
|---|---|---|---|---|
| 4 | 23 December 2026 | `74209f3` | `tan(50x)`: 36 ms of 80 ms | First row. New search for breaks, flat arrays, Python in a worker. At most 17 rounds. Drafts at most 31 ms in 2D and 59 ms in 3D |
| 5 | 23 December 2026 | `6228d59` | `tan(50x)`: 38 ms of 80 ms | First drawing cases, both at less than half of the target. The circle (7.9 ms) and the sphere (33 ms) were over 25% slower than in phase 4. The code of phase 4, measured in turns with the new one, was as slow that day (medians 12.3 and 11.6 ms, 36.8 and 38.0 ms), so the computer was the reason |
| 6 | 23 December 2026 | `9c4466f` | Orbiting four 3D frames: 10.1 ms of 16 ms | First 3D drawing cases. `tan(x)` and `tan(10x)` were over 25% slower in the full run (5.2 and 10.9 ms), because they came first and the computer was not quiet yet. Alone, in three more runs, they took at most 2.9 and 7.9 ms, and the table has these. The circle (8.8 ms) and the sphere (33 ms) are as in phase 5 |
| 7 | 24 December 2026 | `d406a79` | Panning 20 frames: 11.6 ms of 16 ms, slow ones 14.5 ms | The new look. Panning is 41% slower than in phase 6. Measured in turns on the same day, the code before the new look took 9.5 ms and 12.5 ms for the slow ones, so a part of it is the computer. The rest is the look, and no single part of it. Before round corners were drawn in another way, the slow ones took 19.2 ms and missed the target. The window of the benchmark is smaller now, so that the board has 1400 by 900 pixels as before. All plots are as fast as in phase 6 |
| 8 | 24 December 2026 | `9c1a402` | Orbiting four 3D frames: 11.6 ms of 16 ms, slow ones 13.8 ms | 10 cases of calculation, 7 sliders and 4 of drawing for the functions that teach. Two of them missed the target at first: panning arrows (140 ms) and orbiting columns (36 ms). Implicit curves are faster than in phase 7. An earlier run had 17.0 ms for the slow pictures of four 3D frames, while a container used 2.5 cores. In turns with it, the code of phase 7 was as slow (16.0 to 17.8 ms, and the new one 16.4 to 17.4 ms) |
| 9 | 24 December 2026 | `24cc7af` | Panning 20 frames: 11.0 ms of 16 ms, slow ones 14.2 ms | Nothing that calculates or draws was changed. All targets are met, and all breaks are right |
| 10 | 24 December 2026 | `c332686` | Orbiting four 3D frames: 11.0 ms of 16 ms, slow ones 12.9 ms | Nothing that calculates or draws was changed. All targets are met, and all breaks are right. An earlier run missed two of them, with 17.7 ms for the slow pictures of 20 frames and 17.0 ms for those of four 3D frames, while a container used 2.5 cores. In turns with it, the code of phase 9 was as slow (16.2 to 17.8 ms and 16.0 to 17.8 ms) |
| 11 | 24 December 2026 | `045541c` | Orbiting four 3D frames: 12.7 ms of 16 ms, slow ones 16.1 ms | **Not all targets were met.** Nothing that calculates was changed, and all breaks are right. The best of three full runs missed three targets by a little: the draft of `tan(xy) = 1` (50.2 of 50 ms), 1,000 rectangles (47.5 of 40 ms) and the slow pictures of four 3D frames. The other two missed eight each, and not the same ones. The speed of the computer changed that much: the same code took 41, 52 and 93 ms for `tan(50x)`, and 11.0, 24.8 and 23.4 ms for 20 frames. Six cases measured in three turns with the code of phase 10 showed no difference beyond that: `tan(xy) = 1` 139 to 190 ms (phase 10: 178 to 206), 20 frames 19.9 to 26.9 ms (19.7 to 26.9), four 3D frames 20.2 to 24.0 ms (21.3 to 22.1). The next phase should measure on a quiet computer and compare with phase 10 |
| 12 | 24 December 2026 | `2a4583b` | Orbiting four 3D frames: 11.5 ms of 16 ms, slow ones 14.5 ms | Nothing that calculates or draws the board was changed. All targets are met, and all breaks are right, on a quiet computer. Nearest to a target are the slow pictures of 20 frames (15.3 of 16 ms, 10.6 ms in the middle). Orbiting the surface with 100,000 triangles took 9.8 ms, which is 42% more than in the table. In three turns on the same day, the code of phase 10 took 7.9 to 8.5 ms and the new one 8.0 to 8.3 ms, so the computer was the reason |
| 13 | 24 December 2026 | `474f31b` | Panning 20 frames: 19.5 ms of 16 ms, slow ones 23.1 ms | **Not all targets were met, because the laptop ran on battery.** No file that calculates or draws was changed, and all breaks are right. Nearly every case took about twice as long as in the table, and 8 missed a target: the drafts of `tan(50x)`, `cot(50x)`, `tan(1/x)` and the gyroid, the slider of `tan(xy) = t`, 20 frames, four 3D frames and 800 rectangles. In turns with it, the code of phase 12 was as slow: 20 frames 20.9 to 24.0 ms (new 21.4 to 24.7, both 22.5 in the middle of six runs), `tan(50x)` 90 to 172 ms (94 to 208), four 3D frames 11.0 to 20.0 ms (15.9 to 20.5). The next phase should measure with the charger connected and compare with phase 12 |
| 14 | 25 December 2026 | `bc51574` | Orbiting four 3D frames: 11.3 ms of 16 ms, slow ones 13.0 ms | All targets are met, and all breaks are right, with the charger connected. Three new cases for 100,000 points, all below 11 ms. Everything else is as fast as in phase 12. Three runs right after an hour of tests missed up to four drawing targets, with 16.8 to 18.1 ms for orbiting the points. In three turns with them, the code of phase 12 was as slow (four 3D frames 16.7 ms, and the new one 16.3 ms). After ten minutes without work the full run met everything |
| 15 | 25 December 2026 | `4d7ead6` | Panning 20 frames: 10.6 ms of 16 ms, slow ones 14.5 ms | All targets are met, and all breaks are right. The maths and rendering reviews changed much of what calculates and draws, and no case became slower. An earlier run missed two targets, with 18.5 ms for the slow pictures of 20 frames and 17.1 ms for those of four 3D frames, while a container of another project used 3.5 cores. In three turns with it, the code of phase 14 was as slow (17.8 to 18.4 ms and 16.9 to 17.4 ms, and the new one 17.3 to 18.9 ms and 17.7 to 18.0 ms). The board of the benchmark is 1411 pixels wide now, and not 1400, because the panel has another width |
| 16 | 27 December 2026 | `527cc60` | Orbiting four 3D frames: 11.3 ms of 16 ms, slow ones 12.6 ms | Two of three full runs met all targets, and all breaks are right in all three. **The first run missed one target:** the slow pictures of the zoom on 100,000 points with signs took 206.8 ms, with 9.9 ms in the middle. The computer was quiet, and the reason was not found. In 18 more measurements of this case they took 10.9 to 13.1 ms. Look here first when it comes back. No case is more than 25% slower than in phase 15. New in this phase: without a graphics card, frames with 20,000 points or more are drawn in parts, so that a million points stop the page for at most 73 ms and not 14.9 seconds. The benchmark has a graphics card, so it does not measure that |
| 17 | 27 December 2026 | `4d688c0` | Orbiting four 3D frames: 10.5 ms of 16 ms, slow ones 12.6 ms | All targets are met, and all breaks are right. New: the time from a key to the list of names, and two sliders with questions for names beside them. No file that calculates plots or draws was changed. The derivative of `tan(x)` took 4.6 ms, which is over 25% more than in the table, and 3.4 ms in a run ten minutes earlier. **Three earlier full runs missed targets**, while the tests of another project used the computer: ten, one (20 frames, 16.3 ms) and eight of them. In turns on the quiet computer the code of phase 16 was as fast: the surface 7.1 to 7.7 ms (new 6.9 to 7.8), four 3D frames 10.3 to 10.8 ms (new 9.8 to 11.9) |
| 17, large packages | 27 December 2026 | `8690344` | Orbiting four 3D frames: 10.9 ms of 16 ms, slow ones 12.8 ms | All targets are met, and all breaks are right. The help knows SciPy, SymPy, pandas and scikit-learn now, and four questions about them are new in its case. No file that calculates plots or draws was changed. The sphere took 30.7 ms, which is over 25% more than in the table, and 24.7 to 27.7 ms in three runs alone. Panning 20 frames had 11.4 ms in the middle and 14.2 ms for the slow ones |
| 18 | 27 December 2026 | `a22aebb` | Panning 20 frames: 12.1 ms of 16 ms, slow ones 15.0 ms | All targets are met, and all breaks are right, in the first full run on a computer that had rested for ten minutes. Two new cases with 200 formulas, both below 8 ms. Panning them missed its target at first, with 18.5 ms and 28.1 ms for the slow ones, until each formula was painted only once. Nothing that calculates plots was changed. `tan(x)`, the first case, took 3.8 ms, which is over 25% more than in the table. In three turns with the code of phase 17 it was as fast: 3.1 to 3.2 ms, and the old code 2.7 to 3.4 ms. Panning 20 frames took 10.2 to 11.8 ms in these turns, and the old code 9.4 to 10.7 ms, so it is about 9% slower. One of the three had 16.6 ms for the slow pictures. The numbers of the axes have an edge now and keep away from everything else. Look here first when this case misses its target |
| 18, texts that grow | 28 December 2026 | after `031413d` | Orbiting four 3D frames: 11.6 ms of 16 ms, slow ones 13.3 ms | All targets are met, and all breaks are right. Texts grow with every zoom now, and zooming on 200 formulas is a new case. Panning them takes 6.8 ms and orbiting them 8.3 ms, so no text became slower. No file that calculates plots was changed. The derivative of `tan(x)` took 4.0 ms, which is over 25% more than in the table, and it has moved between 3.4 and 4.6 ms since phase 17. Panning 20 frames had 11.2 ms in the middle and 14.6 ms for the slow ones. Earlier runs were about twice as slow, while the tests of another project used the computer. After this run, texts in a corner got their place in the whole frame. In three turns with the code before that, on a rested computer, 20 frames and the three cases with formulas were as fast: zooming took 5.2 to 6.7 ms, and 6.3 to 7.6 ms before. Three runs during or right after other work missed up to three targets |
| 19 | 28 December 2026 | `93606d4` | Panning 20 frames: 10.8 ms of 16 ms, slow ones 13.1 ms | All targets are met, and all breaks are right, on a computer that had rested for ten minutes. Three new cases of calculation, three sliders and one of drawing for other coordinates. The sliders change the picture 55, 54 and 29 times a second. **The first full run missed one target:** panning four frames with bent grids had 14.0 ms in the middle and 20.0 ms for the slow ones, because the grids were strokes. They are drawn with WebGL like the curves now. The grid of an own mapping asked Python 49 times at first, and now 7 times. `tan(10x)` took 13.2 ms in the full run, which is over 25% more than in the table, and 8.0 to 9.4 ms in four runs alone. No old case became slower |
| 20 | 28 December 2026 | `2c05b50` | Orbiting four 3D frames: 11.2 ms of 16 ms, slow ones 13.0 ms | All targets are met, and all breaks are right, on a computer that had rested for ten minutes. Two new cases for dragging. **An earlier full run missed two targets.** Dragging a vector among 100 curves had 15.8 ms in the middle and 18.4 ms for the slow pictures, because every picture traced all curves again and brought them to the graphics card. The hidden canvas keeps them now while nothing about them changes. The slow pictures of the zoom on 100,000 points with signs took 130.1 ms in that run, as once in phase 16. Three runs right after it had 12.3 to 12.4 ms, and the last full run 11.3 ms. The reason is still not known. The derivative of `tan(x)` took 4.2 ms, which is over 25% more than in the table and within the 3.4 to 4.6 ms that it has had since phase 17. After the last run a helper of one line moved to another file |
| 21 | 28 December 2026 | after `d575214` | Orbiting four 3D frames: 12.5 ms of 16 ms, slow ones 14.8 ms | All targets are met, and all breaks are right, on a computer that had rested for ten minutes. Three new cases for animations. The calculation and the sliders were measured with `d575214`, and the drawing and the help after the last change to the drawing, because the full run stopped between them: the help waited 5 seconds for pandas and SymPy, which need 10 to 18. It waits for 60 now. **Earlier runs missed targets.** 100 moving objects had 16.2 to 16.8 ms for the slow pictures, because red, green and blue of 25 formulas each had steps of their own, and three of four pictures painted formulas anew. Other misses came during or right after the tests of another project. Orbiting 200 formulas (10.9 ms), orbiting 100,000 points (12.1 ms) and dragging among 100 curves (6.9 ms) were over 25% slower than in the table, and `tan(10x)` with 10.4 ms too, which took 7.7 to 8.4 ms in three runs alone. In turns on the same day the drawing of phase 20 took as long: 10.2 to 10.4 ms, 11.9 to 12.5 ms and 6.3 to 6.7 ms, and the new one 10.2 to 10.7 ms, 10.8 to 11.8 ms and 6.8 to 6.9 ms. Panning 20 frames took 12.1 to 13.0 ms with phase 20 and 12.2 to 12.7 ms now, and once 16.1 ms for the slow ones |
| 22 | 29 December 2026 | `c5f21e6` | Orbiting four 3D frames: 13.1 ms of 16 ms, slow ones 15.0 ms | **One target was missed in the last full run:** the slow pictures of the zoom on 200 formulas took 16.9 ms, with 8.1 ms in the middle. An hour earlier they took 13.1 ms, and in three turns 12.1 to 14.4 ms. The code of phase 21 took 14.4 to 16.1 ms in these turns, so nothing became slower. Everything else is within its target, and all breaks are right, on a computer that had been quiet for eight minutes. Six new cases for animations. Three of them missed the target at first: formulas that become others in 2D and in 3D, and a space that moves, see "Before" in the table. The benchmark also showed that letters were cut off in 3D on their way. **Orbiting 200 formulas takes 12.8 ms and not 7.5 ms, because now it draws all of them.** Until phase 21 a picture that started before all formulas were ready drew only those that it had then, in this case one of 200. In turns: 10.1 to 10.3 ms with one, 10.8 to 13.3 ms with all. Two full runs before this one missed 13 and 2 targets. During the first one a container of another project used six cores |
| 23 | 29 December 2026 | `e18566d` | Orbiting four 3D frames: 13.8 ms of 16 ms, slow ones 15.5 ms | All targets are met, and all breaks are right, on a computer that had been quiet for eight minutes. No new cases, because the trial is a page of its own and no file that calculates plots or draws was changed. **A run half an hour earlier missed 11 targets**, by up to 60%, because the tests of another project started in the middle of it. Of the 150 files of the app, 146 were the same as before the phase, byte for byte, with everything that draws the board among them. The other four have the same code in another order, or 2.7 KB more styles |
