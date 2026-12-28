"""Answers the questions of the editor: which names fit, what a call needs, what a name means, and mistakes.

The code is only read here and nothing of it runs, so the code of a stranger can be asked about too. The
answers come from two places. NumPy and some modules of Python are imported and asked directly. Everything
else is Jedi, which reads the text. It does not get NumPy: reading that takes seconds and 13 MB, and Jedi
still does not learn from it that `np.zeros(3)` is an array. The large packages are not loaded for a question. What
there is to say about them comes from files, see `_packages.py`.

What a run has left is only described, see `_values.py`. An array gets an empty one of the same shape here.
"""

import ast
import builtins
import functools
import gc
import importlib
import inspect
import json
import keyword
import math
import re
import sys
import warnings
from types import ModuleType

import numpy as np

import yudimath
from yudimath import _frame

from . import _packages, _run

_limit = sys.getrecursionlimit()
import jedi  # noqa: E402
import jedi.cache  # noqa: E402
import parso.cache  # noqa: E402
from jedi.file_io import FileIO  # noqa: E402
from jedi.inference.compiled import access as jedi_access  # noqa: E402
from jedi.inference.gradual import typeshed  # noqa: E402

# Jedi allows itself three times as much. The next run in this worker must not notice that
sys.setrecursionlimit(_limit)


def _load_module(state, dotted_name, sys_path):
    """Jedi imports what is not written in Python, by the name in the text. Importing can run something, so only what is there already."""
    module = sys.modules.get(dotted_name)
    return None if module is None else jedi_access.create_access_path(state, module)


jedi_access.load_module = _load_module
# The files of this worker are in its memory, so the cache on the disk would only double it
parso.cache._save_to_file_system = lambda *args, **options: None

#: `from sympy import *` has 900
MOST_NAMES = 2000
MOST_TEXT = 400
MOST_MARKS = 20
MOST_DEPTH = 200
#: From one name to the next, until it is clear what a name is
MOST_STEPS = 30
#: In one question. `b = a + a`, `c = b + b` and so on would double the work with each line
MOST_LOOKS = 300

#: Importing them does nothing but define names
MODULES = (
    "numpy", "math", "cmath", "random", "statistics", "itertools", "functools", "collections", "fractions", "decimal",
    "datetime", "re", "json", "string", "operator", "time",
)
_NUMPY_PARTS = ("linalg", "random", "fft", "polynomial", "ma")

#: Functions of NumPy whose result is an array, whatever they get
_ARRAYS = (
    "array|asarray|zeros|ones|full|empty|eye|identity|diag|linspace|logspace|geomspace|arange|zeros_like|ones_like|full_like|"
    "column_stack|vstack|hstack|stack|concatenate|tile|repeat|linalg\\.inv|random\\.rand|random\\.randn"
)

_NAME = r"[^\W\d]\w*"
_CHAIN = re.compile(rf"(?<![\w.)\]}}'\"])({_NAME}(?:\.{_NAME})*)$")
#: Different from every name of Python, and as long as `numpy`, so that all places stay the same
_UNKNOWN = "nump_"

_missing = object()
#: What the last list had, for the description of one of its names, and how much of it is true, see `_Known`
_offered = {}
_exact = "all"


def ask(question):
    """`question` is JSON, and so is the answer. It is `null` when there is nothing to say."""
    question = json.loads(question)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        try:
            return json.dumps(_ANSWERS[question["ask"]](question))
        except Exception:
            # Jedi has mistakes of its own, and the editor works without an answer
            return "null"


def forget():
    """Another board opens, and its code can run in this worker later. It must not find the text of this one."""
    global _offered
    _offered = {}
    for cache in jedi.cache._time_caches.values():
        cache.clear()
    # What Jedi has read of Python itself has a path, and can stay
    for files in parso.cache.parser_cache.values():
        files.pop(None, None)
    re.purge()
    gc.collect()


# Looking up names


_TEXTS = re.compile(r"""(\"{3}|'{3})[\s\S]*?\1|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*""")


def _first_names(text):
    """The names of the arguments in `a, *b, c=(1, 2)`, up to the bracket that closes them."""
    names, depth, start = [], 0, 0
    for place, sign in enumerate(text[:5000] + ")"):
        depth += (sign in "([{") - (sign in ")]}")
        if depth < 0 or (sign == "," and depth == 0):
            if match := re.match(rf"\s*\*{{0,2}}\s*({_NAME})", text[start:place]):
                names.append(match[1])
            start = place + 1
        if depth < 0:
            break
    return names


