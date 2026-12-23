# Phase 15: Launch

**Goal:** the public can use the app, its maths and speed have had an independent check, and problems are noticed before users report them.

**Depends on:** all others. **Skills:** security, cost, qa, ux-accessibility, math, graphics.

## Needed from the user

- The final name and domain.
- Terms of use and privacy policy checked by a lawyer. Prepare drafts for that person from `docs/security-model.md`, and mark them as drafts.
- A contact address for users.
- A decision between the free plan and the $5 plan of Cloudflare.

## Build

1. **Security review** of the whole app with `/security-review` and the hostile boards from phase 11. Fix what is found.
2. **Maths and rendering review** of the whole app, not only of the last changes. The principal-architect agent does it without seeing earlier review results:
   - Recalculate the results of every drawing function with SciPy or SymPy, with other inputs than the tests use. Include poles, jumps, domain edges, very large and very small scales, and singular matrices.
   - Follow a point from Python to the pixel in 2D and 3D, through nested and skewed frames. Look for a second copy of a calculation and for lost precision.
   - Look for wasted work: geometry that is built again, frames drawn without a change, too many rounds, arrays copied more than once.
   - Run `npm run bench` on the development computer, and on a slower one or a phone if the user can help.

   Write each finding into `docs/review.md` with evidence, then fix what is critical or high.
3. **Browser check** in Chromium, Firefox and WebKit, and on a real phone if the user can help.
4. **Load test** against the preview address only, within the free limits. Announce it to the user first.
5. **Behaviour at the limit**: when a daily limit is reached, editing and local saving continue and a clear message appears.
6. **Error reports** with Cloudflare's own logs. No board content, no keys, no email addresses. No tracking and therefore no cookie banner, unless the lawyer says otherwise.
7. **Status page** for the administrator: users, boards, requests, rows written and storage against the limits.
8. **Alerts** for Cloudflare and Firebase spending.
9. **Backup**: a weekly export of D1 to R2, and one test of restoring it.
10. **Landing page** with a live example, for students, teachers, creators, developers, and data and AI people. State that the app is for adults.
11. **Help**: first steps, function reference, lessons, questions about keys and privacy.
12. **Move**: deploy to the final domain, forward the old GitHub Pages address, delete `.github/workflows/deploy.yml`.
13. **Handbook** in `docs/operations.md`: deploy, undo a deploy, restore data, block a user, change secrets, react to a security problem.

Ask the user before the public deploy.

## Done when

- [ ] The maths and rendering review is done, and its findings are in `docs/review.md`.
- [ ] No open critical or high item in `docs/review.md`.
- [ ] `npm run bench` passes on the final build. If a second device was measured, its slowest cases are in `docs/speed.md`.
- [ ] `docs/costs.md` contains measured numbers in place of the estimates.
- [ ] A restored backup works. You did it in the preview environment.
- [ ] A deploy was undone once as a rehearsal, and the time is written down.
- [ ] Lighthouse gives at least 90 for speed, accessibility and best practice on the landing, share and board pages.
- [ ] A new account can be made, used and deleted on the live site.
