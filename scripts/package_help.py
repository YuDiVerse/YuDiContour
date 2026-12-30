"""Writes what the editor says about a large package: its names, their arguments, the first paragraph of their
descriptions, and what a call gives. Runs in Pyodide, see package-help.ts, so the versions are those of the visitors.

The result is an object of JSON, which sandbox/editor/_packages.py reads:

- `modules`: for each module what it is about, and its names with the number of a thing
- `types`: for each class its name, what it is about, its arguments, the classes that it comes from, and its own names
- `things`: `["f", about, arguments, result]`, `["c", type]`, `["v", type, about]` or `["m", module]`

Arguments are a list of texts, each with the argument, a tab and what it means, and a `*` before those that need
their name. They are one text such as `erf(z)` when Python does not know them. A result is a type, `self` or nothing.
"""

import ast
import builtins
import importlib
import inspect
import json
import pkgutil
import re
import sys
import warnings
from types import ModuleType

import numpy as np

from yudimath import _help

warnings.simplefilter("ignore")

#: Parts that are not for people who draw
_SKIPPED = {
    "tests", "testing", "conftest", "setup", "externals", "compat", "core", "deprecated", "release", "this", "galgebra", "interactive",
    "parsing", "codegen", "utils", "util", "errors", "arrays", "tseries", "libs", "experimental", "assumptions", "strategies", "unify",
    "multipledispatch", "sandbox", "benchmarks", "printing", "diffgeom", "categories", "holonomic", "crypto", "liealgebras", "tensor",
    "misc", "version", "external", "algorithms", "utilities", "sampling", "handlers", "intervalmath", "backends", "pygletplot", "agca", "clipboard",
}

