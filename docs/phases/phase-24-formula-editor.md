# Phase 24: Formula editor

**Goal:** everybody can write a formula on the board without knowing LaTeX or Python, with a pen, a finger, the mouse or the keyboard.

**Depends on:** 23, and a yes of the owner there. **Skills:** ux-accessibility, math, qa.
**Wish:** 7 in [feedback.md](../feedback.md).

This is what is expected before the trial. Phase 23 changes it.

## Build

1. **In place.** A double click on a formula opens it on the board, and the tool "Formula" places a new one as phase 20 does. The formula stays at its size and place while one works on it.
2. **The ring** and the dragging of parts from the trial, in the look of the app, in both themes.
3. **One formula, two uses.** As a text it becomes `show_formula`. When it can be calculated, "Draw it" makes a function, a curve or a surface of it. Names that are not known can become sliders, as in the forms today.
4. **All forms** use the same field for formulas.
5. **Code stays the truth.** The editor writes one line of Python and reads it back. LaTeX that it does not understand stays as it is and opens in the code editor.
6. **Phone**: the ring is large enough for a finger and never under the hand.
7. **Screen readers** hear the formula in words and where the cursor is. Everything in the ring can be reached with the keyboard.

## Not in this phase

Recognising handwriting, and changing equations by calculating.

## Done when

- [ ] The five tasks of phase 23 work on the board with mouse, touch and keyboard, in browser tests.
- [ ] axe finds no serious problem with the open ring in either theme.
- [ ] A formula from each lesson can be opened and closed without a change to its code.
- [ ] The editor loads only when it is first opened.
- [ ] The owner has written three formulas without help.
