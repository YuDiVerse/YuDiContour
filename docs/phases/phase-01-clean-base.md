# Phase 1: Clean base

**Goal:** current tools, no dead code, and 3D visible in development, so that later phases start from solid ground.

**Depends on:** nothing. **Skills:** test-automation, graphics, security.
**Fixes from the review:** S6, G2, A4, A5, A6, U3, U6.

## Verify first

Current versions and upgrade guides for Vite, Vitest, React, TypeScript, ESLint, Tailwind and Three.js. On 23 December 2026 the newest were Vite 8.4, Vitest 5.1, React 19.3, TypeScript 7.1, ESLint 10.17, Tailwind 4.3 and Three.js 0.188. If one of them does not work with the rest yet, use the newest that does and write down why.

## Build

1. Upgrade the packages in small commits, one group at a time. Move `@types/*` to development packages and remove `html2canvas`.
2. Set the Node version in `package.json` (`engines`) and `.nvmrc`. Use a supported long-term version, and check that the installed Node works too.
3. Move ESLint to its current configuration format.
4. Delete the six unused files listed as A4 and the test of `frameDrawing3D.ts`.
5. Delete old workspace compatibility code, such as `inferFrameType` for frames without a type.
6. Fix the blank 3D canvas in development: clear `canvasRef` in the cleanup. Add a browser test that runs against the development server.
7. Remove the debug messages. Bring lint warnings to 0 for everything except `any`, and lower the cap.
8. Allow page zoom: change the viewport tag and remove the 50 ms timer in `useKeyboardHandlers.ts`.
9. Split the bundle: Three.js, KaTeX and the editor load when they are needed.
10. Check types in `tests` and `e2e` too.
11. Delete Docker files, `scripts/verify-docker.ps1` and `tests/docker.test.ts`. The app moves to Cloudflare, so they have no use left.
12. Add a favicon.

## Not in this phase

Changes to maths, Python or the interface.

## Done when

- [ ] `npm audit` shows no critical or high problem, or each one left has a written reason.
- [ ] `npm run verify` passes in under two minutes.
- [ ] A frame switched to 3D shows its axes in `npm run dev` and in the production build. You looked at both screenshots.
- [ ] The first page load needs less than 200 kB of compressed JavaScript.
- [ ] The lint cap is lower than 216 and contains only `any` warnings.
- [ ] No file in `src` is unused. A tool such as `knip` confirms it.
