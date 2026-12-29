import type { LessonContent } from './lessonBoards'
import { slider } from './slider'

/** Both lessons show nearly the same code twice, in frames whose coordinates differ. */

const POLAR_SLIDERS = [slider('r', 1, 0, 3.5, 0.05), slider('angle', 0.5, 0, 5, 0.1), slider('h', 0.5, 0.05, 1, 0.05)]

const SQUARE = `# The rest is the same in both pictures. Only the coordinates are different
def square(r, h):
    fill_between(lambda u: angle + 0*u, lambda u: angle + h + 0*u, r, r + h, color='#f59e0b')
    tell(size_of(r, h), h)

def disc(turn):
    if r > 0:
        fill_between(lambda u: 0*u, lambda u: turn + 0*u, 0, r, color='#3b82f6')
    tell(size_up_to(turn), h)

def picture(part):
    if step == 2:
        # Outwards, from the place of the first step
        square(1 + part*(r - 1), h)
    elif step == 4:
        square(r, 0.5 + part*(h - 0.5))
    else:
        disc(2*np.pi*part)

if step in (2, 6):
    play(change(picture, 0.01 if step == 6 else 0, 1, states=16), time=4)
elif step == 4:
    # Go nearer, so that the small piece looks as large as before
    play(change(picture, 0, 1, states=16), view.to([r, angle], zoom=4), time=4)
else:
    square(r, h)
if step == 3:
    # The two sides on which only the angle changes
    inner = plot_parametric('r', 't', angle, angle + h, color='#22c55e')
    outer = plot_parametric('r + h', 't', angle, angle + h, color='#3b82f6')
    play(write(inner), write(outer), time=2, ease='linear')
`

const LOGARITHM_SLIDERS = [slider('b', 2, 0.5, 4, 0.1), slider('c', 1, 1, 100, 1)]

const GROWTH = `# This part is the same in both pictures. Only the y axis is different
def growth(start, factor):
    plot(lambda x: start*factor**x, -2, 12, color='#3b82f6')

if step == 4:
    plot('b**x', -2, 12, color='#8b5cf6')
    # From the start 1 to the start c
    play(change(lambda part: growth(c**part, b), 0, 1, states=16), time=3)
elif step == 5:
    plot('10*x + 10', 0, 12, color='#d6457f')
elif step == 6:
    # From doubling to b
    play(change(lambda part: growth(c, 2 + part*(b - 2)), 0, 1, states=16), time=4)
else:
    growth(c, b)

if step == 2:
    draw_points([[0, 1], [0, 10], [0, 100], [0, 1000]], size=11, color='#f59e0b')
if step == 3:
    for x in range(6):
        here, there = c*b**x, c*b**(x + 1)
        # One step to the right, and then to the curve
        play(write(draw([1, 0], start=[x, here], color='#94a3b8')), time=0.4)
        if there != here:
            play(write(draw([0, there - here], start=[x + 1, here], color='#22c55e')), time=0.6)
if step == 7:
    draw_points([[0, 5], [4, 80]], size=11, color='#f59e0b')`

