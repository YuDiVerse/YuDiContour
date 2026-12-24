/** The lessons for the start page and the search. What is in them comes later, with `lessonBoard`. */

export interface Lesson {
  /** The address, and the name of its picture in `public/pictures/lessons`. */
  name: string
  /** A question, which is also the first thing in the lesson. */
  title: string
  text: string
  field: 'Linear algebra' | 'Calculus' | 'Analytic geometry'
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
  { name: 'cone', title: 'What do you get when you cut a cone?', field: 'Analytic geometry', text: 'One plane, one cone and one angle give a circle, an ellipse, a parabola and a hyperbola.' },
  { name: 'planes', title: 'Where do three planes meet?', field: 'Analytic geometry', text: 'In one point, in a line, or nowhere. The equations know it before you draw.' },
  { name: 'lines', title: 'How far apart are two lines?', field: 'Analytic geometry', text: 'Two lines in space can miss each other. The shortest way between them has a special direction.' },
  { name: 'quadrics', title: 'What is the name of this surface?', field: 'Analytic geometry', text: 'Change the numbers in one equation, and get a sphere, a cone, a saddle and many others.' },
]

export const lessonPicture = (name: string, theme: 'light' | 'dark') => `${import.meta.env.BASE_URL}pictures/lessons/${name}-${theme}.webp`
