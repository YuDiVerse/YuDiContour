---
name: test-automation
description: How automated tests are written and run in YuDiMath, with Vitest, Playwright and the pre-push hook. Use when adding or fixing tests, when a test is slow or unreliable, or when changing the check pipeline.
---

# Automated tests

Everything runs on the developer's machine. `npm run verify` is the gate, and the pre-push hook runs it on the pushed commits.

## Which level

- **Unit** (`tests/`, Vitest): maths, parsing, schemas, state changes, Worker handlers. Most tests belong here. `tests/core` and `tests/utils` run without a DOM. A file there that needs one starts with `// @vitest-environment jsdom`.
- **Browser** (`e2e/`, Playwright): what jsdom cannot show, such as Pyodide, canvas, WebGL, storage and sign-in. Keep one test per user journey.

## Rules

- Compare with a known answer: a closed form, a NumPy result stored as a fixture, or a property such as "transform, then inverse, gives the input". Never copy the current output into the test.
- Give a tolerance and say why. Default: relative 1e-9 for pure transforms, one pixel for drawing.
- Put random inputs behind a fixed seed.
- No fixed waits. Use `expect.poll` or web-first assertions.
- Test behaviour, not class names or internal calls. Those tests broke without a bug behind them.
- No skipped tests. If jsdom cannot run it, write it for Playwright.
- Keep `npm run verify` under two minutes. If it grows past that, speed it up. Do not remove checks.

## Playwright in this project

- Tests use the production build, so run `npm run build:app` first.
- Import `test` from `e2e/fixtures.ts`. It gives a `board` helper, keeps Pyodide in the browser cache and fails on uncaught page errors.
- Name tests that need WebGL `*.3d.spec.ts`. Software WebGL slows the whole page, so only those files turn it on.
- Do not turn on tracing. It buffers the WebAssembly files and stalls the browser for about a minute.
- For pictures, assert a few pixels or the scene data. Full-page screenshots break on font differences. A screenshot of a 3D canvas can take over 20 seconds with software WebGL, so read the pixels of the board as `e2e/space.3d.spec.ts` does.
- Never call a real AI provider or a real cloud service. Fake the network at the edge.
