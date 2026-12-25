# The plan of YuDiVerse Contour

YuDiMath was the working name, and the code and these documents still use it. The plan takes the proof of concept to a public product in 15 phases. Each phase is one Claude Code session with Opus 5.6, and ends with committed, tested work.

## Phases

| # | Phase | What you get | Needs | Status |
|---|---|---|---|---|
| 1 | [Clean base](phases/phase-01-clean-base.md) | Current tools, 3D visible in development | – | Done |
| 2 | [Maths core](phases/phase-02-maths-core.md) | Correct transforms, curves and surfaces | 1 | Done |
| 3 | [Board model](phases/phase-03-board-model.md) | Undo, reliable saving, safe import | 2 | Done |
| 4 | [Python runtime](phases/phase-04-python-runtime.md) | Isolated Python that can be stopped | 3 | Done |
| 5 | [2D renderer](phases/phase-05-renderer-2d.md) | Sharp and fast 2D | 4 | Done |
| 6 | [3D renderer](phases/phase-06-renderer-3d.md) | Working 3D with z up | 5 | Done |
| 7 | [Interface](phases/phase-07-interface.md) | New look, builders, phone and keyboard use | 6 | Done |
| 8 | [Linear algebra, calculus, geometry](phases/phase-08-maths-library.md) | Teaching functions and 12 lessons | 7 | Done |
| 9 | [Cloud and sign-in](phases/phase-09-cloud-and-sign-in.md) | Cloudflare, Firebase sign-in, local deploy | 4 | Done, on the preview address. Not deployed for visitors yet |
| 10 | [Dashboard](phases/phase-10-dashboard.md) | Boards on every device | 7, 9 | Done, on the preview address, which is behind a login. Not deployed for visitors yet |
| 11 | [Sharing](phases/phase-11-sharing.md) | Private, by link or public | 10 | Done, on the preview address. Not deployed for visitors yet |
| 12 | [AI assistant](phases/phase-12-ai-assistant.md) | Own key: Claude, OpenAI, Gemini, compatible | 8 | Done, on the preview address, tested with a real key of Claude only. Not deployed for visitors yet |
| 13 | [MCP server](phases/phase-13-mcp-server.md) | Boards from Claude and other clients | 10, 12 | Done, on the preview address, tested on this computer with MCP Inspector and Claude Code. Not deployed for visitors yet |
| 14 | [Statistics and data science](phases/phase-14-statistics-and-data.md) | Data import and 8 lessons | 8 | Done, on the preview address. Not deployed for visitors yet |
| 15 | [Launch](phases/phase-15-launch.md) | Public site | all | Built and checked, on the preview address. Not deployed for visitors yet: the contact address and a lawyer are missing, see [legal.md](legal.md) |

Run them in this order. If you want people to try it early, phase 14 can wait until after the launch.

Since phase 4 the code of a board runs apart from the app, so you can open board files from other people. The preview is at <https://contour-preview.yudiverse.tech>. `contour.yudiverse.tech` has nothing until the first `npm run deploy`. The steps in [accounts.md](accounts.md) are needed for both.

## How to run a phase

1. Start a new Claude Code session in this folder with Opus 5.6.
2. Paste the prompt from [prompts.md](prompts.md).
3. Answer the questions that reach your phone.
4. Read the report, try the app, and push when you are satisfied. The pre-push hook then checks the commits, which takes six to eight minutes.

## Documents

- [review.md](review.md): what is wrong today, with evidence
- [architecture.md](architecture.md): the target and the decisions
- [security-model.md](security-model.md): threats and controls
- [speed.md](speed.md): speed targets for plots and drawing, and measurements
- [operations.md](operations.md): the handbook. Deploy, undo a deploy, get data back, block somebody, react to a security problem
- [legal.md](legal.md): what the lawyer has to answer before the first public deploy
- [accounts.md](accounts.md): the accounts and settings that only the owner can make
- [costs.md](costs.md): prices, limits and the cost at each size
- [backlog.md](backlog.md): ideas without a phase
- [prompts.md](prompts.md): one prompt per phase
