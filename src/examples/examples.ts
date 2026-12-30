import { newBoard, newFrame, newId } from '../core/board/create'
import { withRanges, type Range } from '../core/board/place'
import type { Board, Camera, Coordinates, Mode, Parameter } from '../core/board/schema'
import { slider } from './slider'

/** Boards that show what the app can do. Their code is also there to be read, so it is short and has comments. */

export interface Example {
  /** The address, and the name of its picture in `public/pictures/examples`. */
  name: string
  title: string
  /** What one sees, and what to try. */
  text: string
  subject: 'AI' | 'Functions' | 'Linear algebra' | 'Curves' | 'Surfaces' | 'Motion' | 'Data'
  mode: Mode
  /** Width and height of the frame, in units of the board. */
  size: readonly [number, number]
  /** The middle of what the frame shows, and pixels for one unit in comparison with the board. */
  look?: readonly [x: number, y: number, zoom: number]
  /** What fills the frame, with another scale on each axis. In place of `look`. */
  ranges?: { x: Range; y: Range }
  camera?: Camera
  /** What the numbers of the code mean, when the axes are not straight. */
  coordinates?: Coordinates
  sliders: readonly Parameter[]
  code: string
}

export const EXAMPLES: readonly Example[] = [
  {
    name: 'network', title: 'How a network learns', subject: 'AI', mode: '3d', size: [14, 10],
    text: 'Training is a walk downhill. With little momentum it stays in the first valley. Give it more.',
    camera: { position: [4.6, -6.4, 4.6], target: [0, 0, 0.1] },
    sliders: [slider('momentum', 0.6, 0, 0.98, 0.01), slider('rate', 0.1, 0.01, 0.2, 0.01), slider('steps', 150, 1, 300, 1)],
    code: `# How wrong a network is, for every choice of its two weights
def loss(x, y):
    def hill(height, a, b, width):
        return height * np.exp(-((x - a)**2 + (y - b)**2) / width)
    return (0.088*(x**2 + y**2) - hill(0.8525, 1.15, -0.75, 0.75) - hill(0.385, -1.2, 0.7, 0.55)
            + hill(0.55, -0.35, -1.45, 0.6) + hill(0.4125, 1.1, 1.5, 0.7))

plot_surface(loss, -2.7, 2.7, -2.7, 2.7)

# Each step goes downhill, and keeps a part of the step before
x, y, dx, dy, e = -2.2, 2.0, 0, 0, 0.001
path = [(x, y)]
for step in range(int(steps)):
    dx = momentum*dx - rate * (loss(x + e, y) - loss(x - e, y)) / (2*e)
    dy = momentum*dy - rate * (loss(x, y + e) - loss(x, y - e)) / (2*e)
    x, y = x + dx, y + dy
    path.append((x, y))

x, y = np.array(path).T
z = loss(x, y) + 0.04
plot_parametric(lambda t: [np.interp(t, np.arange(len(x)), one) for one in (x, y, z)], 0, len(x) - 1, color='#8b5cf6')
draw_points(np.column_stack([x, y, z])[::10], size=8, color='#8b5cf6')
draw_points([[x[-1], y[-1], z[-1] + 0.05]], size=20, color='#8b5cf6')`,
  },
  {
    name: 'words', title: 'Words in space', subject: 'AI', mode: '3d', size: [13, 10],
    text: 'A language model gives every word a place. Words that mean the same are neighbours, in all languages.',
    camera: { position: [3.3, -5.3, 3.5], target: [0, 0, 1.15] },
    sliders: [slider('languages', 4, 1, 4, 1)],
    code: `# A small model of such a space. A real one has a thousand directions, and not three
meanings = {
    '#3b82f6': ([-1.75, -0.7, 0.55], ['water', 'agua', 'Wasser', 'вода']),
    '#ef5222': ([1.65, -0.95, 1.05], ['fire', 'fuego', 'Feuer', 'вогонь']),
    '#d6457f': ([0.35, 1.3, 2.05], ['love', 'amor', 'Liebe', 'любов']),
    '#b7791f': ([-1.1, 1.0, 1.95], ['light', 'luz', 'Licht', 'світло']),
}
# How far each language is from the middle of a meaning
places = np.array([[0, 0, 0], [0.66, 0.2, 0.2], [-0.3, -0.28, 0.46], [0.2, -0.4, -0.42]])

for color, (middle, words) in meanings.items():
    draw(np.array(middle) * 0.86, color=color)
    for place, word in list(zip(places, words))[:int(languages)]:
        draw_points([middle + place], size=14, color=color)
        show_text(word, middle + place, size=9, side='free')`,
  },
  {
    name: 'ripple', title: 'A ripple in 3D', subject: 'Surfaces', mode: '3d', size: [14, 10],
    text: 'Waves run away from the middle. Press play at t, and drag the picture to turn it.',
    camera: { position: [13, 9, 10], target: [0, 0, 0] },
    sliders: [slider('t', 0, 0, 6.28, 0.02), slider('height', 1.6, 0, 3, 0.1)],
    code: `# The height depends on the distance r from the middle
def wave(x, y):
    r = np.sqrt(x**2 + y**2)
    return height * np.sin(2*r - 2*t) / (1 + 0.6*r)

plot_surface(wave, -6, 6, -6, 6)`,
  },
  {
    name: 'matrix', title: 'What a matrix does', subject: 'Linear algebra', mode: '2d', size: [14, 10],
    text: 'A matrix moves the whole plane. Move a, b, c and d, and watch the grid and the area.',
    sliders: [slider('a', 2, -3, 3, 0.1), slider('b', 1, -3, 3, 0.1), slider('c', 0.5, -3, 3, 0.1), slider('d', 1.5, -3, 3, 0.1)],
    code: `# The plane after the matrix [[a, b], [c, d]]
for n in range(-8, 9):
    plot_parametric(lambda t: [a*n + b*t, c*n + d*t], -8, 8, color='#8b5cf660')
    plot_parametric(lambda t: [a*t + b*n, c*t + d*n], -8, 8, color='#0891b260')

# Its columns are the places where (1, 0) and (0, 1) go
fill_determinant([[a, b], [c, d]], color='#ef522250')
draw([a, c], color='#d6457f')
draw([b, d], color='#0d9f6e')
draw_matrix([[a, b], [c, d]], 'top right', size=24, background=True)`,
  },
  {
    name: 'spirograph', title: 'Spirograph', subject: 'Curves', mode: '2d', size: [12, 10], look: [0, 0, 0.82],
    text: 'A small wheel rolls inside a ring, and a pen on it draws. Every wheel gives another flower.',
    sliders: [slider('wheel', 2.1, 0.5, 4.5, 0.1), slider('pen', 3, 0, 5, 0.1), slider('turns', 21, 1, 50, 0.1)],
    code: `# The ring has the radius 5
gap = 5 - wheel
plot_parametric(
    lambda t: [gap*np.cos(t) + pen*np.cos(gap*t/wheel) * 0.7,
               gap*np.sin(t) - pen*np.sin(gap*t/wheel) * 0.7],
    0, 2*np.pi*turns, color='#ef5222')
plot_parametric('5*cos(t)', '5*sin(t)', 0, 2*np.pi, color='#3b82f660')`,
  },
  {
    name: 'circle', title: 'Where the sine comes from', subject: 'Functions', mode: '2d', size: [16, 7], look: [2.4, 0, 1.55],
    text: 'A point goes around a circle. Its height, drawn beside it, is the sine of the angle.',
    sliders: [slider('angle', 1.1, 0, 6.28, 0.02)],
    code: `# A circle to the left, and the sine to the right
x, y = np.cos(angle) - 1.5, np.sin(angle)
plot_parametric('cos(t) - 1.5', 'sin(t)', 0, 2*np.pi, color='#3b82f6')
plot_parametric(lambda t: [-1.5 + t*np.cos(angle), t*np.sin(angle)], 0, 1, color='#d6457f')

plot('sin(x)', 0, 2*np.pi, color='#ef522250')
if angle > 0:
    plot('sin(x)', 0, angle, color='#ef5222')

# The same height on both sides
plot_parametric(lambda t: [t, y + 0*t], x, angle, color='#0d9f6e80')
draw_points([[x, y], [angle, y]], size=11, color='#0d9f6e')`,
  },
  {
    name: 'tangent', title: 'The slope of a curve', subject: 'Functions', mode: '2d', size: [13, 9],
    text: 'The tangent touches the curve at one point. Its slope is the derivative there.',
    sliders: [slider('p', 1.5, -4, 4, 0.05)],
    code: `def f(x):
    return x**3/12 - x

def derivative(x):
    return x**2/4 - 1

slope = derivative(p)
plot(f, -6, 6, color='#3b82f6')
plot(lambda x: f(p) + slope*(x - p), -6, 6, color='#ef5222')
plot(derivative, -6, 6, color='#0d9f6e60')
draw_points([[p, f(p)]], size=11, color='#ef5222')
show_formula(rf"f'({p:.2f}) = {slope:.2f}", 'bottom left', size=20, color='#ef5222', background=True)`,
  },
  {
    name: 'fourier', title: 'A square from circles', subject: 'Functions', mode: '2d', size: [14, 8], look: [0, 0, 1.4],
    text: 'Add enough smooth waves, and they become a square one. Move terms to add more of them.',
    sliders: [slider('terms', 5, 1, 40, 1)],
    code: `# The square wave, and the sum of its first waves
odd = np.arange(1, 2*int(terms), 2)

plot(lambda x: np.sign(np.sin(x)), -5, 5, color='#3b82f670')
plot(lambda x: sum(4/(np.pi*k) * np.sin(k*x) for k in odd), -5, 5, color='#ef5222')`,
  },
  {
    name: 'taylor', title: 'Taylor polynomials', subject: 'Functions', mode: '2d', size: [15, 9], look: [0, 0, 1.05],
    text: 'A polynomial that knows only one point of a function. With a higher degree it follows further.',
    sliders: [slider('degree', 5, 1, 21, 2)],
    code: `def taylor(x):
    # x - x³/3! + x⁵/5! - ...
    result = 0
    for k in range(1, int(degree) + 1, 2):
        result = result + (-1)**(k//2) * x**k / math.factorial(k)
    return result

plot('sin(x)', -7, 7, color='#3b82f6')
plot(taylor, -7, 7, color='#d6457f')
draw_points([[0, 0]], size=10, color='#d6457f')`,
  },
  {
    name: 'eigenvectors', title: 'Find the eigenvectors', subject: 'Linear algebra', mode: '2d', size: [12, 10], look: [0, 0, 1.2],
    text: 'Turn the blue vector until the red one lies on the same line. Then you have an eigenvector.',
    sliders: [slider('angle', 1, 0, 6.28, 0.02)],
    code: `M = np.array([[2, 1], [1, 1.5]])
v = np.array([np.cos(angle), np.sin(angle)])

# Every place that M can send a vector of length 1 to
plot_parametric(lambda t: [M[0, 0]*np.cos(t) + M[0, 1]*np.sin(t), M[1, 0]*np.cos(t) + M[1, 1]*np.sin(t)],
                0, 2*np.pi, color='#ef522250')
plot_parametric('cos(t)', 'sin(t)', 0, 2*np.pi, color='#3b82f650')

# The answer, in case you want to see it
values, vectors = np.linalg.eig(M)
for one in vectors.T:
    plot_parametric(lambda t: [t*one[0], t*one[1]], -5, 5, color='#0d9f6e50')

draw(M @ v, color='#ef5222')
draw(v, color='#3b82f6')
draw_matrix(M, 'top right', size=22, background=True)`,
  },
  {
    name: 'cassini', title: 'Curves of an equation', subject: 'Curves', mode: '2d', size: [13, 9], look: [0, 0, 1.4],
    text: 'Points whose distances to two centres have the same product. One oval becomes two.',
    sliders: [slider('size', 2.05, 0.5, 3.5, 0.01)],
    code: `# The two centres are at (-2, 0) and (2, 0)
for one, color in [(size, '#ef5222'), (size + 0.4, '#8b5cf680'), (size + 0.8, '#3b82f660')]:
    plot_implicit(lambda x, y: ((x - 2)**2 + y**2) * ((x + 2)**2 + y**2) - one**4,
                  -5, 5, -4, 4, color=color)
draw_points([[-2, 0], [2, 0]], size=9, color='#d6457f')`,
  },
  {
    name: 'lorenz', title: 'The butterfly of chaos', subject: 'Motion', mode: '3d', size: [13, 10],
    text: 'Three simple equations of the weather never repeat. A small step of r changes everything.',
    camera: { position: [62, -56, 38], target: [0, 0, 24] },
    sliders: [slider('r', 28, 1, 60, 0.5)],
    code: `# The equations of Edward Lorenz, solved in small steps
def speed(x, y, z):
    return 10*(y - x), x*(r - z) - y, x*y - 8/3*z

def draw_path(points, color):
    count = np.arange(len(points))
    plot_parametric(lambda t: [np.interp(t, count, one) for one in points.T], 0, len(points) - 1, color=color)

x, y, z = 1.0, 1.0, 20.0
dt, path = 0.01, []
for step in range(6000):
    a, b, c = speed(x, y, z)
    p, q, s = speed(x + a*dt/2, y + b*dt/2, z + c*dt/2)
    x, y, z = x + p*dt, y + q*dt, z + s*dt
    path.append((x, y, z))

# The colour is the time
colors = ['#8b5cf6', '#b04fc0', '#d6457f', '#ef5222', '#e07a1f', '#b7791f']
for color, part in zip(colors, np.array_split(np.array(path), len(colors))):
    draw_path(part, color)`,
  },
  {
    name: 'waves', title: 'Two waves meet', subject: 'Functions', mode: '3d', size: [13, 10],
    text: 'Where the waves agree, the surface rises. Where they do not, it stays still.',
    camera: { position: [5.4, -7.6, 6.6], target: [0, 0, -0.2] },
    sliders: [slider('distance', 2.2, 0, 5, 0.1), slider('t', 0, 0, 6.28, 0.02)],
    code: `# Two stones fall into the water, and each one makes rings
def rings(x, y, middle):
    r = np.sqrt((x - middle)**2 + y**2)
    return np.cos(4.4*r - t) / (1 + 0.8*r)

plot_surface(lambda x, y: 0.42 * (rings(x, y, -distance/2) + rings(x, y, distance/2)), -3, 3, -3, 3, resolution=140)`,
  },
  {
    name: 'torus', title: 'A circle around a circle', subject: 'Surfaces', mode: '3d', size: [13, 10],
    text: 'One circle turns around another one, and the result is a surface.',
    camera: { position: [2.4, -4.6, 3.8], target: [0, 0, -0.1] },
    sliders: [slider('thickness', 0.58, 0.1, 1.2, 0.01)],
    code: `# All points whose distance from the large circle is the thickness
plot_implicit_3d(lambda x, y, z: (np.sqrt(x**2 + y**2) - 1.35)**2 + z**2 - thickness**2,
                 -2.7, 2.7, -2.7, 2.7, -1.35, 1.35, resolution=70)`,
  },
  {
    name: 'gyroid', title: 'A surface without an end', subject: 'Surfaces', mode: '3d', size: [13, 10],
    text: 'The gyroid divides space into two equal halves. Butterflies have it in their wings.',
    camera: { position: [11, 8, 7], target: [0, 0, 0] },
    sliders: [slider('c', 0, -1.3, 1.3, 0.05)],
    code: `# All points where this sum is c
plot_implicit_3d('sin(x)*cos(y) + sin(y)*cos(z) + sin(z)*cos(x) - c',
                 -4, 4, -4, 4, -4, 4, resolution=60)`,
  },
  {
    name: 'regression', title: 'A line through data', subject: 'Data', mode: '2d', size: [13, 9], look: [0, 0, 1.1],
    text: 'Points with noise, and the line that fits them best. More noise makes the line less sure.',
    sliders: [slider('noise', 1, 0, 4, 0.1), slider('count', 60, 3, 300, 1)],
    code: `random = np.random.default_rng(7)
x = random.uniform(-5, 5, int(count))
y = 0.6*x + 0.5 + noise * random.normal(size=len(x))

# The line with the smallest sum of squares
m, b = np.polyfit(x, y, 1)

draw_points(np.column_stack([x, y]), size=7, color='#3b82f6b0')
plot(lambda x: m*x + b, -5.5, 5.5, color='#ef5222')
show_formula(rf'y = {m:.2f}x {b:+.2f}', 'top left', size=22, color='#ef5222', background=True)`,
  },
  {
    name: 'chance', title: 'Chance is an area', subject: 'Data', mode: '2d', size: [13, 9], ranges: { x: [-4.6, 4.6], y: [-0.06, 0.52] },
    text: 'The area between low and high is the chance of a value there. With few degrees of freedom, values far away are more common.',
    sliders: [slider('low', -1, -4, 0, 0.1), slider('high', 2, 0, 4, 0.1), slider('freedom', 3, 1, 30, 1)],
    code: `# The t distribution, with its chance between two values
chance = draw_distribution(distribution('t', freedom), low, high)

# The normal distribution, for comparison
plot(distribution('normal').pdf, -5, 5, color='#f59e0b')
between = distribution('normal').cdf(high) - distribution('normal').cdf(low)
show_text(f'normal: {between:.4f}', 'top left', size=18, color='#f59e0b', background=True)`,
  },
  {
    name: 'belief', title: 'Learn from every try', subject: 'Data', mode: '2d', size: [13, 9], ranges: { x: [-0.06, 1.06], y: [-0.7, 9] },
    text: 'How often does it work? The grey curve is the belief before the tries, and the blue one the belief after them. Change both.',
    sliders: [slider('successes', 14, 0, 50, 1), slider('failures', 6, 0, 50, 1), slider('a', 2, 1, 20, 1), slider('b', 2, 1, 20, 1)],
    code: `# The belief before the tries is Beta(a, b). It is a choice, and with few tries it matters
after = draw_bayes(successes, failures, first=a, second=b)
name_axes('chance that it works', 'density')`,
  },
  {
    name: 'neurons', title: 'A small network draws borders', subject: 'AI', mode: '2d', size: [13, 9], look: [0, 0.4, 1.25],
    text: 'It learns to tell two half moons apart. Points with a white middle are the test: it has not seen them. Try it with one neuron.',
    sliders: [slider('neurons', 8, 1, 12, 1), slider('steps', 300, 0, 400, 1), slider('seed', 2, 1, 100, 1)],
    code: `# Two half moons with noise
random = np.random.default_rng(int(seed))
angle = random.uniform(0, np.pi, 240)
kind = np.arange(240) % 2
x = np.where(kind == 0, np.cos(angle) - 0.5, 0.5 - np.cos(angle)) * 2
y = np.where(kind == 0, np.sin(angle) - 0.25, 0.25 - np.sin(angle)) * 2
points = np.column_stack([x, y]) + 0.4*random.normal(size=(240, 2))

# It learns from 160 of the points, and the other 80 are the test
seen, new, seen_kind, new_kind = split_data(points, kind, test=1/3, seed=int(seed))
network = train_network(seen, seen_kind, hidden=neurons, steps=steps, seed=seed)

draw_regions(network.predict, -5.2, 5.2, -3.2, 4, groups=[0, 1])
scatter(*points.T, group=np.where(kind == 0, 'upper moon', 'lower moon'), color=['#e69f00', '#3b82f6'], size=10)
draw_points(new, size=4, color='#ffffff')
right = [(network.predict(one) == truth).mean() for one, truth in [(seen, seen_kind), (new, new_kind)]]
show_text(f'right: {100*right[0]:.0f}% of the training, {100*right[1]:.0f}% of the test', 'top left', size=18, background=True)`,
  },
  {
    name: 'together', title: 'What belongs together', subject: 'Data', mode: '2d', size: [13, 10], ranges: { x: [-2.4, 6.7], y: [0, 7.8] },
    text: 'Each cell has the correlation of two measured values of 178 wines, from −1 to 1. Inside one kind of grape it can be very different.',
    sliders: [],
    code: `wine = dataset('wine')
names = ['alcohol', 'ash', 'magnesium', 'flavanoids', 'color intensity', 'proline']

table = [[correlation(wine[a], wine[b]) for b in names] for a in names]
heat_map(table, middle=0, title='Correlation', write=True)
for place, name in enumerate(names):
    show_text(f'{place + 1} {name}', [0, place + 1], size=13, side='left', distance=6)`,
  },
  {
    name: 'square', title: 'Complete the square', subject: 'Functions', mode: '2d', size: [14, 10], look: [4.2, 2.6, 1.1],
    text: 'An equation is solved by moving a piece of paper. Here x is a length, so the second solution, a negative number, is left out.',
    sliders: [slider('x', 2, 1, 3, 0.5), slider('b', 6, 2, 8, 2)],
    code: `# x*x + b*x = c. The left side is a square and a strip beside it
half, c = b/2, x*x + b*x
def box(left, low, width, height, color):
    return draw_polygon([[left, low], [left + width, low], [left + width, low + height], [left, low + height]], color=color)
def equation(text):
    return show_formula(text, 'top right', size=34, background=True)

box(0, 0, x, x, '#3b82f6')
box(x, 0, half, x, '#22c55e')
strip = box(x + half, 0, half, x, '#22c55e')
show_formula('x^2', [x/2, x/2])
show_formula(f'{half:g}x', [x + half/2, x/2])
solving = equation(rf'x^2 + {b:g}x = {c:g}')
wait(1)

# Half of the strip turns, and lies on top of the square
start, end = np.array([x + 1.5*half, x/2]), np.array([x/2, x + half/2])
way = end - start
around = (start + end)/2 + np.array([-way[1], way[0]])/2
play(strip.rotate(np.pi/2, around=around), time=2)
wait(0.5)

# The corner that is missing. Both sides of the equation get it
with drawing() as corner:
    box(x, x, half, half, '#f59e0b')
    show_formula(f'{half**2:g}', [x + half/2, x + half/2])
play(fade_in(corner),
     solving.to(equation(rf'x^2 + {b:g}x + {half**2:g} = {c:g} + {half**2:g}')), time=1.5)
wait(1)
play(solving.to(equation(rf'(x + {half:g})^2 = {(x + half)**2:g}')), time=1.5)
wait(1)
# The other root would be negative, and x is the length of a side
play(solving.to(equation(rf'x + {half:g} = {x + half:g}')), time=1.5)
wait(1)
play(solving.to(equation(rf'x = {x:g}')), time=1.5)`,
  },
  {
    name: 'flower', title: 'A wave becomes a flower', subject: 'Curves', mode: '2d', size: [13, 10], look: [0, 0, 1.15],
    text: 'The code draws a simple wave. Then the axes bend, and the wave goes with them. Give it more petals.',
    coordinates: { type: 'polar' },
    sliders: [slider('petals', 6, 1, 12, 1), slider('deep', 1, 0, 1.5, 0.1)],
    code: `# In polar coordinates a formula says how far away the curve is, for each angle
fill_between(lambda a: 0*a, lambda a: 2.5 + deep*np.cos(petals*a), 0, 2*np.pi, color='#d6457f')
plot(lambda a: 2.5 + deep*np.cos(petals*a), 0, 2*np.pi, color='#d6457f')
plot('1', 0, 2*np.pi, color='#f59e0b')

# Straight axes first, and then round ones. An upright line becomes a circle
play(space.bend(), time=5)`,
  },
  {
    name: 'towers', title: 'Two towers that nobody sees', subject: 'Functions', mode: '3d', size: [14, 10],
    text: 'The curve is smooth everywhere, but its series ends at 1. From the side one sees why: two towers stand at i and −i.',
    camera: { position: [0, -9, 2.2], target: [0, 0, 1.1] },
    sliders: [slider('far', 1, 0.5, 2, 0.1)],
    code: `# 1/(1 + x**2), for the real numbers. There it is only a hill
def f(z):
    return 1/(1 + (z/far)**2)
plot_parametric(lambda t: [t, 0*t, f(t)], -3.5, 3.5, color='#f59e0b')

# Its Taylor series, with more and more parts. Between -far and far it comes nearer and nearer to
# the hill. Beyond that it runs away, and is cut at the height 3. It stands 0.02 in front of the hill
def series(parts):
    def height(t):
        return sum((-1)**k * (t/far)**(2*k) for k in range(round(parts) + 1))
    reach = far * 3**(1/(2*max(round(parts), 1)))
    plot_parametric(lambda t: [t, 0*t - 0.02, np.where(np.abs(height(t)) <= 3, height(t), np.nan)], -reach, reach, color='#22c55e')
play(change(series, 1, 12, states=11), time=4, ease='linear')

# The same formula for all complex numbers x + iy. The towers have no top, so they are cut at 3.
# With 1e-9 more it is never exactly at i, where one would divide by 0
def size(x, y):
    return np.minimum(np.abs(f(x + 1j*y + 1e-9)), 3)
play(fade_in(plot_surface(size, -3.5, 3.5, -2.8, 2.8, color='#3b82f680')), time=1.5)
play(camera.turn(0.9, tilt=0.5), time=4)
play(write(plot_parametric(lambda t: [far*np.cos(t), far*np.sin(t), 0*t], 0, 2*np.pi, color='#ef5222')), time=2)`,
  },
]

export const pictureOf = (name: string, theme: 'light' | 'dark') => `${import.meta.env.BASE_URL}pictures/examples/${name}-${theme}.webp`

export function exampleBoard(name: string): Board | null {
  const example = EXAMPLES.find(one => one.name === name)
  if (!example) return null
  const { title, mode, size: [width, height], look = [0, 0, 1], ranges, camera, coordinates, sliders, code } = example
  const frame = newFrame({
    id: newId(), name: title, parentId: null, mode, origin: [0, 0, 0],
    bounds: { x: -width / 2, y: -height / 2, width, height },
    view: { x: look[0], y: look[1], zoom: look[2] },
    ...(camera && { camera }),
    ...(coordinates && { coordinates }),
    parameters: sliders.map(one => ({ ...one })), code,
  })
  return { ...newBoard(newId(), title), frames: [ranges ? withRanges(frame, ranges.x, ranges.y) : frame] }
}
