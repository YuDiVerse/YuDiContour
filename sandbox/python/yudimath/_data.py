"""Tables of data: those of the board and the ones that everybody has."""

import json

import _yudimath_host
import numpy as np

from ._columns import left_out


class Table(dict):
    """Columns by their names. A column of numbers is an array with `nan` where a value is missing, and a column of texts has '' there."""

    def __init__(self, name, columns):
        super().__init__(columns)
        self.name = name

    def __missing__(self, column):
        raise KeyError(f"The data {self.name!r} has no column {column!r}. It has {', '.join(map(repr, self))}")

    def __repr__(self):
        kinds = [f"{name} ({'numbers' if values.dtype == float else 'texts'})" for name, values in self.items()]
        return f"{self.name}: {self.rows:,} rows with {', '.join(kinds)}"

    @property
    def rows(self):
        """How many rows there are."""
        return len(next(iter(self.values()))) if self else 0

    def where(self, chosen):
        """The rows for which a list has True, such as data['age'] > 30."""
        rows = np.asarray(chosen)
        if rows.dtype != bool or rows.shape != (self.rows,):
            raise ValueError(f"where() needs True or False for each of the {self.rows} rows")
        return Table(self.name, {name: values[rows] for name, values in self.items()})

    def complete(self, *columns):
        """The rows in which none of these columns misses a value. Without names, none of all columns."""
        wanted = columns or tuple(self)
        is_there = np.all([~np.isnan(self[name]) if self[name].dtype == float else self[name] != "" for name in wanted], axis=0)
        left_out("complete", int((~is_there).sum()))
        return self.where(is_there)

    def matrix(self, *columns):
        """Some columns of numbers side by side, one row for each row of the data. Without names, all of them."""
        wanted = columns or tuple(name for name, values in self.items() if values.dtype == float)
        for name in wanted:
            if self[name].dtype != float:
                raise TypeError(f"The column {name!r} has texts and not numbers")
        return np.column_stack([self[name] for name in wanted])


def dataset(name):
    """Give a table of data by its name: one that you added to the board, or 'penguins', 'co2', 'wine', 'tumors' or 'anscombe'.

    A column is data['name']: an array of numbers with nan where a value is missing, or an array of texts, which are
    empty there. where(condition) gives some rows, complete('a', 'b') the rows that miss nothing in these columns, and
    matrix('a', 'b') puts columns side by side. print(data) shows the names of the columns. For more, import pandas and
    write pandas.DataFrame(data).

    name: The name of the data.

    >>> scatter(dataset('co2')['year'], dataset('co2')['ppm'])
    """
    answer = _yudimath_host.data(str(name))
    problem = json.loads(answer.about)
    if "problem" in problem:
        raise ValueError(problem["problem"])
    columns = {}
    for title, numbers, words, codes in zip(problem["columns"], answer.numbers, answer.words, answer.codes):
        if numbers is not None:
            columns[title] = np.array(numbers.to_py(), dtype=float)
        else:
            columns[title] = np.array(words.to_py(), dtype=object)[np.array(codes.to_py(), dtype=np.uint32)] if len(words) else np.empty(0, dtype=object)
    return Table(str(name), columns)
