---
name: python-runtime
description: Running user Python in the browser for YuDiMath with Pyodide in a Web Worker, covering the drawing API, isolation, stopping a run, errors and parameters. Use for changes to Python execution or when adding a drawing function.
---

# Python runtime

## Shape

- Pyodide runs in a module worker inside an iframe on a separate origin. The app sends code and parameters. The worker returns plain data that matches the scene schema. No Pyodide object leaves the worker.
- The drawing API is the Python package in `sandbox/python/yudimath`. `sandbox/session.ts` runs code, `sandbox/plots.ts` samples with `src/core/math`, and `src/runtime/protocol.ts` has the messages.
- Each run gets a new namespace.
- To stop a run, end the worker and use the spare one that is already warm. Default limit: 10 seconds. Interrupt buffers need cross-origin isolation headers, which break sign-in pop-ups.

## Functions the user passes

- Call the function with a NumPy array first. If that fails or returns the wrong shape, call it once per value.
- Never read the source of a lambda. `inspect.getsource` returns whole lines and breaks on closures.
- Adaptive plotting needs more samples after a zoom, so the worker keeps the function until the next run. It gets a new copy of its arguments each time, because some functions change them.

## Help of the editor

- The spare worker answers it (`src/runtime/help.ts`), and only with Jedi and `sandbox/editor/_help.py`. It reads code and never runs it, because the code can come from a stranger.
- A question must never go to the worker that runs code. A run says what its variables are (`_values.py`), and the helper makes stand-ins without the values.
- SciPy, SymPy, pandas and scikit-learn are not there. `sandbox/editor/packages` has a file about each, which `_packages.py` reads. After an update of Pyodide, run `node scripts/package-help.ts`. When a type is not sure, the file says nothing.
- Answers can be late or missing. The editor always has its own short list.

## Parameters

- A slider change runs the same code with new values. Keep only the newest request. While dragging, plots are less exact but keep their resolution (`draft`), and full quality follows on release.
- Parameters are injected by name. Check that a name is a Python identifier, not a keyword, and does not hide an API function.

## Errors

- Show the last line of the traceback and the user's own line number. Hide Pyodide's frames behind "details".
- Say when a plot has no visible points, and why.

## Limits

Set and test limits for time, output size, objects per run and points per object. Convert NumPy scalars, reject complex values with a clear message, and turn NaN into gaps.

## Adding a drawing function

Python function with a docstring and type hints, scene object in the schema, renderer for 2D or 3D, reference entry, example, unit test with a known answer, and a browser test when it draws in a new way. Pyodide's version changes behaviour (`toJs`, `None`), so read the changelog before an upgrade.
