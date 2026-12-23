# Project review

Reviewed on 23 December 2026 at commit `74a1111`, about 21,600 lines of components, hooks and utilities. Phases remove items from this list as they fix them.

**Tested** means that the defect was reproduced by running the code. **Read** means that it follows from the source and was not run.

## Verdict

The idea works: frames with their own base vectors, driven by Python, are a good way to teach linear algebra and calculus. The 2D part is usable. The rest is a proof of concept, and four problems must be solved before anyone else uses it:

1. Boards can run any JavaScript, so sharing would let one user attack another.
2. Several calculations are wrong, which is serious in a teaching tool.
3. 3D does not show what the code draws.
4. An endless loop in Python freezes the whole page.

The maths, the Python bridge and the drawing are mixed together, so the plan rebuilds those layers and keeps the concept, the function names and the look.

## Security

| # | Problem | Evidence |
|---|---|---|
| S1 | **Critical.** Formulas stored in a board run as JavaScript through `new Function`. `(globalThis.pwn=1)` ran. In `expressionEvaluator.ts` lines 23, 54 and 86, `marchingCubes.ts:28` and `surfaceDrawing3D.ts:55` | Tested |
| S2 | **High.** Python runs on the page itself. It can read everything the page can, which would include AI keys and sign-in tokens | Read |
| S3 | **High.** An imported file is barely checked: no size limits, optional lists not validated. A damaged file can crash the app | Read |
| S4 | Medium. Formula output goes into the page as HTML (`Canvas3D.tsx`, KaTeX) without a limit on size or expansion | Read |
| S5 | Medium. Pyodide comes from a public CDN without an integrity check, and there is no content security policy | Read |

## Mathematics

M4, M5, M6 and M8 are solved in `src/core/math`, but the app still draws with the old code: `marchingCubes.ts`, `contourFinding.ts`, `implicitDrawing.ts` and `surfaceDrawing3D.ts`. Phase 4 connects the new code and deletes the old files. Then these four items go.

| # | Problem | Evidence |
|---|---|---|
| M1 | **High.** Text formulas fail for `exp(x)`, `-x**2`, `asin(x)`, `sinh(x)`, `np.sin(x)` and `pi*x`. The code replaces every letter `x`, also inside names | Tested |
| M4 | **High.** The marching cubes table has 103 of 256 rows and 12 of those are wrong. A unit sphere gets area 11.82 (correct 12.57) and volume 3.91 (correct 4.19), and 603 of 2,517 edges are open or shared wrongly | Tested |
| M5 | **High.** The refinement step for implicit curves uses the wrong corner values. A circle becomes about 76 times less accurate than without it: error 0.0475 instead of 0.00062 | Tested |
| M6 | Medium. `1/x = 0` gives 2,100 false points along the pole. Crossing curves (saddle cells) are not handled | Tested |
| M8 | Medium. Surface breaks are detected with fixed thresholds, so the result depends on the scale | Read |
| M9 | Low. `'#ff000080'` is accepted by the documentation and turned into blue without a message | Tested |
| M10 | Medium. When the base vectors of a frame change, the border of a nested frame moves with them and its origin does not. The border is stored in the parent's coordinates and the origin is not, so the content leaves the middle of its frame | Tested |
| M11 | **High.** When a graph reaches the limit of 20,000 points, it is joined across poles and also cut in smooth places. `tan(50*x)` from -10 to 10 gives 637 parts instead of 319, and 38 of them cross a pole. False cuts were seen from `tan(20*x)` and false joins from `tan(30*x)`. With a limit of 100,000 all of them are correct. In `src/core/math/curve.ts`, not yet used by the app | Tested |
| M12 | Low. `tan(x)*cot(y)` as a surface has 4 triangles that cross a pole, at the places where the pole ends on a grid line. In `src/core/math/surface.ts`, not yet used by the app | Tested |
| M13 | **High.** The new maths code is too slow for sliders, even before Python is added. `sin(x*y) = 0` on a grid of 400 takes 1.1 seconds, a gyroid on a grid of 80 takes 2.5 seconds, and poles need up to 113 calls of the function. Numbers in [speed.md](speed.md) | Tested |

Correct when tested: 2D and 3D transforms, also for nested, skewed, zoomed and panned frames.

## Graphics

| # | Problem | Evidence |
|---|---|---|
| G1 | **Critical.** Code written in a 3D viewport frame is never drawn. Only frames nested inside it reach the renderer. The app still says "Code executed successfully" | Tested in the production build |
| G3 | **High.** The 3D loop never stops, and it sets React state on every frame | Read |
| G4 | **High.** Moving the camera rebuilds the geometry of every frame | Read |
| G5 | Medium. y is up in 3D, but z is up in textbooks and in the drawing functions | Tested, seen on screen |
| G6 | Low. The labels of the board and of a frame overlap | Tested, seen on screen |

## Python

| # | Problem | Evidence |
|---|---|---|
| P1 | **High.** Python runs on the main thread and cannot be stopped | Read |
| P2 | **High.** All runs and all frames share their variables. A variable from an earlier run was still there | Tested |
| P3 | **High.** `plot_implicit` for a circle takes about 9.5 seconds | Tested |
| P4 | Medium. The fast path for sliders never starts. Every move recalculates 5,000 points | Tested |
| P5 | Medium. `plot('exp(x)')` reports success although it cannot be evaluated | Tested |
| P6 | Medium. Errors show Pyodide's internal traceback instead of the user's line | Tested |
| P7 | Medium. The Python API is text inside TypeScript, with two injection paths that differ. It reads the source of lambdas, which is fragile | Read |
| P8 | Low. The first visit downloads 19.2 MB and is ready after about 6 seconds. SciPy is loaded even when it is not used | Tested |

## Architecture

| # | Problem | Evidence |
|---|---|---|
| A1 | **High.** Each type of drawing has its own callback, passed through every layer by position. A new drawing function touches about ten files | Read |
| A2 | **High.** Calculated points are saved with the board. One curve takes 200 KB. The storage limit is about 5 MB, and a failed save is silent | Tested for the size |
| A3 | Medium. The evaluator exists in three files. The code for running Python exists twice | Read |
| A6 | Low. 76 uses of `any`, and exported code that nothing uses. `npx knip --include exports` lists it. Remove it together with the layer that a phase replaces. Phase 7 removes the rest | Tested |
| A7 | Low. When a frame with nested 2D frames is switched to 3D, they stay on the board inside a 3D view. The code that removes them looks at a list of children that is already empty | Tested |

## Interface

| # | Problem | Evidence |
|---|---|---|
| U1 | **High.** No undo. Switching between 2D and 3D deletes the code after one confirmation | Read |
| U2 | **High.** The board cannot be used with a keyboard or a screen reader | Read |
| U4 | Medium. A maximised frame lies under the panel and the toolbar | Tested, seen on screen |
| U5 | Medium. The loading bar shows invented progress | Read |

## Tests and tools

At the start 10 of 456 unit tests failed. All ten were out of date: the code had changed on purpose and the tests had not. There was no lint configuration and no browser test. This is repaired, see `npm run verify`.

The unit tests hid real defects because many of them only check that something exists. For example, one test accepts either result of a selection. The phases replace them with tests against known answers.

## Not checked

Touch use, phones, Firefox and Safari, more than one frame in 3D, and importing and exporting in the browser.
