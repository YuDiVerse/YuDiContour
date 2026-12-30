/** The lessons for the start page and the search. What is in them comes later, with `lessonBoard`. */

export interface Lesson {
  /** The address, and the name of its picture in `public/pictures/lessons`. */
  name: string
  /** A question, which is also the first thing in the lesson. */
  title: string
  text: string
  field: 'Linear algebra' | 'Calculus' | 'Analytic geometry' | 'Statistics' | 'Data science'
}

export const LESSONS: readonly Lesson[] = [
  { name: 'determinant', title: 'Why does the determinant become 0?', field: 'Linear algebra', text: 'A matrix moves the plane. See what happens to one square, and when it gets lost.' },
  { name: 'eigenvectors', title: 'What stays on its line?', field: 'Linear algebra', text: 'Most vectors turn when a matrix moves them. Find those that do not.' },
  { name: 'basis', title: 'Can one point have two addresses?', field: 'Linear algebra', text: 'The same point, measured along other arrows. That is a change of basis.' },
  { name: 'squares', title: 'Why is the best line a shadow?', field: 'Linear algebra', text: 'Least squares, seen twice: as small squares, and as a shadow on a plane.' },
  { name: 'derivative', title: 'How steep is a curve at one point?', field: 'Calculus', text: 'One point alone gives no slope. Take a second one, and let it come nearer.' },
  { name: 'rectangles', title: 'How do rectangles measure the area under a curve?', field: 'Calculus', text: 'Add up simple areas, and see how fast the error gets small.' },
  { name: 'taylor', title: 'When does a Taylor series fail?', field: 'Calculus', text: 'A polynomial follows a curve. For some curves it stops at a wall, whatever its degree.' },
  { name: 'gradient', title: 'Which way is up?', field: 'Calculus', text: 'Level curves, the gradient, and why they meet at a right angle.' },
  { name: 'polar', title: 'Why does an area in polar coordinates have an r in it?', field: 'Calculus', text: 'The same square of numbers, in two pictures. One of them says how large it really is.' },
  { name: 'logarithm', title: 'What does a straight line mean on a logarithmic scale?', field: 'Calculus', text: 'The same curve with two kinds of axes. One shows amounts, and the other one shows factors.' },
  { name: 'cone', title: 'What do you get when you cut a cone?', field: 'Analytic geometry', text: 'One plane, one cone and one angle give a circle, an ellipse, a parabola and a hyperbola.' },
  { name: 'planes', title: 'Where do three planes meet?', field: 'Analytic geometry', text: 'In one point, in a line, or nowhere. The equations know it before you draw.' },
  { name: 'lines', title: 'How far apart are two lines?', field: 'Analytic geometry', text: 'Two lines in space can miss each other. The shortest way between them has a special direction.' },
  { name: 'quadrics', title: 'What is the name of this surface?', field: 'Analytic geometry', text: 'Change the numbers in one equation, and get a sphere, a cone, a saddle and many others.' },
  { name: 'means', title: 'Why do averages look normal?', field: 'Statistics', text: 'The central limit theorem with waiting times, and a distribution for which it fails.' },
  { name: 'confidence', title: 'What does 95% confident mean?', field: 'Statistics', text: 'Build a hundred confidence intervals, and count how many contain the truth.' },
  { name: 'coin', title: 'When is a result too strange for chance?', field: 'Statistics', text: 'Sixty heads in a hundred tosses. What a p-value says about it, and what it does not say.' },
  { name: 'anscombe', title: 'Can you trust a straight line?', field: 'Statistics', text: 'Four sets of points with the same line and the same correlation, and very different pictures.' },
  { name: 'components', title: 'Which direction says the most?', field: 'Data science', text: 'Principal components: turn a line until it keeps as much of the data as possible.' },
  { name: 'clusters', title: 'How does a computer find groups?', field: 'Data science', text: 'k-means in single steps, a bad start, and a picture that it does not understand.' },
  { name: 'descent', title: 'How do you walk downhill in fog?', field: 'Data science', text: 'Gradient descent on a map with level curves. Small steps, large ones, and steps that are too large.' },
  { name: 'overfitting', title: 'Why is a perfect fit bad?', field: 'Data science', text: 'A curve that hits every point can be wrong everywhere else. Points that it has not seen tell you.' },
]

export const lessonPicture = (name: string, theme: 'light' | 'dark') => `${import.meta.env.BASE_URL}pictures/lessons/${name}-${theme}.webp`