def _names_in(code, line):
    """What the code gives names to, apart from `=`: functions and classes, the arguments around this line, and the variables of loops."""
    defined, arguments, loops = set(), set(), set()
    lines = code.split("\n")
    for number, text in enumerate(lines, 1):
        if match := re.match(rf"(\s*)(?:async\s+)?(def|class)\s+({_NAME})\s*(\(?)", text):
            defined.add(match[3])
            if match[2] == "def" and match[4] and number <= line:
                depth = len(match[1])
                inside = (one for one in lines[number:line] if one.strip())
                if all(len(one) - len(one.lstrip()) > depth or one.lstrip()[0] in ")]}" for one in inside):
                    arguments.update(_first_names("\n".join([text[match.end() :], *lines[number : number + 50]])))
        if number == line:
            for match in re.finditer(r"\blambda\b([^:]*)", text):
                arguments.update(_first_names(match[1]))
        for match in re.finditer(r"\bfor\b([^:]*?)\bin\b", text):
            loops.update(re.findall(rf"(?<![\w.]){_NAME}", match[1]))
    return defined, arguments, loops


def _is_literal(text):
    """All of the right side is a number, a text, a list or the like, and so no array."""
    if _is_deep(text):
        return False
    try:
        value = ast.parse(text.strip(), mode="eval").body
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        # It goes on in the next line
        return text.strip()[:1] in ("[", "{", "'", '"')
    if isinstance(value, ast.UnaryOp):
        value = value.operand
    return isinstance(value, (
        ast.Constant, ast.List, ast.Tuple, ast.Dict, ast.Set, ast.JoinedStr, ast.ListComp, ast.DictComp, ast.SetComp, ast.GeneratorExp, ast.Lambda))


def _import(name):
    if listed := _packages.module(name):
        return listed
    root, *parts = name.split(".")
    if root not in MODULES or (root == "numpy" and parts and parts[0] not in _NUMPY_PARTS):
        return _missing
    try:
        return importlib.import_module(name)
    except ImportError:
        return _missing


def _imported(code):
    """The names that the code imports from the modules that we know."""
    found = {}
    for line in code.splitlines():
        if match := re.match(r"\s*import\s+([^#;]+)", line):
            for one in match[1].split(","):
                path, _, alias = (part.strip() for part in one.partition(" as "))
                module = _import(path if alias else path.split(".")[0])
                if module is not _missing:
                    found[alias or path.split(".")[0]] = module
        elif match := re.match(r"\s*from\s+([\w.]+)\s+import\s+\(?([^#;)]+)", line):
            module = _import(match[1])
            if match[2].strip() == "*" and isinstance(module, _packages.Listed):
                found.update(module.names())
            for one in match[2].split(",") if module is not _missing else ():
                name, _, alias = (part.strip() for part in one.partition(" as "))
                value = _step(module, name)
                if value is not _missing:
                    found[alias or name] = value
    return found


def _step(value, name):
    """An attribute of something that we made or imported ourselves, so reading it runs nothing of the code."""
    value = _of_type(value)
    if isinstance(value, _packages.Listed):
        return value.step(name) or _missing
    if value is np and name in _NUMPY_PARTS:
        # NumPy loads some of them only when they are used
        return _import(f"numpy.{name}")
    if isinstance(value, ModuleType):
        found = vars(value).get(name, _missing)
        # `random.os` is there, but nobody means it
        if isinstance(found, ModuleType) and not found.__name__.startswith(value.__name__):
            return _missing
        return found
    if isinstance(value, np.ndarray) and name == "imag":
        # NumPy would make a new array here, as large as the one of the user
        name = "real"
    try:
        return getattr(value, name)
    except Exception:
        return _missing


_SAMPLES = {
    "int": 0, "float": 0.0, "bool": False, "complex": 0j, "str": "", "bytes": b"", "list": [], "tuple": (), "dict": {},
    "set": set(), "frozenset": frozenset(), "float64": np.float64(0), "int64": np.int64(0), "bool_": np.bool_(False),
}


def _sample(like):
    """Something of the same type as a value of the run, without what is in it."""
    if like["type"] == "ndarray":
        return np.broadcast_to(np.zeros(()), like["shape"][:32])
    return _SAMPLES.get(like["type"], _missing)


def _of_type(value):
    """A value of a package can have a type of Python or NumPy. Then this gives something of that type, which has its members, but not its value."""
    return _plain(value.type) if isinstance(value, _packages.Listed) and value.type in _packages.PLAIN else value


def _plain(kind):
    """Something of a type of Python or NumPy."""
    return np.zeros(1) if kind == "ndarray" else _SAMPLES[kind]


def _result(called):
    """What a call gives, or `_missing`."""
    kind = called.result()
    if kind in _packages.PLAIN:
        return _plain(kind)
    return _packages.value_of(kind) or _missing if kind else _missing


