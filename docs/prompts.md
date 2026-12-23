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
