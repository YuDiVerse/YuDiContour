# Project review

Reviewed on 23 December 2026 at commit `74a1111`, about 21,600 lines of components, hooks and utilities. Phases remove items from this list as they fix them.

**Tested** means that the defect was reproduced by running the code. **Read** means that it follows from the source and was not run.

## Verdict

The idea works: frames with their own base vectors, driven by Python, are a good way to teach linear algebra and calculus. The review found four problems that had to be solved before anyone else uses it. All four are solved: code of a board could reach the whole page, several calculations were wrong, an endless loop froze the page, and 3D did not show what the code draws.

The panels are still old code. Phase 7 rebuilds them and keeps the concept, the function names and the look.

## Security

Nothing is open.

## Mathematics

Nothing is open.

Correct when tested: all kinds of plots with their breaks, see [speed.md](speed.md), and 2D and 3D transforms, also for nested, skewed, zoomed and panned frames.

## Graphics

Nothing is open.

## Python

Nothing is open.

## Architecture

| # | Problem | Evidence |
|---|---|---|
| A6 | Low. Ten exports that only their own file uses. `npx knip --include exports` lists them. Phase 7 removes them | Tested |

## Interface

| # | Problem | Evidence |
|---|---|---|
| U2 | **High.** The board cannot be used with a keyboard or a screen reader | Read |
| U4 | Medium. A maximised frame lies under the panel and the toolbar | Tested, seen on screen |

## Tests and tools

At the start 10 of 456 unit tests failed. All ten were out of date: the code had changed on purpose and the tests had not. There was no lint configuration and no browser test. This is repaired, see `npm run verify`.

The unit tests hid real defects because many of them only check that something exists. For example, one test accepts either result of a selection. The phases replace them with tests against known answers.

## Not checked

Phones, and 3D on another graphics card than the Intel Arc of the development computer. Touch was only checked with simulated fingers in Chromium, not on a real device. In Firefox and WebKit, the engine of Safari, only starting, stopping and isolating Python was checked, by hand.
