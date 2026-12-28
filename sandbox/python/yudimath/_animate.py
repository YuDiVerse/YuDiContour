"""Animations. The code runs once and says what changes and when. The app calculates the picture of each moment from that.

The other side is `sandbox/animate.ts`. It knows what was drawn and where, so it also finds the middle of a thing and
says when a change is not possible.
"""

import json
import math
from contextlib import contextmanager

import _yudimath_host
import numpy as np

from . import _bent, _check
from ._check import one_of, positive, whole

EASES = ("smooth", "linear", "slow start", "slow end")
#: In seconds. See `LIMITS.animationSeconds`
LONGEST = 600
#: The pictures of a `change`: so many in a second, and at least and at most so many without `states`
EACH_SECOND, FEWEST, USUAL_MOST, MOST = 12, 12, 60, 500

#: The color of a frame around a part of a formula
BOX = "#f59e0b"

#: A `change` calls the function of the user, and in there no time passes
_is_changing = False
#: 2 or 3, as the frame whose code runs
_dimension = 2


def start(dimension):
    global _is_changing, _dimension
    _is_changing, _dimension = False, dimension


class Drawn:
    """What a call has drawn. Its methods say how it changes, and play() shows that."""

    def __init__(self, first, last=None):
        #: The places of its objects in the scene. Without an end it has everything that is drawn from the first one on
        self._first, self._last = first, last

    def _what(self):
        return {"objects": [self._first, _yudimath_host.count() if self._last is None else self._last]}

    def _change(self, kind, **values):
        return Change({"do": kind, "what": self._what(), **values})

    def to(self, target, pairs=None):
        """Turn it into another drawing, or let it go to another point.

        The other drawing is only there as the end of this change. Afterwards the first name still means what one sees.
        In a formula, the signs that both have move to their new places. A formula can also become a circle or a polygon.

        target: Another drawing, such as plot('sin(x)', -5, 5). For a vector, a point or a text also its new numbers.
        pairs: For two formulas, which part becomes which one, such as {'a': 'b'}. Without it, equal parts find each other.

        >>> v = draw([2, 1])
        ... play(v.to([1, 3]))
        >>> p = plot('x**2', -3, 3)
        ... play(p.to(plot('x**3', -3, 3)))
        >>> f = show_formula('a^2 + b^2 = c^2', [0, 2])
        ... play(f.to(show_formula('a^2 = c^2 - b^2', [0, 2])), time=2)
        """
        if isinstance(target, Changing):
            raise TypeError("to() cannot turn something into a change(). Play the change() by itself")
        if isinstance(target, Drawn):
            names = {} if pairs is None else {"names": _names(pairs)}
            return self._change("to", into=target._what(), **names)
        if isinstance(target, Change):
            raise TypeError("to() needs a drawing or numbers, not a change")
        if pairs is not None:
            raise ValueError("to() pairs are for a formula that becomes another formula")
        return self._change("place", at=_point(target, "to() target"))

    def move(self, by):
        """Move it by a vector.

        by: How far, with two or three numbers.

        >>> v = draw([2, 1])
        ... play(v.move([1, 0]))
        """
        _straight("move", "Use to() with its new numbers")
        return self._change("move", by=_in_space(by, "move() by"))

    def rotate(self, angle, around=None, axis=None):
        """Turn it. A vector turns around its start, and everything else around its middle.

        angle: In radians, against the clock. A quarter of a turn is np.pi/2.
        around: Another point that it turns around.
        axis: In 3D, the direction that it turns around. Without it, the axis z.

        >>> v = draw([2, 1])
        ... play(v.rotate(np.pi/2))
        """
        _straight("rotate")
        about = [0.0, 0.0, 1.0]
        if axis is not None:
            if _dimension == 2:
                raise ValueError("rotate() axis needs a frame in 3D")
            about = _in_space(axis, "rotate() axis")
            size = math.hypot(*about)
            if not size > 0:
                raise ValueError("rotate() axis needs a direction, not zero")
            about = [value / size for value in about]
        return self._change("turn", angle=_check.number(angle, "rotate() angle"), axis=about, **_around(around, "rotate"))

    def scale(self, factor, around=None):
        """Make it larger or smaller. A vector grows from its start, and everything else from its middle.

        factor: How much larger: 2 is twice as large, and 0.5 half as large.
        around: Another point that it grows from.

        >>> v = draw([2, 1])
        ... play(v.scale(2))
        """
        _straight("scale")
        return self._change("scale", factor=positive(factor, "scale() factor"), **_around(around, "scale"))

    def color(self, color):
        """Give it another color.

        color: Such as '#ef4444'. An area stays as transparent as it is, unless you write the transparency yourself.

        >>> v = draw([2, 1])
        ... play(v.color('#ef4444'))
        """
        if color is None:
            raise ValueError("color() needs a color such as '#ef4444'")
        return self._change("color", color=_check.colour(color))

    def opacity(self, opacity):
        """Let what is behind it shine through.

        opacity: From 0, which is invisible, to 1, which is as it was drawn.

        >>> v = draw([2, 1])
        ... play(v.opacity(0.3))
        """
        part = _check.number(opacity, "opacity() opacity")
        if not 0 <= part <= 1:
            raise ValueError(f"opacity() opacity must be from 0 to 1, not {opacity}")
        return self._change("opacity", opacity=part)

    def part(self, latex, number=None):
        """Take a part of a formula, to give it a color or a frame.

        Its two changes are part(...).color('#ef4444') and part(...).box(), which draws a frame around it.
        A frame can have a color, and box(None) takes it away.

        latex: The part as it is written in the formula, such as 'b^2'.
        number: Which one, when the formula has it more than once: 1 is the first. Without it, all of them.

        >>> f = show_formula('a^2 + b^2 = c^2', [0, 2])
        ... play(f.part('b^2').color('#ef4444'), f.part('c^2').box())
        """
        if not isinstance(latex, str):
            raise TypeError(f"part() latex must be a text such as 'b^2', not {type(latex).__name__}")
        if not latex.strip():
            raise ValueError("part() needs a part of the formula, such as 'b^2'")
        return Part(self, latex, None if number is None else whole(number, "part() number", 1, 1000))


