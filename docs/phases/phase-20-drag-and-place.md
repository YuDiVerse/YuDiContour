# Phase 20: Drag and place

**Goal:** one takes hold of a vector, a point or a text and moves it, and one puts a new object where it belongs with a click. The Python code follows.

**Depends on:** 18, 19. **Skills:** ux-accessibility, analytic-geometry, graphics, qa.
**Wish:** 1 in [feedback.md](../feedback.md).

## Build

1. **Picking objects** in 2D and 3D: what is under the pointer, the nearest one first, with more room for fingers. A click selects the object and marks its row in the list. The pointer shows what can be moved.
2. **Moving what is there.** A vector has its tip and its start, a point itself, a matrix the tips of its columns, a text its place. A drag changes the code:
   - A number in the line is written again, with as many digits as the grid step needs.
   - A name of a slider moves the slider, within its range.
   - Everything else, such as `2*a` or a line in a loop, cannot be moved. The object says so, and offers to show its line.
3. **Snapping** to the grid, to other points and to round angles. Alt turns it off. The numbers stand beside the pointer.
4. **3D**: a drag moves in the plane of the floor, and with Shift along z. A shadow and a line to the floor show where the object is.
5. **One drag is one step of undo.** While it lasts, the picture follows at least 20 times a second in 2D and 10 times in 3D, like a slider. Escape puts everything back.
6. **Placing something new.** Choose the tool, and a pale object follows the pointer. The first click sets the anchor. A vector takes a second click for its tip, a matrix one for each column. The form opens beside it with the numbers filled in, so typing stays possible. Pressing and pulling does the same in one go.
7. **Keyboard**: the arrow keys move the selected object or the pale one by a grid step, Enter sets it, Escape ends it. **Touch**: the point lies above the finger, so that one sees it.
8. **Functions and surfaces** have no anchor. Their tool asks for the frame, as today.
9. In read-only and shared boards only sliders move. A point whose place is a slider can be dragged there too.

Show the owner a trial of steps 2 and 6 on a phone and on a computer before the rest is built.

## Not in this phase

Dragging a curve to change its formula, and selecting several objects.

## Done when

- [x] A browser test drags a vector in a plain, a skewed, a nested, a polar and a 3D frame, and the code has the expected numbers.
- [x] Comments, spaces and other arguments of the line stay as they are.
- [x] A new vector needs two clicks and no typing. Tests do it with mouse, touch and keyboard.
- [x] A closed page during a drag loses nothing but the drag.
- [x] Dragging meets the targets for sliders in `docs/speed.md`, also with 100 curves in the frame.
