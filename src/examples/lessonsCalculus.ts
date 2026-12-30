import type { LessonContent } from './lessonBoards'
import { slider } from './slider'

export const CALCULUS: Record<string, LessonContent> = {
  derivative: {
    frames: [{
      name: 'A curve and a line', mode: '2d', box: [-7, -5, 14, 10], view: { x: 0.5, y: 1.2, zoom: 1 },
      sliders: [slider('a', 2, -4, 5, 0.1), slider('h', 2, 0.01, 3, 0.01)],
      code: `f = 'x**2/4'
plot(f, -10, 10, color='#3b82f6')

def height(x):
    return x**2/4

# The line through two points of the curve
def secant(h):
    slope = (height(a + h) - height(a)) / h
    draw_line([a, height(a)], [1, slope], color='#22c55e')
    draw_points([[a, height(a)]], size=11, color='#f59e0b')
    draw_points([[a + h, height(a + h)]], size=11, color='#22c55e')
    show_text(f'slope {slope:.5g}', 'top left', size=22, color='#22c55e', background=True)
    return slope

# The line that touches it
def tangent(at):
    slope = plot_tangent(f, at)
    draw_points([[at, height(at)]], size=11, color='#f59e0b')
    if np.isfinite(slope):
        show_text(f'slope {slope:.4g}', 'top left', size=22, color='#f59e0b', background=True)
        if step >= 6:
            draw_points([[at, slope]], size=9, color='#8b5cf6')
    return slope

if step == 1:
    draw_points([[a, height(a)]], size=11, color='#f59e0b')
elif step == 2:
    slope = secant(h)
elif step in (3, 4):
    # From the h of the last step
    play(change(secant, 2 if step == 3 else 0.5, h, states=16), time=4, ease='slow end')
elif step == 5:
    slope = tangent(a)
    # Go near, and back again
    play(view.to([a, height(a)], zoom=8), time=3)
    wait(1)
    play(view.reset(), time=2)
elif step == 6:
    # From left to right, and then to a. The violet line grows with the point, and then to both sides
    def walk(part):
        plot_derivative(f, np.interp(part, [0, 0.7, 1], [-4.1, -4.1, -10]), np.interp(part, [0, 0.7, 1], [-4, 4, 10]), color='#8b5cf6')
        tangent(np.interp(part, [0, 0.7, 1], [-4, 4, a]))
    play(change(walk, 0, 1, states=30), time=7)
else:
    plot_derivative(f, -10, 10, color='#8b5cf6')
    slope = tangent(a)`,
    }],
    steps: [
      {
        title: 'How steep is a curve at one point?', sliders: { a: 2 }, hidden: ['h'],
        text: 'A path that rises by 1 while it goes 2 to the right has the slope 1/2. To calculate it like this, you need two points.\nBut the curve y = x²/4 seems to have some steepness at the amber point alone. What number is it?',
      },
      {
        title: 'Take a second point', sliders: { a: 2, h: 2 },
        text: 'The green point is h = 2 further to the right. The line through both points has the slope\n(4 − 1) / 2 = 1.5.',
      },
      {
        title: 'Bring it nearer', sliders: { a: 2, h: 0.5 },
        text: 'While h goes from 2 to 0.5, the line turns a little. With h = 0.5 its slope is 1.125.\nMove h down slowly. The line does not jump around. It turns towards a last position.',
      },
      {
        title: 'As near as you like', sliders: { a: 2, h: 0.01 },
        text: 'With h = 0.01 the slope is 1.0025. For this curve at x = 2 it is always 1 + h/4.\nFor h = 0 the quotient would be 0/0, which has no value. But the slope comes as near to 1 as you like when h is small enough. So 1 is its limit.',
      },
      {
        title: 'The tangent', sliders: { a: 2 }, hidden: ['h'],
        text: 'The line through the amber point with this slope is the tangent. Its slope is the derivative of the function at this place: f′(2) = 1.\nLook at the point from near by. The nearer you are, the less the curve differs from its tangent. Move a and see how the slope changes.',
      },
      {
        title: 'A slope for every x', sliders: { a: -2 }, hidden: ['h'],
        text: 'While the tangent goes along the curve, the violet point has the slope as its height. All these points together are a function too, the derivative f′(x) = x/2.\nIt is negative where the curve falls, 0 where the curve is flat, and positive where the curve rises. At x = −2 it is −1.',
      },
      {
        title: 'Your turn', sliders: { a: -2 }, hidden: ['h'],
        text: 'Where does the curve have the slope 2? Find it with a, and check it with f′(x) = x/2.\nThen open Python. In the first line replace \'x**2/4\' with \'abs(x)\', and in the function height replace x**2/4 with abs(x). Move a to 0. What does the board say about the slope there, and why?',
      },
    ],
  },

  rectangles: {
    frames: [{
      name: 'The area below a curve', mode: '2d', box: [-6, -5, 12, 10], view: { x: 2.1, y: 1.9, zoom: 1.6 },
      sliders: [slider('n', 4, 1, 64, 1), slider('kind', 0, 0, 3, 1)],
      code: `f = 'x**2/4'

# kind is 0, 1, 2 or 3
name = ['left', 'right', 'midpoint', 'trapezoid'][int(kind)]
plot(f, -10, 10, color='#f59e0b')

def sums(parts, name):
    with drawing() as rectangles:
        show_text(name, 'top left', size=18, background=True)
        plot_riemann(f, 0, 4, parts, name, location='top left')
    return rectangles

if step == 1:
    fill_between(f, 0, 0, 4)
elif step in (3, 6):
    # From the heights at the left sides
    play(sums(n, 'left').to(sums(n, name)), time=2)
elif step in (4, 5):
    # Twice as many parts, again and again
    counts = [min(4, int(n))]
    while counts[-1] < n:
        counts.append(min(2*counts[-1], n))
    shown = sums(counts[0], name)
    for parts in counts[1:]:
        play(shown.to(sums(parts, name)), time=1.5)
        wait(0.5)
else:
    sums(n, name)`,
    }],
    steps: [
      {
        title: 'How do rectangles measure the area under a curve?', hidden: ['n', 'kind'],
        text: 'How large is the blue area under y = x²/4, from 0 to 4?\nOne side of it is bent, so the rules for rectangles and triangles do not help. But they can come near.',
      },
      {
        title: 'Too small', sliders: { n: 4, kind: 0 },
        text: 'Cut the way from 0 to 4 into 4 parts. On each one stands a rectangle as high as the curve at its left side. The first one has the height 0.\nThe curve rises, so no rectangle reaches above it. Their sum, 3.5, is less than the area. The error in the picture is the sum minus the true area.',
      },
      {
        title: 'Too large', sliders: { n: 4, kind: 1 },
        text: 'Now each rectangle is as high as the curve at its right side. Every one of them reaches above the curve, and the sum is 7.5.\nSo the area is somewhere between 3.5 and 7.5.',
      },
      {
        title: 'More parts', sliders: { n: 16, kind: 0 },
        text: 'With 16 parts the left sum is 4.84 and the right sum is 5.84. The area is between them. Set kind to 1 to see the right sum.\nThe difference of both sums is one rectangle with the height 4 and the width of one part. With n parts it is 16/n, so it gets as small as you like.',
      },
      {
        title: 'The integral', sliders: { n: 64, kind: 0 },
        text: 'When n grows, both sums go to the same number: 16/3 = 5.333…\nIt is the integral of x²/4 from 0 to 4, and this is what we call the area.',
      },
      {
        title: 'Better with the same work', sliders: { n: 4, kind: 2 },
        text: 'Take the height in the middle of each part. With only 4 rectangles the sum is 5.25, and the error is −0.083.\nWith kind = 3 the tops are slanted, which makes trapezoids. Their sum is 5.5, and the error is 0.167.',
      },
      {
        title: 'Your turn', sliders: { n: 4, kind: 2 },
        text: 'Keep kind = 2 and take n = 4, 8, 16 and 32. By about which factor does the error get smaller each time?\nDo the same with kind = 0. Which way of measuring would you choose for a very exact answer?',
      },
    ],
  },

  taylor: {
    frames: [{
      name: 'A curve and its copy', mode: '2d', box: [-7, -5, 14, 10],
      sliders: [slider('n', 1, 0, 40, 1), slider('at', 0, -2, 2, 0.01)],
      code: `# The sine first, and another function from step 4 on
f, radius = 'sin(x)', None
if step >= 4:
    f = '1/(1 + x**2)'
if step >= 5:
    # The distance to the nearest place where the function breaks: i and -i
    radius = np.sqrt(1 + at**2)

plot(f, -10, 10, color='#3b82f6')

def copy(degree):
    show_text(f'degree {round(degree)}', 'top left', size=20, color='#f59e0b', background=True)
    plot_taylor(f, at, round(degree), -10, 10, radius=radius)

# From the degree of the last step, or from 0 for a new curve
before = {2: 1, 3: 5, 4: 0, 5: 4}.get(step, n)
if n != before:
    play(change(copy, before, n, states=int(abs(n - before))), time=min(6, abs(n - before)), ease='linear')
else:
    copy(n)
if radius:
    show_text(f'radius {radius:.3g}', 'top left', size=20, color='#22c55e', background=True)`,
    }],
    steps: [
      {
        title: 'When does a Taylor series fail?', sliders: { n: 1, at: 0 }, hidden: ['at'],
        text: 'Can a polynomial copy another curve? The blue curve is the sine. The amber one is a polynomial of degree 1, y = x. At 0 it has the same value and the same slope as the sine.\nNear 0 they can hardly be told apart. Far away they have nothing in common.',
      },
      {
        title: 'More of the same', sliders: { n: 5, at: 0 }, hidden: ['at'],
        text: 'This is x − x³/6 + x⁵/120. At 0 its first 5 derivatives are those of the sine, so it bends in the same way for longer.\nSuch a polynomial is a Taylor polynomial. Move n and watch how far it follows. Here the sine has only odd powers, so an even n adds nothing.',
      },
      {
        title: 'As far as you like', sliders: { n: 23, at: 0 }, hidden: ['at'],
        text: 'With degree 23 you see no difference in this picture any more.\nFor the sine this always works. Whatever x you choose, the polynomials come as near to sin(x) as you like, when the degree is high enough.',
      },
      {
        title: 'Another smooth curve', sliders: { n: 4, at: 0 }, hidden: ['at'],
        text: 'Now the blue curve is 1/(1 + x²). It has no gap and no corner, and it looks even simpler than the sine.\nIts polynomial of degree 4 is 1 − x² + x⁴. Here only an even n adds a term. Move n up. What happens now?',
      },
      {
        title: 'A wall', sliders: { n: 24, at: 0 }, hidden: ['at'],
        text: 'Inside the green band, between −1 and 1, each new term makes the copy better. Outside it makes the copy worse.\nIn the sum 1 − x² + x⁴ − x⁶ + … each term is the one before it times −x². The sum only has a value when x² is less than 1.',
      },
      {
        title: 'Where the wall comes from', sliders: { n: 24, at: 0 }, hidden: ['at'],
        text: 'On the line of real numbers nothing is wrong at 1. The reason lies beside it: in the complex numbers, 1 + x² is 0 for x = i and for x = −i. There the function breaks.\nBoth places have the distance 1 from 0. The series works up to the nearest such place, and not further. This distance is the radius of convergence.',
      },
      {
        title: 'Your turn', sliders: { n: 24, at: 0.5 },
        text: 'With at you choose the place where the polynomial fits. The band moves, and it gets wider when you go away from 0.\nThe distance from at to i is √(1 + at²). For which at is the radius 2? Find it by hand, and then with the slider.',
      },
    ],
  },

  gradient: {
    frames: [
      {
        name: 'The hill from above', mode: '2d', box: [-9, -4, 8.5, 8.5], view: { x: 0, y: 0, zoom: 0.8 },
        sliders: [slider('x0', 2, -4, 4, 0.1), slider('y0', -1, -2.5, 2.5, 0.1)],
        code: `height = '5 - x**2/8 - y**2/2'
here = np.array([x0, y0])

if step >= 2:
    plot_levels(height, -5, 5, -4, 4, levels=8)

# Around the hill, always at the height of the point
def around(turn):
    size, begin = np.hypot(x0, 2*y0), np.arctan2(2*y0, x0)
    return np.array([size*np.cos(begin + turn), size*np.sin(begin + turn)/2])

# The steepest way from the last place to the top
def climb(part):
    return np.array([-2.5*(1 - part), -1.5*(1 - part)**4])

# The slopes along x and along y
if step == 3:
    draw([-x0/4, 0], start=here, color='#ef4444')
    draw([0, -y0], start=here, color='#22c55e')

def picture(here):
    if step >= 4:
        up = plot_gradient(height, here, color='#ec4899')
        show_text(f'gradient ({up[0]:.3g}, {up[1]:.3g})\\nlength {np.hypot(*up):.3g}', 'bottom left', size=23, color='#ec4899', background=True)
        if step == 5 and up.any():
            draw_angle([-up[1], up[0]], up, at=here, color='#22c55e')
    draw_points([here], size=12, color='#ec4899')

if step == 5 and here.any():
    # The level curve through this point
    plot_levels(height, -5, 5, -4, 4, levels=[5 - x0**2/8 - y0**2/2], color='#22c55e')
if step in (2, 5):
    play(change(lambda turn: picture(around(turn)), 0, 2*np.pi, states=40), time=8, ease='linear')
elif step == 6 and not here.any():
    play(change(lambda part: picture(climb(part)), 0, 1, states=20), time=4)
else:
    picture(here)
up = np.array([-x0/4, -y0])

# Try all directions. The slope in one of them is a part of the gradient
if step == 4 and up.any():
    def direction(turn):
        way = np.array([np.cos(turn), np.sin(turn)])
        draw(way, start=here, color='#64748b')
        show_text(f'slope this way {way @ up:.2f}', 'top left', size=23, color='#64748b', background=True)
    best = np.arctan2(up[1], up[0])
    tried = change(direction, best - 2*np.pi, best, states=40)
    play(tried, time=7)
    play(fade_out(tried))`,
      },
      {
        name: 'The hill from the side', mode: '3d', box: [0.5, -4, 8.5, 8.5], camera: { position: [8, -8, 9], target: [0, 0, 2.5] },
        sliders: [slider('x0', 2, -4, 4, 0.1), slider('y0', -1, -2.5, 2.5, 0.1)],
        code: `plot_surface('5 - x**2/8 - y**2/2', -4, 4, -3, 3)

def stand(x, y):
    draw_points([[x, y, 5.05 - x**2/8 - y**2/2]], size=14, color='#ec4899')
    if step == 6:
        plot_tangent_plane('5 - x**2/8 - y**2/2', [x, y], color='#8b5cf6')

# The same ways as in the other picture
if step in (2, 5):
    size, begin = np.hypot(x0, 2*y0), np.arctan2(2*y0, x0)
    play(change(lambda turn: stand(size*np.cos(begin + turn), size*np.sin(begin + turn)/2), 0, 2*np.pi, states=40), time=8, ease='linear')
elif step == 6 and x0 == y0 == 0:
    play(change(lambda part: stand(-2.5*(1 - part), -1.5*(1 - part)**4), 0, 1, states=20), time=4)
else:
    stand(x0, y0)`,
      },
    ],
    steps: [
      {
        title: 'Which way is up?', sliders: { x0: 2, y0: -1 },
        text: 'You stand on a hill, at the pink point. One picture shows it from above and the other one from the side. The height is 5 − x²/8 − y²/2.\nIn which direction does the ground rise fastest? Here it is not the direction to the top.',
      },
      {
        title: 'Lines of equal height', sliders: { x0: 2, y0: -1 },
        text: 'Along each curve the height is the same, as on a map for hikers. If you walk on such a curve, you go neither up nor down.\nFrom one curve to the next the height changes by the same amount. So the hill is steep where the curves are near each other.',
      },
      {
        title: 'Two slopes', sliders: { x0: 2, y0: -1 },
        text: 'Go along x only, and the slope is −x/4. Go along y only, and it is −y. Here, at (2, −1), these are −0.5 and 1.\nThese two numbers are the partial derivatives. The first one is negative, so the ground rises to the left. The second one is positive, so it also rises up the page.',
      },
      {
        title: 'The gradient', sliders: { x0: 2, y0: -1 },
        text: 'Both numbers together are one vector, the gradient: (−0.5, 1).\nIt points in the direction in which the ground rises fastest. Its length, 1.12, is the slope in this direction. Watch the grey arrow try all directions: no other one has a larger slope.',
      },
      {
        title: 'A right angle', sliders: { x0: -2.5, y0: -1.5 },
        text: 'The point goes around on its level curve. Move x0 and y0 for another curve. Wherever the gradient is not 0, it is at a right angle to the level curve through the point.\nIt has to be: along the curve the height does not change, so no part of the gradient can point along the curve.',
      },
      {
        title: 'At the top', sliders: { x0: 0, y0: 0 },
        text: 'The point goes uphill on the steepest way, and the gradient gets shorter. At the top it is (0, 0), and the plane that touches the hill is level. No direction leads up.\nWherever a smooth hill has a top inside its area, the gradient is 0. But not every place with the gradient 0 is a top. It can also be the bottom of a valley, or a saddle.',
      },
      {
        title: 'Your turn', sliders: { x0: 4, y0: 0 },
        text: 'Here the gradient has the length 1. Find other places where its length is 1.\nThey lie on a curve. Which curve is it? Remember that the gradient is (−x/4, −y).',
      },
    ],
  },
}
