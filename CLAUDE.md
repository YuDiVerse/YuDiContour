# YuDiVerse Contour

The name that users see is Contour. YuDiMath was the working name, and the code still uses it: the Python package, the database and the file format. A web app for exploring hard 2D and 3D maths. Users place coordinate frames on an infinite board and write Python that draws in them. The Python runs in the browser with Pyodide.

It was a proof of concept and was rebuilt in 15 phases. Start at [docs/README.md](docs/README.md).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server on port 3000, with the API, its database and made-up sign-ins |
| `npm run verify` | Every check: types, lint, unused files and exports, unit tests, build, browser tests. Six to eight minutes |
| `npm run test:unit -- tests/core/math/camera.test.ts` | One unit test file |
| `npm run build:app && npm run test:e2e` | Browser tests. They need a fresh build |
| `npm run bench` | Speed of the plots, their breaks and the drawing, two to three minutes. Nothing else may use the computer. `node bench/run.ts tan` runs some cases |
| `npm run questions` | The 20 questions for the assistant with made-up answers, after a fresh build. `npm run questions -- --real` asks a real model and costs money: only after the user said yes |
| `npx playwright test cloud.spec` | The sign-in, the boards of an account and the API as Cloudflare serves them. Needs a fresh build too |
| `npm run check:preview` | Opens the live preview in a browser: its login, Python and the sign-in window. Changes nothing |
| `npm run deploy -- --preview` | Checks everything, asks, and deploys to the preview. Do this after every phase, without asking again. Without `--preview` it is for visitors: only after the user said yes |
| `npm run restore -- --preview` | Makes a new database from the newest weekly copy, beside the one in use. How to undo a deploy and more is in [docs/operations.md](docs/operations.md) |

Browser tests need Chromium once per machine: `npx playwright install chromium`. The development server needs ports 3000 to 3005.

## Rules

- **Never push.** The user pushes. Commit on the current branch; never commit to `master`.
- **Tests never run in GitHub Actions.** The pre-push hook runs `npm run verify` on the pushed commits. Do not add a workflow that runs on push or on pull requests, and do not bypass the hook with `--no-verify`.
- **Work must never get lost.** A change to `src/store/sync.ts` or `session.ts` needs a test in `tests/sync` with lost answers and a closed page.
- **No data migration.** The app has one user, who will clear old data. Delete old formats and compatibility code instead of supporting them.
- **Every recurring cost needs a number** in [docs/costs.md](docs/costs.md) before the code that causes it is merged. The budget is small, and free tiers are the default.
- **AI provider keys stay in the user's browser.** They never reach our server, logs, error reports or saved boards. Only the account that saved a key can open it, with a secret that the server gives to who is signed in.
- **Board content is untrusted.** Boards can come from strangers. Never run a string from a board as JavaScript, and never put it in the page as HTML. See [docs/security-model.md](docs/security-model.md).
- **Users are 18 or older.** Do not build features for children.
- **Plots must be fast and their breaks correct.** The targets in [docs/speed.md](docs/speed.md) may only become stricter. Ask the user before loosening one.
- **z is up in 3D** by default. A user setting can change it.
- Ask the user with the AskUserQuestion tool, so that they get a notification on their phone.

## Code

- TypeScript in strict mode. `any` is an error, and so is every lint warning.
- Mathematical code is pure: no React, no DOM, no Three.js. Test it against values with a known answer, not against its own output.
- One function per job. Search before writing a transform or an evaluator.
- An error the user caused must be shown to the user. A plot that silently draws nothing is a bug.
- Existing source files use CRLF line endings and new ones use LF. Keep a file's own endings, so that diffs stay readable.

## Where things are

