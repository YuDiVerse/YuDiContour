import type { LessonContent } from './lessonBoards'
import { slider } from './slider'

const LEFT = [-9, -4, 8.5, 9] as const
const RIGHT = [0.5, -4, 8.5, 9] as const

/** The points of the first lesson. Both frames need them. */
const CLOUD = `# 120 points that lie along a slanted direction
random = np.random.default_rng(4)
turn = np.radians(35)
long, short = random.normal(size=(2, 120)) * [[1.6], [0.6]]
points = np.column_stack([long*np.cos(turn) - short*np.sin(turn), long*np.sin(turn) + short*np.cos(turn)])
points = points - points.mean(axis=0)`

/** The points of the lesson about polynomials. */
const NOISY = `# A smooth curve with noise: n points to learn from, and 200 others for the test
def truth(x):
    return np.sin(1.5*x)
def measure(n):
    random = np.random.default_rng(int(seed))
    x = random.uniform(-3, 3, 15)
    y = truth(x) + 0.35*random.normal(size=15)
    new_x = random.uniform(-3, 3, 200)
    new_y = truth(new_x) + 0.35*random.normal(size=200)
    # With a larger n more points come, and these stay
    random, more = np.random.default_rng([int(seed), 1]), int(n) - 15
    more_x, noise = random.uniform(-3, 3, 185)[:more], 0.35*random.normal(size=185)[:more]
    return np.append(x, more_x), np.append(y, truth(more_x) + noise), new_x, new_y
x, y, new_x, new_y = measure(n)`

