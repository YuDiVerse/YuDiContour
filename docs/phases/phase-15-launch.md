# Phase 15: Launch

**Goal:** the public can use the app, and problems are noticed before users report them.

**Depends on:** all others. **Skills:** security, cost, qa, ux-accessibility.

## Needed from the user

- The final name and domain.
- Terms of use and privacy policy checked by a lawyer. Prepare drafts for that person from `docs/security-model.md`, and mark them as drafts.
- A contact address for users.
- A decision between the free plan and the $5 plan of Cloudflare.

## Build

1. **Security review** of the whole app with `/security-review` and the hostile boards from phase 11. Fix what is found.
2. **Browser check** in Chromium, Firefox and WebKit, and on a real phone if the user can help.
3. **Load test** against the preview address only, within the free limits. Announce it to the user first.
4. **Behaviour at the limit**: when a daily limit is reached, editing and local saving continue and a clear message appears.
5. **Error reports** with Cloudflare's own logs. No board content, no keys, no email addresses. No tracking and therefore no cookie banner, unless the lawyer says otherwise.
6. **Status page** for the administrator: users, boards, requests, rows written and storage against the limits.
7. **Alerts** for Cloudflare and Firebase spending.
8. **Backup**: a weekly export of D1 to R2, and one test of restoring it.
9. **Landing page** with a live example, for students, teachers, creators, developers, and data and AI people. State that the app is for adults.
10. **Help**: first steps, function reference, lessons, questions about keys and privacy.
11. **Move**: deploy to the final domain, forward the old GitHub Pages address, delete `.github/workflows/deploy.yml`.
12. **Handbook** in `docs/operations.md`: deploy, undo a deploy, restore data, block a user, change secrets, react to a security problem.

Ask the user before the public deploy.

## Done when

- [ ] No open critical or high item in `docs/review.md`.
- [ ] `docs/costs.md` contains measured numbers in place of the estimates.
- [ ] A restored backup works. You did it in the preview environment.
- [ ] A deploy was undone once as a rehearsal, and the time is written down.
- [ ] Lighthouse gives at least 90 for speed, accessibility and best practice on the landing, share and board pages.
- [ ] A new account can be made, used and deleted on the live site.
