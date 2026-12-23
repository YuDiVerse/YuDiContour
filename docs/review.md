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
| S6 | Medium. `npm audit` lists 33 problems, 5 of them critical. Nearly all are in development tools: Vite, Vitest and what they bring in | Tested |

## Mathematics

| # | Problem | Evidence |
|---|---|---|
| M1 | **High.** Text formulas fail for `exp(x)`, `-x**2`, `asin(x)`, `sinh(x)`, `np.sin(x)` and `pi*x`. The code replaces every letter `x`, also inside names | Tested |
| M2 | **High.** `parentToFrame3D` is right only for perpendicular base vectors. With a skewed basis `[2,3,4]` comes back as `[5,4,4]` | Tested |
| M3 | **High.** In a nested frame, screen to frame is not the reverse of frame to screen once the parent is zoomed or panned. `[1,2]` comes back as `[1,8]` | Tested |
| M4 | **High.** The marching cubes table has 103 of 256 rows and 12 of those are wrong. A unit sphere gets area 11.82 (correct 12.57) and volume 3.91 (correct 4.19), and 603 of 2,517 edges are open or shared wrongly | Tested |
| M5 | **High.** The refinement step for implicit curves uses the wrong corner values. A circle becomes about 76 times less accurate than without it: error 0.0475 instead of 0.00062 | Tested |
| M6 | Medium. `1/x = 0` gives 2,100 false points along the pole. Crossing curves (saddle cells) are not handled | Tested |
| M7 | Medium. `invertMatrix4x4` always returns the identity and `determinant4x4` always returns 1. `worldToScreen3D` ignores what the camera looks at | Tested |
| M8 | Medium. Surface breaks are detected with fixed thresholds, so the result depends on the scale | Read |
| M9 | Low. `'#ff000080'` is accepted by the documentation and turned into blue without a message | Tested |

Correct when tested: 2D transforms for a single frame, with any base vectors.

## Graphics

| # | Problem | Evidence |
|---|---|---|
| G1 | **Critical.** Code written in a 3D viewport frame is never drawn. Only frames nested inside it reach the renderer. The app still says "Code executed successfully" | Tested in the production build |
| G2 | **High.** 3D is blank with `npm run dev`. The cleanup in `Canvas3D.tsx` removes the canvas but keeps its reference, and React runs effects twice in development | Tested, both builds compared |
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
| A3 | Medium. The same 3D transform exists in at least four files and the evaluator in three. The code for running Python exists twice | Read |
| A4 | Medium. Six files are not used: `AppHeader.tsx`, `useKeyboardShortcuts.ts`, `useWorkspaceImportExport.ts`, `drawingBaseVectors.ts`, `matrix3D.ts`, and `frameDrawing3D.ts`, which only its test uses | Tested |
| A5 | Medium. Everything is one JavaScript file of 1,246 kB, 343 kB compressed | Tested |
| A6 | Low. 76 debug messages and 90 uses of `any` | Tested |

## Interface

| # | Problem | Evidence |
|---|---|---|
| U1 | **High.** No undo. Switching between 2D and 3D deletes the code after one confirmation | Read |
| U2 | **High.** The board cannot be used with a keyboard or a screen reader | Read |
| U3 | Medium. Page zoom is blocked, and a timer resets it every 50 ms | Read |
| U4 | Medium. A maximised frame lies under the panel and the toolbar | Tested, seen on screen |
| U5 | Medium. The loading bar shows invented progress | Read |
| U6 | Low. The favicon is missing | Read |

## Tests and tools

At the start 10 of 456 unit tests failed. All ten were out of date: the code had changed on purpose and the tests had not. There was no lint configuration and no browser test. This is repaired, see `npm run verify`.

The unit tests hid real defects because many of them only check that something exists. For example, one test accepts either result of a selection. The phases replace them with tests against known answers.

## Not checked

Touch use, phones, Firefox and Safari, more than one frame in 3D, importing and exporting in the browser, and the Docker files.
