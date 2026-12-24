import draw from '../../../sandbox/python/yudimath/_draw.py?raw'
import algebra from '../../../sandbox/python/yudimath/_algebra.py?raw'
import calculus from '../../../sandbox/python/yudimath/_calculus.py?raw'
import geometry from '../../../sandbox/python/yudimath/_geometry.py?raw'
import plot from '../../../sandbox/python/yudimath/_plot.py?raw'
import { readReference } from './reference'

/** The drawing functions with their documentation, by field. The sources are text here, and nothing of them runs. */
export const DRAWING_GROUPS = [
  { title: 'Basics', functions: [...readReference(draw), ...readReference(plot)] },
  { title: 'Linear algebra', functions: readReference(algebra) },
  { title: 'Calculus', functions: readReference(calculus) },
  { title: 'Analytic geometry', functions: readReference(geometry) },
]
export const DRAWING_FUNCTIONS = DRAWING_GROUPS.flatMap(({ functions }) => functions)
