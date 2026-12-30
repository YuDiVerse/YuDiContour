import { boxOfGlyph, COMMAND, cutShape, polygonShape, readShape, traceGlyph, type Glyph, type OutlineSink } from '../../../src/core/text/outline'

const glyphOf = (path: string, more: Partial<Glyph> = {}): Glyph => ({ shape: readShape(path)!, scale: [1, 1], at: [0, 0], part: -1, ...more })

function traced(glyph: Glyph, x = 0, y = 0, size = 1): string {
  const parts: string[] = []
  const write = (letter: string) => (...values: number[]) => { parts.push(`${letter}${values.join(' ')}`) }
  const sink: OutlineSink = { moveTo: write('M'), lineTo: write('L'), quadraticCurveTo: write('Q'), bezierCurveTo: write('C'), closePath: write('Z') }
  traceGlyph(glyph, x, y, size, sink)
  return parts.join('')
}

describe('the outlines of a font', () => {
  it('reads every command that fonts use, and writes the long forms', () => {
    expect(traced(glyphOf('M1 2L3 4H5V6Z'))).toBe('M1 2L3 4L5 4L5 6Z')
    expect(traced(glyphOf('M0 0Q1 1 2 0T4 0'))).toBe('M0 0Q1 1 2 0Q3 -1 4 0')
    expect(traced(glyphOf('M0 0C0 1 1 1 2 0S4 -1 4 0'))).toBe('M0 0C0 1 1 1 2 0C3 -1 4 -1 4 0')
  })

  it('reads numbers without a space between them, and more than one set after a letter', () => {
    expect(traced(glyphOf('M10-20 30 40L.5-.25-3 4'))).toBe('M10 -20L30 40L0.5 -0.25L-3 4')
  })

  it('goes on from the start of the line after it was closed', () => {
    expect(traced(glyphOf('M1 1L5 1ZV3'))).toBe('M1 1L5 1ZL1 3')
  })

  it('refuses what is no outline of a font', () => {
    for (const path of ['M0 0A1 1 0 0 1 2 2', 'm1 1', 'M1', 'L']) expect(readShape(path)).toBeNull()
  })

  it('puts a glyph at its place', () => {
    expect(traced(glyphOf('M1 2L3 4', { scale: [2, -1], at: [10, 0] }), 100, 200, 10)).toBe('M220 180L260 160')
  })

  it('knows the box of a glyph', () => {
    expect(boxOfGlyph(glyphOf('M1 2L3 4', { scale: [1, -1], at: [1, 1] }))).toEqual({ min: [2, -3], max: [4, -1] })
    expect(boxOfGlyph(glyphOf(''))).toBeNull()
  })

  it('cuts a straight piece', () => {
    const shape = cutShape(polygonShape([[0, 0], [10, 0], [10, 1], [0, 1]]), { min: [2, 0], max: [5, 9] })
    expect([...shape.points]).toEqual([2, 0, 5, 0, 5, 1, 2, 1])
    expect([...shape.commands]).toEqual([COMMAND.move, COMMAND.line, COMMAND.line, COMMAND.line, COMMAND.close])
  })
})
