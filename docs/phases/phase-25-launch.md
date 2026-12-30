# Phase 25: Launch

**Goal:** the public can use everything that was built, after a new check of what changed since phase 15.

**Depends on:** 16 to 24. **Skills:** security, cost, qa, math, graphics, ux-accessibility.

Phase 15 built what a launch needs. This phase repeats its checks for phases 16 to 24 and opens the site.

## Needed from the owner

- A contact address, the operator with a postal address, and the terms and the privacy policy checked by a lawyer. See [legal.md](../legal.md). **This takes the longest, so start it now.**
- The decision between the free plan and the $5 plan of Cloudflare.

## Build

1. **Security review** of oEmbed, read-only boards, Jedi, formulas as outlines, own mappings and timelines, with new hostile boards for each.
2. **Maths and rendering review** of the coordinate systems, dragging and animation, by the principal-architect agent without the results of earlier reviews.
3. **Browsers**: Chromium, Firefox and WebKit, and a real phone, tablet and pen if the owner can help. WebKit was only tested as an engine so far, and never as Safari.
4. **Speed**: `npm run bench`, and Lighthouse for the start page, the board and a shared board.
5. **Help and first steps** for texts, dragging, coordinates, animation and formulas. The start page shows an animation.
6. **Costs** with the numbers of 25 boards, and the terms and help with the new limits.
7. **Deploy** to `contour.yudiverse.tech`, after the owner said yes.
8. **Links in real services**, which is possible only now: Slack, Discord, WhatsApp, Notion, WordPress and Google Sites. Write down what each one shows.

## Done when

- [ ] No open critical or high item in `docs/review.md`.
- [ ] `npm run verify` and `npm run bench` pass on the final build.
- [ ] Lighthouse gives at least 90 for speed, accessibility and best practice on the three pages.
- [ ] A new account can be made, used and deleted on the live site.
- [ ] A shared link shows its card in two messengers and works as an iframe on a page of WordPress.