class _Value:
    """Something of NumPy, for Jedi. From a real one it finds its way to the files of NumPy."""


_value = _Value()


def _is_ours(value):
    return isinstance(value, (np.ndarray, np.generic))


class _Known:
    """What is known about the names of the code."""

    def __init__(self, question):
        self.code = code = question["code"]
        names = question["names"]
        self.about = {one["name"]: one["about"] for one in names}
        self.members = {one["name"]: one["members"] for one in names if one.get("members")}
        self.types = {one["name"]: value for one in names if one.get("type") and (value := _packages.value_of(one["type"]))}
        # Names in a text or a comment mean nothing. The lines stay where they are
        plain = _TEXTS.sub(lambda text: "" if text[0][0] == "#" else '""' + "\n" * text[0].count("\n"), code)
        self.defined, self.arguments, self.loops = _names_in(plain, question["line"])
        self.assigned = set(re.findall(rf"(?<![\w.])({_NAME})\s*:?=(?!=)", plain))
        #: `all`: it is the thing itself. `shape`: an empty array of the same shape. `type`: only the type is right
        self.exact = "all"
        self.samples = {}
        for match in re.finditer(rf"^\s*({_NAME})\s*=\s*np\.(?:{_ARRAYS})\(", code, re.MULTILINE):
            if match[1] not in self.loops:
                self.samples[match[1]] = np.zeros(1)
        self.run = set()
        for one in names:
            sample = _sample(one["like"]) if one.get("like") else _missing
            if sample is not _missing:
                self.samples[one["name"]] = sample
                self.run.add(one["name"])
        self.modules = {"np": np, "math": math, **_imported(code)}
        self.assignments = None
        self.looks = 0
        #: Where the line of the question starts. What stands below it is not true yet
        self.start = sum(len(line) + 1 for line in code.split("\n")[: question["line"] - 1])
        # As long as the code
        self.blank = _TEXTS.sub(lambda text: re.sub(r"[^\n]", " ", text[0]), code)
        # In `table = (`, with the question in the next line, the assignment is not finished
        self.start = min([self.start, *(self.blank.rfind("\n", 0, first) + 1 for first, last in _brackets(self.blank) if first < self.start < last)])

    def is_hidden(self, name):
        """The code gives this name to something else."""
        return name in self.assigned or name in self.defined or name in self.arguments or name in self.loops

    def is_changed(self, name):
        """The text says by itself that this is something else than an array, or than after the last run."""
        if name in self.defined or name in self.arguments:
            return True
        last = re.findall(rf"^\s*{re.escape(name)}\s*(?::[^=\n]*)?=(?!=)(.*)$", self.code, re.MULTILINE)[-1:]
        return any(map(_is_literal, last))

    def find(self, chain, before=None, depth=0):
        """What `np.linalg` or `a.T` is, or `_missing`. `exact` says how much of it is true."""
        root, *steps = chain.split(".")
        self.exact = "all"
        if root in self.modules and not self.is_hidden(root):
            value = self.modules[root]
        elif root in self.types and not self.is_changed(root):
            value = self.types[root]
        elif _is_ours(self.samples.get(root)) and not self.is_changed(root):
            value = self.samples[root]
            self.exact = "shape" if root in self.run and isinstance(value, np.ndarray) else "type"
        elif hasattr(builtins, root) and not self.is_hidden(root):
            value = getattr(builtins, root)
        else:
            value = self.assigned_value(root, self.start if before is None else before, depth)
            self.exact = "type"
            if value is _missing:
                return _missing
        for step in steps:
            if isinstance(value, _packages.Listed):
                self.exact = "type"
            value = _step(value, step)
            if value is _missing:
                return _missing
        return value

    def assigned_value(self, name, before, depth):
        """What the text gives to this name, as far as the functions of the packages say what they give."""
        if name in self.defined or name in self.arguments or name in self.loops or depth > MOST_STEPS:
            return _missing
        if self.assignments is None:
            pattern = rf"^[ \t]*({_NAME}(?:[ \t]*,[ \t]*{_NAME})*)[ \t]*(?::[^=\n]*)?=(?!=)[ \t]*"
            inside = {place for first, last in _brackets(self.blank) for place in range(first, last)}
            # A line such as `table=table,` in the brackets of a call gives the name to nothing
            self.assignments = [
                (match.start(), re.split(r"\s*,\s*", match[1]), match.end()) for match in re.finditer(pattern, self.blank, re.MULTILINE) if match.end() not in inside]
        for start, names, end in reversed(self.assignments):
            if start >= before or name not in names:
                continue
            node = _expression(self.code[end : end + 2000])
            if len(names) == 1:
                return self.infer(node, start, depth + 1)
            if isinstance(node, ast.Tuple) and len(node.elts) == len(names):
                return self.infer(node.elts[names.index(name)], start, depth + 1)
            value = self.infer(node, start, depth + 1, is_many=True)
            return value if isinstance(value, _packages.Listed) and value.type in (_SYMBOL, _packages.FUNCTION) else _missing
        return _missing

    def infer(self, node, before=None, depth=0, is_many=False):
        """What a formula gives, or `_missing`. `before`: only what stands before this place in the text is true."""
        self.looks += 1
        if node is None or depth > MOST_STEPS or self.looks > MOST_LOOKS:
            return _missing
        chain = _dotted(node)
        if chain:
            return self.find(chain, before, depth + 1)
        if isinstance(node, ast.Attribute):
            value = self.infer(node.value, before, depth + 1)
            return _missing if value is _missing else _step(value, node.attr)
        if isinstance(node, ast.Call):
            called = self.infer(node.func, before, depth + 1)
            if not isinstance(called, _packages.Listed):
                chain = _dotted(node.func) or ""
                return np.zeros(1) if called is not _missing and re.fullmatch(rf"(?:np|numpy)\.(?:{_ARRAYS})", chain) else _missing
            value = _result(called)
            is_symbols = isinstance(value, _packages.Listed) and value.type == _SYMBOL and called.sort == "function"
            if is_symbols and (kind := next((one.value for one in node.keywords if one.arg == "cls"), None)):
                # `symbols('f g', cls=Function)`
                value = _packages.value_of(_packages.FUNCTION) if (_dotted(kind) or "").split(".")[-1] == "Function" else _missing
            if is_symbols and not is_many:
                # `symbols('x y')` gives two
                names = node.args[0] if node.args else None
                return value if isinstance(names, ast.Constant) and re.fullmatch(r"\s*\w+\s*", str(names.value)) else _missing
            return value
        if isinstance(node, ast.Subscript):
            value = self.infer(node.value, before, depth + 1)
            return _part(value, node.slice) if isinstance(value, _packages.Listed) else _missing
        if isinstance(node, ast.UnaryOp):
            return self.infer(node.operand, before, depth + 1)
        if isinstance(node, (ast.BinOp, ast.Compare)):
            right = node.right if isinstance(node, ast.BinOp) else node.comparators[0]
            value = _joined(_of_type(self.infer(node.left, before, depth + 1)), _of_type(self.infer(right, before, depth + 1)))
            # `x > 0` is no formula that one can derive
            return _missing if isinstance(node, ast.Compare) and isinstance(value, _packages.Listed) and value.type.startswith("sympy.") else value
        return _missing

    def jedi(self, line, column):
        """Jedi for a question at this place."""
        lines = re.sub(r"(?<!\w)numpy(?!\w)", _UNKNOWN, self.code).split("\n")
        rest = lines[line - 1][column:]
        if not rest[:1].isidentifier() and not lines[line - 1][:column][-1:].isidentifier():
            # Without a name there, Jedi takes an empty line for the end of the function above it
            lines[line - 1] = f"{lines[line - 1][:column]}_{rest}"
        return jedi.Interpreter("\n".join(lines), [{name: _value if _is_ours(one) else one for name, one in self.samples.items()}])


