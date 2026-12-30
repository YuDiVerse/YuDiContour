# Phase 22: Animation, formulas and space

**Goal:** formulas change into others sign by sign, and the space itself can move, as in the videos of 3Blue1Brown.

**Depends on:** 21. **Skills:** graphics, linear-algebra, math, qa.
**Wish:** 8 in [feedback.md](../feedback.md).

## Build

1. **Formula into formula.** Equal parts move to their new place, and the others change their outline or fade. The LaTeX of each part from phase 18 says what is equal. The author can name pairs, for example that `a` becomes `b`. Manim does the same with [TransformMatchingTex](https://docs.manim.community/en/stable/reference/manim.animation.transform_matching_parts.TransformMatchingTex.html).
2. **Outline into outline**, also between a formula, a polygon and a circle. Holes, such as in "0" and "8", stay holes.
3. **Writing** a formula or a curve from its start to its end.
4. **The space of a frame**: `play` can change its base vectors, so that everything in it moves along. Vectors marked as fixed stay where they are, which shows a change of basis.
5. **Coordinate systems** change into each other, such as straight into polar.
6. **View and camera**: zoom to something, move, and turn around a point in 3D.
7. **Colour of parts** of a formula, and a frame around a part to point at it.
8. **Forms** for people without Python: select an object, choose "Animate", move it to its end, and get the line of code. The player shows it at once.
9. **Lessons**: the steps can use the timeline. Change two lessons that gain the most, for example "Why does the determinant become 0?", and add three examples.

## Not in this phase

Video files, sound, and code of Manim.

## Done when

- [ ] `a^2 + b^2 = c^2` changes into `a^2 = c^2 - b^2` with moving letters, and a test follows each of them.
- [ ] A matrix as a move of the space ends exactly where the frame with these base vectors is. Halfway, a rotation is a rotation and does not shrink the picture.
- [ ] Every rule of phase 21 holds: any moment, backwards, without Python, and at most 16 ms for each picture.
- [ ] Somebody without Python makes a moving vector with the forms, in a browser test.
- [ ] The principal-architect agent has checked the changed lessons, and the owner has seen them.
