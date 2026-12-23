---
name: qa
description: Decides what to test in YuDiMath and how to judge that a change works. Use when planning tests, checking a feature by hand, writing acceptance checks or looking into a bug report.
---

# Quality checks

## What counts as working

"Code executed successfully" does not mean that something was drawn. A 3D surface once reported success and drew nothing. For each drawing feature check three things: the Python ran, the scene holds the right data, and the right pixels appear in the right place.

## Cases that find bugs here

| Area | Try |
|---|---|
| Frames | Skewed, rotated and scaled base vectors. A frame nested two deep. The parent zoomed and panned. Base vectors that are parallel |
| Functions | `1/x`, `tan(x)`, `sqrt(x)` for negative x, a constant, a jump, a very steep slope, a range of 1e-6 and of 1e6 |
| Implicit curves | A self-crossing curve such as `x*y = 0`, two separate parts, a curve that leaves the range, no solution at all |
| Python | A syntax error, an endless loop, a huge array, a lambda in a variable, a closure, `print`, running twice, running while a run is in progress |
| Parameters | A fast slider drag, a parameter used in no plot, one deleted while the code still uses it |
| Boards | Empty, 100 frames, reload, two tabs open, storage full, a damaged file, a file from a stranger |
| Sharing | Signed out, signed in as someone else, a guessed address, access removed while the board is open |
| Devices | A 390-pixel phone, touch, 200% browser zoom, keyboard only |

## Bug reports

1. Reproduce it in the production build as well as in development. React runs effects twice in development, so the two differ.
2. Write the smallest input that shows it.
3. Turn that into a failing test at the lowest level that shows the bug.
4. After the fix, look for the same mistake elsewhere.

## Reporting

Say what you tested, what you saw and what you did not test. A skipped check is reported as skipped.
