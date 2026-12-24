import draw from '../../../sandbox/python/yudimath/_draw.py?raw'
import plot from '../../../sandbox/python/yudimath/_plot.py?raw'
import { readReference } from './reference'

/** The drawing functions with their documentation. The sources are text here, and nothing of them runs. */
export const DRAWING_FUNCTIONS = [...readReference(draw), ...readReference(plot)]
