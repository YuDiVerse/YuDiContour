"""Formulas that the user writes as text, such as ``'x**2 + sin(y)'``.

Python decides what an operator means, and only the names below have a meaning. A text is checked
before it is compiled, so a typing mistake is an error with a message and not an empty plot.
"""

import ast
import math
from functools import reduce
from types import CodeType, FunctionType

import numpy as np

_NUMPY_NAMES = (
    "sin cos tan arcsin arccos arctan arctan2 sinh cosh tanh arcsinh arccosh arctanh "
    "exp exp2 expm1 log log2 log10 log1p sqrt cbrt abs floor ceil trunc round sign "
    "minimum maximum hypot mod power where sinc heaviside deg2rad rad2deg square"
).split()

FUNCTIONS = {name: getattr(np, name) for name in _NUMPY_NAMES} | {
    "asin": np.arcsin,
    "acos": np.arccos,
    "atan": np.arctan,
    "atan2": np.arctan2,
    "asinh": np.arcsinh,
    "acosh": np.arccosh,
    "atanh": np.arctanh,
    "ln": np.log,
    "min": lambda *values: reduce(np.minimum, values),
    "max": lambda *values: reduce(np.maximum, values),
    "pow": np.power,
    "cot": lambda x: 1 / np.tan(x),
    "sec": lambda x: 1 / np.cos(x),
    "csc": lambda x: 1 / np.sin(x),
}
#: How many arguments a function takes, from the smallest to the largest number. For NumPy's own the array knows it
_ARGUMENTS = {"min": (2, 99), "max": (2, 99), "where": (3, 3), "round": (1, 2)}


def _arguments_of(name):
    count = getattr(FUNCTIONS[name], "nin", 1)
    return _ARGUMENTS.get(name, (count, count))


CONSTANTS = {"pi": math.pi, "e": math.e, "tau": math.tau, "inf": math.inf, "nan": math.nan}

_ALLOWED = (
    ast.Expression, ast.BinOp, ast.UnaryOp, ast.Compare, ast.Call, ast.Name, ast.Load, ast.Attribute, ast.Constant,
    ast.Add, ast.Sub, ast.Mult, ast.Div, ast.FloorDiv, ast.Mod, ast.Pow, ast.UAdd, ast.USub,
    ast.Lt, ast.LtE, ast.Gt, ast.GtE, ast.Eq, ast.NotEq, ast.BitAnd, ast.BitOr, ast.Invert,
    ast.IfExp, ast.BoolOp, ast.And, ast.Or, ast.Not,
)  # fmt: skip


class FormulaError(ValueError):
    """A formula that cannot be read."""


def compile_formula(text, variables, parameters, hint=None):
    """Gives a function of the variables. The parameters are the sliders of the frame. `hint` helps with a name that is not known."""

    def fail(problem, node=None):
        place = f"\n  {text}\n  {' ' * node.col_offset}^" if node is not None and "\n" not in text else ""
        raise FormulaError(f"The formula {text[:80]!r} {problem}{place}") from None

    if not text.strip():
        fail("is empty")
    try:
        # A leading space would be an indentation error
        text = text.strip()
        tree = ast.parse(text, "<formula>", "eval")
    except SyntaxError as error:
        if "=" in text.replace("==", "").replace("<=", "").replace(">=", "").replace("!=", ""):
            fail("has an equals sign. Bring everything to one side: write 'x**2 + y**2 - 4' for x**2 + y**2 = 4")
        error.col_offset = max(0, (error.offset or 1) - 1)
        fail(f"cannot be read: {error.msg}", error)
    except (RecursionError, MemoryError, ValueError):
        fail("is too long")

    known = {**CONSTANTS, **parameters}
    for node in ast.walk(tree):
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.BitXor):
            fail("has a ^. Write ** for a power", node.right)
        if not isinstance(node, _ALLOWED):
            fail("has a part that is not allowed in a formula. Use a function: lambda x: ...",
                 node if hasattr(node, "col_offset") else None)
        if isinstance(node, ast.Constant) and type(node.value) not in (int, float):
            fail("can only have real numbers", node)
        if isinstance(node, ast.Call) and node.keywords:
            fail("cannot have named arguments", node)
        if isinstance(node, ast.Name) and node.id not in (*variables, "np", "math"):
            if node.id not in known and node.id not in FUNCTIONS:
                fail(f"uses {node.id!r}, which is not a variable, a parameter or a known function{f'. {hint}' if hint else ''}", node)

    def resolve(node):
        """Replaces `np.sin` and `math.sin` by `sin`, and sees that functions are called and numbers are not."""
        for field, child in ast.iter_fields(node):
            children = child if isinstance(child, list) else [child]
            for index, one in enumerate(children):
                if not isinstance(one, ast.AST):
                    continue
                if isinstance(one, ast.Attribute):
                    if not (isinstance(one.value, ast.Name) and one.value.id in ("np", "math")):
                        fail("has a dot that is not part of np. or math.", one)
                    if one.attr not in FUNCTIONS and one.attr not in CONSTANTS:
                        fail(f"uses {one.value.id}.{one.attr}, which is not known in a formula", one)
                    name = ast.copy_location(ast.Name(one.attr, ast.Load()), one)
                    if isinstance(child, list):
                        child[index] = name
                    else:
                        setattr(node, field, name)
                    one = name
                is_called = isinstance(node, ast.Call) and field == "func"
                if is_called and not isinstance(one, ast.Name):
                    fail("calls something that is not a function", one)
                if isinstance(one, ast.Name):
                    if one.id in ("np", "math"):
                        fail(f"uses {one.id} without a function", one)
                    is_function = one.id in FUNCTIONS and one.id not in variables and one.id not in parameters
                    if is_called and not is_function:
                        fail(f"calls {one.id}, which is not a function. Write * to multiply", one)
                    if is_called and is_function:
                        # NumPy would take one more argument as the place for its result
                        least, most = _arguments_of(one.id)
                        if not least <= len(node.args) <= most:
                            wanted = f"{least}" if least == most else f"at least {least}" if most == 99 else f"{least} to {most}"
                            fail(f"calls {one.id} with {len(node.args)} arguments, and it takes {wanted}", one)
                    if is_function and not is_called:
                        fail(f"uses the function {one.id} without its argument", one)
                resolve(one)

    resolve(tree)
    arguments = ast.arguments([], [ast.arg(name) for name in variables], None, [], [], None, [])
    function = ast.Expression(ast.fix_missing_locations(ast.Lambda(arguments, tree.body, lineno=1, col_offset=0)))
    code = next(part for part in compile(function, "<formula>", "eval").co_consts if isinstance(part, CodeType))
    # Without the builtins, so the function has only these names
    return FunctionType(code, {"__builtins__": {}, **FUNCTIONS, **known})
