import { newBoard, newFrame, newId } from '../core/board/create'
import type { Board, Camera, Mode, Parameter } from '../core/board/schema'

/** Boards that show what the app can do. Their code is also there to be read, so it is short and has comments. */

export interface Example {
  /** The address, and the name of its picture in `public/examples`. */
  name: string
  title: string
  /** What one sees, and what to try. */
  text: string
  subject: 'Functions' | 'Linear algebra' | 'Curves' | 'Surfaces' | 'Motion' | 'Data'
  mode: Mode
  /** Width and height of the frame, in units of the board. */
  size: readonly [number, number]
  /** The middle of what the frame shows, and pixels for one unit in comparison with the board. */
  look?: readonly [x: number, y: number, zoom: number]
  camera?: Camera
  sliders: readonly Parameter[]
  code: string
}

const slider = (name: string, value: number, min: number, max: number, step: number): Parameter => ({ name, value, min, max, step })

export const EXAMPLES: readonly Example[] = [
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
fill_determinant([[a, b], [c, d]], color='#ec489950')
draw([a, c], color='#e8590c')
draw([b, d], color='#0d9f6e')
draw_matrix([[a, b], [c, d]], [3.2, 4.2], size=24)`,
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
    0, 2*np.pi*turns, color='#ec4899')
plot_parametric('5*cos(t)', '5*sin(t)', 0, 2*np.pi, color='#3b82f660')`,
  },
  {
    name: 'circle', title: 'Where the sine comes from', subject: 'Functions', mode: '2d', size: [16, 7], look: [2.4, 0, 1.55],
    text: 'A point goes around a circle. Its height, drawn beside it, is the sine of the angle.',
    sliders: [slider('angle', 1.1, 0, 6.28, 0.02)],
    code: `# A circle to the left, and the sine to the right
x, y = np.cos(angle) - 1.5, np.sin(angle)
plot_parametric('cos(t) - 1.5', 'sin(t)', 0, 2*np.pi, color='#3b82f6')
plot_parametric(lambda t: [-1.5 + t*np.cos(angle), t*np.sin(angle)], 0, 1, color='#e8590c')

plot('sin(x)', 0, 2*np.pi, color='#ec489950')
if angle > 0:
    plot('sin(x)', 0, angle, color='#ec4899')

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
plot(lambda x: f(p) + slope*(x - p), -6, 6, color='#ec4899')
plot(derivative, -6, 6, color='#0d9f6e60')
draw_points([[p, f(p)]], size=11, color='#ec4899')
show_formula(rf"f'({p:.2f}) = {slope:.2f}", [-3.4, -3.4], size=20, color='#ec4899')`,
  },
  {
    name: 'fourier', title: 'A square from circles', subject: 'Functions', mode: '2d', size: [14, 8], look: [0, 0, 1.4],
    text: 'Add enough smooth waves, and they become a square one. Move terms to add more of them.',
    sliders: [slider('terms', 5, 1, 40, 1)],
    code: `# The square wave, and the sum of its first waves
odd = np.arange(1, 2*int(terms), 2)

plot(lambda x: np.sign(np.sin(x)), -5, 5, color='#3b82f670')
plot(lambda x: sum(4/(np.pi*k) * np.sin(k*x) for k in odd), -5, 5, color='#ec4899')`,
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
plot(taylor, -7, 7, color='#e8590c')
draw_points([[0, 0]], size=10, color='#e8590c')`,
  },
  {
    name: 'eigenvectors', title: 'Find the eigenvectors', subject: 'Linear algebra', mode: '2d', size: [12, 10], look: [0, 0, 1.2],
    text: 'Turn the blue vector until the pink one lies on the same line. Then you have an eigenvector.',
    sliders: [slider('angle', 1, 0, 6.28, 0.02)],
    code: `M = np.array([[2, 1], [1, 1.5]])
v = np.array([np.cos(angle), np.sin(angle)])

# Every place that M can send a vector of length 1 to
plot_parametric(lambda t: [M[0, 0]*np.cos(t) + M[0, 1]*np.sin(t), M[1, 0]*np.cos(t) + M[1, 1]*np.sin(t)],
                0, 2*np.pi, color='#ec489950')
plot_parametric('cos(t)', 'sin(t)', 0, 2*np.pi, color='#3b82f650')

# The answer, in case you want to see it
values, vectors = np.linalg.eig(M)
for one in vectors.T:
    plot_parametric(lambda t: [t*one[0], t*one[1]], -5, 5, color='#0d9f6e50')

draw(M @ v, color='#ec4899')
draw(v, color='#3b82f6')
draw_matrix(M, [1.6, 3.6], size=22)`,
  },
  {
    name: 'cassini', title: 'Curves of an equation', subject: 'Curves', mode: '2d', size: [13, 9], look: [0, 0, 1.4],
    text: 'Points whose distances to two centres have the same product. One oval becomes two.',
    sliders: [slider('size', 2.05, 0.5, 3.5, 0.01)],
    code: `# The two centres are at (-2, 0) and (2, 0)
for one, color in [(size, '#ec4899'), (size + 0.4, '#8b5cf680'), (size + 0.8, '#3b82f660')]:
    plot_implicit(lambda x, y: ((x - 2)**2 + y**2) * ((x + 2)**2 + y**2) - one**4,
                  -5, 5, -4, 4, color=color)
draw_points([[-2, 0], [2, 0]], size=9, color='#e8590c')`,
  },
  {
    name: 'lorenz', title: 'The butterfly of chaos', subject: 'Motion', mode: '3d', size: [13, 10],
    text: 'Three simple equations of the weather never repeat. A small step of r changes everything.',
    camera: { position: [62, -56, 38], target: [0, 0, 24] },
    sliders: [slider('r', 28, 1, 60, 0.5)],
    code: `# The equations of Edward Lorenz, solved in small steps
def speed(x, y, z):
    return 10*(y - x), x*(r - z) - y, x*y - 8/3*z

x, y, z = 1.0, 1.0, 20.0
dt, path = 0.01, []
for step in range(6000):
    a, b, c = speed(x, y, z)
    p, q, s = speed(x + a*dt/2, y + b*dt/2, z + c*dt/2)
    x, y, z = x + p*dt, y + q*dt, z + s*dt
    path.append((x, y, z))

path = np.array(path).T
times = np.arange(len(path[0]))
plot_parametric(lambda t: [np.interp(t, times, one) for one in path], 0, len(times) - 1, color='#ec4899')`,
  },
  {
    name: 'gyroid', title: 'A surface without an end', subject: 'Surfaces', mode: '3d', size: [13, 10],
    text: 'The gyroid divides space into two equal halves. Butterflies have it in their wings.',
    camera: { position: [11, 8, 7], target: [0, 0, 0] },
    sliders: [slider('c', 0, -1.3, 1.3, 0.05)],
    code: `# All points where this sum is c
plot_implicit_3d('sin(x)*cos(y) + sin(y)*cos(z) + sin(z)*cos(x) - c',
                 -4, 4, -4, 4, -4, 4, resolution=60, grid=False)`,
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
plot(lambda x: m*x + b, -5.5, 5.5, color='#ec4899')
show_formula(rf'y = {m:.2f}x {b:+.2f}', [-5, 3.8], size=22, color='#ec4899')`,
  },
]

export const pictureOf = (name: string, theme: 'light' | 'dark') => `${import.meta.env.BASE_URL}examples/${name}-${theme}.webp`

export function exampleBoard(name: string): Board | null {
  const example = EXAMPLES.find(one => one.name === name)
  if (!example) return null
  const { title, mode, size: [width, height], look = [0, 0, 1], camera, sliders, code } = example
  return {
    ...newBoard(newId(), title),
    frames: [newFrame({
      id: newId(), name: title, parentId: null, mode, origin: [0, 0, 0],
      bounds: { x: -width / 2, y: -height / 2, width, height },
      view: { x: look[0], y: look[1], zoom: look[2] },
      ...(camera && { camera }),
      parameters: sliders.map(one => ({ ...one })), code,
    })],
  }
}