_SYMBOL = "sympy.core.symbol.Symbol"
_FORMULA = "sympy.core.expr.Expr"
_TABLE, _COLUMN = "pandas.DataFrame", "pandas.Series"
_GROUPS, _GROUP = "pandas.api.typing.DataFrameGroupBy", "pandas.api.typing.SeriesGroupBy"


def _brackets(text):
    """From where to where a bracket is open, with everything in it."""
    found, depth, start = [], 0, 0
    for match in re.finditer(r"[()\[\]{}]|\n(?=[^\W\d])", text):
        if match[0] == "\n":
            # Somebody forgot to close one, and a new statement starts
            if depth:
                found.append((start, match.start()))
            depth = 0
        elif match[0] in "([{":
            if depth == 0:
                start = match.start()
            depth += 1
        elif depth:
            depth -= 1
            if depth == 0:
                found.append((start, match.start()))
    if depth:
        found.append((start, len(text) + 1))
    return found


def _dotted(node):
    """`a.b.c` as a text, or None for everything else."""
    names = []
    while isinstance(node, ast.Attribute):
        names.append(node.attr)
        node = node.value
    return ".".join([node.id, *reversed(names)]) if isinstance(node, ast.Name) else None


def _expression(text):
    """The formula at the start of the text. It can go on in the next lines."""
    lines = text.split("\n")[:20]
    for count in range(1, len(lines) + 1):
        part = "\n".join(lines[:count])
        if _is_deep(part):
            return None
        try:
            return ast.parse(part.strip(), mode="eval").body
        except (SyntaxError, ValueError, RecursionError, MemoryError):
            if not re.search(r"[(\[{]", part):
                return None
    return None


