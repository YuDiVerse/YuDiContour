# YuDiMath

See difficult 2D and 3D mathematics. Place coordinate frames on an infinite board, give each its own base vectors, and draw in them with Python. Everything runs in your browser.

> This is a proof of concept that is being rebuilt. See the [plan](docs/README.md) and the [known problems](docs/review.md).

## Start

You need Node.js 24.15 or newer. Version 26 is the current long-term version, and `.nvmrc` names it.

```bash
npm install
npx playwright install chromium   # once, for the browser tests
npm run dev
```

The app uses two ports: 3000 for itself and 3001 for Python, which runs apart from it. The first start downloads the Python packages, about 31 MB.

Open http://localhost:3000, press **Draw Frame**, drag on the board, open **Code Editor** and run:

```python
import numpy as np

draw([2, 1], color='#ff0000')
plot(lambda x: np.sin(x), -5, 5)
plot_implicit('x**2 + y**2 - 4', -5, 5, -5, 5)
```

Functions: `draw`, `draw_points`, `plot`, `plot_parametric`, `plot_implicit`, `plot_surface`, `plot_implicit_3d`, `fill_determinant`, `show_formula`, `draw_matrix`. Details: [drawing with Python](docs/python-api.md).

## Checks

```bash
npm run verify
```

This runs the types, lint, a search for unused files, unit tests, build and browser tests. `npm install` also sets up a git hook that runs the same checks on the commits you push. Nothing is tested in GitHub Actions.

`npm run bench` measures the speed of the plots and checks their breaks. Nothing else should use the computer meanwhile.

## Built with

React, TypeScript, Vite, Tailwind CSS, Three.js, KaTeX and Pyodide.
