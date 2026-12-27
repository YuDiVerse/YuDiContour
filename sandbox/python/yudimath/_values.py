"""Describes what a run has left in its variables, for the editor. The values themselves stay here."""

from types import ModuleType

import numpy as np

MOST_NAMES = 200
#: Types and modules whose members are listed
MOST_LISTS = 20
MOST_MEMBERS = 1000
#: The type of an array can have a long name, and the app refuses what is longer than 200
MOST_ABOUT = 100

_COUNTED = {str: "character", bytes: "byte", list: "item", tuple: "item", dict: "item", set: "item", frozenset: "item"}
_NUMBERS = (bool, int, float, complex, np.float64, np.int64, np.bool_)
_LARGE = ("scipy", "sympy", "pandas", "sklearn")


def _count(number, word):
    return f"{number} {word}" if number == 1 else f"{number} {word}s"


def _of_array(value):
    text = f"array, {' × '.join(map(str, value.shape))}" if value.ndim > 1 else f"array, {_count(value.size, 'value')}" if value.ndim else "array, one value"
    return text if value.dtype in (np.float64, np.int64) else f"{text}, {value.dtype}"


def _members(value):
    """`diff()` for a function, and `pi` for everything else."""
    names = [name for name in dir(value) if not name.startswith("_") and len(name) <= 100][:MOST_MEMBERS]
    # Not of the value, because a property could calculate for a long time
    owner = value if isinstance(value, ModuleType) else type(value)
    return [f"{name}()" if callable(getattr(owner, name, None)) else name for name in names]


def describe(variables, before):
    """The names that the code has made. Members come apart from them, because many values can share a type."""
    names, members = [], {}
    for name, value in variables.items():
        # `globals()[5] = 1` is possible
        if type(name) is not str or name.startswith("_") or len(name) > 100 or before.get(name) is value:
            continue
        if len(names) == MOST_NAMES:
            break
        try:
            one = _describe(value, members)
        except Exception:
            # Values can have code of the user, and that can fail. The run went well anyway
            continue
        if one:
            names.append({"name": name, **one, "about": one["about"][:MOST_ABOUT]})
    return {"names": names, "members": members}


def _describe(value, members):
    kind = type(value)
    if kind is np.ndarray:
        return {"about": _of_array(value), "like": {"type": "ndarray", "shape": value.shape}}
    if kind in _NUMBERS:
        text = repr(value.item() if isinstance(value, np.generic) else value)
        return {"about": f"{kind.__name__}, {text[:40]}", "like": {"type": kind.__name__}}
    if kind in _COUNTED:
        return {"about": f"{kind.__name__}, {_count(len(value), _COUNTED[kind])}", "like": {"type": kind.__name__}}
    owner = value.__name__ if kind is ModuleType else kind.__module__
    if owner.split(".")[0] not in _LARGE and not isinstance(value, np.random.Generator):
        # The text says what it is, and Jedi reads that
        return None
    key = owner if kind is ModuleType else f"{owner}.{kind.__name__}"
    if key not in members:
        if len(members) == MOST_LISTS:
            return None
        members[key] = _members(value)
    shape = getattr(value, "shape", None) if owner.startswith("pandas") else None
    size = f", {' × '.join(map(str, shape))}" if isinstance(shape, tuple) else ""
    return {"about": f"module {key}" if kind is ModuleType else f"{kind.__name__}{size}", "members": key}