def _part(value, place):
    """`table['age']`, `table[['age', 'size']]` or `table[table['age'] > 3]`."""
    is_name = isinstance(place, ast.Constant) and isinstance(place.value, str)
    is_part = isinstance(place, (ast.List, ast.Compare, ast.Slice, ast.BinOp, ast.UnaryOp))
    if value.type == _TABLE and (is_name or is_part):
        return _packages.value_of(_COLUMN if is_name else _TABLE)
    if value.type == _COLUMN and is_part:
        return value
    if value.type == _GROUPS and (is_name or is_part):
        return _packages.value_of(_GROUP) or _missing if is_name else value
    return _missing


def _joined(left, right):
    """What `left + right` is, or a comparison of both."""
    for kind in (_TABLE, _COLUMN):
        for one in (left, right):
            if isinstance(one, _packages.Listed) and one.type == kind:
                return one
    listed = [one for one in (left, right) if isinstance(one, _packages.Listed)]
    for one in listed:
        if one.type.startswith("sympy.matrices"):
            return one
    if listed:
        return _packages.value_of(_FORMULA) if any(one.is_a(_FORMULA) for one in listed) else _missing
    return next((one for one in (left, right) if isinstance(one, np.ndarray)), _missing)


def _tail(text):
    """What stands at the end of the line, such as `table.groupby('age').mean()`, when it is more than names."""
    text = text[-500:]
    if text[-1:] not in (")", "]") and not re.search(rf"[)\]]\.(?:{_NAME}\.)*{_NAME}$", text):
        return None
    for match in list(re.finditer(rf"(?<![\w.]){_NAME}|(?<![\w)\]])\(", text))[-40:]:
        part = text[match.start() :]
        if _is_deep(part):
            continue
        try:
            node = ast.parse(part, mode="eval").body
        except (SyntaxError, ValueError, RecursionError, MemoryError):
            continue
        # `(a + b)` starts after its bracket, and `(a) + (b)` does not
        if isinstance(node, (ast.Call, ast.Subscript, ast.Attribute)) or (isinstance(node, ast.BinOp) and node.col_offset > 0):
            return node
    return None


def _found(known, text):
    """The name for a title, the value of what stands at the end of the text, and whether that is only names. The run knows those."""
    chain = _chain(text)
    if chain:
        return chain, known.find(chain), True
    node = _tail(text)
    if node is None:
        return None, _missing, False
    value = known.infer(node, known.start)
    # Another one of the same line, such as in `a = 1; a.b(2).c`, is not worth a search
    known.exact = "type"
    return getattr(node, "attr", ""), value, False


def _before(question):
    return question["code"].split("\n")[question["line"] - 1][: question["column"]]


def _chain(text):
    match = _CHAIN.search(text)
    return match[1] if match else None


# The list of names


def _kind(value):
    if isinstance(value, _packages.Listed):
        return value.sort
    if isinstance(value, ModuleType):
        return "module"
    if isinstance(value, type):
        return "class"
    return "function" if callable(value) else "value"


def _members(value):
    value = _of_type(value)
    if isinstance(value, _packages.Listed):
        return value.names()
    if isinstance(value, ModuleType):
        names = getattr(value, "__all__", None) or [name for name in vars(value) if name[0] != "_"]
    else:
        names = dir(value)
    pairs = ((name, _step(value, name)) for name in names)
    return {name: found for name, found in pairs if found is not _missing}


_KINDS = {"function": "function", "class": "class", "module": "module", "keyword": "keyword"}


def _imports(before):
    """What can stand in a line with `import`, of the modules in the files and of the packages that have one."""
    if match := re.match(r"\s*from\s+([\w.]+)\s+import\s+[\w\s,(]*$", before):
        module = _packages.module(match[1])
        return module.names() if module else {}
    match = re.match(r"\s*(?:import\s(?:[^,]*,)*\s*|from\s+)([\w.]+)\.$", before)
    module = _packages.module(match[1]) if match else None
    return {name: one for name, one in module.names().items() if one.sort == "module"} if module else {}


