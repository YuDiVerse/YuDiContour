import type { LessonContent } from './lessonBoards'
import { slider } from './slider'

export const ALGEBRA: Record<string, LessonContent> = {
  determinant: {
    frames: [{
      name: 'The plane and its picture', mode: '2d', box: [-7, -5, 14, 10],
      sliders: [slider('b', 1, -5, 5, 0.5), slider('d', 2, -4, 4, 0.5), slider('t', 0, 0, 1, 0.01)],
      code: `# The columns of the matrix are (2, 1) and (b, d)
M = np.array([[2, b], [1, d]])

draw_matrix(M, 'top left', size=20, background=True)

# Where the whole plane lands, and what lands on the origin
if step == 5:
    draw_column_space(M, color='#3b82f6')
    draw_null_space(M, color='#ec4899')

# t goes from the start to the end of the move
def picture(matrix, t):
    # In step 5 every point goes straight, so the pink ones stay on their line
    now = draw_map(matrix, t, straight=step == 5)
    fill_determinant(now, sign=step >= 2)
    if step == 5 and 2*d == b:
        # Some points of the pink line
        draw_points([now @ [-b*k/2, k] for k in (-3, -2, -1, 1, 2, 3)], color='#ec4899')
    return now

if step in (2, 5):
    play(change(lambda part: picture(M, part), 0, t, states=20), time=3)
elif step in (3, 4, 6):
    # The second column goes from its last place to (b, d)
    before = {3: [1, 2], 4: [3, 2], 6: [4, 2]}[step]
    play(change(lambda part: picture([[2, before[0] + part*(b - before[0])], [1, before[1] + part*(d - before[1])]], t), 0, 1, states=20), time=3)
    if step == 4:
        draw_column_space(M, color='#3b82f6')
else:
    now = picture(M, t)`,
    }],
    steps: [
      {
        title: 'Why does the determinant become 0?', sliders: { b: 1, d: 2, t: 0 },
        text: 'A matrix with two rows and two columns tells every point of the plane where to go. Only the origin always stays. The columns are the places where the red and the green arrow go.\nHere they will go to (2, 1) and (1, 2). Press Next and watch the grid. The arrows of the grid move. The others stay and show where they began.',
      },
      {
        title: 'A square becomes a parallelogram', sliders: { b: 1, d: 2, t: 1 },
        text: 'The blue square had the area 1. Now it is a parallelogram with the area 3.\nThe same happened everywhere: every area in the plane is 3 times as large as before. This number is the determinant. It can also have a minus sign, as you will see. For the columns (2, 1) and (b, d) it is 2·d − b·1.',
      },
      {
        title: 'Bring the columns together', sliders: { b: 3, d: 2, t: 1 },
        text: 'The second column is now (3, 2). Its direction is nearer to the one of the first column, so the parallelogram is flatter.\nIts area is 2·2 − 3·1 = 1.',
      },
      {
        title: 'Both columns on one line', sliders: { b: 4, d: 2, t: 1 },
        text: '(4, 2) is 2 times (2, 1). Both columns lie on the same line through the origin, so nothing is left between them. The determinant is 2·2 − 4·1 = 0.\nThe whole plane has landed on this line.',
      },
      {
        title: 'What is lost', sliders: { b: 4, d: 2, t: 1 },
        text: 'Watch the pink points. They lie on the pink line before the move, and all of them land on the origin. For example, (−2, 1) goes to −2·(2, 1) + 1·(4, 2) = (0, 0).\nFrom the result nobody can tell which point it was. So a matrix with the determinant 0 has no inverse.',
      },
      {
        title: 'On the other side', sliders: { b: 4, d: 1, t: 1 },
        text: 'Now the second column is on the other side of the first one. The turn from the red arrow of the grid to the green one goes clockwise, and the determinant is 2·1 − 4·1 = −2.\nAreas are 2 times as large. The minus sign says that the plane was also turned over, like a page of a book.',
      },
      {
        title: 'Your turn', sliders: { b: 4, d: 1, t: 1 },
        text: 'Find three pairs of b and d for which the determinant is 0, and look at the points (b, d). What do they have in common?\nThen set b = 4 and d = 1 again and move t slowly. A plane that is turned over is pressed into a line at one moment on its way. Near which t is that?',
      },
    ],
  },

  eigenvectors: {
    frames: [{
      name: 'In blue, out amber', mode: '2d', box: [-6, -5, 12, 10],
      sliders: [slider('angle', 80, 0, 360, 0.5), slider('turn', 90, 0, 360, 5)],
      code: `# In the last two steps the matrix is a rotation
M = np.array([[1.5, 1], [0.5, 1]])
if step >= 6:
    a = np.radians(turn)
    M = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
draw_matrix(np.round(M, 3) + 0.0, 'top left', size=20, background=True)

with drawing() as lines:
    if step in (4, 5):
        draw_eigenvectors(M, color='#8b5cf6')

# A vector goes in, and the matrix gives another one
def arrows(degrees):
    v = 2 * np.array([np.cos(np.radians(degrees)), np.sin(np.radians(degrees))])
    draw(M @ v, color='#f59e0b')
    draw(v, color='#3b82f6')
    if np.hypot(*(M @ v)) < 2:
        # Once more on top, because the blue one would cover it where both lie on one line
        draw(M @ v, color='#f59e0b')

if step in (2, 3):
    # From the angle of the last step
    play(change(arrows, 80 if step == 2 else 26.5, angle), time=3)
elif step == 4:
    play(change(arrows, angle, angle + 360, states=60), time=9, ease='linear')
elif step in (5, 6):
    # The amber arrow goes along with the plane. The blue one and the violet lines stay
    v = 2 * np.array([np.cos(np.radians(angle)), np.sin(np.radians(angle))])
    draw(v, color='#f59e0b')
    stays = draw(v, color='#3b82f6')
    space.keep(stays, lines)
    play(space.to(M, straight=step == 5), time=3)
else:
    arrows(angle)`,
    }],
    steps: [
      {
        title: 'What stays on its line?', sliders: { angle: 80 }, hidden: ['turn'],
        text: 'The blue vector goes in. The matrix gives the amber one. Most vectors come out in another direction.\nMove angle, and look for a place where both arrows lie on one line.',
      },
      {
        title: 'One direction', sliders: { angle: 26.5 }, hidden: ['turn'],
        text: 'At about 26.6 degrees both arrows lie on one line. This is the direction of (2, 1).\nThe matrix gives 1.5·2 + 1·1 = 4 and 0.5·2 + 1·1 = 2. So (2, 1) becomes (4, 2): 2 times as long, and not turned.',
      },
      {
        title: 'And another one', sliders: { angle: 135 }, hidden: ['turn'],
        text: 'At 135 degrees it happens again, in the direction of (−1, 1).\nThe matrix gives 1.5·(−1) + 1·1 = −0.5 and 0.5·(−1) + 1·1 = 0.5. The vector stays on its line and gets half as long.',
      },
      {
        title: 'They have a name', sliders: { angle: 80 }, hidden: ['turn'],
        text: 'A vector that stays on its line is an eigenvector of the matrix, unless it is the zero vector. The factor is its eigenvalue, written λ. Here they are 2 and 0.5.\nAll vectors on the same line have the same factor. While the blue vector goes around once, both arrows lie on one line only when it crosses a violet line. This matrix has two such lines, and no more.',
      },
      {
        title: 'Watch the plane move', sliders: { angle: 80 }, hidden: ['turn'],
        text: 'Here the matrix moves the whole plane, and every point goes on a straight way to its new place. The amber arrow goes along.\nThe two violet lines never turn. Along one of them the grid is stretched, and along the other one it shrinks. All other directions turn.',
      },
      {
        title: 'A matrix without such a line', sliders: { angle: 30, turn: 90 },
        text: 'This matrix turns the plane by 90 degrees. Except for the zero vector, no vector stays on its line, whatever angle you choose.\nSo it has no real eigenvalue. In the complex numbers there are two, i and −i.',
      },
      {
        title: 'Your turn', sliders: { angle: 30, turn: 90 },
        text: 'With turn you choose how far this matrix turns the plane. For which values from 0 to 360 do vectors stay on their line?\nHow many lines are there then, and what is the eigenvalue for each of these values? Remember that a vector that points backwards is still on its line.',
      },
    ],
  },

  basis: {
    frames: [{
      name: 'One point, two addresses', mode: '2d', box: [-7, -5, 14, 10],
      sliders: [slider('x', 5, -5, 5, 0.5), slider('y', 4, -4, 4, 0.5)],
      code: `# The new base vectors are the columns of B
B = np.array([[2, -1], [1, 1]])
point = np.array([x, y])

if step >= 4:
    draw_matrix(B, 'top left', size=20, background=True)
if step == 1:
    draw_coordinates(point, np.eye(2))
if step >= 2:
    # In step 4 the grid is the usual one, until B moves it
    draw_map(np.eye(2) if step == 4 else B, color='#8b5cf6')
if step == 6:
    draw_coordinates(point, B)

# Before B moves the plane, the point is where its new address is on the usual grid
new = np.linalg.solve(B, point)
start = new if step == 4 else point
draw_points([start], size=12, color='#f59e0b')
show_text(f'({start[0]:.3g}, {start[1]:.3g})', start, size=20, side='free')

if step == 3:
    # Count the steps, first the red ones and then the green ones
    at = np.zeros(2)
    for count, arrow, color in [(new[0], B[:, 0], '#ef4444'), (new[1], B[:, 1], '#22c55e')]:
        while abs(count) > 1e-9:
            part = np.sign(count) * min(1, abs(count))
            play(write(draw(part*arrow, start=at, color=color)), time=0.8)
            at, count = at + part*arrow, count - part
elif step == 4:
    play(space.to(B), time=3)
    show_text(f'now at ({x:.3g}, {y:.3g})', 'bottom right', size=20, color='#f59e0b', background=True)
elif step == 5:
    play(space.to(np.linalg.inv(B)), time=3)
if step in (3, 5, 6):
    show_text(f'new address ({new[0]:.3g}, {new[1]:.3g})', 'bottom right', size=20, color='#8b5cf6', background=True)`,
    }],
    steps: [
      {
        title: 'Can one point have two addresses?', sliders: { x: 5, y: 4 },
        text: 'The amber point is at (5, 4): 5 steps to the right and 4 steps up.\nSuch an address only makes sense when we know what one step is. Here the steps are the arrows (1, 0) and (0, 1).',
      },
      {
        title: 'Other steps', sliders: { x: 5, y: 4 },
        text: 'Now take two other arrows as steps: (2, 1) in red and (−1, 1) in green. They make a grid of their own.\nHow many red and green steps lead to the point?',
      },
      {
        title: 'Count again', sliders: { x: 5, y: 4 },
        text: '3 red steps and 1 green step: 3·(2, 1) + 1·(−1, 1) = (5, 4).\nSo with these arrows the address of the point is (3, 1). The point did not move. Only the way to count is another one. The two arrows are a basis.',
      },
      {
        title: 'From the new address to the old one', sliders: { x: 5, y: 4 },
        text: 'Write the two arrows as the columns of a matrix B. Then B times the new address is the old one. In the picture the point begins at (3, 1) on the usual grid. B moves the grid, and takes the point along to (5, 4).\nThe first row gives 2·3 − 1·1 = 5, and the second one gives 1·3 + 1·1 = 4.',
      },
      {
        title: 'And back', sliders: { x: 0, y: 3 },
        text: 'The way back needs the inverse of B. It gives (x + y)/3 red steps and (2·y − x)/3 green steps.\nThe point is now at (0, 3), so its new address is (1, 2). The inverse brings the red and the green arrow back to (1, 0) and (0, 1), and the point goes along to (1, 2).\nThe inverse exists because the determinant of B is 3, and not 0: the two arrows do not lie on one line.',
      },
      {
        title: 'Your turn', sliders: { x: 0, y: 3 },
        text: 'Which point has the new address (1, −1)? Find out by hand first, and then move x and y there.\nAfter that, open Python and change the numbers in B. What happens when both columns lie on one line?',
      },
    ],
  },

  squares: {
    frames: [
      {
        name: 'Three points and a line', mode: '2d', box: [-9, -4, 8.5, 9], view: { x: 0.4, y: 1.7, zoom: 1.4 },
        sliders: [slider('m', 0, -2, 3, 0.1), slider('h', 1, -1, 4, 0.1), slider('middle', 3, 0, 4, 0.1)],
        code: `# The heights of the three points at x = -1, 0 and 1
x = np.array([-1, 0, 1])
y = np.array([0, middle, 3])
if step == 7:
    m, h = draw_least_squares(np.column_stack([x, y]), color='#22c55e')
    show_formula(rf'm = {m:.3g},\\ h = {h:.3g}', 'top left', size=24, color='#22c55e', background=True)

def picture(m, h):
    if step != 7:
        draw_line([0, h], [1, m], color='#f59e0b')
    # A square for each error
    total = 0
    for at, one, other in zip(x, y, h + m*x):
        if abs(one - other) > 1e-9:
            total += (one - other)**2
            side = at + abs(one - other)
            draw_polygon([[at, one], [at, other], [side, other], [side, one]], color='#ef4444')
    draw_points(np.column_stack([x, y]), size=11, color='#3b82f6')
    show_text(f'squares: {total:.3g}', 'bottom right', size=24, background=True)
    return total

if step == 2:
    # From the flat line of the first step
    play(change(lambda part: picture(part*m, 1 + part*(h - 1)), 0, 1, states=16), time=3)
elif step == 4:
    # Other lines, and back again
    play(change(lambda turn: picture(m + 1.2*np.sin(turn), h - 1.2 + 1.2*np.cos(turn)), 0, 2*np.pi, states=30), time=7)
else:
    total = picture(m, h)`,
      },
      {
        name: 'The heights as one vector', mode: '3d', box: [0.5, -4, 8.5, 9], camera: { position: [-5, 9.5, 6], target: [0.3, 0.9, 1.2] },
        sliders: [slider('m', 0, -2, 3, 0.1), slider('h', 1, -1, 4, 0.1), slider('middle', 3, 0, 4, 0.1)],
        code: `# The three heights are one point in space
y = np.array([0, middle, 3])
ones, places = np.array([1, 1, 1]), np.array([-1, 0, 1])

if step == 4:
    draw_span([ones, places], color='#8b5cf6')
if step >= 5:
    shadow = draw_projection(y, [ones, places])
    draw_points([shadow], size=10, color='#f59e0b')
else:
    draw(y, color='#3b82f6')
if step >= 3:
    draw(ones, color='#22c55e')
    draw(places, color='#ec4899')
show_formula('y', y, size=28, color='#3b82f6', side='free')

# The three heights of the line as a point: h times the green arrow, and then m times the pink one
if step == 3:
    if h != 0:
        play(write(draw(h*ones, color='#22c55e')))
    if m != 0:
        play(write(draw(m*places, start=h*ones, color='#ec4899')))
    draw_points([h*ones + m*places], size=12, color='#f59e0b')
if step == 4:
    # The same lines as in the other picture
    def line(turn):
        draw_points([(h - 1.2 + 1.2*np.cos(turn))*ones + (m + 1.2*np.sin(turn))*places], size=12, color='#f59e0b')
    play(change(line, 0, 2*np.pi, states=30), time=7)
if step == 5:
    falling = draw_points([y], size=12, color='#3b82f6')
    play(falling.to(shadow), falling.color('#f59e0b'), time=2)
if step == 6:
    # Look along the plane, so that it is only a line
    play(camera.turn(1.27), time=3)`,
      },
    ],
    steps: [
      {
        title: 'Why is the best line a shadow?', sliders: { m: 0, h: 1, middle: 3 }, hidden: ['middle'],
        text: 'No line goes through all three blue points. The amber line has the slope m and the height h at x = 0, and it misses the points by the red lengths. Each length is the side of a square.\nMove m and h. How small can the squares together get?',
      },
      {
        title: 'The smallest sum', sliders: { m: 1.5, h: 2, middle: 3 }, hidden: ['middle'],
        text: 'With m = 1.5 and h = 2 the squares have the areas 0.25, 1 and 0.25, together 1.5. Every other line gives more.\nThis is the line of least squares. But how does one find it without trying?',
      },
      {
        title: 'Three heights are one point', sliders: { m: 1.5, h: 2, middle: 3 }, hidden: ['middle'],
        text: 'Look at the other picture. The heights 0, 3 and 3 of the points are written as one vector y = (0, 3, 3) in space. Here each axis stands for the height of one point.\nA line gives three heights too, at x = −1, 0 and 1. As a vector they are h·(1, 1, 1) + m·(−1, 0, 1), made of the green arrow (1, 1, 1) and the pink arrow (−1, 0, 1). Two times the green arrow and then 1.5 times the pink one lead to the amber point: the heights of the best line.',
      },
      {
        title: 'All lines are a plane', sliders: { m: 1.5, h: 2, middle: 3 }, hidden: ['middle'],
        text: 'Every choice of h and m is one point of the violet plane, and every point of the plane is one line. Watch both pictures, and then move m and h yourself.\nThe vector y is not in the plane, because no line goes through all three points.',
      },
      {
        title: 'The shadow', sliders: { m: 1.5, h: 2, middle: 3 }, hidden: ['middle'],
        text: 'The best line is the point of the plane that is nearest to y. It is the shadow of y when the light falls at a right angle to the plane: (0.5, 2, 3.5).\nThese are the heights of the best line. The distance from y to the shadow, squared, is the sum of the squares: 1.5.',
      },
      {
        title: 'The right angle gives the equations', sliders: { m: 1.5, h: 2, middle: 3 }, hidden: ['middle'],
        // The turn of the code begins here, also when somebody has looked around before
        camera: { position: [-5, 9.5, 6], target: [0.3, 0.9, 1.2] },
        text: 'The error of the best line is (−0.5, 1, −0.5). It is at a right angle to both arrows of the plane. You see it when you look along the plane. So its dot product with each of them is 0.\nFor any h and m the error is (m − h, 3 − h, 3 − h − m). Its dot product with (1, 1, 1) is 6 − 3·h, and with (−1, 0, 1) it is 3 − 2·m.\nBoth must be 0, so h = 2 and m = 1.5. These two conditions are called the normal equations.',
      },
      {
        title: 'Your turn', sliders: { middle: 3 }, hidden: ['m', 'h'],
        text: 'The slider middle moves the middle point up and down. The green line is always the best one.\nOnly one of its two numbers m and h changes. Which one, and why? Look at the pink arrow (−1, 0, 1).',
      },
    ],
  },
}
