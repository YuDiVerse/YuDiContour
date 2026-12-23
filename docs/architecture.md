# Architecture

The target that the phases build towards. Change a decision here first, then in the code.

## Overview

```mermaid
flowchart LR
  subgraph Browser
    App["App origin<br/>React, board, AI keys"]
    Box["Sandbox origin<br/>Pyodide in a worker"]
    App <-->|"code in, plain data out"| Box
  end
  App -->|"user's own key"| AI["Claude, OpenAI, Gemini,<br/>OpenAI-compatible"]
  App -->|"sign-in"| FB["Firebase Authentication"]
  App -->|"ID token"| API["Cloudflare Worker<br/>API and MCP"]
  Agent["Claude or another<br/>MCP client"] -->|OAuth| API
  API --> D1[("D1<br/>accounts, boards")]
  API --> R2[("R2<br/>pictures, snapshots")]
```

## Layers

Each layer may use only the ones above it in this list.

| Folder | Contents | Must not use |
|---|---|---|
| `src/core/math` | Transforms, cameras, sampling, contours, surfaces | React, DOM, Three.js |
| `src/core/board` | Board schema, limits, commands, undo | React, DOM, Three.js |
| `src/runtime` | Talks to the sandbox: run, stop, results | React |
| `src/render2d`, `src/render3d` | Draw a scene | React, except one thin component each |
| `src/features/*` | Interface: board, panel, dashboard, sharing, assistant | Other features' internals |
| `sandbox/` | Sandbox page, worker and the Python package `yudimath` | Anything in `src` except shared types |
| `worker/` | API, access checks, MCP server | React, DOM |

`src/core` is shared by the browser, the sandbox and the Worker.

## Data

- **Board**: what the user made. Frames, base vectors, code, parameters, camera, settings. Small, about 20 KB. This is what is saved and shared.
- **Scene**: what the code drew. Vectors, curves, surfaces, labels. Can be calculated again, so it is not part of the board.
- **Snapshot**: board, scene and picture of a published version, so that visitors see it at once without starting Python.

A scene is one list of objects with a `type` field. A new drawing function adds one type and one renderer. No callback per type.

## Decisions

| # | Decision | Reason | Weakness |
|---|---|---|---|
| 1 | Rebuild the inner layers and keep the React app around them | Most defects sit in the maths, the bridge and the drawing | The app is half old and half new until phase 7 |
| 2 | Only Python evaluates formulas | One meaning for each formula, and no JavaScript evaluation to attack | Nothing can be recalculated until Python is ready. Snapshots cover viewing |
| 3 | Python runs in a worker inside an iframe on a second origin | A stranger's code cannot reach keys, sign-in or the page | Two origins to deploy, two ports in development |
| 4 | Stop Python by ending the worker, with a warm spare | Works everywhere. The alternative needs headers that break sign-in pop-ups | The spare uses memory. Test on phones |
| 5 | Pyodide is served from our own static files | Free on Cloudflare, no third party, works with a strict policy | We update it ourselves |
| 6 | z is up, and a user setting can change it | Same as textbooks | Three.js defaults to y |
| 7 | One WebGL renderer for all 3D frames | Browsers limit the number of WebGL contexts | Drawing order needs care |
| 8 | One schema for import, API, AI and MCP, with limits | A single place to check untrusted boards | Schema changes affect everything, so it has a version number |
| 9 | Every change is a command | Gives undo, AI proposals and safe tools with one mechanism | More structure than direct state changes |
| 10 | Local first. IndexedDB holds the board, the cloud is a copy | Works without an account and during an outage | Two devices can conflict. The user chooses which version to keep |
| 11 | Cloudflare for hosting, API, database and files | Static files and data transfer are free | Tied to one provider. Keep Cloudflare calls in `worker/platform` |
| 12 | Firebase for sign-in only | One provider for Google, GitHub and email link. Free up to 50,000 monthly users | A second provider. Email link needs the Blaze plan |
| 13 | Board data as compressed JSON in D1, pictures and snapshots in R2 | One transaction for a save. Fits the free database of 500 MB much longer | Cannot search inside boards with SQL |
| 14 | AI calls go from the browser to the provider | Keys never reach us, and we pay nothing | The user enters the key on each device |
| 15 | The assistant and the MCP server share one tool set | Less code and one place for the rules | Both change together |
| 16 | No tests or deploys in GitHub Actions | Saves the free minutes | Discipline rests on the local hook |
| 17 | TypeScript stays at 6.0 for now | typescript-eslint 8.77 does not accept TypeScript 6.1 or newer, so 7.1 would leave us without lint | Upgrade when typescript-eslint supports it |
| 18 | Large libraries load when they are first shown, through `lazyPart` | The first page load has 126 kB of our own compressed JavaScript instead of 343 kB. A browser test keeps it under 200 kB. Pyodide's own scripts add 223 kB until phase 4 changes how Python starts | A part can fail to download, so it shows a message in its place |
| 19 | Base vectors count as lying on one line when the condition number is above 1e10, after each vector is scaled to length 1 | The old limit on the determinant refused very small frames that are fine, and accepted large ones that are not | A frame can have one extremely short base vector, so every loop over units needs a limit |
| 20 | The sampling code from `src/core/math` runs in the sandbox worker, next to Python | Finding breaks takes many calls of the user's function. Beside Python each one is a direct call. As a message between pages each one would wait | The sandbox contains a copy of that code, so both are built together |

Open for phase 3: the origin of a nested frame is stored in the same space as the origin of its parent, but its border is stored in the parent's coordinates (M10 in the review). The board schema needs one rule for both. The parent's coordinates are the simpler one, because nested frames are then plain matrix products.

Decision 12 reads "Firebase as one provider" as sign-in only, because Cloudflare was chosen for hosting and storage. If Firestore or Firebase Storage was meant too, say so before phase 9.

## Limits

| What | Limit |
|---|---|
| Frames per board | 100 |
| Code per frame | 50 KB |
| Board file | 512 KB |
| Python run | 10 seconds |
| Objects per run | 2,000 |
| Points per run | 500,000 |
| Boards per account | 200 |

These are starting values. They live in one file in `src/core/board`.

## Needed from you

| When | What |
|---|---|
| Before phase 9 | A Cloudflare account and a Firebase project on the Blaze plan. Later, R2 activation |
| Before phase 9 | A domain name. Until then the free `workers.dev` address works |
| Before phase 15 | Terms of use and a privacy policy checked by a lawyer in your country, including the 18+ rule and reports about public content |
