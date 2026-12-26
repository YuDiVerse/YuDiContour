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

- [ ] All five tasks can be done with the mouse, with a finger and with the keyboard alone.
- [ ] The owner has done the tasks on a computer and on a tablet or a large screen, and the times are in this document.
- [ ] The tree goes to LaTeX and Python and back without a change for 500 random formulas.
- [ ] The owner has decided: build it, build a part of it, or stop. The decision and its reasons are in `docs/architecture.md`.
- [ ] The document of phase 24 is changed to fit the decision.
