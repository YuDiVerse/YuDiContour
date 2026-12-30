import type { LessonContent } from './lessonBoards'
import { slider } from './slider'

export const GEOMETRY: Record<string, LessonContent> = {
  cone: {
    frames: [
      {
        name: 'A cone and a plane', mode: '3d', box: [-9, -4, 8.5, 8.5], camera: { position: [-5.5, -10, 6], target: [0, 0, 0.3] },
        sliders: [slider('angle', 0, 0, 80, 1)],
        code: `# The lines on the cone rise at 45 degrees
plot_quadric('x**2 + y**2 - z**2', -4, 4, -4, 4, -4, 4, color='#3b82f670')

def picture(angle):
    # A plane through (0, 0, 1), tilted by the angle
    a = np.radians(angle)
    draw_plane([-np.sin(a), 0, np.cos(a)], np.cos(a), color='#f59e0b', reach=4)

    # The points that both share: on the line of the cone in the direction p, at the height r
    def cut(p):
        r = 1 / (1 - np.tan(a)*np.cos(p))
        r = np.where(np.abs(r) <= 4, r, np.nan)
        return [r*np.cos(p), r*np.sin(p), r]
    if step >= 2:
        plot_parametric(cut, 0, 2*np.pi, color='#ec4899')

# From the angle of the last step
before = {3: 0, 4: 25, 5: 45}.get(step, angle)
if angle != before:
    play(change(picture, before, angle, states=20), time=4)
else:
    picture(angle)`,
      },
      {
        name: 'The cut in its plane', mode: '2d', box: [0.5, -4, 8.5, 8.5], view: { x: 0.8, y: 0, zoom: 1 },
        sliders: [slider('angle', 0, 0, 80, 1)],
        code: `# u goes up along the plane, and v goes to the side
def picture(angle):
    a = np.radians(angle)
    curve = plot_conic(lambda u, v: np.cos(2*a)*u**2 - 2*np.sin(a)*u + v**2 - 1, color='#ec4899')
    if step >= 2:
        show_text(curve.name, 'top left', size=26, color='#ec4899', background=True)
    return curve

# The same way as in the other picture
before = {3: 0, 4: 25, 5: 45}.get(step, angle)
if angle != before:
    play(change(picture, before, angle, states=20), time=4)
else:
    curve = picture(angle)
a = np.radians(angle)
if step >= 6:
    show_formula(rf'{np.cos(2*a):.3f}\\,u^2 - {2*np.sin(a):.3f}\\,u + v^2 = 1', 'bottom left', size=22, background=True)
    show_text(f'eccentricity {curve.eccentricity:.3f}', 'bottom left', size=22, color='#f59e0b', background=True)`,
      },
    ],
    steps: [
      {
        title: 'What do you get when you cut a cone?', sliders: { angle: 0 },
        text: 'This cone has two halves that meet in one point. It is made of straight lines through this point, and each of them rises at 45 degrees.\nA plane cuts it. What curve do both share, and what happens to it when the plane is tilted?',
      },
      {
        title: 'A level plane', sliders: { angle: 0 },
        text: 'The plane has the height 1. At this height every point of the cone is 1 away from the axis.\nSo the cut is a circle with the radius 1. The flat picture looks straight at the plane.',
      },
      {
        title: 'Tilt it a little', sliders: { angle: 25 },
        text: 'The plane still meets every line of the cone in its upper half. So the curve is closed, but one side of it is higher and further away.\nIt is an ellipse. The two amber points are its foci.',
      },
      {
        title: 'As steep as the cone', sliders: { angle: 45 },
        text: 'At 45 degrees the plane is parallel to one line of the cone, and never meets it. In this direction the curve has no end.\nIt is a parabola, and it has only one focus.',
      },
      {
        title: 'Steeper than the cone', sliders: { angle: 60 },
        text: 'Now the plane also meets the lower half. The curve has two parts, one on each half.\nIt is a hyperbola. Just above 45 degrees the second part is so far away that the picture does not show it.',
      },
      {
        title: 'One number decides', sliders: { angle: 60 },
        text: 'In the flat picture u goes to the right, which is up along the slope, and v goes up, which is to the side. Both are 0 at the point (0, 0, 1). With the angle a the cut is\ncos(2a)·u² − 2·sin(a)·u + v² = 1.\nThe number before u² decides. When it is positive the curve is an ellipse, or a circle when it is 1. When it is 0 the curve is a parabola, and when it is negative the curve is a hyperbola.',
      },
      {
        title: 'Your turn', sliders: { angle: 10 },
        text: 'The eccentricity tells how far a conic is from a circle. Move angle and write it down for 0, 30, 45 and 60 degrees.\nFor which angles is it less than 1? Compare it with √2·sin(a).',
      },
    ],
  },

  planes: {
    frames: [{
      name: 'Three equations', mode: '3d', box: [-7, -5, 14, 10], camera: { position: [11, -7, 6], target: [0.6, 0.6, 0.8] },
      sliders: [slider('w', -1, -2, 3, 0.1), slider('d', 1, -3, 5, 0.1)],
      code: `# x + y + z = 3, and x - y = 0
first = draw_plane([1, 1, 1], 3, color='#3b82f6', reach=4)
if step >= 2:
    second = draw_plane([1, -1, 0], 0, color='#ec4899', reach=4)
    with drawing() as cut:
        line = draw_intersection(first, second, color='#f59e0b')
if step == 2:
    # Once around both
    play(write(cut), time=2)
    play(camera.turn(2*np.pi), time=8)

# 2x + w*z = d
def add_third(w, d):
    third = draw_plane([2, 0, w], d, color='#22c55e', reach=4)
    if (w, d) != (1, 3):
        draw_intersection(first, third, color='#22c55e')
        draw_intersection(second, third, color='#22c55e')
    if w != 1:
        # The third plane cuts the line of the others
        point = draw_intersection(line, third, color='#f59e0b')
        x, y, z = np.round(point, 3) + 0.0
        show_text(f'meet at ({x:g}, {y:g}, {z:g})', 'top left', size=20, color='#f59e0b', background=True)
        return point

if step == 4:
    # From the plane of the last step
    play(change(lambda part: add_third(-1 + part*(w + 1), 1 + part*(d - 1)), 0, 1, states=16), time=4)
elif step == 5:
    play(change(lambda part: add_third(1 + part*(w - 1), 3 + part*(d - 3)), 0, 1, states=12), time=3)
elif step >= 3:
    point = add_third(w, d)`,
    }],
    steps: [
      {
        title: 'Where do three planes meet?', hidden: ['w', 'd'],
        text: 'The points with x + y + z = 3 are a plane. Every point of it solves the equation, and no other point does.\nWhat is left when a point has to solve three equations at once?',
      },
      {
        title: 'Two planes', hidden: ['w', 'd'],
        text: 'The pink plane is x − y = 0. A point that solves both equations lies on both planes.\nSo it lies on the amber line where they cut each other. Its points are (t, t, 3 − 2t) for all numbers t.',
      },
      {
        title: 'One point', sliders: { w: -1, d: 1 },
        text: 'The green plane is 2x + w·z = d. With w = −1 and d = 1 this is 2x − z = 1. It cuts the amber line in one point, (1, 1, 1).\nTry it: 1 + 1 + 1 = 3, 1 − 1 = 0 and 2·1 − 1 = 1. Three equations, and one solution.',
      },
      {
        title: 'A whole line', sliders: { w: 1, d: 3 },
        text: 'Now the green plane is 2x + z = 3. This is the sum of the first two equations, so it says nothing new.\nThe plane turned until it contains the whole amber line, and every point of this line is a solution.',
      },
      {
        title: 'No point at all', sliders: { w: 1, d: 0 },
        text: 'Now it is 2x + z = 0. But the sum of the first two equations says 2x + z = 3. Both cannot be true, so there is no solution.\nIn the picture every two planes still meet in a line. The three lines are parallel, and no point is on all three planes.',
      },
      {
        title: 'The determinant knows it', sliders: { w: -1, d: 1 },
        text: 'Write the numbers before x, y and z as a matrix with the rows (1, 1, 1), (1, −1, 0) and (2, 0, w). Its determinant is 2·(1 − w).\nWhen it is not 0, there is exactly one solution, whatever d is. When it is 0, there is no solution, or there are endlessly many.',
      },
      {
        title: 'Your turn', sliders: { w: -1, d: 2 },
        text: 'Move w slowly up to 1. Where does the point go, and what happens at 1?\nThen set w back to −1 and d to 3, and do it again. This time the point stays where it is until w is 1. Can you say why?',
      },
    ],
  },

  lines: {
    frames: [{
      name: 'Two lines in space', mode: '3d', box: [-7, -5, 14, 10], camera: { position: [10, -9, 5], target: [0.5, -0.8, 1.2] },
      sliders: [slider('t', -2, -5, 5, 0.1), slider('s', 1, -1, 1.2, 0.05), slider('up', 0, -8, 2, 0.5)],
      code: `# One line goes along x. The other one goes through q
along = np.array([1, 0, 0])
other = np.array([0, 3, 4])
q = np.array([1, -3, 1 + up])
if step == 6:
    other = along

first = draw_line([0, 0, 0], along, color='#3b82f6', reach=6)
second = draw_line(q, other, color='#ec4899', reach=8)

if step == 1:
    # Once around both
    play(camera.turn(2*np.pi), time=9)

# A point on each line, and the way between them
def way(t, s):
    a, b = t*along, q + s*other
    size = draw_segment(a, b, color='#f59e0b')
    draw_points([a, b], size=11, color='#f59e0b')
    show_text(f'length {size:.3g}', 'top left', size=20, color='#f59e0b')
    return a, b, size

if step == 2:
    a, b, size = way(t, s)
if step == 3:
    # From the points of the last step
    play(change(lambda part: way(-2 + part*(t + 2), 1 + part*(s - 1)), 0, 1, states=16), time=4)
    a, b = t*along, q + s*other
    size = np.linalg.norm(b - a)
    if abs(size - 3) < 0.001:
        draw_angle(along, b - a, at=a, size=0.8)
        draw_angle(other, a - b, at=b, size=0.8)

if step in (4, 5):
    with drawing() as arrow:
        n = draw_cross(along, other, color='#22c55e')
if step == 4:
    play(write(arrow), time=2)
if step == 5:
    shadow = draw_projection(q, n)
    falling = draw_points([q], size=11, color='#3b82f6')
    play(falling.to(shadow), time=2)
if step >= 4:
    size = draw_distance(first, second)
    show_text(f'distance {size:.3g}', 'top left', size=20, color='#f59e0b')`,
    }],
    steps: [
      {
        title: 'How far apart are two lines?', sliders: { up: 0 }, hidden: ['t', 's', 'up'],
        text: 'In a plane, two lines that are not parallel always meet. In space they can miss each other, like two roads where one is a bridge.\nThe picture turns once, so that you can see the gap. You can also turn it yourself. How wide is the gap?',
      },
      {
        title: 'Try some points', sliders: { t: -2, s: 1, up: 0 }, hidden: ['up'],
        text: 'Take the point (t, 0, 0) on the blue line and the point (1, −3 + 3s, 1 + 4s) on the pink one. The amber way between them has the length 5.83.\nMove t and s, and make it as short as you can.',
      },
      {
        title: 'The shortest way', sliders: { t: 1, s: 0.2, up: 0 }, hidden: ['up'],
        text: 'With t = 1 and s = 0.2 the length is 3, and it cannot get shorter.\nLook at both ends: the way is at a right angle to both lines. If one of the angles were not right, a small step along that line would make the way shorter.',
      },
      {
        title: 'A direction for both', sliders: { up: 0 }, hidden: ['t', 's', 'up'],
        text: 'The lines have the directions (1, 0, 0) and (0, 3, 4). Their cross product is at a right angle to both: (0, −4, 3), the green arrow.\nThe shortest way has the same direction. It goes from (1, 0, 0) to (1, −2.4, 1.8). This is the vector (0, −2.4, 1.8), or 0.6 times the green arrow.',
      },
      {
        title: 'The distance without a search', sliders: { up: 0 }, hidden: ['t', 's', 'up'],
        text: 'Take any vector from one line to the other one, such as the blue arrow from (0, 0, 0) to (1, −3, 1). Its shadow on the green direction is exactly as long as the distance.\nMultiply the two vectors number by number and add: 1·0 + (−3)·(−4) + 1·3 = 15. Divide this by the length 5 of the green arrow. That is 3. If the result is negative, leave out the minus sign.',
      },
      {
        title: 'When the lines are parallel', sliders: { up: 0 }, hidden: ['t', 's', 'up'],
        text: 'Now both lines go along x. Their cross product is 0, and it has no direction any more. So this rule does not work here.\nBut parallel lines have the same distance everywhere. So take any point of one line and measure its distance to the other one. Here it is √(3² + 1²) = 3.16.',
      },
      {
        title: 'Your turn', sliders: { up: 0 }, hidden: ['t', 's'],
        text: 'The slider up moves the pink line up and down. For which value do the lines meet?\nFind it by hand first: the vector from line to line is now (1, −3, 1 + up). When is its product with (0, −4, 3) equal to 0?',
      },
    ],
  },

  quadrics: {
    frames: [{
      name: 'a·x² + b·y² + c·z² = d + e·z', mode: '3d', box: [-7, -5, 14, 10], camera: { position: [11, -9, 7], target: [0, 0, 0] },
      sliders: [slider('a', 1, -1, 1, 0.25), slider('b', 1, -1, 1, 0.25), slider('c', 1, -1, 1, 0.25), slider('d', 4, -4, 4, 0.5), slider('e', 0, -2, 2, 0.5)],
      code: `# Python finds the name from the numbers
def left(x, y, z):
    return a*x**2 + b*y**2 + c*z**2 - d - e*z

surface = plot_quadric(left, -5, 5, -5, 5, -5, 5, location='top right')`,
    }],
    steps: [
      {
        title: 'What is the name of this surface?', sliders: { a: 1, b: 1, c: 1, d: 4, e: 0 }, hidden: ['e'],
        text: 'All points with x² + y² + z² = 4 have the distance 2 from the origin. So this is a sphere with the radius 2.\nThe sliders change the numbers in the equation. Which other surfaces are hidden in it?',
      },
      {
        title: 'Three positive numbers', sliders: { a: 0.25, b: 1, c: 1, d: 4, e: 0 }, hidden: ['e'],
        text: 'With 0.25·x² the surface reaches x = 4, because 0.25·4² = 4. Along y and z it still reaches 2.\nIt is an ellipsoid. Three positive numbers and a positive d always give one, and the sphere is a special case.',
      },
      {
        title: 'One minus sign', sliders: { a: 1, b: 1, c: -1, d: 4, e: 0 }, hidden: ['e'],
        text: 'Now it is x² + y² − z² = 4. At the height z this is x² + y² = 4 + z², a circle that gets larger upwards and downwards.\nThere is a circle at every height, so the surface is in one piece: a hyperboloid of one sheet.',
      },
      {
        title: 'Between two surfaces', sliders: { a: 1, b: 1, c: -1, d: 0, e: 0 }, hidden: ['e'],
        text: 'With d = 0 the circle at the height 0 has shrunk to a point. The equation x² + y² = z² says that the distance from the axis is as large as the height, up or down.\nThis is a cone.',
      },
      {
        title: 'Two pieces', sliders: { a: 1, b: 1, c: -1, d: -4, e: 0 }, hidden: ['e'],
        text: 'With d = −4 the circles have x² + y² = z² − 4. Between the heights −2 and 2 the right side is negative, so nothing is there.\nTwo separate pieces are left: a hyperboloid of two sheets.',
      },
      {
        title: 'A number that is 0', sliders: { a: 1, b: 1, c: 0, d: 4, e: 0 }, hidden: ['e'],
        text: 'Without z in the equation, x² + y² = 4 is the same circle at every height.\nIt is a cylinder. If one letter is missing in an equation, the surface goes straight on in its direction.',
      },
      {
        title: 'A saddle', sliders: { a: 0.5, b: -0.5, c: 0, d: 0, e: 1 },
        text: 'Now z is there, but not as z²: 0.5·x² − 0.5·y² = z. Along x the surface bends up, and along y it bends down.\nIt is a saddle, and its full name is hyperbolic paraboloid. With b = 0.5 both bend up, and it becomes a bowl.',
      },
      {
        title: 'Your turn', sliders: { a: 1, b: -1, c: 0, d: 1, e: 0 },
        text: 'How many names can you find? This one is a hyperbolic cylinder. What does it become when d is 0?\nTry also to get a single point, and an equation that no point solves. For these two, leave e at 0 and keep at least one of a, b and c away from 0. Then it only matters which of a, b, c and d are positive, negative or 0.',
      },
    ],
  },
}