export const COORDINATES: Record<string, LessonContent> = {
  polar: {
    frames: [
      {
        name: 'r and θ', mode: '2d', box: [-9, -4, 8.5, 8.5], view: { x: 2.3, y: 3.1, zoom: 1.15 }, sliders: POLAR_SLIDERS,
        code: `# How large the square is, and the rectangle up to an angle
def size_of(r, h):
    return h*h
def size_up_to(turn):
    return turn*r
def tell(size, h):
    show_text(f'area {size:.4g}', 'top right', size=22, background=True)

${SQUARE}`,
      },
      {
        name: 'Where they lie', mode: '2d', box: [0.5, -4, 8.5, 8.5], view: { x: 0, y: 0, zoom: 0.9 }, sliders: POLAR_SLIDERS,
        // The mapping is what the lesson is about, so it stands in the properties to read and to change
        coordinates: { type: 'own', x: 'u*cos(v)', y: 'u*sin(v)', u: [0, 4], v: [0, 2 * Math.PI] },
        code: `# The derivative of x = r cos θ, y = r sin θ. Its columns belong to r and to θ
J = np.array([[np.cos(angle), -r*np.sin(angle)],
              [np.sin(angle), r*np.cos(angle)]])

# A slice of the larger disc, minus the same slice of the smaller one
def size_of(r, h):
    return h/2*((r + h)**2 - r**2)
def size_up_to(turn):
    return turn*r**2/2
is_straight = step == 1
def tell(size, h):
    if is_straight:
        # The area is only right when the axes have bent
        return
    note = f'area {size:.4g}'
    if step == 4:
        note += f'\\n{size/h**2:.4g} times as large'
    if step in (5, 7):
        note += f'\\ndeterminant {np.linalg.det(J):.4g}'
    show_text(note, 'top left', size=22, background=True)

${SQUARE}
if step in (5, 7):
    # The frame wants r and θ, so we need those of a place
    def coordinates(x, y):
        return np.array([np.hypot(x, y), np.arctan2(y, x)])

    start = np.array([r, angle])
    corner = np.array([r*np.cos(angle), r*np.sin(angle)])
    draw(coordinates(*(corner + h*J[:, 0])) - start, start=start, color='#ef4444')
    if r > 0:
        draw(coordinates(*(corner + h*J[:, 1])) - start, start=start, color='#22c55e')
        # The other two sides of the parallelogram
        for side, other in (J.T, J.T[::-1]):
            begin = corner + h*side
            plot_parametric(lambda t: coordinates(begin[0] + t*other[0], begin[1] + t*other[1]), 0, h, color='#94a3b8')
if step == 1:
    # The axes begin as in the other picture
    play(space.bend(), time=4)
    is_straight = False
    tell(size_of(r, h), h)`,
      },
    ],
    steps: [
      {
        title: 'Why does an area in polar coordinates have an r in it?', sliders: { r: 1, angle: 0.5, h: 0.5 }, hidden: ['r', 'angle', 'h'],
        text: 'In the left picture each point is a pair of numbers: r to the right, and an angle θ upwards. The right picture shows where this pair lies in the plane: r away from the middle, in the direction θ. The angle is in radians, so a whole turn is 2π, about 6.28. Watch how one picture becomes the other one: the left side, where r = 0, becomes a single point.\nThe amber square has the same pairs of numbers in both. On the left its area is 0.25, and on the right it is 0.3125. So an area that is calculated from r and θ alone is not the area in the plane.',
      },
      {
        title: 'Further out', sliders: { r: 3, angle: 0.5, h: 0.5 }, hidden: ['h'],
        text: 'Now the square begins at r = 3. On the left its area is still 0.25. On the right it is 0.8125, which is 3.25 times the area on the left. In the step before it was 1.25 times.\nMove both sliders. The angle only turns the amber piece around the middle. What changes its size is r.',
      },
      {
        title: 'Two kinds of sides', sliders: { r: 3, angle: 0.5, h: 0.5 },
        text: 'On the right, two sides point away from the middle. They have the length h = 0.5, wherever the piece is.\nThe other two are arcs. In radians, an arc is as long as its radius times its angle. The green one has the radius 3 and the length 3 · 0.5 = 1.5. The blue one has the radius 3.5 and the length 1.75. Further out the same angle is a longer way.',
      },
      {
        title: 'Smaller pieces', sliders: { r: 3, angle: 0.5, h: 0.1 },
        text: 'When h is small compared with r, the piece is nearly a rectangle with the sides h and r · h. Its exact area is h times the mean of both arcs, r · h and (r + h) · h. That is (r + h/2) · h².\nThe pictures go nearer while h gets smaller. With h = 0.1 the piece is 3.05 times as large as the square on the left. Make h smaller, and this factor comes as near to r = 3 as you like. This is the r in the area.',
      },
      {
        title: 'The determinant knows it', sliders: { r: 3, angle: 0.5, h: 0.5 },
        text: 'When r and θ change a little, the point moves nearly as a matrix says: the derivative of x = r cos θ, y = r sin θ. Its first column, (cos θ, sin θ), belongs to r, and the second one, (−r sin θ, r cos θ), to θ. On the right, the red and the green arrow are these columns times h.\nThe determinant is r cos²θ + r sin²θ = r. So the parallelogram has the area r · h² = 0.75, and the amber piece has 0.8125. The smaller h is, the less they differ, compared with their size. This works for every smooth mapping, with the determinant without its sign.',
      },
      {
        title: 'Adding up', sliders: { r: 3 }, hidden: ['angle', 'h'],
        text: 'The disc with the radius 3 is a rectangle on the left. Cut it into small squares, multiply the area of each one by its r, and add them up. In the limit this is an integral, ∫∫ r dr dθ = 2π · 3²/2 = 9π, about 28.27.\nWithout the r you get 3 · 2π, about 18.85. That is the area of the rectangle, and not of the disc.',
      },
      {
        title: 'Your turn', sliders: { r: 1.5, angle: 0.5, h: 0.5 },
        text: 'Keep h = 0.5. For which r have the amber piece and its square the same area? Find it with the slider, and check it with (r + h/2) · h².\nThen move r to 0. On the right, the left side of the square is now a single point. What is the determinant there? And why can nobody say which θ this point had?',
      },
    ],
  },

  logarithm: {
    frames: [
      { name: 'The usual axes', mode: '2d', box: [-9, -4, 8.5, 8.5], ranges: { x: [-1, 11], y: [-10, 110] }, sliders: LOGARITHM_SLIDERS, code: GROWTH },
      {
        name: 'A logarithm on the y axis', mode: '2d', box: [0.5, -4, 8.5, 8.5], ranges: { x: [-1, 11], y: [-1.3, 4.2] }, sliders: LOGARITHM_SLIDERS,
        coordinates: { type: 'logarithmic', x: false, y: true, base: 10 },
        code: `${GROWTH}
if step in (1, 5):
    # The y axis begins with equal amounts, and ends with equal factors
    play(space.bend(), time=4)`,
      },
    ],
    steps: [
      {
        title: 'What does a straight line mean on a logarithmic scale?', sliders: { b: 2, c: 1 }, hidden: ['b', 'c'],
        text: 'Both pictures show the same curve, y = 2ˣ. With every step to the right it doubles.\nOn the left it seems to do nothing for a while, and then it runs away. On the right it becomes a straight line, and only because the y axis changes. What does this axis do?',
      },
      {
        title: 'Equal steps multiply', sliders: { b: 2, c: 1 }, hidden: ['b', 'c'],
        text: 'The amber points have the heights 1, 10, 100 and 1000. On the right they are equally far apart. There the same distance upwards means the same factor, and not the same amount.\nThe axis counts how often you multiply by 10: 0 times for 1, once for 10, 3 times for 1000. This count is the logarithm, log(1000) = 3. It need not be whole: log(2) is about 0.301. On the left 1 and 10 are close together, and 1000 is far above the picture.',
      },
      {
        title: 'Why it is straight', sliders: { b: 2, c: 1 }, hidden: ['c'],
        text: 'With each step to the right the height is multiplied by b. So on the right all green arrows are equally long, and the curve rises evenly: a line. With b below 1 they point down, and the line falls.\nIn a formula: log(bˣ) = x · log(b). The slope is log(b), which is 0.301 for b = 2. After 1/0.301 = 3.32 steps this curve is ten times as high.',
      },
      {
        title: 'The same growth', sliders: { b: 2, c: 20 },
        text: 'At x = 0 the blue curve has the height c = 20, and the violet one 1. Both double with every step. On the left the blue one grows much faster, because it adds 20 times as much.\nOn the right they are parallel. The slope depends only on the factor b, and the height at x = 0 shows the start c. This answers the question: a straight line on this scale always means y = c · bˣ, the same factor with every step.',
      },
      {
        title: 'What gets bent', sliders: { b: 2, c: 1 }, hidden: ['b', 'c'],
        text: 'The pink graph is y = 10x + 10, a straight line on the left. It adds 10 with every step.\nOn the right it bends when the axis changes. From 10 to 20 is a doubling, but from 100 to 110 is only a tenth more. Adding the same amount means a smaller and smaller factor.',
      },
      {
        title: 'There is no zero', sliders: { b: 0.5, c: 100 }, hidden: ['c'],
        text: 'Now the curve halves with every step. After 7 steps less than 1% is left, and on the left it is hard to tell from 0. On the right it falls as evenly as it rose before.\nIt never gets to 0, and neither does the axis: below 1 come 0.1, 0.01, 0.001 and so on. Zero and negative numbers have no place on it.',
      },
      {
        title: 'Your turn', sliders: { b: 1.5, c: 10 },
        text: 'Find b and c so that the curve goes through both amber points, (0, 5) and (4, 80). Can you find them by hand first? From one point to the other it is multiplied by 16 in 4 steps.\nThen select the right picture. One of the buttons that appear above it shows the same with straight axes. Press it, and watch the line become a curve. Press it again to go back.',
      },
    ],
  },
}
