"""Runs the code of a frame. Every run starts with the same names and the same modules."""

import ast
import builtins
import contextlib
import difflib
import importlib
import io
import json
import linecache
import math
import random
import sys
import traceback
import warnings
from types import ModuleType

import numpy as np

import yudimath

from . import _animate, _bent, _check, _evaluate, _frame, _host, _values

#: Printed text beyond this many characters is dropped
MOST_OUTPUT = 20_000

LARGE_PACKAGES = ("scipy", "sympy", "pandas", "sklearn")
# scikit-learn uses it, and it calls an old function of Pyodide
warnings.filterwarnings("ignore", module="threadpoolctl")


class _Output(io.TextIOBase):
    """Collects what the code prints."""

    def __init__(self):
        self.parts = []
        self.size = 0

    def writable(self):
        return True

    def write(self, text):
        room = MOST_OUTPUT - self.size
        if room > 0:
            self.parts.append(text[:room])
            if len(text) > room:
                self.parts.append("\n… more was printed than can be shown")
        self.size += len(text)
        return len(text)


def _no_input(prompt=""):
    raise RuntimeError("input() does not work here. Add a parameter to the frame to change a value")


builtins.input = _no_input
_MODULES = [(module, dict(vars(module))) for module in (builtins, math, np, np.linalg, yudimath)]


def _restore_modules():
    """The code can write `np.pi = 3`. The next run must not see that."""
    for module, saved in _MODULES:
        now = vars(module)
        for name in [name for name in now if name not in saved and not isinstance(now[name], ModuleType)]:
            del now[name]
        for name, value in saved.items():
            if now.get(name) is not value:
                now[name] = value


_default_rng = np.random.default_rng


def _seed_all():
    """Random numbers without a seed are the same in every run, so that two people see the same picture."""
    np.random.seed(0)
    random.seed(0)
    unseeded = iter(range(2**32))

    def default_rng(seed=None):
        return _default_rng(next(unseeded) if seed is None else seed)

    np.random.default_rng = default_rng


def is_readable(code):
    try:
        ast.parse(code)
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        return False
    return True


def import_packages(code):
    """Imports what readable code needs from the large packages. That takes seconds, which must not count as its run."""
    names = set()
    for node in ast.walk(ast.parse(code)):
        if isinstance(node, ast.Import):
            names.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module and not node.level:
            names.add(node.module)
            names.update(f"{node.module}.{alias.name}" for alias in node.names)
    for name in sorted(names):
        if name.split(".")[0] in LARGE_PACKAGES:
            with contextlib.suppress(Exception):
                importlib.import_module(name)


def _axes(origin, basis):
    """The frame in the coordinates of its parent, under the names that the code uses."""
    vectors = {f"base_{letter}": np.array(vector, dtype=float) for letter, vector in zip("ijk", basis)}
    return {"origin": np.array(origin, dtype=float), **vectors, "basis_matrix": np.column_stack(list(vectors.values()))}


def run(code, frame):
    """Runs the code and gives JSON with the printed text and the error, if there is one.

    `frame` is JSON too: the parameters with their values, the origin, the base vectors and how far the visible coordinates go.
    `isDraft`: a slider moves, so nobody asks what the variables are.
    """
    frame = json.loads(frame)
    sliders = frame["sliders"]
    names = {name: getattr(yudimath, name) for name in yudimath.__all__}
    variables = {"__name__": "__main__", "np": np, "math": math, **names, **_axes(frame["origin"], frame["basis"]), **sliders, **_frame.NAMES}
    _host.start(tuple(sliders), variables, len(frame["basis"]), frame["seen"])
    _bent.start(frame["coordinates"])
    _animate.start(len(frame["basis"]))
    _frame.start(len(frame["basis"]))
    given = dict(variables)
    _seed_all()
    before = sys.stdout, sys.stderr, np.geterr(), sys.getrecursionlimit()
    output = _Output()
    sys.stdout = sys.stderr = output
    error = None
    is_done = False
    try:
        if frame["coordinates"] and frame["coordinates"]["formulas"]:
            _evaluate.use_mapping(frame["coordinates"]["formulas"])
        tree = ast.parse(code, _check.CODE)
        _frame.check_names(tree)
        exec(compile(tree, _check.CODE, "exec"), variables)
        is_done = True
    except SystemExit:
        pass
    except BaseException as problem:
        error = _describe(problem, code, variables)
    finally:
        sys.stdout, sys.stderr = before[:2]
        np.seterr(**before[2])
        sys.setrecursionlimit(before[3])
        _restore_modules()
        _host.start((), {})
        _bent.start(None)
    # Only now, because the code can have changed `len` and everything else that this needs
    values = _values.describe(variables, given) if is_done and not frame["isDraft"] else None
    return json.dumps({"output": "".join(output.parts), "error": error, "values": values})


#: Letters that people write for the variables of a formula
FORMULA_LETTERS = ("x", "y", "z", "t")


def _hint(name, variables):
    """What the user can have meant by a name that is not known."""
    if name in FORMULA_LETTERS:
        return "Write a formula between quotes, such as plot('sin(x)')"
    if not name.startswith("_") and hasattr(np, name):
        return f"Write np.{name}, or write the whole formula between quotes, such as plot('sin(x)')"
    known = {key: key for key in (*variables, *dir(builtins)) if not key.startswith("_")}
    from_numpy = {key: f"np.{key}" for key in np.__all__ if key not in known}
    close = difflib.get_close_matches(name, [*known, *from_numpy], n=1, cutoff=0.7)
    return f"Did you mean {(from_numpy | known)[close[0]]}?" if close else None


def _describe(problem, code, variables):
    line = None
    frames = []
    # Lets the traceback quote the code
    linecache.cache[_check.CODE] = (len(code), None, code.splitlines(keepends=True), _check.CODE)
    if isinstance(problem, SyntaxError) and problem.filename == _check.CODE:
        line = problem.lineno
    else:
        for frame in traceback.extract_tb(problem.__traceback__):
            if frame.filename == _check.CODE:
                line = frame.lineno
                frames.append(frame)
    if isinstance(problem, _frame.NameTaken):
        line = problem.line
    kind = type(problem).__name__
    try:
        text = problem.msg if isinstance(problem, SyntaxError) else str(problem)
    except Exception:
        text = ""
    if isinstance(problem, ModuleNotFoundError):
        text = f"There is no module {problem.name!r} here. Code can import NumPy, SciPy, SymPy, pandas and scikit-learn"
        return {"message": text, "line": line, "details": ""}
    hint = _hint(problem.name, variables) if type(problem) is NameError and problem.name else _animate.hint(problem)
    if hint:
        text = f"{text}. {hint}"
    # The messages of our own functions say it all. For others the kind is part of the message
    ours = isinstance(problem, _host.LimitError) or type(problem).__module__.startswith("yudimath.")
    message = text if ours and text else f"{kind}: {text}" if text else kind
    details = "".join(["Traceback (most recent call last):\n", *traceback.format_list(frames)] if frames else [])
    details += "".join(traceback.format_exception_only(problem))
    linecache.cache.pop(_check.CODE, None)
    return {"message": message[:2000], "line": line, "details": details[-8000:]}
