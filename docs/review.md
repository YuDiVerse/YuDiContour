# Project review

Reviewed on 23 December 2026 at commit `74a1111`, about 21,600 lines of components, hooks and utilities. Phases remove items from this list as they fix them.

**Tested** means that the defect was reproduced by running the code. **Read** means that it follows from the source and was not run.

## Verdict

The idea works: frames with their own base vectors, driven by Python, are a good way to teach linear algebra and calculus. The review found four problems that had to be solved before anyone else uses it. Phases 2 to 4 solved three: code of a board could reach the whole page, several calculations were wrong, and an endless loop froze the page. One is left: 3D does not show what the code draws (G1).

The drawing is still old code, so the plan rebuilds it and keeps the concept, the function names and the look.

## Security

| # | Problem | Evidence |
|---|---|---|
| S4 | Medium. Formula output goes into the page as HTML (`Canvas3D.tsx`, KaTeX) without a limit on size or expansion | Read |

## Mathematics

Nothing is open.

Correct when tested: all kinds of plots with their breaks, see [speed.md](speed.md), and 2D and 3D transforms, also for nested, skewed, zoomed and panned frames.

## Graphics

| # | Problem | Evidence |
|---|---|---|
| G1 | **Critical.** Code written in a 3D viewport frame is never drawn. Only frames nested inside it reach the renderer. Since phase 3 the app says so after the run, instead of reporting success | Tested in the production build |
| G3 | **High.** The 3D loop never stops, and it sets React state on every frame | Read |
| G4 | **High.** Moving the camera rebuilds the geometry of every frame | Read |
| G5 | Medium. y is up in 3D, but z is up in textbooks and in the drawing functions | Tested, seen on screen |
| G6 | Low. The labels of the board and of a frame overlap | Tested, seen on screen |

## Python

Nothing is open.

## Architecture

| # | Problem | Evidence |
|---|---|---|
| A6 | Low. Five uses of `any`, and exported code that nothing uses. `npx knip --include exports` lists it. Remove it together with the layer that a phase replaces. Phase 7 removes the rest | Tested |

## Interface

| # | Problem | Evidence |
|---|---|---|
| U2 | **High.** The board cannot be used with a keyboard or a screen reader | Read |
| U4 | Medium. A maximised frame lies under the panel and the toolbar | Tested, seen on screen |

## Tests and tools

At the start 10 of 456 unit tests failed. All ten were out of date: the code had changed on purpose and the tests had not. There was no lint configuration and no browser test. This is repaired, see `npm run verify`.

The unit tests hid real defects because many of them only check that something exists. For example, one test accepts either result of a selection. The phases replace them with tests against known answers.

## Not checked

Touch use, phones, and more than one frame in 3D. In Firefox and WebKit, the engine of Safari, only starting, stopping and isolating Python was checked, by hand.