class Part:
    """A part of a formula. The app looks for it in the formula that is there then."""

    def __init__(self, thing, latex, number):
        self._thing, self._mark = thing, {"part": latex, **({} if number is None else {"number": number})}

    def color(self, color):
        """Give it another color."""
        if color is None:
            raise ValueError("color() needs a color such as '#ef4444'")
        return self._thing._change("mark", mark={**self._mark, "color": _check.colour(color)})

    def box(self, color=BOX):
        """Draw a frame around it. None takes the frame away."""
        return self._thing._change("mark", mark={**self._mark, "box": None if color is None else _check.colour(color)})


class Change:
    """One change of something. Nothing happens until play() gets it."""

    def __init__(self, about):
        self._about = about


class Changing(Drawn):
    """What `change` gives. It draws nothing before it is played."""

    def __init__(self, function, start, end, states):
        super().__init__(0, 0)
        self._function, self._value, self._end, self._states = function, start, end, states
        #: The number that the app knows it by, after it was played once
        self._number = None

    def _what(self):
        if self._number is None:
            raise ValueError("This change() has drawn nothing yet. Play it first")
        return {"change": self._number}

    def to(self, target):
        return _Way(self, _check.number(target, "to() target of a change()"))


class _Way:
    """A `change` that goes on to a number."""

    def __init__(self, thing, end):
        self.thing, self.end = thing, end


@contextmanager
def drawing():
    """Give one name to everything that is drawn below it.

    Some functions give numbers, such as fill_determinant(). With this, what they draw can change too.

    >>> with drawing() as area:
    ...     size = fill_determinant([[2, 1], [0, 1]])
    ... play(area.color('#ef4444'))
    """
    everything = Drawn(_yudimath_host.count())
    yield everything
    everything._last = _yudimath_host.count()


def play(*changes, time=1, ease="smooth"):
    """Show changes of what was drawn, all of them at once.

    A thing that was drawn before is there from the start. What is drawn after a play() appears when that one ends.

    changes: Such as v.to([1, 3]), v.color('#ef4444'), fade_in(v) or change(...).
    time: How many seconds it takes.
    ease: How fast it goes: 'smooth' starts and ends slowly. The others are 'linear', 'slow start' and 'slow end'.

    >>> v = draw([2, 1])
    ... play(v.to([1, 3]), v.color('#ef4444'), time=2)
    """
    seconds = _time(time, "play")
    one_of(ease, EASES, "play() ease")
    if not changes:
        raise TypeError("play() needs a change, such as play(v.move([1, 0])) for v = draw([2, 1])")
    _host({"do": "begin", "time": seconds, "ease": ease, "line": _check.user_line()})
    for one in changes:
        if isinstance(one, Changing):
            if one._number is not None:
                raise ValueError("This change() was played already. Let it go on to another number, such as c.to(3)")
            one = _Way(one, one._end)
        if isinstance(one, Drawn):
            raise TypeError("play() needs a change and not a drawing. Write fade_in(…) around it to let it appear, or a change such as v.move([1, 0])")
        if isinstance(one, Part):
            raise TypeError("play() needs a change of the part, such as f.part('b^2').color('#ef4444') or f.part('b^2').box()")
        if isinstance(one, _Way):
            _play_states(one, seconds, ease)
        elif isinstance(one, Change):
            _host(one._about)
        else:
            raise TypeError(f"play() needs changes such as v.move([1, 0]), not {type(one).__name__}")
    _host({"do": "end"})


def wait(time=1):
    """Wait, so that one can look at the picture.

    time: How many seconds.

    >>> draw([2, 1])
    ... wait(0.5)
    ... draw([1, 3])
    """
    _host({"do": "wait", "time": _time(time, "wait")})


def fade_in(drawn):
    """Let something appear. It is not there before.

    drawn: What a drawing function gave, such as v = draw([2, 1]).

    >>> play(fade_in(draw([2, 1])))
    """
    return _drawn(drawn, "fade_in")._change("show")