def _complete(question):
    """The names that fit at the start of a word. `is_private`: the word begins with `_`."""
    global _offered, _exact
    known = _Known(question)
    before = _before(question)
    is_member = before.endswith(".")
    is_import = re.match(r"\s*(?:import|from)\s", before) is not None
    names = []
    _offered = {}
    _exact = "all"
    if is_import:
        _offered = _imports(before)
        names = [(name, one.sort) for name, one in _offered.items()]
    elif is_member:
        chain, value, is_name = _found(known, before[:-1])
        _exact = known.exact if value is _of_type(value) else "type"
        is_listed = isinstance(value, _packages.Listed)
        if value is not _missing:
            _offered = _members(value)
            names = [(name, _kind(one)) for name, one in _offered.items()]
        if is_name and chain in known.members and not known.is_changed(chain) and (value is _missing or is_listed):
            # The run knows more, such as the columns of a table
            given = ((name.removesuffix("()"), "function" if name.endswith("()") else "value") for name in known.members[chain])
            names = [*(one for one in given if one[0] not in _offered), *names]
    if not names:
        line, column = question["line"], question["column"]
        starts_line = not before.strip()
        if starts_line:
            # At the start of a line, Jedi is still in the function above it
            lines = known.code.split("\n")
            lines[line - 1] = f"{before}0;{lines[line - 1][column:]}"
            known.code = "\n".join(lines)
            column += 2
        found = known.jedi(line, column).complete(line, column)
        _offered = {_back(one.name): one for one in found}
        # Jedi has not read the packages, so it knows only the names of what comes from there
        if not is_member and not is_import:
            _offered.update({name: one for name, one in known.modules.items() if isinstance(one, _packages.Listed) and not known.is_hidden(name)})
        kinds = {_back(one.name): _KINDS.get(one.type, "value") for one in found}
        names = [(name, _kind(one) if isinstance(one, _packages.Listed) else kinds[name]) for name, one in _offered.items()]
        if starts_line:
            names += [(word, "keyword") for word in keyword.kwlist if word not in _offered]
    wanted = [one for one in names if one[0].startswith("_") == question["is_private"] and len(one[0]) <= 100]
    return {"names": wanted[:MOST_NAMES], "is_all": len(wanted) <= MOST_NAMES}


# Descriptions


def _back(text):
    """Jedi has read another name for `numpy`."""
    return re.sub(rf"(?<!\w){_UNKNOWN}(?!\w)", "numpy", text)


def _short(text, most=MOST_TEXT):
    text = _back(" ".join(text.split()))
    # The marks of reStructuredText
    text = re.sub(r":\w+:`([^`]*)`", r"\1", text).replace("``", "").replace("`", "")
    return text if len(text) <= most else text[: most - 1].rstrip() + "…"


def _summary(doc):
    """The first paragraph that is not the signature again."""
    if not isinstance(doc, str):
        return ""
    is_note = False
    for part in re.split(r"\n[^\S\n]*\n+", inspect.cleandoc(doc[:20_000])):
        # The text of a mark such as `.. deprecated:: 1.6` is farther in
        is_note = part.startswith(".. ") or (is_note and part.startswith(" "))
        if is_note:
            continue
        # The lines around a heading, and marks such as `.. _label:`
        part = re.sub(r"^[=\-~*#]{3,}$", "", part, flags=re.MULTILINE)
        if part.strip() not in ("", "Explanation") and not re.match(r"[\w.]+\(.*", part):
            return _short(part)
    return ""


def _about_arguments(doc):
    """What a docstring says about each argument, as NumPy writes it, and in lines such as `x: The first value`."""
    if not isinstance(doc, str):
        return {}
    lines = inspect.cleandoc(doc[:50_000]).split("\n")
    found = {}
    for index, line in enumerate(lines):
        match = re.match(r"\s*:?(?:param\s+)?(\*{0,2}\w+(?:, \w+)*)\s?:(?:\s+(.*))?$", line)
        if not match:
            continue
        depth = len(line) - len(line.lstrip())
        inside = []
        for later in lines[index + 1 :]:
            if later.strip() and len(later) - len(later.lstrip()) <= depth:
                break
            if not later.strip() and inside:
                break
            inside.append(later)
        # The first sentence. The help stands above the line that one writes, and must not cover much
        text = re.split(r"(?<=[^.]\.)\s+(?=[A-Z])", _short(" ".join(inside) if inside else match[2] or "", 1000))[0]
        text = _short(text, 200)
        for name in match[1].split(", "):
            found.setdefault(name.lstrip("*"), text)
    return found


_PLACES = {
    inspect.Parameter.VAR_POSITIONAL: "many", inspect.Parameter.KEYWORD_ONLY: "named", inspect.Parameter.VAR_KEYWORD: "others",
}


def _default(value):
    text = "…" if type(value).__repr__ is object.__repr__ else repr(value)
    return "…" if text.startswith("<") or len(text) > 30 else text


