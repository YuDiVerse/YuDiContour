"""What the editor says about SciPy, SymPy, pandas and scikit-learn, which are not loaded for a question.

`scripts/package_help.py` has written it into a file for each package, and says what the files contain. Such a file
comes when the code imports the package.
"""

import json

_packages = {}

_FUNCTION = "sympy.core.function.Function"

#: The types of Python and NumPy that a call can give. `_help.py` knows them
PLAIN = ("ndarray", "int", "float", "bool", "complex", "str", "list", "tuple", "dict", "set")


def add(root, text):
    _packages[root] = json.loads(text)


def module(name):
    """The module with this name, or None."""
    package = _packages.get(name.split(".")[0])
    return Listed(package, ["m", name]) if package and name in package["modules"] else None


def value_of(kind):
    """Something of this type, such as `pandas.DataFrame`, or None."""
    package = _packages.get(kind.split(".")[0])
    return Listed(package, ["v", kind, ""]) if package and kind in package["types"] else None


class Listed:
    """A module, a function, a class or a value of a package, as the file describes it."""

    def __init__(self, package, thing, owner=""):
        self.package = package
        self.thing = thing
        #: The type to which a method belongs, because it can give the same again
        self.owner = owner

    @property
    def sort(self):
        return {"m": "module", "f": "function", "c": "class", "v": "value"}[self.thing[0]]

    @property
    def type(self):
        """The type of a value, and an empty text for everything else."""
        return self.thing[1] if self.sort == "value" else ""

    @property
    def is_callable(self):
        return self.sort in ("function", "class") or self._call() is not None

    def is_a(self, kind):
        """Whether this is a value of the type or of one that comes from it."""
        return self.type == kind or kind in self._type()[3]

    def _type(self):
        """Of a class or a value: name, about, arguments, what it comes from, names, and what a call of a value does."""
        return self.package["types"].get(self.thing[1], ["", "", None, [], {}, ""]) if self.sort in ("class", "value") else ["", "", None, [], {}, ""]

    def _call(self):
        call = self._type()[5] if self.sort == "value" else ""
        return None if call == "" else self.package["things"][call]

    def _numbers(self):
        if self.sort == "module":
            return self.package["modules"][self.thing[1]][1]
        names = {}
        _, _, _, above, own, _ = self._type()
        for kind in reversed(above):
            names.update(self.package["types"][kind][4])
        return {**names, **own}

    def names(self):
        """All that it has, by name."""
        kind = self.thing[1] if self.sort in ("class", "value") else ""
        return {name: Listed(self.package, self.package["things"][number], kind) for name, number in self._numbers().items()}

    def step(self, name):
        """The part with this name, or None."""
        number = self._numbers().get(name)
        kind = self.thing[1] if self.sort in ("class", "value") else ""
        return None if number is None else Listed(self.package, self.package["things"][number], kind)

    def result(self):
        """The type of what a call gives, or an empty text."""
        if self.sort == "class":
            # `sin(0)` is 0 and `factorial(5)` is 120
            return "sympy.core.expr.Expr" if _FUNCTION in self._type()[3] else self.thing[1]
        if self.sort == "function":
            return self.owner if self.thing[3] == "self" else self.thing[3]
        call = self._call()
        return call[3] if call else ""

    def about(self):
        if self.sort == "module":
            return self.package["modules"][self.thing[1]][0]
        if self.sort == "function":
            return self.thing[1]
        if self.sort == "class":
            return self._type()[1]
        return self.thing[2] or self._type()[0] or self.thing[1]

    def arguments(self):
        """A list, a text such as `erf(z)`, or None. A value has them when somebody can call it."""
        if self.sort == "class":
            return self._type()[2]
        call = self.thing if self.sort == "function" else self._call()
        return call[2] if call else None
