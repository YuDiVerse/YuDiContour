---
name: ux-accessibility
description: Interface and accessibility rules for YuDiMath, covering layout, keyboard and touch use, wording, canvas alternatives and empty or error states. Use when building or changing anything the user sees or operates.
---

# Interface and accessibility

The users are students, teachers, creators, developers, and data and AI people, all adults. Many do not know Python well. The picture is the product, so the interface stays out of its way.

## Behaviour

- A new user sees something move within ten seconds. Offer examples, not an empty grid.
- Everything done can be undone. Ask for confirmation only when it cannot.
- Say what is wrong and what to do next, near the place where it happened.
- Never block the board while Python loads. Show the saved picture first.
- Do not show invented progress. Show the real bytes or a plain "Loading Python".

## Keyboard, touch and zoom

- Every action works with the keyboard. Shortcuts do not take browser keys such as Ctrl+Plus. The old code blocked page zoom.
- One finger pans, two fingers zoom, a tap selects. Targets are at least 24 by 24 pixels, 44 on touch screens.
- On a phone the panel is a sheet at the bottom. The toolbar must not cover the board.

## Canvas for people who cannot see it

- Beside the canvas keep an object list that a screen reader can read: frames and what each contains, in order, with select and delete.
- Give each frame a text description made from its data, for example "Curve y = sin(x) from -5 to 5, and vector (2, 3)".
- Announce run results in a live region.
- Contrast: 4.5 to 1 for text, 3 to 1 for lines that carry meaning. Respect `prefers-reduced-motion`.
- Target WCAG 2.2 AA. Run axe in the browser tests, then use the keyboard yourself.

## Words

Short and plain. "Board", "frame", "Run", "Share". No internal terms such as "viewport" or "workspace". Use mathematical names as they appear in textbooks.