#: Most functions of SymPy do not say what they give. These are calculated here, and the last call gets the type of its result
_EXAMPLES = {
    "sympy": (
        "from sympy import *\nx, y = symbols('x y')\nf = Function('f')\ne = sin(x) + x**2\nM = Matrix([[1, 2], [3, 5]])",
        """symbols('x') diff(e, x) integrate(e, x) limit(sin(x)/x, x, 0) series(sin(x), x) simplify(e) expand(e) factor(x**2 - 1) apart(1/(x**2 - 1)) cancel(e)
        together(e) collect(e, x) nsimplify(e) sympify('x + 1') parse_expr('x + 1') trigsimp(e) powsimp(e) radsimp(e) ratsimp(e) logcombine(e) expand_trig(e)
        expand_log(e) solve(x**2 - 1, x) solveset(x**2 - 1, x) linsolve([x + y, x - y], [x, y]) nonlinsolve([x*y], [x, y]) dsolve(f(x).diff(x) - f(x))
        nsolve(x**2 - 2, x, 1) roots(x**2 - 1) summation(x, (x, 1, 3)) product(x, (x, 1, 3)) latex(e) pretty(e) lambdify(x, e) Poly(x**2) eye(2) zeros(2) ones(2) diag(1, 2)
        hessian(e, [x]) wronskian([x, x**2], x) gcd(x, x) lcm(x, x) degree(x**2) factorint(12) isprime(5) primerange(1, 5) sqrt(x) root(x, 3) Rational(1, 2) S(1) fourier_series(x) discriminant(x**2)
        e.diff(x) e.integrate(x) e.limit(x, 0) e.series(x) e.simplify() e.expand() e.factor() e.subs(x, 1) e.evalf() e.n() e.doit() e.replace(sin, cos) e.xreplace({x: y}) e.rewrite(exp)
        e.as_real_imag() e.cancel() e.together() e.collect(x) e.trigsimp() e.powsimp() e.nsimplify() e.coeff(x) e.as_coefficients_dict() e.atoms() e.has(x) e.args e.free_symbols
        e.conjugate() e.removeO() e.is_constant() e.lseries(x) e.as_poly() N(e) det(M) divisors(12) Poly(x**2).coeffs() Poly(x**2).degree() Poly(x**2).as_expr() Poly(x**2).all_coeffs() Integral(x, x).doit() Sum(x, (x, 1, 3)).doit()
        M.det() M.inv() M.transpose() M.T M.H M.C M.eigenvals() M.eigenvects() M.diagonalize() M.rref() M.rank() M.trace() M.nullspace() M.columnspace() M.charpoly() M.applyfunc(sin) M.subs(x, 1)
        M.row(0) M.col(0) M.norm() M.simplify() M.jordan_form() M.LUdecomposition() M.QRdecomposition() M.tolist() M.evalf() M.diff(x) M.copy() M.adjugate() M.shape
        solveset(sin(x), x) solveset(x > 1, x, S.Reals) solve([x + y - 1, x - y], [x, y]) M.exp() M.solve(Matrix([1, 2]))""",
    ),
    "pandas": (
        "import pandas as pd\ndf = pd.DataFrame({'a': [1, 2], 'b': [3.0, 4.0]})\ns = df['a']\ng = df.groupby('a')",
        """df.columns df.index df.T df.values df.dtypes df.shape df.mean() df.sum() df.min() df.max() df.median() df.std() df.var() df.count() df.nunique() df.corr() df.describe()
        df.apply(sum) df.agg('sum') df.to_dict() df.to_numpy() df.isna() df.idxmax() df.idxmin() df.cumsum() df.quantile() df.value_counts() df.sort_values('a') df.loc df.iloc
        s.index s.values s.shape s.dtype s.unique() s.value_counts() s.to_numpy() s.to_dict() s.tolist() s.apply(abs) s.map(abs) s.cumsum() s.describe() s.mode() s.sort_values()
        df.rolling(2) s.rolling(2) s.mean() s.sum() s.std() s.max() s.min() s.isna() s.quantile() s.to_list() g['b'].sum() g['b'].mean() g['b'].count() g['b'].agg('sum')
        g.max() g.min() g.first() g.last() g.median() g.std() g.describe() g['b'].max() g['b'].min() g.mean() g.sum() g.size() g.count() g.agg('sum') pd.concat([df, df]) pd.to_datetime(s) pd.to_numeric(s) pd.date_range('2020', periods=2) pd.get_dummies(s) pd.cut(s, 2)
        df.apply(lambda one: one * 2) df.agg(['sum', 'mean']) s.agg(['sum', 'mean']) s.agg('sum') g['b'].agg(['sum', 'mean']) pd.to_datetime('2020') pd.to_numeric('1') s.quantile([0.1, 0.9])
        df.quantile([0.1, 0.9]) pd.Series(['x']).unique() pd.Series(['x']).values pd.cut([1, 2], 2)""",
    ),
    "scipy": (
        "import numpy as np\nfrom scipy import stats, integrate, optimize, spatial\na = np.arange(9.0)\nd = stats.norm(0, 1)\np = stats.poisson(2)",
        """d.rvs(3) d.pdf(a) d.cdf(a) d.ppf(0.5) d.mean() d.std() d.var() d.sf(a) d.entropy() stats.multivariate_normal([0, 0]) stats.multivariate_normal([0, 0]).pdf([0, 0]) stats.gaussian_kde(a).evaluate(a) d.interval(0.9) p.rvs(3) p.pmf(a) p.cdf(a) stats.norm.pdf(a) stats.norm.cdf(a) stats.norm.ppf(a) stats.norm.fit(a) stats.poisson.pmf(a, 2)
        stats.norm.rvs(size=3) stats.zscore(a) integrate.odeint(lambda v, t: v, 1, a) integrate.quad(lambda t: t, 0, 1) integrate.simpson(a) integrate.trapezoid(a)
        spatial.distance.pdist(np.eye(3)) spatial.distance.cdist(np.eye(3), np.eye(3))""",
    ),
}
#: More exact types than these would only be right for the example
_WIDE = {"sympy": ("Expr",)}

_BUILTIN = ("int", "float", "bool", "complex", "str", "list", "tuple", "dict", "set")


def _read(value, name):
    """Some names say only that they need something else first."""
    try:
        return getattr(value, name, None)
    except Exception:
        return None


