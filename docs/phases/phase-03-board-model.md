# Phase 3: Board model

**Goal:** one checked format for boards, and one way to change them, with undo.

**Depends on:** 2. **Skills:** security, qa, test-automation.
**Fixes from the review:** S3, A1, A2, A7, U1, M9, M10.

## Build

1. **Schema** in `src/core/board`, with Zod or a similar library. Board, frame, parameter, camera, settings, and the scene object types. It has a version number and the limits from `docs/architecture.md`. TypeScript types come from the schema.
2. **Identity.** Frames refer to their parent only. Children are calculated. No cycles, no missing parents.
3. **Colours** in all CSS hex forms, with transparency. An invalid colour is an error.
4. **Commands.** Add, change, move, delete and duplicate a frame, set code, set parameters, change mode, change settings. Each one checks its input and can be undone. Join rapid changes such as a drag into one step.
5. **Store.** A small store with selectors, so that a component renders only when its part changes. Zustand is a good fit. Replace `useWorkspace`, `useFrameUpdates` and the eight callbacks per type with it.
6. **Scene** as one list per frame, outside the board.
7. **Saving** in IndexedDB, several boards, after a pause in editing. Show an error when saving fails. Two tabs: the second one is told.
8. **Import and export** of one board as a file, with new ids. Errors name the place in the file.
9. Switching 2D and 3D keeps the code and can be undone.

There is one user and no old data to keep. Do not write a migration.

## Not in this phase

Accounts, cloud, and a new look. Undo gets a button and Ctrl+Z only.

## Done when

- [ ] A property test runs random commands, undoes them all and gets the starting board back.
- [ ] 20 damaged or hostile files give a clear message and do not change the current board. Include huge numbers, `__proto__`, deep nesting, cycles and a file that is too large.
- [ ] A board with ten plots is smaller than 50 KB when saved.
- [ ] Moving one frame does not render the panels of other frames. The React profiler or a render counter shows it.
- [ ] Browser test: draw, undo, redo, reload, export, import.
