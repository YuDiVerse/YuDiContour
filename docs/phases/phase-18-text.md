# Phase 18: Text as a real object

**Goal:** texts and formulas belong to the picture. They can lie behind other things, look like the rest of the app, and go where the author wants them.

**Depends on:** 16. **Skills:** graphics, security, ux-accessibility, qa.
**Wish:** 4 in [feedback.md](../feedback.md), which has the comparison of KaTeX and MathJax.

Dragging, animation and the formula editor build on this phase.

## Build

1. **Formulas as outlines.** MathJax 4 replaces KaTeX everywhere, also in lessons and in the assistant. It is built with only the parts we need and loads with the first formula. We read the outlines into numbers of our own and never put its SVG into the page. `src/core` gets a type for them: outlines, size, baseline, and the box and the LaTeX of each part.
2. **Font.** Fira for formulas, Geist for words. Show the owner three fonts in real lessons before the choice is final. **Verify first** the licence of each font.
3. **Plain text**: `show_text('…')` with line breaks and a width at which it wraps. Words no longer need `\text{}`.
4. **2D order.** A text has a place in the order of the code, like every other object. It can be behind an area, and a frame on top covers it.
5. **3D.** A text is in the space. A surface in front of it hides it. It turns to the viewer by default, or lies in a plane that the author gives. It has its size in the space, so it is smaller from far away.
6. **Control** for `show_formula`, `draw_matrix` and `show_text`: anchor (nine points), distance from the point, rotation, background, border, opacity, and a text that stays in a corner of the frame. The forms show the same, and there is a new tool "Text".
7. **No more collisions.** Numbers of the axes keep away from base vectors, legends and texts, and keep a thin edge in the colour of the background. A label of an object looks for a free side near its point, unless the author chose one. It must not jump while something moves.
8. **Screen readers** still get every text, from an invisible list in the order of the picture.
9. **Export** as PNG and SVG, the pictures of the list and shared boards use the same outlines. `src/export/ink.ts` and KaTeX are deleted.
10. **Hostile formulas**: no commands that define others, load something or make links. The limits for length and levels stay, and each formula has a limit for its time. Repeat all tests of `tests/render2d/formula.test.ts`.

**Verify first**, with a small trial of each: outlines as triangles, or as a picture for each text, for 3D. Compare sharpness at each zoom, order with transparent surfaces, and time.

## Not in this phase

Dragging texts (phase 20) and changing one formula into another (phase 22).

## Done when

- [x] A browser test shows a formula behind a surface in 3D and behind an area in 2D, and in front after the camera turns.
- [x] In no lesson or example does a number, label or legend lie on another one. A test compares their boxes in all steps, on a laptop and on a phone.
- [x] New cases in `docs/speed.md`: panning 200 formulas and turning 200 formulas in 3D, at most 16 ms for each picture. No old case is more than 25% slower.
- [x] The hostile formulas do no harm, and the slowest one needs at most half a second.
- [x] The owner has chosen the font and has seen five lessons before and after.
- [x] A text grows and shrinks with every zoom, on the board, in a frame and in 3D. The owner found that missing after the first version. Tests in `tests/render2d/texts.test.ts` and `e2e/texts.spec.ts`.
- [x] KaTeX is gone from `package.json`, and the board still gets 90 in Lighthouse on the phone.