def _arguments(value):
    """The arguments of something that we imported, or None when Python does not know them."""
    if not callable(value):
        return None
    try:
        parameters = inspect.signature(value).parameters.values()
    except (TypeError, ValueError):
        return None
    about = _about_arguments(value.__doc__)
    stars = {"many": "*", "others": "**"}
    result = []
    for one in list(parameters)[:50]:
        place = _PLACES.get(one.kind, "any")
        label = stars.get(place, "") + one.name + ("" if one.default is one.empty else f"={_default(one.default)}")
        result.append({"name": one.name, "label": label, "place": place, "about": about.get(one.name, "")})
    return result


def _read_arguments(signature, doc):
    """The same for what Jedi found in the text."""
    about = _about_arguments(doc)
    return [
        {
            "name": one.name[:100], "label": _short(one.to_string(), 60), "place": _PLACES.get(one.kind, "any"),
            "about": about.get(one.name, ""),
        }
        for one in signature.params[:50]
    ]


_AFTER_STAR = {"**": "others", "*": "many"}


def _listed_arguments(value):
    """Those of a package, as `_arguments` gives them."""
    found = value.arguments()
    if not isinstance(found, list):
        return None
    result, place = [], "any"
    for one in found:
        if one == "*":
            place = "named"
            continue
        label, _, about = one.partition("\t")
        stars = re.match(r"\*{0,2}", label)[0]
        result.append({"name": re.match(r"\w*", label[len(stars) :])[0], "label": label, "place": _AFTER_STAR.get(stars, place), "about": about})
        if stars == "*":
            place = "named"
    return result


def _describe_listed(name, value):
    arguments = value.arguments()
    is_text = isinstance(arguments, str)
    return {"title": arguments if is_text else name, "arguments": _listed_arguments(value), "about": value.about()}


def _describe(name, value, exact="all"):
    if isinstance(value, _packages.Listed):
        return _describe_listed(name, value)
    doc = getattr(value, "__doc__", None)
    if isinstance(value, (ModuleType, type)) or callable(value):
        first = re.match(r"\s*([\w.]+\([^\n]*)", doc) if isinstance(doc, str) else None
        arguments = _arguments(value)
        title = _short(first[1], 200) if arguments is None and first else name
        return {"title": title, "arguments": arguments, "about": _summary(doc)}
    if isinstance(value, np.ndarray):
        text = f"array, {' × '.join(map(str, value.shape))}" if exact != "type" else "array"
    else:
        text = type(value).__name__
    if isinstance(value, (int, float)) and (exact == "all" or (exact == "shape" and name.split(".")[-1] in ("ndim", "size"))):
        text += f", {value!r}"
    return {"title": name, "arguments": None, "about": text}


def _describe_read(one):
    """The same for a name that Jedi found."""
    if one.type == "keyword":
        return None
    doc = one.docstring(raw=True)
    signatures = one.get_signatures() if one.type in ("function", "class") else []
    arguments = _read_arguments(signatures[0], doc) if signatures else None
    if arguments is None and one.type not in ("module", "class", "function"):
        types = {found.name for found in one.infer()}
        return {"title": _short(one.name, 100), "arguments": None, "about": ", ".join(sorted(types))[:100]} if types else None
    return {"title": _short(one.name, 100), "arguments": arguments, "about": _summary(doc)}


def _item(question):
    """One name of the last list."""
    name = question["name"]
    value = _offered.get(name)
    if value is None:
        return None
    return _describe_read(value) if hasattr(value, "docstring") and hasattr(value, "infer") else _describe(name, value, _exact)


def _call(question):
    """What the call needs whose bracket ends at the place."""
    known = _Known(question)
    chain, value, _ = _found(known, _before(question).removesuffix("(").rstrip())
    if isinstance(value, _packages.Listed):
        return _describe(chain, value) if value.is_callable else None
    if value is not _missing:
        return _describe(chain, value, known.exact) if callable(value) else None
    signatures = known.jedi(question["line"], question["column"]).get_signatures(question["line"], question["column"])
    if not signatures:
        return None
    doc = signatures[0].docstring(raw=True)
    return {"title": _short(signatures[0].name, 100), "arguments": _read_arguments(signatures[0], doc), "about": _summary(doc)}


def _about(question):
    """What the name means that ends at the place."""
    known = _Known(question)
    chain, value, is_name = _found(known, _before(question))
    if is_name and chain in known.about and not known.is_changed(chain):
        return {"title": chain, "arguments": None, "about": known.about[chain]}
    if value is not _missing:
        return _describe(chain, value, known.exact)
    found = known.jedi(question["line"], question["column"]).help(question["line"], question["column"])
    return _describe_read(found[0]) if found else None


