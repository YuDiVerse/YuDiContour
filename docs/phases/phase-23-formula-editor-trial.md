# Phase 23: Formula editor, the trial

**Goal:** find out with a working trial whether a ring of tools at the pointer and formulas with parts that one can drag are better than typing. The owner then decides about phase 24.

**Depends on:** 18, 20. **Skills:** ux-accessibility, math, graphics.
**Wish:** 7 in [feedback.md](../feedback.md). The owner asked for a trial first.

## Build

A page that only the development server and the preview have. It is not a part of the app yet, so its code may be simple. What it learns has to be reliable.

1. **A formula as a tree** in `src/core`, with tests: numbers, names, operations, fraction, power, root, function, sum, integral, matrix. It writes LaTeX, and Python when the formula can be calculated. It reads both back, as far as `src/core/code/formula.ts` does today.
2. **The ring** at the pointer. At most 8 entries in each ring, because accuracy falls above that, and a second ring for the entries of a group. It opens with the right button, a long press, the button of a pen, or a key. Moving on without waiting for the ring works too, for people who know the way. At the border of the screen it stays complete.
3. **Dragging parts.** One takes a term, a factor or a whole side. Places where it fits get visible, and it snaps in when it is near. Dropped anywhere else, it lies loose beside the formula and can be used later. It must be clear that this moves signs, and does not calculate.
4. **Typing** always works in the same formula, because it is fast for those who know it. Compare our own small cursor with [MathLive](https://github.com/arnog/mathlive) and its 230 KB.
5. **Three ways to try**: ring and dragging, only typing, and both together. Five tasks, from `x² + 1` to an integral with a fraction and a 2 × 2 matrix.
6. **Try it** with mouse, finger and pen. The app only shows the time and the count of wrong steps, and sends nothing anywhere.

## Not in this phase

A tool on the board, and solving equations.

## Done when

- [x] All five tasks can be done with the mouse, with a finger and with the keyboard alone.
- [ ] The owner has done the tasks on a computer and on a tablet or a large screen, and the times are in this document.
- [x] The tree goes to LaTeX and Python and back without a change for 500 random formulas.
- [ ] The owner has decided: build it, build a part of it, or stop. The decision and its reasons are in `docs/architecture.md`.
- [ ] The document of phase 24 is changed to fit the decision.

## What was built

The page is `/trial` on the development server and on the preview. Visitors never get it: it is a build of its own, which `scripts/trial.ts` leaves out for the public address, and the deploy checks that.

- **The formula** (`src/core/formula`) has two forms. While one writes, it is a row of signs, some of which have rows of their own, and it can be unfinished. What it says is a tree, which has no brackets. 500 random formulas go from the tree to LaTeX and to Python and back without a change, and 500 with equations to LaTeX and back.
- **Python** has an integral as `quad(...)[0]`, a sum as `sum(... for k in range(...))` and a matrix as `np.array(...)`. An equation, an empty place, an integral without limits and the power of a matrix have none, and `pythonOf` gives the reason. The page does not show the Python. `if`, `and`, `or`, `not`, `%` and `//` are not read.
- **The ring** (`src/trial`) has 8 entries. It opens with a click or a tap: on nothing as soon as the button goes down, on a sign when it goes up, because a press there can become a drag. The right button, the button of a pen and the keys `\`, Shift+F10 and the menu key open it too. Its middle is open, so one sees what was clicked, and another click there takes more of the formula. A finger aims where it is, and the piece is shown a little above it. One movement in two directions chooses from a second ring without a look at it.
- **Dragging** moves what is written and calculates nothing. A term keeps its sign on the other side of `=`, and the page says so. The hand takes one letter or one digit. The plus or minus before a term takes the term, and a selection moves as a whole. The formula shows at once what would come out, with the piece in colour.
- **The height makes a fraction.** Above something a piece becomes the top, below it the bottom, and around the middle it stands beside it. Farther away, more goes into the fraction: the factor, its term, the whole side. When one side is taken out, the other one stays without a fraction.
- **Wrong steps** are each undo, each time something is deleted, and each piece that is taken again right after it was dropped.

## Our cursor and MathLive

| | Our own | MathLive 0.112 |
|---|---|---|
| Size when it is compressed | 19 KB for the whole trial. It draws with MathJax, which the app has already | 221 KB of code, 4 KB of styles and 43 KB of fonts |
| Look | The same outlines as on the board | Its own font, so a formula changes its look when it is opened |
| Dragging of parts, the ring | Built for them | It gives the box of each sign (`getElementInfo`). The parts, the places for them and the ring would be our work there too. Not tried |
| Typing | The words in the help of the page. After an exponent the space bar or an arrow goes on, except before `+` and `-` behind a number | More words, and it leaves an exponent by itself after one digit |
| Keyboards of phones | The usual one of the phone, and buttons for the exponent and the next place | A mathematical keyboard of its own |
| Work for us | About 300 lines for the cursor, with tests | None, but its updates |

The column "MathLive" of the page is only for comparison and is not needed for the decision.

## What the owner said to the first version

On 29 December 2026, after the first try: the ring should open at once with a click. Of two signs beside each other one could not be moved alone. The parts should move at once, without bars that show the places. And the height should decide about the top and the bottom of a fraction. All four are built. One reason for the second one was a fault: the formula jumped by 35 pixels at the first movement of the mouse, so a quick press took the letter beside the right one.

## Times of the owner

They follow after the trial.
