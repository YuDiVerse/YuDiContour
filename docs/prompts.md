# Prompts

Paste one prompt into a new Claude Code session with Opus 5.6. Each prompt starts the `run-phase` skill, which reads the phase document, builds, tests, reviews and commits.

If a session stops halfway, start a new one with: `/run-phase N` and then "Continue from the last commit. Check what is already done first."

## Phase 1: Clean base

```text
/run-phase 1

Run phase 1 of the plan in docs/phases/phase-01-clean-base.md from start to finish. Keep the app looking and behaving as it does now, apart from the fixes listed in the phase.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 2: Maths core

```text
/run-phase 2

Run phase 2 of the plan in docs/phases/phase-02-maths-core.md from start to finish. Correctness matters more than speed here. Prove each result against a known answer.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 3: Board model

```text
/run-phase 3

Run phase 3 of the plan in docs/phases/phase-03-board-model.md from start to finish. There is no old data to keep, so do not write a migration.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 4: Python runtime

```text
/run-phase 4

Run phase 4 of the plan in docs/phases/phase-04-python-runtime.md from start to finish. This phase removes the critical security hole. Try to break out of the sandbox yourself before you call it done. Speed is extremely important: meet every calculation target in docs/speed.md, with correct breaks for tan, cot and similar functions in every kind of plot.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 5: 2D renderer

```text
/run-phase 5

Run phase 5 of the plan in docs/phases/phase-05-renderer-2d.md from start to finish. Look at the screenshots yourself at several zoom levels. Do not rely on tests alone for how it looks. Speed is extremely important: meet the drawing targets in docs/speed.md.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 6: 3D renderer

```text
/run-phase 6

Run phase 6 of the plan in docs/phases/phase-06-renderer-3d.md from start to finish. Look at the 3D pictures yourself, in development and in the production build. Speed is extremely important: meet the drawing targets in docs/speed.md.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 7: Interface

```text
/run-phase 7

Run phase 7 of the plan in docs/phases/phase-07-interface.md from start to finish. Judge every screen as an adult who does not know Python. Take screenshots on desktop and phone sizes and improve what is unclear.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 8: Linear algebra, calculus and geometry

```text
/run-phase 8

Run phase 8 of the plan in docs/phases/phase-08-maths-library.md from start to finish. A wrong statement in a lesson is a serious bug. Have the principal-architect agent check all lessons.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 9: Cloud and sign-in

```text
/run-phase 9

Run phase 9 of the plan in docs/phases/phase-09-cloud-and-sign-in.md from start to finish. First tell me which accounts and settings I must create, in one question with links. Build and test with emulators meanwhile. Ask me before anything is deployed to a public address.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 10: Dashboard and cloud boards

```text
/run-phase 10

Run phase 10 of the plan in docs/phases/phase-10-dashboard.md from start to finish. Losing a user's work is the worst possible bug here. Test conflicts and lost connections carefully.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 11: Sharing

```text
/run-phase 11

Run phase 11 of the plan in docs/phases/phase-11-sharing.md from start to finish. Assume that shared boards are made by an attacker. Do not deploy publicly without asking me.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 12: AI assistant with the user's own key

```text
/run-phase 12

Run phase 12 of the plan in docs/phases/phase-12-ai-assistant.md from start to finish. Support all four provider types. Ask me before you use a real key or spend money.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 13: MCP server

```text
/run-phase 13

Run phase 13 of the plan in docs/phases/phase-13-mcp-server.md from start to finish. Test with MCP Inspector and with Claude Code against a local server.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 14: Statistics and data science

```text
/run-phase 14

Run phase 14 of the plan in docs/phases/phase-14-statistics-and-data.md from start to finish. Check the statistical statements with special care. Have the principal-architect agent review all lessons.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 15: Launch

```text
/run-phase 15

Run phase 15 of the plan in docs/phases/phase-15-launch.md from start to finish. Do the maths and rendering review as thoroughly as the security review. Ask me before the public deploy and before the load test. Mark legal texts as drafts for a lawyer.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 16: Limits, links and storage

```text
/run-phase 16

Run phase 16 of the plan in docs/phases/phase-16-limits-and-links.md from start to finish. No work may get lost at a limit: test lost answers, a closed page and two devices. Write the cost of oEmbed and of the storage bars into docs/costs.md before you commit them.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 17: IntelliSense

```text
/run-phase 17

Run phase 17 of the plan in docs/phases/phase-17-intellisense.md from start to finish. Help must never delay a run or a slider. Try to run code of a stranger through completion before you call it done.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 18: Text as a real object

```text
/run-phase 18

Run phase 18 of the plan in docs/phases/phase-18-text.md from start to finish. Try both ways to draw text in 3D first and measure them. Show me three fonts in real lessons and let me choose. Look at every lesson yourself, on a laptop and on a phone.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 19: Coordinate systems

```text
/run-phase 19

Run phase 19 of the plan in docs/phases/phase-19-coordinates.md from start to finish. Show me the rule for what the numbers mean, with four pictures, before you build it. Prove each result against a known answer. Breaks have to be right in every system.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 20: Drag and place

```text
/run-phase 20

Run phase 20 of the plan in docs/phases/phase-20-drag-and-place.md from start to finish. Show me a trial of moving a vector and of placing a new one before you build the rest. Judge it with a finger as well as with a mouse.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 21: Animation, the timeline

```text
/run-phase 21

Run phase 21 of the plan in docs/phases/phase-21-animation.md from start to finish. Agree on the names of the functions with me first. The picture at a moment must be the same forwards, backwards and after a jump, and playing must not need Python.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 22: Animation, formulas and space

```text
/run-phase 22

Run phase 22 of the plan in docs/phases/phase-22-animation-forms.md from start to finish. Look at the moments in between yourself, not only at the start and the end. Have the principal-architect agent check the changed lessons.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 23: Formula editor, the trial

```text
/run-phase 23

Run phase 23 of the plan in docs/phases/phase-23-formula-editor-trial.md from start to finish. This is a trial that ends with my decision. Give me the page on the preview address after asking me, and tell me which tasks to do on which device.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 24: Formula editor

```text
/run-phase 24

Run phase 24 of the plan in docs/phases/phase-24-formula-editor.md from start to finish. Follow what I decided at the end of phase 23. If there is no decision in docs/architecture.md, ask me and stop.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```

## Phase 25: Launch

```text
/run-phase 25

Run phase 25 of the plan in docs/phases/phase-25-launch.md from start to finish. Do the maths and rendering review as thoroughly as the security review. Ask me before the public deploy.
Ask me with the question tool if a decision is mine, so that I get a notification. Commit as you go. Do not push.
```
