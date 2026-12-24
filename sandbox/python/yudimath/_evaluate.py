"""Calculates the values of a function that the user wants to plot, for many inputs at once."""

import numpy as np

from . import _host
from ._formula import compile_formula

#: Inputs for one call. More are split, which also keeps the numbers in the cache of the processor
CAPACITY = 1 << 16

#: JavaScript writes the inputs here and reads the values there, so nothing is converted
INPUTS = np.zeros((3, CAPACITY))
OUTPUTS = np.zeros((3, CAPACITY))


def function_of(formula, variables, name):
    """The function that the user gave, or one that calculates their text."""
    if callable(formula):
        return formula
    if isinstance(formula, str):
        return compile_formula(formula, variables, _host.parameters())
    kind = type(formula).__name__
    raise TypeError(f"{name}() needs a function or a formula as text, for example 'x**2', not {kind}")


def values_at(values, *inputs):
    """The values of a function for arrays of inputs, as one row for each output. It raises what the function raised."""
    count = len(inputs[0])
    result = np.empty((values.outputs, count))
    for start in range(0, count, CAPACITY):
        size = min(CAPACITY, count - start)
        for row, numbers in zip(INPUTS, inputs):
            row[:size] = numbers[start : start + size]
        if not values.fill(size):
            raise values.error
        result[:, start : start + size] = OUTPUTS[: values.outputs, :size]
    return result


class Values:
    """A function with its number of variables and values.

    The function is called with whole arrays. Some functions cannot work with them, such as
    ``lambda x: math.sin(x)`` or one with ``if x > 0``. Those are called for each number.
    """

    def __init__(self, function, variables, outputs, name):
        self.function = function
        self.variables = variables
        self.outputs = outputs
        self.name = name
        self.one_by_one = False
        self.checked = False
        #: What the function raised. It stops the run
        self.error = None
        #: Why there was no value for some inputs, such as "division by zero"
        self.problem = None

    def fill(self, count):
        """Reads `count` inputs and writes the values. Gives False when the function has an error."""
        try:
            with np.errstate(all="ignore"):
                if self.one_by_one or not self._fill_at_once(count):
                    self.one_by_one = True
                    self._fill_one_by_one(count)
            return True
        except BaseException as error:  # SystemExit too: nothing may skip the code that called us
            self.error = error
            return False

    def _fill_at_once(self, count):
        try:
            # Copies, because the function may change its arguments
            rows = self._rows(self.function(*(row[:count].copy() for row in INPUTS[: self.variables])), count)
        except Exception:
            return False
        if not self.checked:
            self.checked = True
            if not self._agrees(rows, count):
                return False
        for target, row in zip(OUTPUTS, rows):
            target[:count] = row
        return True

    def _agrees(self, rows, count):
        """Compares with calls for single numbers. ``np.linalg.norm([x, 1])`` means something else for arrays."""
        for index in {count // 7, count // 2, count * 6 // 7}:
            try:
                single = self._rows(self.function(*INPUTS[: self.variables, index]), 1)
            except Exception:
                return True
            for row, value in zip(rows, single):
                many = row[index] if row.ndim else row
                one = value[0] if value.ndim else value
                if np.isfinite(many) != np.isfinite(one):
                    return False
                if np.isfinite(one) and abs(many - one) > 1e-6 * max(abs(many), abs(one)) + 1e-9:
                    return False
        return True

    def _fill_one_by_one(self, count):
        for index, numbers in enumerate(INPUTS[: self.variables, :count].T):
            try:
                rows = self._rows(self.function(*numbers), 1)
                for target, row in zip(OUTPUTS, rows):
                    target[index] = row.item()
            except (ArithmeticError, ValueError) as error:
                OUTPUTS[: self.outputs, index] = np.nan
                self.problem = self.problem or str(error)

    def _rows(self, result, count):
        if self.outputs == 1:
            return [self._row(result, count)]
        try:
            size = len(result)
        except TypeError:
            size = 1
        if size != self.outputs:
            raise TypeError(f"{self.name}() needs a function that returns {self.outputs} values, but it returned {size}")
        return [self._row(part, count) for part in result]

    def _row(self, values, count):
        if values is None:
            raise TypeError(f"{self.name}() needs numbers, but the function returned None. Does it have a return?")
        row = np.asarray(values)
        if row.dtype != np.float64:
            if np.iscomplexobj(row):
                if np.any(row.imag != 0):
                    raise TypeError(
                        f"{self.name}() needs real numbers, but the function returned complex ones. "
                        "Use np.real() or np.abs()"
                    )
                row = row.real
            try:
                row = row.astype(np.float64)
            except (TypeError, ValueError):
                kind = type(values).__name__
                raise TypeError(f"{self.name}() needs numbers, but the function returned {kind}") from None
        if row.shape == (count,) or row.ndim == 0:
            return row
        if row.size == 1:
            return row.reshape(())
        if row.size == count:
            return row.reshape(count)
        raise TypeError(f"{self.name}() needs one number for each input, but the function returned the shape {row.shape}")
