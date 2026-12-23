# Phase 7: Interface

**Goal:** an adult who has never seen the app can make and understand a picture without help, on a laptop or a phone, with a mouse, a finger or a keyboard.

**Depends on:** 6. **Skills:** ux-accessibility, qa, graphics.
**Fixes from the review:** U1, U2, U4, U5, A6 and the rest of A3.

## Build

1. **Layout.** Top bar with board name, undo, run and share. A tool strip. A side panel with three parts: Objects, Code, Properties. On a phone the panel is a sheet at the bottom.
2. **Object list** that mirrors the board for screen readers and quick selection.
3. **Code editor.** CodeMirror 6: completion and help for the API, errors at the right line, search. Not a text box with colours on top.
4. **Builders** for people who do not write Python: add a vector, function, curve, surface, matrix or parameter with a form. A form writes ordinary code that the user can read and change.
5. **Parameters** with name, range, step and a play button. Respect reduced motion.
6. **Start screen** with examples that open at once. Loading Python does not block the board.
7. **Settings**: theme, up axis, angle unit for labels, grid, editor size, default colours.
8. **Keyboard** use for everything, with a list of shortcuts.
9. **Export** of a frame or the board as PNG and SVG, and as a file.
10. **Pages**: a router with `/`, `/board/:id`, `/examples` and `/docs`.
11. **Reference** page made from the docstrings of the Python package.
12. Delete the old components, `tailwind` colours that are not used, and `docs/*_PLOT_API.md` once the reference replaces them.

## Not in this phase

Accounts and sharing. The Share button exports a file for now.

## Done when

- [ ] axe finds no serious problem on any page in either theme.
- [ ] A browser test makes a vector and a function with the keyboard only.
- [ ] A browser test does the same with touch at 390 × 844 pixels.
- [ ] Each builder writes code that runs and gives the picture that was asked for.
- [ ] The first screen is usable in under 2 seconds on a simulated fast 4G connection, before Python is ready.
- [ ] No `any` is left: `no-explicit-any` is an error and the lint cap is 0. `npx knip --include exports` finds nothing, and `npm run unused` checks exports from now on.
- [ ] You went through five tasks from a beginner's view, looked at every screenshot, and fixed what was confusing.
