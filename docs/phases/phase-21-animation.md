# Phase 21: Animation, the timeline

**Goal:** a few lines of Python describe an animation, and the viewer plays it, stops it, goes back and jumps to any moment.

**Depends on:** 18, 19. **Skills:** python-runtime, graphics, math, security.
**Wish:** 8 in [feedback.md](../feedback.md).

## The idea

Python runs **once** and describes the states and the ways between them. The app calculates the picture for a time `t` from that alone. So playing backwards, jumping and shared boards need no Python and no extra code.

A sketch. The first task is to agree on the names with the owner:

```python
v = draw([2, 1], color='#22c55e')
f = show_formula(r'v = (2, 1)', [0, 3])
wait(0.5)
play(v.to([1, 3]), f.color('#ef4444'), time=2)
play(v.rotate(pi/2), ease='smooth')
play(change(lambda t: plot(lambda x: sin(x + t)), 0, 2*pi), time=3)
play(fade_out(v))
```

## Build

1. **Objects with a name.** Drawing functions give back something that can be moved. Today `fill_determinant` and others give back numbers, and code that uses these has to go on working. Solve this first.
2. **Functions**: `play` with several changes at once, `wait`, appear, disappear, move, rotate, scale, colour, opacity, and `change` for anything that depends on a number. Easing with a short list of names. All have docstrings, so the reference and the editor know them.
3. **The timeline** is a part of the scene: objects, when they exist, and the ways between their states. It is plain data that the app checks like every scene. It has limits: 10 minutes, 500 steps, and the points of all states count for the limit of a run.
4. **In between**: places and sizes evenly, rotations along a circle, colours without grey in the middle, curves and surfaces with the same points directly, and others by the length of the line. A curve with breaks never gets a line across a pole, at no moment.
5. **The player** below the board: play, backwards, a slider for the time with marks for each `play`, steps to the next mark, speed, and repeat. Space plays, the arrow keys go to the next mark. All frames of a board share one time.
6. **Sliders still work.** A new value runs the code again, and the time stays where it is.
7. **Reduced motion**: nothing plays by itself, and the marks can be stepped through. Screen readers hear what each step does.
8. **Shared boards and iframes** play without Python. The size of a shared copy stays within its limits, and the window for sharing says when it does not.
9. A board shows its last state in pictures and exports, unless the user chose another moment.

## Not in this phase

Formulas that change into others, cameras and base vectors (phase 22). Videos stay in the backlog.

## Done when

- [ ] The picture at a time is the same on the way forwards, backwards and after a jump. A test compares the numbers at 100 random moments.
- [ ] New cases in `docs/speed.md`: 100 moving objects, a surface with 20,000 triangles that changes, and 100 curves. At most 16 ms for each picture. While it plays, Python does nothing.
- [ ] `tan(x)` that changes into `sin(x)` has no line across a pole at any of 50 moments.
- [ ] A hostile timeline does no harm: endless, backwards, with holes, or with a million steps.
- [ ] A shared board plays in an iframe before Python is loaded.
- [ ] A board without `play` draws exactly what it did before, and an idle one still draws nothing.
