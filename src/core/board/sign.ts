/** The signs of single points. Groups differ in their sign as well as in their colour, for people who see fewer colours. */

export const SIGNS = ['circle', 'square', 'triangle', 'diamond', 'cross', 'ring'] as const
export type Sign = (typeof SIGNS)[number]

/** Every sign fits into a square whose half side is this many times the radius of the point. All signs look equally large. */
export const SIGN_REACH = 1.5

/** Half the side of a square, the corner of a diamond and of a triangle, an arm of a cross with half its width, and the hole of a ring. */
const [SQUARE, DIAMOND, TRIANGLE, ARM, ARM_WIDTH, HOLE] = [0.86, 1.2, 1.48, 1.15, 0.3, 0.55]

/**
 * How far a pixel is inside a sign with the radius 1, in the language of the graphics card. `p.y` goes down.
 * The numbers are the same as in `outlineOfSign`.
 */
export const SIGN_SHADER = `
float insideSign(vec2 p, float sign) {
  vec2 q = abs(p);
  if (sign < 0.5) return 1.0 - length(p);
  if (sign < 1.5) return ${SQUARE} - max(q.x, q.y);
  if (sign < 2.5) return min(${TRIANGLE / 2} - p.y, ${TRIANGLE / 2} - 0.8660 * q.x + 0.5 * p.y);
  if (sign < 3.5) return (${DIAMOND} - q.x - q.y) * 0.7071;
  if (sign < 4.5) { float u = (q.x + q.y) * 0.7071, v = abs(q.x - q.y) * 0.7071; return min(${ARM} - u, ${ARM_WIDTH.toFixed(1)} - v); }
  return min(1.0 - length(p), length(p) - ${HOLE});
}`

type Corner = readonly [x: number, y: number]

const turned = (corners: readonly Corner[]) => corners.map(([x, y]): Corner => [(x - y) * Math.SQRT1_2, (x + y) * Math.SQRT1_2])
const around = (radius: number, count: number): Corner[] =>
  Array.from({ length: count }, (_, index) => [radius * Math.cos((2 * Math.PI * index) / count), radius * Math.sin((2 * Math.PI * index) / count)])

const OUTLINES: Record<Exclude<Sign, 'circle'>, readonly (readonly Corner[])[]> = {
  square: [[[-SQUARE, -SQUARE], [SQUARE, -SQUARE], [SQUARE, SQUARE], [-SQUARE, SQUARE]]],
  triangle: [[[0, -TRIANGLE], [TRIANGLE * Math.sin(Math.PI / 3), TRIANGLE / 2], [-TRIANGLE * Math.sin(Math.PI / 3), TRIANGLE / 2]]],
  diamond: [[[0, -DIAMOND], [DIAMOND, 0], [0, DIAMOND], [-DIAMOND, 0]]],
  cross: [turned([
    [-ARM_WIDTH, -ARM], [ARM_WIDTH, -ARM], [ARM_WIDTH, -ARM_WIDTH], [ARM, -ARM_WIDTH], [ARM, ARM_WIDTH], [ARM_WIDTH, ARM_WIDTH],
    [ARM_WIDTH, ARM], [-ARM_WIDTH, ARM], [-ARM_WIDTH, ARM_WIDTH], [-ARM, ARM_WIDTH], [-ARM, -ARM_WIDTH], [-ARM_WIDTH, -ARM_WIDTH],
  ])],
  // The hole goes the other way round, so that it stays empty
  ring: [around(1, 32), around(HOLE, 32).reverse()],
}

/** The corners of a sign with the radius 1. `y` goes down. A circle has none. */
export const outlineOfSign = (sign: Exclude<Sign, 'circle'>) => OUTLINES[sign]