export const DATA_SCIENCE: Record<string, LessonContent> = {
  components: {
    frames: [{
      name: 'The points', mode: '2d', box: LEFT, view: { x: 0, y: 0.3, zoom: 0.85 },
      sliders: [slider('angle', 0, 0, 180, 1), slider('unit', 1, 0.1, 1, 0.1)],
      code: `if step == 6:
    # 13 measured values of 178 wines, each with the mean 0 and the standard deviation 1
    wine = dataset('wine')
    found = pca(wine.matrix(), standardize=True)
    scatter(*found.scores[:, :2].T, group=wine['cultivar'], title='Grape')
    name_axes('direction 1', 'direction 2')
else:
${CLOUD.replace(/^/gm, '    ')}

    def shadows(angle):
        # Every point goes the shortest way to the line
        along = np.array([np.cos(np.radians(angle)), np.sin(np.radians(angle))])
        feet = np.outer(points @ along, along)
        draw_line([0, 0], along, color='#ef5222')
        # The ways of every third point
        for point, shadow in zip(points[::3], feet[::3]):
            draw_segment(point, shadow, color='#8b5cf650')
        draw_points(feet, size=6, color='#ef5222')

    if step <= 3:
        draw_points(points, size=6, color='#3b82f6')
    if step in (2, 3):
        # From the angle of the last step
        play(change(shadows, 0 if step == 2 else 120, angle, states=20), time=5)
    elif step == 1:
        shadows(angle)
    elif step == 5:
        # The same points, with y measured in another unit
        play(change(lambda unit: draw_pca(points * [1, unit]), 1, unit, states=12), time=4)
    else:
        found = draw_pca(points * [1, unit])`,
    }, {
      name: 'The share of the variance', mode: '2d', box: RIGHT, ranges: { x: [-0.3, 5.8], y: [-0.16, 1.17] },
      sliders: [slider('angle', 0, 0, 180, 1), slider('unit', 1, 0.1, 1, 0.1), slider('standard', 1, 0, 1, 1)],
      code: `${CLOUD}

def bars(shares, names):
    bar_chart(shares, labels=names, color='#ef5222b0')
    for place, share in enumerate(shares):
        show_text(f'{100*share:.{1 if len(shares) == 2 else 0}f}%', [place + 1, share], size=20, side='above', distance=4)

def share_of(angle):
    along = np.array([np.cos(np.radians(angle)), np.sin(np.radians(angle))])
    return np.var(points @ along) / np.var(points, axis=0).sum()

# The same ways as in the other picture
if step in (2, 3):
    play(change(lambda angle: bars([share_of(angle), 1 - share_of(angle)], ['along', 'across']), 0 if step == 2 else 120, angle, states=20), time=5)
elif step == 5:
    play(change(lambda unit: bars(pca(points * [1, unit]).shares, ['first', 'second']), 1, unit, states=12), time=4)
elif step == 1:
    bars([share_of(angle), 1 - share_of(angle)], ['along', 'across'])
elif step == 6:
    # The first five of 13 directions
    shares = pca(dataset('wine').matrix(), standardize=standard == 1).shares[:5]
    bars(shares, ['first', 'second', 'third', 'fourth', 'fifth'])
else:
    bars(pca(points * [1, unit]).shares, ['first', 'second'])`,
    }],
    steps: [
      {
        title: 'Which direction says the most?', sliders: { angle: 0, unit: 1, standard: 1 }, hidden: ['angle', 'unit', 'standard'],
        text: 'Every blue point has two numbers. Suppose that you may keep only one number for each. Which one keeps the most?\nHere you keep x: each point goes straight to the red line. How far the red points are spread is their variance. They have 67.7% of the variance of the blue points.',
      },
      {
        title: 'Turn the line', sliders: { angle: 120, unit: 1, standard: 1 }, hidden: ['unit', 'standard'],
        text: 'On its way to 120 degrees the first bar rises, and then it falls. This direction is a bad choice. Points that are far apart come together on the line, and only 13% of the variance is left.\nThe bars always add up to 100%: what is not spread along the line is spread across it. Turn the line until the first bar is as high as possible.',
      },
      {
        title: 'The best direction', sliders: { angle: 31, unit: 1, standard: 1 }, hidden: ['unit', 'standard'],
        text: 'Near 31 degrees the line keeps 87.0%. No other direction keeps more. This is the first principal component.\nThe violet ways to the line are the shortest here, in the sum of their squares. The most variance along the line and the least distance to it are the same thing.',
      },
      {
        title: 'And the next one', sliders: { unit: 1, standard: 1 }, hidden: ['angle', 'unit', 'standard'],
        text: 'The second direction is at a right angle to the first one, and it has the rest. Each arrow is twice as long as the standard deviation along it.\nWith more than two numbers it goes on like this: every next direction is at right angles to all before, and has as much of what is left as possible.',
      },
      {
        title: 'Units decide', sliders: { unit: 0.2, standard: 1 }, hidden: ['angle', 'standard'],
        text: 'These are the same points. Only y is measured in a unit that is five times as large, so its numbers get smaller. In the end the first direction is almost x alone, with 99.0%.\nSo with different units, such as grams and years, divide each column by its standard deviation first. Move unit and watch the arrow turn.',
      },
      {
        title: 'Thirteen numbers in a flat picture', sliders: { unit: 1, standard: 1 }, hidden: ['angle', 'unit'],
        text: 'Here are 178 wines with 13 measured values each. The first two directions have 36.2% and 19.2% of the variance, so the picture shows a bit more than half of it. The three kinds of grape lie mostly apart, although the method did not know them.\nOn the right, set standard to 0. Without the division, the first direction has 99.8%. It is almost only proline, the column whose numbers are spread most.',
      },
      {
        title: 'Your turn', sliders: { unit: 1, standard: 1 }, hidden: ['angle', 'standard'],
        text: 'For which unit are both shares as different as possible, and what is the arrow then?\nA direction with little variance can still be the important one. Imagine two groups that differ only across the long arrow. What would the first component show of them?',
      },
    ],
  },

  clusters: {
    frames: [{
      name: 'Points without names', mode: '2d', box: [-7, -5, 14, 10], view: { x: 1, y: 0.4, zoom: 1 },
      sliders: [slider('move', 0, 0, 12, 1), slider('k', 3, 1, 6, 1)],
      code: `random = np.random.default_rng(3)
if step == 7:
    # Two rings, one around the other
    angle = random.uniform(0, 2*np.pi, 300)
    radius = np.where(np.arange(300) < 100, 1, 3.6) + 0.2*random.normal(size=300)
    points = np.column_stack([radius*np.cos(angle), radius*np.sin(angle)])
else:
    # Three groups of 60 points
    middles = np.repeat([[-3, -1.5], [0, 2.5], [3, -1.5]], 60, axis=0)
    points = middles + 0.8*random.normal(size=(180, 2))

if step == 1:
    draw_points(points, size=6, color='#64748b')
elif step <= 4:
    # The first centers, chosen by hand. In step 4 two of them begin in the same group
    first = [[-4, 3], [-3, 3.5], [-2, 4]] if step <= 3 else [[-3.5, -1.5], [-2.5, -1.5], [1.5, 0.5]]
    moves = {2: 0, 3: int(move), 4: 14}[step]
    if moves > 0:
        play(change(lambda at: draw_k_means(points, 3, step=round(at), start=first), 0, moves, states=moves), time=moves if step == 3 else 7, ease='linear')
    else:
        draw_k_means(points, 3, step=0, start=first)
else:
    # The best of ten starts
    draw_k_means(points, k)`,
    }],
    steps: [
      {
        title: 'How does a computer find groups?', sliders: { move: 0, k: 3 }, hidden: ['move', 'k'],
        text: 'You see three groups at once. But the computer only has 180 pairs of numbers, and nobody has told it which points belong together.\nA simple method finds the groups anyway. It is called k-means.',
      },
      {
        title: 'Start anywhere', sliders: { move: 0, k: 3 }, hidden: ['move', 'k'],
        text: 'First you say how many groups there shall be, here 3. Each one gets a center, somewhere. The start in this picture is not a clever one.\nThen two things happen in turn. Each point joins the center that is nearest to it, and each center moves to the middle of its points.',
      },
      {
        title: 'In turn', sliders: { move: 8, k: 3 }, hidden: ['k'],
        text: 'Move 1 gives each point to its nearest center, move 2 moves the centers, and so on. The lines show the ways of the centers. With the slider you can stop at any move.\nThe spread is the sum of the squared distances to the own center. No move makes it larger, and there are only so many ways to divide the points. So the method always ends.',
      },
      {
        title: 'A bad start', sliders: { move: 0, k: 3 }, hidden: ['move', 'k'],
        text: 'It always ends, but not always well. Here two centers begin in the same group, and the third one between the other two. The centers hardly move, and in the end the spread is still 987.\nSo one starts several times, with first centers that are far apart, and keeps the end with the smallest spread.',
      },
      {
        title: 'The best of ten starts', sliders: { move: 0, k: 3 }, hidden: ['move', 'k'],
        text: 'Now the spread is 238, and the groups are those that you see.\nThe method found them without names. Which color means what, and if the groups mean anything at all, is for you to find out.',
      },
      {
        title: 'You choose the count', sliders: { move: 0, k: 5 }, hidden: ['move'],
        text: 'Ask for 5 groups and you get 5, although there are only 3. The spread is smaller now. The best one always gets smaller with more groups, so it cannot choose k alone.\nMove k from 1 to 6 and write down the spread. Up to 3 it falls a lot, and after that only a little. This bend is a good hint.',
      },
      {
        title: 'What it does not understand', sliders: { move: 0, k: 2 }, hidden: ['move'],
        text: 'Two rings, and k-means cuts them in half. It only knows the distance to a center, and both rings have the same middle.\nIt works well for round groups of about the same size and spread. For other shapes there are other methods.',
      },
      {
        title: 'Your turn', sliders: { move: 0, k: 3 }, hidden: ['move'],
        text: 'In Python, write points = points * [0.1, 1] in a new line above if step == 1: and run it. Now x is measured in a unit that is ten times as large, so its numbers are smaller. Only the height decides, and the two lower groups are mixed.\nWhat should you do with such data before k-means?',
      },
    ],
  },

  descent: {
    frames: [{
      name: 'The map', mode: '2d', box: LEFT, view: { x: 0.3, y: 0.4, zoom: 0.8 },
      sliders: [slider('rate', 0.1, 0.01, 0.6, 0.01), slider('n', 0, 0, 30, 1), slider('x0', 4, -4, 4, 0.1)],
      code: `# How high the ground is
f, start = 'x**2/2 + 2*y**2', [4, 1.5]
if step == 7:
    f, start, rate = '(x**2 - 4)**2/8 + y**2 + x/2', [x0, 1.5], 0.1

plot_levels(f, -5, 5, -4, 4, levels=[0.25, 1, 2, 4, 7, 11, 16, 22, 30])
if step == 1:
    draw_points([start], size=12, color='#ef5222')
elif step == 2:
    # The gradient, times the rate. The step goes the other way
    draw(rate*np.array([4, 6]), start=start, color='#f59e0b')
    with drawing() as down:
        way = draw_descent(f, start, rate=rate, steps=n)
    play(write(down), time=2)
elif step <= 7 and n > 0:
    # One step after the other
    play(change(lambda count: draw_descent(f, start, rate=rate, steps=round(count)), 0, n, states=int(n)), time=min(6, 0.6*n), ease='linear')
else:
    way = draw_descent(f, start, rate=rate, steps=n)`,
    }, {
      name: 'The height after each step', mode: '2d', box: RIGHT, ranges: { x: [-3, 32], y: [-2.6, 15] },
      sliders: [slider('rate', 0.1, 0.01, 0.6, 0.01), slider('n', 0, 0, 30, 1), slider('x0', 4, -4, 4, 0.1)],
      code: `def height(x, y):
    if step == 7:
        return (x**2 - 4)**2/8 + y**2 + x/2
    return x**2/2 + 2*y**2

def gradient(x, y):
    if step == 7:
        return np.array([x*(x**2 - 4)/2 + 1/2, 2*y])
    return np.array([x, 4*y])

# The whole method: go against the gradient, again and again
place = np.array([x0 if step == 7 else 4, 1.5])
if step == 7:
    rate = 0.1
heights = [height(*place)]
for turn in range(int(n)):
    place = place - rate * gradient(*place)
    heights.append(height(*place))

name_axes('step', 'height')
def picture(count):
    draw_points([[turn, h] for turn, h in enumerate(heights[:round(count) + 1])], size=7, color='#ef5222')
if 3 <= step <= 7 and n > 0:
    play(change(picture, 0, n, states=int(n)), time=min(6, 0.6*n), ease='linear')
else:
    picture(n)`,
    }],
    steps: [
      {
        title: 'How do you walk downhill in fog?', sliders: { rate: 0.1, n: 0, x0: 4 }, hidden: ['rate', 'n', 'x0'],
        text: 'The curves are the level curves of a valley. Its lowest point is in the middle. You stand at the red point and see nothing, but you feel under your feet how steep the ground is.\nA computer that learns is in the same place. The height is how wrong it is, and every direction is one of the numbers that it can change.',
      },
      {
        title: 'One step', sliders: { rate: 0.1, n: 1, x0: 4 }, hidden: ['rate', 'n', 'x0'],
        text: 'The gradient points to where it goes up fastest. For the height x²/2 + 2y² it is (x, 4y), so (4, 6) at the point (4, 1.5).\nGo the other way, but only a part of it. The amber arrow is the gradient times the rate 0.1. So the step is (−0.4, −0.6). You are now at (3.6, 0.9), and the height went from 12.5 to 8.1.',
      },
      {
        title: 'Again and again', sliders: { rate: 0.1, n: 20, x0: 4 }, hidden: ['rate', 'x0'],
        text: 'After 20 steps the height is 0.12. The way crosses each level curve nearly at a right angle, and it bends, because the shortest way to the middle is not the steepest one.\nThe steps get shorter by themselves, since the ground is flatter near the middle. This method is gradient descent.',
      },
      {
        title: 'Too careful', sliders: { rate: 0.01, n: 30, x0: 4 }, hidden: ['x0'],
        text: 'With the rate 0.01 you are at the height 4.77 after 30 steps, and still far from the middle. It would get there, but it takes a long time.\nWhen every step costs hours of calculation, this matters. Move rate up and watch the curve on the right.',
      },
      {
        title: 'Too bold', sliders: { rate: 0.45, n: 20, x0: 4 }, hidden: ['x0'],
        text: 'With 0.45 every step jumps over the valley to the other side: y changes its sign each time and only gets 0.8 times as large. It arrives in a zigzag.\nAlong x the same rate works well. One rate has to do for all directions, and the most curved one sets the limit.',
      },
      {
        title: 'It runs away', sliders: { rate: 0.55, n: 8, x0: 4 }, hidden: ['x0'],
        text: 'With 0.55 every step jumps further than the one before. Now y gets 1.2 times as large each time. The height falls once, because x gets smaller, and then it grows without an end.\nFor this valley the limit is 0.5. For every valley of this form, a quadratic function, it is 2 divided by the largest curvature, which is 4 here.',
      },
      {
        title: 'Two valleys', sliders: { rate: 0.1, n: 30, x0: 3 }, hidden: ['rate', 'n'],
        text: 'From here you come to a low point with the height 0.97. But there is a deeper one on the left, with −1.03. In fog you cannot know.\nMove x0. The start decides where you end. Computers try several starts, or add some chance to the steps.',
      },
      {
        title: 'Your turn', sliders: { rate: 0.3, n: 20, x0: 4 }, hidden: ['x0'],
        text: 'The first valley again. Which rate brings you to the lowest height in 20 steps?\nCheck it: after each step x is (1 − rate) times as large, and y is (1 − 4·rate) times as large. For which rate do both get small equally fast?',
      },
    ],
  },

  overfitting: {
    frames: [{
      name: 'The points and the curve', mode: '2d', box: LEFT, ranges: { x: [-3.5, 3.5], y: [-2.6, 3.6] },
      sliders: [slider('degree', 1, 0, 12, 1), slider('n', 15, 15, 200, 1), slider('seed', 16, 1, 100, 1)],
      code: `${NOISY}

def picture(degree, x, y, new_x, new_y):
    if step >= 5:
        draw_points(np.column_stack([new_x, new_y]), size=5, color='#f59e0ba0')
    draw_points(np.column_stack([x, y]), size=9, color='#3b82f6')
    plot(fit_polynomial(x, y, round(degree)), -3.4, 3.4, color='#ef5222')
    show_text(f'degree {round(degree)}', 'top left', size=24, color='#ef5222', background=True)

if step == 5:
    plot(truth, -3.4, 3.4, color='#0d9f6e')
# From the degree of the last step, or with more and more points
before = {2: 1, 3: 5, 5: 12}.get(step, degree)
if before != degree:
    play(change(lambda one: picture(one, x, y, new_x, new_y), before, degree, states=int(abs(degree - before))), time=min(6, abs(degree - before)), ease='linear')
elif step == 6 and n > 15:
    counts = np.linspace(15, n, 9)
    play(change(lambda at: picture(degree, *measure(counts[round(at)])), 0, 8, states=8), time=6, ease='linear')
else:
    picture(degree, x, y, new_x, new_y)
if step == 4:
    # The new points come
    play(fade_in(draw_points(np.column_stack([new_x, new_y]), size=5, color='#f59e0ba0')), time=2)`,
    }, {
      name: 'How wrong each degree is', mode: '2d', box: RIGHT, ranges: { x: [-1.6, 13], y: [-0.13, 1.35] },
      sliders: [slider('degree', 1, 0, 12, 1), slider('n', 15, 15, 200, 1), slider('seed', 16, 1, 100, 1)],
      code: `${NOISY}

# The usual distance to the points that the curve has seen, and to new ones
degrees = np.arange(13)
def errors_of(x, y, new_x, new_y):
    models = [fit_polynomial(x, y, one) for one in degrees]
    return np.array([model.error(x, y) for model in models]), np.array([model.error(new_x, new_y) for model in models])
seen, unseen = errors_of(x, y, new_x, new_y)
name_axes('degree', 'error')

def curves(seen, unseen):
    results = [('training', seen, '#3b82f6')] + ([('test', unseen, '#f59e0b')] if step >= 4 else [])
    for name, errors, color in results:
        # Each graph keeps its own errors
        plot(lambda t, errors=errors: np.interp(t, degrees, errors), 0, 12, color=color)
    scatter(np.tile(degrees, len(results)), np.concatenate([errors for _, errors, _ in results]),
            group=np.repeat([name for name, _, _ in results], 13), color=[color for _, _, color in results] if step < 4 else ['#f59e0b', '#3b82f6'])

def mark(degree, seen, unseen):
    draw_points([[degree, np.interp(degree, degrees, errors)] for errors in ([seen, unseen] if step >= 4 else [seen])], size=15, color='#ef522280')

# The same ways as in the other picture
before = {2: 1, 3: 5, 5: 12}.get(step, degree)
if step == 6 and n > 15:
    counts = np.linspace(15, n, 9)
    def more(at):
        errors = errors_of(*measure(counts[round(at)]))
        curves(*errors)
        mark(degree, *errors)
    play(change(more, 0, 8, states=8), time=6, ease='linear')
else:
    curves(seen, unseen)
    if before != degree:
        play(change(lambda one: mark(one, seen, unseen), before, degree, states=int(abs(degree - before))), time=min(6, abs(degree - before)), ease='linear')
    else:
        mark(degree, seen, unseen)`,
    }],
    steps: [
      {
        title: 'Why is a perfect fit bad?', sliders: { degree: 1, n: 15, seed: 16 }, hidden: ['degree', 'n', 'seed'],
        text: 'Somebody measured 15 points with some noise. What curve is behind them?\nA straight line, a polynomial of degree 1, is too simple here. Its usual distance to the points is 0.74. This is the error, which you see on the right.',
      },
      {
        title: 'A better curve', sliders: { degree: 5, n: 15, seed: 16 }, hidden: ['n', 'seed'],
        text: 'With degree 5 the curve can bend, and the error falls to 0.23. The points still lie a little beside the curve.\nMove the degree up. On the right the error never rises, because a polynomial of a higher degree can do everything that a simpler one can.',
      },
      {
        title: 'Almost perfect', sliders: { degree: 12, n: 15, seed: 16 }, hidden: ['n', 'seed'],
        text: 'Degree 12 has 13 numbers to choose, for only 15 points. The error is 0.05, and the curve goes almost through every point.\nBut look between them, and at the ends. Would you use this curve to predict a new point?',
      },
      {
        title: 'Points that it has not seen', sliders: { degree: 12, n: 15, seed: 16 }, hidden: ['n', 'seed'],
        text: 'The 200 amber points come from the same source, and the curve has never seen them. The amber error measures the distance to them. For degree 12 it is 8, far above the picture. Most of it comes from the two ends, beyond the last blue points. But between them it is 1.0 too, and only 0.4 for degree 5.\nThe curve has learned the noise of the blue points by heart. This is called overfitting.',
      },
      {
        title: 'Between too simple and too free', sliders: { degree: 5, n: 15, seed: 16 }, hidden: ['n'],
        text: 'The training error never rises. The test error is large on the left, lowest somewhere in the middle, and rises again on the right. To the left of its lowest point the curve is too simple, and to the right it follows the noise.\nThe green curve is the truth, sin(1.5x). Take new samples. The best degree is mostly between 3 and 6, and degree 12 is always much worse for new points.',
      },
      {
        title: 'More points help', sliders: { degree: 12, n: 200, seed: 16 }, hidden: ['seed'],
        text: 'With 200 points to learn from, degree 12 is about as good as degree 5. Now there is too little freedom to follow the noise of every point.\nBoth errors come near to 0.35. This is the noise itself, and no curve can predict it.',
      },
      {
        title: 'Your turn', sliders: { degree: 3, n: 15, seed: 16 },
        text: 'Which degree would you choose for these 15 points? And for 30?\nThen a hard question. If you choose the degree with the smallest test error, the test points have helped you. Is this error still an honest promise for new data? What would you do with a third set of points?',
      },
    ],
  },
}
