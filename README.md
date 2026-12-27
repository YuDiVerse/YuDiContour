# YuDiVerse Contour

See difficult 2D and 3D mathematics. Place coordinate frames on an infinite board, give each its own base vectors, and draw in them with Python. Everything runs in your browser.

> This is a proof of concept that is being rebuilt. Its working name was YuDiMath, and the code still uses that. See the [plan](docs/README.md) and the [known problems](docs/review.md).

## Start

You need Node.js 24.15 or newer. Version 26 is the current long-term version, and `.nvmrc` names it.

```bash
npm install
npx playwright install chromium   # once, for the browser tests
npm run dev
```

The app uses port 3000 for itself and 3001 for Python, which runs apart from it. Ports 3002 to 3005 have the API with a database of its own and an emulator of the sign-in, so http://localhost:3000/account works with made-up users. Both start empty each time. The first start downloads the Python packages, about 31 MB.

Open http://localhost:3000. The start page has something to move at once, and every example opens as a board of your own. Or press **New board** and choose a tool below the board: a function, a vector, a curve, a surface or a matrix. Each tool has a short form and writes one line of Python for you. The tab **Code** shows it, and there you can write your own:

```python
draw([2, 1], color='#ff0000')
plot('sin(a*x)', -5, 5)
plot_implicit('x**2 + y**2 - 4', -5, 5, -5, 5)
```

`a` is a slider, which the last tool makes. The page **Reference** in the app explains all drawing functions. On a board `?` lists the keys, and on the other pages `/` searches.

## Checks

```bash
npm run verify
```

This runs the types, lint, a search for unused files and exports, unit tests, build and browser tests. `npm install` also sets up a git hook that runs the same checks on the commits you push. Nothing is tested in GitHub Actions.

`npm run bench` measures the speed of the plots and checks their breaks. Nothing else should use the computer meanwhile.

## Deploy

`npm run deploy -- --preview` puts the last commit on the preview address, and `npm run deploy` on the public one. Both run all checks, say what they will do and ask first. [docs/accounts.md](docs/accounts.md) has the accounts and settings that they need.

## Built with

React, TypeScript, Vite, Tailwind CSS, CodeMirror, Three.js, MathJax and Pyodide. The API runs on Cloudflare Workers with Hono and D1, and the sign-in is Firebase Authentication.
