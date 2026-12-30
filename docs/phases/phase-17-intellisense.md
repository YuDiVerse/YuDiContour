# Phase 17: IntelliSense

**Goal:** the editor helps with Python as VS Code does: it completes names, shows arguments while one types, and explains what is under the pointer.

**Depends on:** 16. **Skills:** python-runtime, security, ux-accessibility, qa.
**Wish:** 10 in [feedback.md](../feedback.md), which has the measurements.

## Build

1. **Jedi in the sandbox**, from our own files like the other packages. It loads after Python is ready and the editor has the focus, never on the start page and never on a shared board.
2. **Completion** for modules, own variables, own functions and members, such as `np.linalg.` and `a.`. After a run it also knows the values of that run, so `a.` has the members of an array. Without a run it uses the text only.
3. **Arguments while typing**: the call with the present argument marked, and its description. For our functions the text comes from the docstrings, as today. The help below the editor and this one must not say the same thing twice.
4. **Hover** with the mouse, and a key for the same: signature, first paragraph of the description, type or shape of a value, such as `array, 3 × 2`.
5. **Mistakes while typing**: Python checks the syntax after a pause and marks the line. Names that do not exist get a hint, and never an error, because the check can be wrong.
6. **Python is often busy.** Then the list that we have today appears at once, and an answer that comes too late is thrown away. A question never delays a run or a slider.
7. **Untrusted code.** Questions about a board from somebody else use the text only, and run nothing. Answers are plain text with a limit for their length and number.
8. **Phone**: the completion fits above the keyboard, and the arguments take one line.

**Verify first:** the memory of Jedi beside NumPy on a phone, and whether the first question can be asked ahead, because it takes up to 1.2 seconds.

## Not in this phase

Renaming, jumping to a definition, formatting, and a complete check of types.

## Done when

- [ ] Browser tests complete `np.linalg.`, a member of an own array after a run, a function that the user wrote, and a slider.
- [ ] The median from key to list is at most 100 ms after the first question, measured in the app. The number is in `docs/speed.md`.
- [ ] A slider that moves while completion works still meets its target.
- [ ] A hostile docstring and a hostile name appear as text. A board that was not run does not run by completing in it.
- [ ] The first load of a board is not larger than before, and the page still gets 90 in Lighthouse.