# Mistakes


def _is_deep(code):
    """Thousands of signs in one formula, or of `elif`, are more than the stack of a browser holds, and Python would end."""
    parts = re.split(r"[,;:=]|\n(?=\S)", code)
    return code.count("elif") > MOST_DEPTH or any(len(re.findall(r"[-+*/.~%@&|^<>]|\b(?:not|and|or|if)\b", part)) > MOST_DEPTH for part in parts)


def _check(question):
    """The mistake that stops Python from reading the code, or else the names that nobody has defined."""
    code = question["code"]
    if _is_deep(code):
        return {"problem": None, "unknown": []}
    try:
        tree = ast.parse(code)
        compile(code, "<code>", "exec", dont_inherit=True)
    except SyntaxError as problem:
        line = problem.lineno or 1
        end = problem.end_offset if problem.end_lineno == line else None
        place = {"line": line, "from": max(0, (problem.offset or 1) - 1), "to": max(0, (end or 0) - 1)}
        return {"problem": {**place, "text": f"{type(problem).__name__}: {problem.msg}"[:MOST_TEXT]}, "unknown": []}
    except (ValueError, RecursionError, MemoryError):
        return {"problem": None, "unknown": []}
    return {"problem": None, "unknown": _unknown(tree, code, {one["name"] for one in question["names"]})}


def _unknown(tree, code, given):
    """Names that are used and defined nowhere, not even in another function. So a hint is seldom wrong."""
    known = {*given, *yudimath.__all__, *_frame.NAMES, *dir(builtins), "np", "math"}
    used = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Name):
            if isinstance(node.ctx, ast.Load):
                used.append(node)
            else:
                known.add(node.id)
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.TypeVar, ast.ParamSpec, ast.TypeVarTuple)):
            known.add(node.name)
        elif isinstance(node, ast.arg):
            known.add(node.arg)
        elif isinstance(node, ast.alias):
            if node.name == "*":
                return []
            known.add(node.asname or node.name.split(".")[0])
        elif isinstance(node, (ast.ExceptHandler, ast.MatchAs, ast.MatchStar)):
            known.add(node.name)
        elif isinstance(node, ast.MatchMapping):
            known.add(node.rest)
    if any(node.id in ("exec", "eval", "globals", "locals", "vars") for node in used):
        return []
    lines = code.split("\n")
    marks = []
    for node in used:
        if node.id in known or node.id.startswith("__") or len(marks) == MOST_MARKS:
            continue
        # Python counts bytes here
        start = len(lines[node.lineno - 1].encode()[: node.col_offset].decode())
        hint = _run._hint(node.id, dict.fromkeys(known - {None}))
        text = f"The name {node.id[:60]} is not defined here" + (f". {hint}" if hint else "")
        marks.append({"line": node.lineno, "from": start, "to": start + len(node.id), "text": text[:MOST_TEXT]})
    return marks


def _read_types(path):
    """What Jedi knows about Python itself is in such files, and nearly every question needs them."""
    state = jedi.Interpreter("", [{}])._inference_state
    typeshed.parse_stub_module(state, FileIO(str(typeshed.TYPESHED_PATH.joinpath("stdlib", "3", *path.split("/")))))


_EXAMPLE = {
    "code": "a = np.array([1])\ndef f(x):\n    return [x]\nb = a @ a\nf(1).\nb.\nf(",
    "names": [{"name": "a", "about": "array, 2 × 2", "like": {"type": "ndarray", "shape": [2, 2]}}], "is_private": False,
}

#: Each one is short, because a run can have to wait for the end of it
_STEPS = (
    *(functools.partial(_read_types, path) for path in ("builtins.pyi", "typing.pyi", "collections/__init__.pyi", "types.pyi")),
    lambda: _complete({"code": "f = 1\nf.", "names": [], "is_private": False, "line": 2, "column": 2}),
    lambda: _complete({**_EXAMPLE, "line": 5, "column": 5}),
    lambda: _complete({**_EXAMPLE, "line": 6, "column": 2}),
    lambda: _call({**_EXAMPLE, "line": 7, "column": 2}),
    lambda: _about({**_EXAMPLE, "line": 2, "column": 5}),
    lambda: [_import(f"numpy.{name}") for name in _NUMPY_PARTS],
)


def add_package(root, text):
    """What there is to say about a package. The code of somebody imports it now."""
    _packages.add(root, text)


def prepare(step):
    """Makes the first question quick. Says whether another step is left."""
    _STEPS[step]()
    return step + 1 < len(_STEPS)


_ANSWERS = {"complete": _complete, "item": _item, "call": _call, "about": _about, "check": _check}