class _Maker:
    def __init__(self, root):
        self.root = root
        self.modules, self.types, self.things, self.numbers = {}, {}, [], {}
        self.by_name = {}
        #: What the examples have shown, by the function, or by the class and the name of a method
        self.results = {}

    def is_own(self, value):
        module = getattr(value, "__module__", None)
        return isinstance(module, str) and module.split(".")[0] == self.root

    def add(self, thing):
        text = json.dumps(thing)
        if text not in self.numbers:
            self.numbers[text] = len(self.things)
            self.things.append(thing)
        return self.numbers[text]

    # Modules

    def find_modules(self, name):
        try:
            module = importlib.import_module(name)
        except Exception:
            return {}
        if "meant for public use" in (module.__doc__ or "") or "deprecated" in (module.__doc__ or "")[:300]:
            return {}
        found = {name: module}
        depth = name.count(".")
        if hasattr(module, "__path__") and depth < 2:
            for one in pkgutil.iter_modules(module.__path__):
                if one.name[0] != "_" and one.name not in _SKIPPED and (one.ispkg or (depth == 0 and self.root != "pandas")):
                    found.update(self.find_modules(f"{name}.{one.name}"))
        return found

    def add_module(self, name, module, all_modules):
        names = {}
        for one in getattr(module, "__all__", None) or [one for one in vars(module) if one[0] != "_"]:
            value = _read(module, one)
            if value is None or isinstance(value, ModuleType) or one[0] == "_" or len(one) > 100:
                continue
            if self.is_own(value) or self.is_own(type(value)) or (hasattr(module, "__all__") and name != self.root):
                names[one] = self.thing_of(value)
        for one in all_modules:
            # `sympy.simplify` is a module too, but `simplify` is the function after `import sympy`
            if one.rpartition(".")[0] == name and one.rpartition(".")[2] not in names:
                names[one.rpartition(".")[2]] = self.add(["m", one])
        self.modules[name] = [_help._summary(module.__doc__), dict(sorted(names.items()))]

    # What is in them

    def arguments(self, value, is_method=False):
        found = _help._arguments(value)
        doc = value.__doc__ if isinstance(value.__doc__, str) else ""
        if found is None:
            first = re.match(r"\s*([\w.]+\([^\n]*\))", doc)
            return first[1][:200] if first else None
        if is_method and found and found[0]["name"] in ("self", "cls") and found[0]["place"] == "any":
            found = found[1:]
        result, needs_star = [], True
        for one in found:
            if one["place"] == "many":
                needs_star = False
            elif one["place"] == "named" and needs_star:
                result.append("*")
                needs_star = False
            result.append(f"{one['label']}\t{one['about']}" if one["about"] else one["label"])
        return result

    def type_named(self, text, own):
        """The type that a description or an annotation means, or an empty text, also when it can be one of several."""
        words = [word.split(".")[-1] for word in re.findall(r"[A-Za-z_][\w.]*", re.sub(r"\[[^\]]*\]", "", text or ""))]
        if {"Iterable", "Iterator", "Generator", "sparse", "Hashable"} & {*words} or len({"DataFrame", "Series", "scalar"} & {*words}) > 1:
            return ""
        found = []
        for word in words:
            if word in ("Self", "self"):
                found.append("self" if own else "")
            elif word in ("ndarray", "NDArray", "array", "array_like"):
                found.append("ndarray")
            elif word in _BUILTIN:
                found.append(word)
            elif word in self.by_name:
                found.append(self.by_name[word])
        found = list(dict.fromkeys(found))
        is_table = found and isinstance(found[0], type) and found[0].__name__ == "DataFrame"
        if len(found) != 1 and not is_table:
            return ""
        return found[0] if isinstance(found[0], str) else self.type_of(found[0])

    def result(self, value, own, name=""):
        """What a call gives."""
        try:
            key = (own, name) if (own, name) in self.results else value
            if key in self.results:
                kind = self.results[key]
                return self.type_of(kind) if self.is_own(kind) else kind.__name__ if kind.__name__ in (*_BUILTIN, "ndarray") else ""
        except TypeError:
            # Without a hash
            pass
        try:
            annotation = inspect.signature(value).return_annotation
        except (TypeError, ValueError):
            annotation = inspect.Signature.empty
        if annotation is not inspect.Signature.empty and annotation is not None:
            found = self.type_named(annotation if isinstance(annotation, str) else getattr(annotation, "__name__", str(annotation)), own)
            if found or self.root == "pandas":
                return found
        doc = inspect.cleandoc(value.__doc__) if isinstance(getattr(value, "__doc__", None), str) else ""
        match = re.search(r"^Returns\n-+\n([\s\S]*?)(?=\n\S[^\n]*\n---|\Z)", doc, re.MULTILINE)
        if not match:
            return ""
        first, *more = [line for line in match[1].split("\n") if line[:1].strip() and (" : " in line or line == match[1].split("\n")[0])] or [""]
        name, _, kind = first.partition(" : ")
        if kind and re.fullmatch(r"\w+(?:, \w+)+", name.strip()):
            return "tuple"
        if more:
            # A tuple, or the first one alone, because the others only come when one asks for them
            found = self.type_named(kind, own)
            return found if "." in found else ""
        if name.strip() == "self" or "self" in kind.split():
            return "self" if own else ""
        return self.type_named(kind.split(" of ")[0] or name, own)

    def thing_of(self, value, own=None, name=""):
        if isinstance(value, ModuleType):
            return self.add(["v", "", ""])
        if isinstance(value, type) and own and not isinstance(inspect.getattr_static(own, name, None), (type, staticmethod)):
            # `table.plot` and `texts.str` are values of this class
            return self.add(["v", self.type_of(value), ""]) if self.is_own(value) else self.add(["v", "", ""])
        if isinstance(value, type):
            return self.add(["c", self.type_of(value)]) if self.is_own(value) else self.add(["v", "", value.__name__])
        if isinstance(value, (property,)) or inspect.isdatadescriptor(value):
            get = getattr(value, "fget", None)
            result = self.result(get or value, own, name)
            return self.add(["v", result, _help._summary(value.__doc__)])
        if callable(value) and (inspect.isroutine(value) or not self.is_own(type(value)) or not type(value).__name__[0].isalpha()):
            return self.add(["f", _help._summary(value.__doc__), self.arguments(value, own is not None), self.result(value, own, name)])
        kind = self.type_of(type(value)) if self.is_own(type(value)) else type(value).__name__ if type(value).__name__ in _BUILTIN else ""
        doc = value.__doc__ if value.__doc__ != type(value).__doc__ else None
        if kind == "" and callable(value):
            return self.add(["f", _help._summary(value.__doc__), self.arguments(value), ""])
        return self.add(["v", kind, _help._summary(doc)])

    def type_of(self, kind):
        """The key of a class. It is what `_values.py` says about a value of a run."""
        key = f"{kind.__module__}.{kind.__qualname__}"
        if key in self.types:
            return key
        self.types[key] = entry = [kind.__name__, _help._summary(kind.__doc__), None, [], {}, ""]
        entry[2] = self.arguments(kind)
        for base in kind.__mro__[1:]:
            if self.is_own(base):
                entry[3].append(self.type_of(base))
        own = [one for one in vars(kind) if one[0] != "_" and len(one) <= 100]
        # A method of a class above can give something else here
        own += [key[1] for key in self.results if isinstance(key, tuple) and key[0] is kind and key[1] not in own]
        for name in own:
            try:
                value = getattr(kind, name)
            except Exception:
                continue
            entry[4][name] = self.thing_of(value, kind, name)
        for name, text, about in self.attributes(kind):
            if name not in entry[4] and not hasattr(kind, name):
                entry[4][name] = self.add(["v", self.type_named(text.split(" of ")[0], kind), about])
        if "__call__" in dir(kind) and callable(getattr(kind, "__call__", None)) and any("__call__" in vars(one) for one in kind.__mro__ if self.is_own(one)) or key == "sympy.core.function.Function":
            doc = kind.__call__ if any("__call__" in vars(one) for one in kind.__mro__[:-1]) else None
            entry[5] = self.add(["f", _help._summary(doc.__doc__) if doc else "", self.arguments(doc, True) if doc else ["*args"], self.called(kind)])
        return key

    def attributes(self, kind):
        """What a value has only later, such as `coef_` after `fit()`. Only the description of the class has them."""
        doc = inspect.cleandoc(kind.__doc__) if isinstance(kind.__doc__, str) else ""
        match = re.search(r"^Attributes\n-+\n([\s\S]*?)(?=\n\S[^\n]*\n---|\Z)", doc, re.MULTILINE)
        if not match:
            return
        about = _help._about_arguments(match[1])
        for line in match[1].split("\n"):
            if found := re.match(r"([A-Za-z]\w*(?:, [A-Za-z]\w*)*)\s*:\s*(.*)", line):
                for name in found[1].split(", "):
                    yield name, found[2], about.get(name, "")

    def called(self, kind):
        """What a value of this class gives when somebody calls it. `stats.norm(0, 1)` is a distribution with its numbers."""
        if self.root == "scipy":
            from scipy import stats
            for general, exact in ((stats.rv_continuous, stats.norm(0, 1)), (stats.rv_discrete, stats.poisson(1))):
                if issubclass(kind, general):
                    return self.type_of(type(exact))
        if kind.__module__ == "sympy.core.function":
            # `f = Function('f')`, and then `f(x)`
            from sympy import Expr
            return self.type_of(Expr)
        return self.result(kind.__call__, kind)

    def try_examples(self):
        """Before anything is described, because a class is described with what its methods give."""
        if self.root not in _EXAMPLES:
            return
        start, text = _EXAMPLES[self.root]
        names = {}
        exec(start, names)
        wide = [names[one] for one in _WIDE.get(self.root, ())]
        one = ""
        for part in text.split():
            one = f"{one} {part}".strip()
            try:
                node = ast.parse(one, mode="eval").body
            except SyntaxError:
                # The bracket closes later
                continue
            example, one = one, ""
            target = node.func if isinstance(node, ast.Call) else node
            try:
                value = eval(example, names)
            except Exception as problem:
                print(f"{example}: {problem}")
                continue
            if isinstance(target, ast.Attribute):
                owner = eval(ast.unparse(target.value), names)
                above = next((one for one in wide if isinstance(owner, one)), type(owner))
                called = getattr(owner, target.attr) if isinstance(owner, ModuleType) else (above, target.attr)
            else:
                called = names[target.id]
            if isinstance(called, type):
                continue
            kind = next((one for one in wide if isinstance(value, one) and example != "symbols('x')"), type(value))
            if isinstance(value, np.generic):
                # It has all that an array has, and the same function gives an array for an array
                kind = np.ndarray
            # Another example can give something else. Then nobody knows
            self.results[called] = kind if self.results.get(called, kind) is kind else type(None)

    def make(self):
        modules = self.find_modules(self.root)
        for module in modules.values():
            for name in getattr(module, "__all__", None) or dir(module):
                value = _read(module, name)
                if isinstance(value, type) and self.is_own(value):
                    self.by_name.setdefault(value.__name__, value)
        # Some classes are only met as a result
        for kind in self.hidden(modules):
            self.by_name.setdefault(kind.__name__, kind)
        self.try_examples()
        for name, module in modules.items():
            self.add_module(name, module, modules)
        return {"version": modules[self.root].__version__, "modules": self.modules, "types": self.types, "things": self.things}

    def hidden(self, modules):
        if self.root == "pandas":
            from pandas.api import typing
            return [one for one in vars(typing).values() if isinstance(one, type)]
        if self.root == "scipy":
            # `linregress` gives a `LinregressResult`, and no public module has it
            loaded = [module for name, module in sorted(sys.modules.items(), key=lambda one: "mstats" in one[0]) if name.startswith("scipy.")]
            return [one for module in loaded for one in list(vars(module).values()) if isinstance(one, type) and self.is_own(one) and one.__name__.endswith("Result")]
        if self.root == "sklearn":
            from sklearn.utils import Bunch
            return [Bunch]
        return []


def make(root):
    return json.dumps(_Maker(root).make(), ensure_ascii=False, separators=(",", ":"))