- `src/app`: the pages and their loading. `src/features`: the React interface. `board` has the board page with its keys (`keys.ts`), tools (`tools.ts`) and the panel, whose editor gets its help from `pythonHelp.ts`, `home` the start page with its scenes (`scenes.ts`, `stage.ts`), the examples and the list of boards, `share` the page of a shared board, `gallery` the public ones, `admin` the page of the administrators, `docs` the reference, `help` the first steps, the legal texts and the licences, `dialogs` the windows. `src/ui`: parts without knowledge of boards. `src/styles/index.css` has the colours of both themes and the classes `key`, `slot`, `field` and `message`
- `src/core/code`: reads and writes lines of Python for the forms (`builders.ts`), the object list (`describe.ts`) and the reference, whose text comes from the docstrings in `sandbox/python/yudimath`. `axes.ts` says how forms and lists write the coordinates of a frame
- `src/core/math`: transforms, cameras, picking, curves and surfaces. Look here first. `clip.ts` cuts lines and areas. `coordinates.ts` has the polar, logarithmic, cylindrical and spherical mappings and the way back, `locate.ts` the way back of an own mapping, `bend.ts` and `bendMesh.ts` bring lines, areas and surfaces to their places, and `logTicks.ts` has the numbers of a logarithmic axis
- `src/core/board`: what a board contains, where its frames lie on the screen (`layout.ts`), its limits, the coordinates of a frame (`coordinates.ts`) with their grid (`bentGrid.ts`), how much its frames draw together (`amount.ts`), the commands that change it, undo, what a shared copy has (`snapshot.ts`, `shareFile.ts`, `secrets.ts`), the steps of a lesson (`lesson.ts`) and the file format
- `src/core/data`: tables of data. `table.ts` reads CSV and cells of a spreadsheet and says where a file is wrong, `packed.ts` has the bytes and their hash, `datasets.ts` the five that everybody has with their sources, `starter.ts` the first code for a table, and `boardFile.ts` a board together with its data
- `src/core/text`: the outlines of a formula as numbers (`outline.ts`), where lines break, and `place.ts`, which finds a free side. `src/text`: `typeset.ts` turns LaTeX into outlines with MathJax and loads with the first formula, together with `commands.ts`, which has the short commands that MathJax does not know, and `font.ts`, which has its font, `formulas.ts` keeps what is made, `blocks.ts` draws words and formulas at every size, and `page.ts` makes the few that are elements of the page
- `src/core/tools`: what an AI model can do with a board. `definitions.ts` has the tools, `apply.ts` turns them into commands and `boardText.ts` writes the board for the model. `clientTools.ts` has the inputs and changes of the MCP server, and `drawingText.ts` the functions and rules for writing code, which both use. `src/core/text` reads the few marks that an answer can have
- `src/ai`: `provider.ts` has the interface of all AI providers, `claude.ts`, `openai.ts`, `gemini.ts` and `compatible.ts` the adapters, `http.ts` what the last three share, `address.ts` checks a typed address, `prices.ts` has the prices with their date, `instructions.ts` what the model is told
- `src/store`: the state of the app, its actions, running code and saving. Every change that undo covers is a command. `route.ts` has the addresses, `building.ts` the open form, `preferences.ts` the settings, `looking.ts` moves the view, `lesson.ts` goes to another step, `area.ts` knows the free part of the board, `room.ts` whether there is room for one more board and what happens when there is none, `tables.ts` has the data of the open board and `adding.ts` puts it onto the board, `pictures.ts` takes the pictures for the list. `sync.ts` brings the boards to the account and back, `pace.ts` says when, `cloud.ts` has what the interface knows about it, `boardList.ts` joins both lists and `saveStatus.ts` has the words of the top bar. `assistant.ts` has the conversation and the proposal, `providers.ts` the keys and the chosen model, `wishes.ts` the questions behind buttons. `sharing.ts` makes the copy that others see, `viewer.ts` is the state of their page (`src/share.tsx`, `/s/` and `/embed/`), `admin.ts` that of the administrators, and `connecting.ts` that of the apps that want to connect (`/authorize`)
- `src/examples`: the example boards, and the lessons: `lessons.ts` has the list, `lessonsAlgebra.ts`, `lessonsCalculus.ts`, `lessonsCoordinates.ts`, `lessonsGeometry.ts`, `lessonsStatistics.ts` and `lessonsDataScience.ts` have the boards and their steps. After a change run `node scripts/pictures.mjs` for their pictures and those of the start page. `src/export`: pictures as PNG and SVG
- `src/cloud`: `api.ts` asks our API, and `firebase.ts` signs in. Only `account.ts`, `sync.ts`, `admin.ts`, `connecting.ts` and `providers.ts` in `src/store` load Firebase, so visitors without an account never do
- `worker`: the API on Cloudflare. `app.ts` has the addresses, `boards.ts` those of the boards, `tables.ts` those of their data, `shares.ts` sharing, `public.ts` what everybody can ask, `pages.ts` the pages of shared boards, `admin.ts` the administrators and the status page, `budget.ts` what one account can use in a day, `backup.ts` the weekly copy of the database, `token.ts` checks who asks, `oauth.ts` signs in apps such as Claude, `connections.ts` has the question to the user and the list of connected apps, `mcp/` the MCP server with its tools, `platform/` has the database, the pictures and the numbers of Cloudflare (`usage.ts`), `migrations/` its tables. `index.ts` is the real entry and `local.ts` the one for the emulator, which must never be deployed. The configuration is `wrangler.jsonc`, `sandbox/wrangler.jsonc` and `worker/wrangler.local.jsonc`
- `scripts`: `places.ts` has the public addresses, `hosting.ts` the headers and addresses for Cloudflare, `cloud.ts` the cloud on this computer, `deploy.ts` the deploy, `restore.ts` brings a copy of the database back, `licences.ts` writes the licences of what visitors get, `previewLogin.ts` the token that opens the preview for the checks
- `src/storage`: boards in IndexedDB and in files. `keep.ts` asks the browser not to clean them up. `keys.ts` has the keys for AI providers, encrypted for one account and in a database of their own, and only `store/providers.ts` reads it. `src/runtime`: starts, stops and asks Python, and checks its answers. `help.ts` has the questions of the editor, which go to the worker that waits
- `sandbox`: the page and worker on the second origin. `sandbox/python/yudimath` has the drawing functions: `_draw.py` and `_plot.py` the basic ones, `_text.py` formulas and words with their look, `_algebra.py`, `_calculus.py` and `_geometry.py` those that teach. `_numbers.py` has derivatives, integrals and differential equations, `_series.py` exact derivatives. `_charts.py` has the charts, `_statistics.py` and `_learning.py` statistics and data science, `_distributions.py` and `_special.py` the chances behind them, `_bent.py` what the numbers mean when the axes are not straight, and `_data.py` gives `dataset()`. `_values.py` says what a run left in its variables. `sandbox/editor/_help.py` answers the questions of the editor with Jedi, and `help.ts` loads it. `_packages.py` reads what `sandbox/editor/packages` says about SciPy, SymPy, pandas and scikit-learn; `node scripts/package-help.ts` writes these files after an update of Pyodide. `tests/fixtures/make_statistics_reference.py` calculates what they are tested against. `sandbox/datasets` has the five tables, `sandbox/plots.ts` connects the plots to `src/core/math`, `sandbox/bend.ts` brings what Python drew to its place in other coordinates, `sandbox/headers.ts` has the policies of both origins
- `src/render2d`: draws the board. `objects.ts` has one renderer for each type of a scene, `lines.ts` draws curves and many arrows with WebGL, `texts.ts` finds the place of every text and legend before anything is drawn, `stamps.ts` keeps painted formulas while the board moves or zooms, `spoken.ts` has the list for screen readers, `view.ts` decides when to draw, `large.ts` finds large pictures and `slowly.ts` builds them in parts, `input.ts` has mouse, touch and pen
- `src/render3d`: draws what is in 3D frames. One hidden WebGL canvas (`renderer.ts`) has a picture of each frame, and `src/render2d` copies it onto the board. `objects.ts` has one renderer for each type of a scene, `labels.ts` the numbers, `texts.ts` the formulas and words on their sheet, `input.ts` the camera and the pointer. The maths is in `src/core/board/space.ts` and `pick.ts`
- `tests`: unit tests (Vitest). `tests/core` runs without a DOM, `tests/sandbox` with the real Python, `tests/sync` with several devices and the real API. `e2e`: browser tests (Playwright). `tests/ai/recorded.ts` has the answers of the providers. `bench`: speed cases and targets. `questions`: the 20 questions for the assistant
- `.claude/agents`: `principal-architect` for design and review, `principal-web-developer` for building
- `docs/review.md`: known defects, with evidence. Read the relevant part before you change an area
