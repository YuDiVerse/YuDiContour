import type { LessonContent } from './lessonBoards'
import { slider } from './slider'

const LEFT = [-9, -4, 8.5, 9] as const
const RIGHT = [0.5, -4, 8.5, 9] as const

export const STATISTICS: Record<string, LessonContent> = {
  means: {
    frames: [{
      name: 'One sample', mode: '2d', box: LEFT, ranges: { x: [-1.4, 5], y: [-0.5, 4.4] },
      sliders: [slider('n', 1, 1, 100, 1), slider('seed', 1, 1, 100, 1)],
      code: `# Waiting times in minutes. In steps 5 and 6 a distribution without a variance
given = distribution('exponential', 1)
if step in (5, 6):
    given = distribution('cauchy', 1, 0.25)

plot(given.pdf, -10, 10, color='#3b82f6')

# n random values, and their mean
values = given.sample(int(n), seed)
draw_points(np.column_stack([values, 0*values - 0.2]), size=7, color='#3b82f6a0')
if step == 2:
    # Both values meet in the middle between them
    copies = draw_points(np.column_stack([values, 0*values - 0.2]), size=10, color='#3b82f6')
    play(copies.to(draw_points(np.column_stack([0*values + values.mean(), 0*values - 0.2]), size=10, color='#ef5222')), time=2)
draw_points([[values.mean(), -0.2]], size=14, color='#ef5222')
show_text(f'mean of these values: {values.mean():.2f}', 'top right', size=24, color='#ef5222', background=True)`,
    }, {
      name: 'The means of 2,000 samples', mode: '2d', box: RIGHT, ranges: { x: [-1.4, 5], y: [-0.5, 4.4] },
      sliders: [slider('n', 1, 1, 100, 1), slider('seed', 1, 1, 100, 1)],
      code: `given = distribution('exponential', 1)
if step in (5, 6):
    given = distribution('cauchy', 1, 0.25)

# With 36 bars, one of them begins at 0 when n is 1
def bars(size):
    return draw_means(given, size=size, count=2000, seed=seed, bins=36)

# From the n of the last step to this one
before = {2: 1, 3: 2, 4: 30, 6: 1}.get(step, n)
if before != n:
    sizes = np.round(np.geomspace(before, n, 8 if abs(n - before) > 7 else int(abs(n - before)) + 1))
    play(change(lambda at: bars(sizes[round(at)]), 0, len(sizes) - 1, states=len(sizes) - 1), time=min(6, len(sizes)), ease='linear')
else:
    means = bars(n)`,
    }],
    steps: [
      {
        title: 'Why do averages look normal?', sliders: { n: 1, seed: 1 }, hidden: ['n', 'seed'],
        text: 'The curve on the left says how long you wait for a bus: often a short time, sometimes a very long one. The mean is 1 minute. The picture is not symmetric at all.\nOn the right, 2,000 people wait once each. The bars have the same shape as the curve on the left, and nothing like the amber normal curve.',
      },
      {
        title: 'The mean of two', sliders: { n: 2, seed: 1 }, hidden: ['n'],
        text: 'Now everybody waits twice and writes down the mean of both times. On the left you see one person: two blue values, and the red mean.\nOn the right, very small means are already rare, because both times would have to be small.',
      },
      {
        title: 'The mean of 30', sliders: { n: 30, seed: 1 },
        text: 'With 30 values for each mean the bars follow the normal curve closely. Its middle is the mean 1, and its standard deviation is 1/√30 ≈ 0.18: the one of a single value, divided by √n.\nThis is the central limit theorem. It needs values that do not depend on each other. Move n between 1 and 30 and watch the shape change.',
      },
      {
        title: 'What does not change', sliders: { n: 100, seed: 1 },
        text: 'Look at the left picture. With 100 values the waiting times themselves are as skewed as before. The theorem is about the means of samples and not about the data.\nThe means are now spread by 1/√100 = 0.1. For half the spread you need four times as many values.',
      },
      {
        title: 'A distribution without a variance', sliders: { n: 1, seed: 1 }, hidden: ['n'],
        text: 'This is a Cauchy distribution. It looks harmless, but values very far away are so common that it has no mean and no finite variance. The theorem needs both.\nThe red and the blue point are the same here, because there is only one value.',
      },
      {
        title: 'It never gets narrower', sliders: { n: 100, seed: 2 },
        text: 'These are the means of 100 values each, and they are spread as widely as single values. For the Cauchy distribution the mean of n values has exactly the same distribution as one value, for every n.\nTake new samples. On the left, a few values far away are enough to pull the mean with them. Some of them are outside of the picture.',
      },
      {
        title: 'Your turn', sliders: { n: 5, seed: 1 },
        text: 'The waiting times are back. From which n on would you call the bars normal?\nThen open Python in both frames and replace distribution(\'exponential\', 1) with distribution(\'uniform\', 0, 2). It is symmetric. Do you need a larger or a smaller n now?',
      },
    ],
  },

  confidence: {
    frames: [{
      name: 'Samples and their intervals', mode: '2d', box: LEFT, ranges: { x: [0, 10], y: [-6, 134] },
      sliders: [slider('count', 1, 1, 100, 1), slider('n', 10, 2, 60, 1), slider('level', 0.95, 0.5, 0.99, 0.01), slider('seed', 3, 1, 100, 1)],
      code: `# Nobody knows this in real life. We do, so we can check the intervals
given = distribution('normal', 5, 2)

# With the level of the slider, or with another one on the way there
def intervals(count, level=level):
    return draw_intervals(given, size=n, count=round(count), level=level, seed=seed)

# From the count of the last step to this one
before = {2: 1, 3: 20}.get(step, count)
if before != count:
    play(change(intervals, before, count, states=min(20, int(abs(count - before)))), time=5, ease='linear')
elif step == 6 and level != 0.95:
    # Longer, to be more sure
    play(change(lambda level: intervals(count, level), 0.95, level, states=12), time=3)
else:
    hits = intervals(count)`,
    }, {
      name: 'How many contain the true mean', mode: '2d', box: RIGHT, ranges: { x: [-95, 1050], y: [0.44, 1.04] },
      sliders: [slider('count', 1, 1, 100, 1), slider('n', 10, 2, 60, 1), slider('level', 0.95, 0.5, 0.99, 0.01), slider('seed', 3, 1, 100, 1)],
      code: `given = distribution('normal', 5, 2)

# The same samples as on the left, and 900 or more after them
values = given.sample((1000, int(n)), seed)
middle = values.mean(axis=1)
error = values.std(axis=1, ddof=1) / np.sqrt(n)
reach = distribution('t', n - 1).ppf((1 + level) / 2) * error
hits = np.abs(middle - given.mean) <= reach

# The share after 1, 2, 3 ... samples
number = np.arange(1, 1001)
share = np.cumsum(hits) / number
draw_segment([0, level], [1000, level], color='#0d9f6e')
name_axes('samples', 'share that contains the true mean')

def picture(last):
    last = round(last)
    if last > 1:
        plot(lambda x: np.interp(x, number, share), 1, last, color='#3b82f6')
    draw_points([[last, share[last - 1]]], size=10, color='#3b82f6')
    show_text(f'{100*share[last - 1]:.1f}% of {last}', 'bottom right', size=25, color='#3b82f6', background=True)

last = 1000 if step >= 4 else count
before = {2: 1, 3: 20, 4: 100}.get(step, last)
if before != last:
    play(change(picture, before, last, states=min(20, int(abs(last - before)))), time=5, ease='linear')
else:
    picture(last)`,
    }],
    steps: [
      {
        title: 'What does 95% confident mean?', sliders: { count: 1, n: 10, level: 0.95, seed: 3 }, hidden: ['count', 'n', 'level', 'seed'],
        text: 'Somebody measures something 10 times. The point is the mean of the 10 values, and the line around it is their 95% confidence interval.\nThe green line is the true mean, 5. In real life nobody knows it. So what exactly are the 95% about?',
      },
      {
        title: 'Do it again', sliders: { count: 20, n: 10, level: 0.95, seed: 3 }, hidden: ['n', 'level'],
        text: 'Here 20 people do the same, each with 10 values of their own. Every sample gives another mean and another interval, also of another length.\nThe green line does not move. The true mean is one fixed number. What changes by chance is the interval.',
      },
      {
        title: 'Some of them miss', sliders: { count: 100, n: 10, level: 0.95, seed: 3 }, hidden: ['n', 'level'],
        text: 'Of these 100 intervals, 98 contain the true mean and 2 miss it. The red ones did nothing wrong. They just had an unusual sample.\nTake new samples. The count changes, but it stays near 95.',
      },
      {
        title: 'In the long run', sliders: { count: 100, n: 10, level: 0.95, seed: 3 }, hidden: ['n', 'level'],
        text: 'On the right you see the share after 1, 2, 3 and up to 1,000 samples. It comes near to 95%, whatever the first ones did.\nThis is what the 95% mean: of all intervals that are built in this way, 95% contain the true mean in the long run.',
      },
      {
        title: 'What it does not say', sliders: { count: 20, n: 10, level: 0.95, seed: 3 }, hidden: ['n', 'level'],
        text: 'Choose one interval. It contains the green line, or it does not. So “the true mean is in this interval with a chance of 95%” is not what the method says. The 95% belong to the method and not to one result.\nIt also does not say that 95% of the values lie in the interval. It is about the mean.',
      },
      {
        title: 'More sure, or more exact', sliders: { count: 50, n: 10, level: 0.99, seed: 3 },
        text: 'With 99% fewer intervals miss, because all of them are longer.\nNow move n from 10 to 40. With four times as many values they are a little less than half as long. To be more sure and more exact at the same time, you need more values.',
      },
      {
        title: 'Your turn', sliders: { count: 100, n: 5, level: 0.95, seed: 3 },
        text: 'The method expects values that do not depend on each other, and that come from a normal distribution or are many. Replace the line with given in both frames by given = distribution(\'exponential\', 5).\nWith n = 5, how many intervals contain the true mean now? Then move n up. Which theorem helps you here?',
      },
    ],
  },

  coin: {
    frames: [{
      name: '1,000 people with a fair coin', mode: '2d', box: LEFT, ranges: { x: [28, 74], y: [-14, 112] },
      sliders: [slider('heads', 60, 50, 70, 1), slider('seed', 1, 1, 100, 1)],
      code: `# Everybody tosses a fair coin 100 times and counts the heads
counts = np.random.default_rng(int(seed)).binomial(100, 0.5, size=1000)
name_axes('heads', 'people')
if step == 1:
    # More and more people toss it
    play(change(lambda many: histogram(counts[:round(many)], bins=41, low=29.5, high=70.5, color='#3b82f690'), 10, 1000, states=20), time=5)
else:
    histogram(counts, bins=41, low=29.5, high=70.5, color='#3b82f690')

# Who is at least as far from 50 as we are?
def strange(heads):
    heads = round(heads)
    far = counts[counts >= heads] if step == 5 else counts[np.abs(counts - 50) >= heads - 50]
    if len(far) > 0:
        histogram(far, bins=41, low=29.5, high=70.5, color='#d6457f')
    show_text(f'{len(far)} of 1000', 'top right', size=25, color='#d6457f', background=True)

# From 50 heads, or from the heads of the last step
before = {2: 50, 3: 50, 4: 60, 6: 60}.get(step, heads)
if before != heads:
    play(change(strange, before, heads, states=int(abs(heads - before))), time=min(4, abs(heads - before)), ease='linear')
elif step >= 2:
    strange(heads)`,
    }, {
      name: 'Calculated', mode: '2d', box: RIGHT, ranges: { x: [28, 74], y: [-0.014, 0.112] },
      sliders: [slider('heads', 60, 50, 70, 1)],
      code: `# The null hypothesis: the coin is fair
fair = distribution('binomial', 100, 0.5)

def chance(heads):
    p = draw_p_value(round(heads), fair, side='right' if step == 5 else 'both')
    show_text(f'p = {p:.3f}', 'top right', size=25, color='#d6457f', background=True)
    return p

# The same way as in the other picture
before = {3: 50, 4: 60, 6: 60}.get(step, heads)
if step < 3:
    draw_distribution(fair)
elif before != heads:
    play(change(chance, before, heads, states=int(abs(heads - before))), time=min(4, abs(heads - before)), ease='linear')
else:
    p = chance(heads)`,
    }],
    steps: [
      {
        title: 'When is a result too strange for chance?', sliders: { heads: 60, seed: 1 }, hidden: ['heads', 'seed'],
        text: 'You toss a coin 100 times and get 60 heads. Is something wrong with the coin?\nA fair coin does not give 50 heads every time. On the left, 1,000 people tossed a fair coin 100 times each. On the right you see how likely each count is.',
      },
      {
        title: 'Suppose that the coin is fair', sliders: { heads: 60, seed: 1 },
        text: 'This is the null hypothesis. If it is true, how often does something happen that is at least as strange as our result?\nThe red people have 60 heads or more, or 40 or fewer. That is as far from 50, only to the other side. Take new samples, and move heads.',
      },
      {
        title: 'The p-value', sliders: { heads: 60 }, hidden: ['seed'],
        text: 'The same can be calculated. Every result is at least as strange as 50 heads, so p begins at 1. From one count to the next it gets smaller. For 60 heads the red bars add up to 0.057. This is the p-value: the chance of a result at least as extreme as ours, if the null hypothesis is true.\nSo on average 57 of 1,000 people with a fair coin are as far away from 50 as we are, or further. The 49 on the left are one sample.',
      },
      {
        title: 'What it does not say', sliders: { heads: 61 }, hidden: ['seed'],
        text: 'With 61 heads p is 0.035. It is not the chance that the coin is fair. We assumed that when we calculated p.\nTake 1,000 coins, of which 990 are fair and 10 give heads in 60% of the tosses. About 35 of the fair ones and 5 of the others have a p below 0.05. So most coins with such a result are fair.',
      },
      {
        title: 'One side only', sliders: { heads: 60 }, hidden: ['seed'],
        text: 'Perhaps you only want to know if there are too many heads. Then only the right side counts, and p is 0.028, half of the 0.057 for both sides.\nYou have to decide this before you look at the result. Choosing the side that fits afterwards makes p smaller than it should be.',
      },
      {
        title: 'A border is an agreement', sliders: { heads: 55 }, hidden: ['seed'],
        text: 'Many people call a result significant when p is below 0.05. Then 61 heads are significant and 60 are not, but the evidence is almost the same.\nWith 55 heads p is 0.37. This does not prove that the coin is fair. It fits a fair coin, and even a little better one that gives heads in 55% of the tosses.',
      },
      {
        title: 'Your turn', sliders: { heads: 55, seed: 1 },
        text: '55 heads of 100 are not unusual. What about 550 of 1,000? Write this under the last line in the right frame, and run it:\nprint(2 * distribution(\'binomial\', 1000, 0.5).sf(549))\nThe share of heads is the same. Why is p so different? Does a small p say that a coin is very unfair?',
      },
    ],
  },

  anscombe: {
    frames: [{
      name: 'The points and their line', mode: '2d', box: LEFT, ranges: { x: [1.5, 21], y: [-2, 19] },
      sliders: [slider('which', 1, 1, 4, 1)],
      code: `data = dataset('anscombe')
def points_of(which):
    rows = data.where(data['set'] == ['I', 'II', 'III', 'IV'][int(which) - 1])
    return rows['x'], rows['y']
x, y = points_of(which)

def picture(x, y):
    if step >= 3:
        draw_regression(x, y, bands=True)
    draw_points(np.column_stack([x, y]), size=9, color='#3b82f6')
    show_formula(rf'r = {round(correlation(x, y), 2) + 0.0:.2f}', 'top left', size=28, background=True)

# Other lines through the middle of all points, and then the best one
def attempt(part):
    slope = np.interp(part, [0, 0.6, 1], [0, 1, np.polyfit(x, y, 1)[0]])
    height = y.mean() - slope*x.mean()
    rest = y - height - slope*x
    for at, up, error in zip(x, y, rest):
        draw_segment([at, up], [at, up - error], color='#d6457f90')
    draw_segment([4, height + 4*slope], [14, height + 14*slope], color='#f59e0b')
    show_text(f'y = {height:.1f} + {slope:.2f}x\\nsum of the squares {rest @ rest:.1f}', 'bottom right', size=24, color='#b7791f', background=True)

if step in (4, 5, 6):
    # The points of the last step go to their new places
    old_x, old_y = points_of(step - 3)
    play(change(lambda part: picture(old_x + part*(x - old_x), old_y + part*(y - old_y)), 0, 1, states=16), time=3)
else:
    picture(x, y)
if step == 2:
    play(change(attempt, 0, 1, states=30), time=6)
if step == 5:
    # The line without the point that is far away
    rest = np.abs(y - fit_polynomial(x, y, 1)(x)) < 3
    slope, height = np.polyfit(x[rest], y[rest], 1)
    play(write(plot(lambda t: slope*t + height, 0, 22, color='#0d9f6e')))`,
    }, {
      name: 'What the line leaves over', mode: '2d', box: RIGHT, ranges: { x: [1.5, 21], y: [-4.5, 4.5] },
      sliders: [slider('which', 1, 1, 4, 1)],
      code: `data = dataset('anscombe')
def points_of(which):
    rows = data.where(data['set'] == ['I', 'II', 'III', 'IV'][int(which) - 1])
    return rows['x'], rows['y']
x, y = points_of(which)

draw_segment([3, 0], [20, 0], color='#f59e0b')
name_axes('x', 'y minus the line')

# The residuals: how far each point is above or below the line
def picture(x, residuals):
    for at, rest in zip(x, residuals):
        draw_segment([at, 0], [at, rest], color='#d6457f')
    draw_points(np.column_stack([x, residuals]), size=9, color='#d6457f')

# The same ways as in the other picture
def attempt(part):
    slope = np.interp(part, [0, 0.6, 1], [0, 1, np.polyfit(x, y, 1)[0]])
    picture(x, y - y.mean() - slope*(x - x.mean()))
def move(part):
    old_x, old_y = points_of(step - 3)
    at, up = old_x + part*(x - old_x), old_y + part*(y - old_y)
    picture(at, up - fit_polynomial(at, up, 1)(at))

if step == 2:
    play(change(attempt, 0, 1, states=30), time=6)
elif step in (4, 5, 6):
    play(change(move, 0, 1, states=16), time=3)
else:
    picture(x, y - fit_polynomial(x, y, 1)(x))`,
    }],
    steps: [
      {
        title: 'Can you trust a straight line?', sliders: { which: 1 }, hidden: ['which'],
        text: 'Eleven points that go up, with some noise. Their correlation is r = 0.82. It is 1 when all points lie on a line that goes up, and −1 on one that goes down. At 0 no straight line is better than a flat one.\nThere are three more sets of points in this lesson. All four have the same means and almost the same variances and correlation.',
      },
      {
        title: 'The best line', sliders: { which: 1 }, hidden: ['which'],
        text: 'Watch the sum of the squared distances while the line turns. It falls, and then it rises again. It is smallest for y = 3 + 0.5x. The distances go up and down, not across, because the line predicts y.\nWhat is left over are the residuals. On the right you see them alone. Here they lie around 0 without a pattern, as they should.',
      },
      {
        title: 'Two bands', sliders: { which: 1 }, hidden: ['which'],
        text: 'The narrow band is for the mean of y at each x. In the middle, at x = 9, it reaches 0.84 up and down. The wide one is for a single new point, and reaches 2.92 there.\nThe wide band is always wider, because a new point also has its own noise. Both expect points around a straight line, with normal noise that is equally large everywhere.',
      },
      {
        title: 'The same numbers, and a curve', sliders: { which: 2 }, hidden: ['which'],
        text: 'The points move to those of the second set. They have the same line and the same r = 0.82. But they lie on a curve.\nThe residuals show it at once: first below 0, then above, then below again. Such a pattern says that a straight line is the wrong model, and that the bands mean nothing.',
      },
      {
        title: 'One point far away', sliders: { which: 3 }, hidden: ['which'],
        text: 'Ten points lie almost exactly on a line, and one does not. It pulls the right end of the amber line up. Without it, the green line has the slope 0.35 in place of 0.5.\nDo not simply delete such a point. Find out first if it is a mistake or the most interesting value that you have.',
      },
      {
        title: 'One point decides', sliders: { which: 4 }, hidden: ['which'],
        text: 'Ten points have the same x, so they say nothing about a slope. The whole slope comes from the one point on the right. Its residual is 0, because the line goes where this point is.\nHere the numbers look as good as in the first set. Only the picture shows the problem.',
      },
      {
        title: 'Your turn', sliders: { which: 2 },
        text: 'Go through all four sets. Which ones would you describe with this line?\nThen set which back to 1, and replace y in both frames: write y = (x - 9)**2 / 4 in a new line under the one with x, y. What is r now, although y follows from x exactly? And does a large r say that x is the cause of y?',
      },
    ],
  },
}