def write(drawn):
    """Write something from its start to its end. It is not there before.

    A formula is written sign by sign, a text letter by letter, a curve along its length, and a vector grows.

    drawn: What a drawing function gave, such as f = show_formula('a^2', [1, 1]).

    >>> play(write(show_formula('a^2 + b^2 = c^2', [0, 2])), time=2)
    """
    return _drawn(drawn, "write")._change("write")


def fade_out(drawn):
    """Let something disappear.

    drawn: What a drawing function gave, such as v = draw([2, 1]).

    >>> v = draw([2, 1])
    ... play(fade_out(v))
    """
    return _drawn(drawn, "fade_out")._change("hide")


def change(function, start, end, states=None):
    """Change anything that depends on a number, while the number goes from one value to another.

    The function draws the picture for many values, and the app shows what is between them. It appears when it is played.
    After c = change(...) and play(c), a play(c.to(3)) goes on to another number.

    function: Gets the number and draws, such as lambda t: draw([t, 1]).
    start: The first number.
    end: The last number.
    states: How many pictures the function draws. Without it, 12 for each second, and at most 60.

    >>> play(change(lambda t: plot(lambda x: np.sin(x + t), -5, 5), 0, 2*np.pi), time=3)
    """
    if not callable(function):
        raise TypeError("change() needs a function that draws, such as change(lambda t: draw([t, 1]), 0, 3)")
    many = None if states is None else whole(states, "change() states", 1, MOST)
    return Changing(function, _check.number(start, "change() start"), _check.number(end, "change() end"), many)


def _play_states(way, seconds, ease):
    """Draws the pictures of a `change`. The first one is where the last one ended, so it is there already when it goes on."""
    global _is_changing
    thing = way.thing
    count = thing._states or min(USUAL_MOST, max(FEWEST, math.ceil(EACH_SECOND * seconds)))
    begin = thing._value
    sets = []
    _is_changing = True
    _yudimath_host.states(True)
    try:
        for step in range(0 if thing._number is None else 1, count + 1):
            first = _yudimath_host.count()
            # The last value is exact, and not nearly the last one
            thing._function(way.end if step == count else begin + (way.end - begin) * _eased(step / count, ease))
            sets.append([first, _yudimath_host.count()])
    finally:
        _is_changing = False
        _yudimath_host.states(False)
    if all(first == last for first, last in sets):
        # It needs this file itself. The functions inside have often said why
        from ._host import note

        note("change", "has drawn nothing")
    number = _host({"do": "states", "sets": sets, "change": thing._number})
    thing._value, thing._number = way.end, number


def _eased(part, ease):
    """The same as `eased` in `src/core/board/film.ts`."""
    if ease == "smooth":
        return part * part * (3 - 2 * part)
    return part * part if ease == "slow start" else part * (2 - part) if ease == "slow end" else part


def _time(value, function):
    if _is_changing:
        raise RuntimeError(f"{function}() cannot be inside of a change(), because no time passes there")
    seconds = positive(value, f"{function}() time")
    if seconds > LONGEST:
        raise ValueError(f"An animation can take up to {LONGEST // 60} minutes, not {seconds:g} seconds")
    return seconds


def _drawn(value, function):
    if isinstance(value, Drawn):
        return value
    about = "the numbers of a drawing" if isinstance(value, (int, float, np.ndarray, tuple, list)) else type(value).__name__
    raise TypeError(
        f"{function}() needs something drawn, such as v = draw([2, 1]), not {about}. "
        "A function that gives numbers gets a name with: with drawing() as v:"
    )


# Without a docstring, because the reference has every function with one
def hint(problem):
    # What to do when the code moves the numbers that a function gave, and not its drawing
    is_way = isinstance(problem, AttributeError) and problem.name in ("to", "move", "rotate", "scale", "color", "opacity")
    if not is_way or not isinstance(problem.obj, (int, float, np.ndarray, np.number, tuple, list, type(None))):
        return None
    return f"To change a drawing whose function gives numbers, write it below with drawing() as v: and then v.{problem.name}(...)"


def _names(pairs):
    if not isinstance(pairs, dict) or not all(isinstance(text, str) and text.strip() for both in pairs.items() for text in both):
        raise TypeError("to() pairs must be such as {'a': 'b'}: a part of the first formula, and what it becomes")
    return [[before, after] for before, after in pairs.items()]


def _straight(name, instead="Use change() with a function that draws it"):
    if _bent.system() is not None:
        raise ValueError(f"{name}() needs straight axes, and this frame has {_bent.meaning()}. {instead}")


def _point(value, name):
    values = _check.point(value, name)
    if len(values) > _dimension:
        raise ValueError(f"{name} has three numbers, and this frame is in 2D")
    return values


def _in_space(value, name):
    values = _point(value, name)
    return values if len(values) == 3 else [*values, 0.0]


def _around(value, function):
    return {} if value is None else {"around": _in_space(value, f"{function}() around")}


def _host(order):
    """Gives the app one step. Its answer is a number, or the text of a problem."""
    answer = _yudimath_host.animate(json.dumps(order))
    if isinstance(answer, str):
        raise ValueError(answer)
    return answer
