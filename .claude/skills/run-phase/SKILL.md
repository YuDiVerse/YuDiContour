---
name: run-phase
description: Carries out one numbered phase of the YuDiMath plan from start to committed result. Use when the user asks to run, start or continue a phase, for example "run phase 3".
argument-hint: "[phase number]"
---

Carry out this phase of the plan: $ARGUMENTS

1. Read `docs/phases/phase-NN-*.md` for the phase, `docs/architecture.md`, and the parts of `docs/review.md` that the phase names.
2. Check that the phases it depends on are marked done in `docs/README.md`. If one is not, tell the user and stop.
3. Run `npm run verify`. If it fails before you change anything, fix that first and commit it separately.
4. Check the facts that the phase marks **Verify first**. Prices, limits and library versions change.
5. If a decision really belongs to the user, ask with AskUserQuestion, all questions in one call. Do not ask about things the plan already settles.
6. Build it in small commits that each pass `npm run verify`. The phase document sets the scope. New ideas go to `docs/backlog.md`.
7. Go through **Done when** line by line. Each line needs evidence from this session: a test, a measurement or a screenshot you looked at.
8. Run `/code-review` on the phase's commits and fix the real problems.
9. From phase 4 on, run `npm run bench` with nothing else running, and follow the rules in `docs/speed.md`. Add a row to its history.
10. Update the docs: mark the phase done in `docs/README.md`, remove fixed items from `docs/review.md`, record a changed decision in `docs/architecture.md`, and update `docs/costs.md` if costs changed.
11. Commit. Do not push.
12. Deploy the commit to the preview with `npm run deploy -- --preview`. The user agreed to this for every phase. Say in the report that it is there, or why not. The deploy for visitors always needs a new yes.

Finish with a short report: what works now, each **Done when** line with its evidence, anything that is not done, steps only the user can take (accounts, DNS, secrets), and the prompt for the next phase from `docs/prompts.md`.
