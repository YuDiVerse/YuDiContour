import { boxOfGlyph, type FormulaOutline } from '../../src/core/text/outline'
import { vi } from 'vitest'
import { typeset } from '../../src/text/typeset'

const outlineOf = async (formula: string): Promise<FormulaOutline> => {
  for (;;) {
    const result = typeset(formula)
    if (!(result instanceof Promise)) return result
    await result
  }
}
const problemOf = (formula: string) => outlineOf(formula).then(() => null, error => (error as Error).message)

describe('LaTeX as outlines', () => {
  it('shows what lessons need', async () => {
    const formulas = [
      String.raw`\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}`, String.raw`\begin{bmatrix} 1 & 2 \\ 3 & 4 \end{bmatrix}`, String.raw`\vec{v} \ne \text{length } 0, \quad 50\%`,
      String.raw`\begin{cases} x & x > 0 \\ -x & x \le 0 \end{cases}`, String.raw`\boldsymbol{\alpha}\,\hat{x}\,\overline{AB}\,\mathbb{R}\,\mathcal{L}`, String.raw`\color{red}{x}`,
      String.raw`\langle\psi|A|\psi\rangle \cancel{x} \boxed{y}`, String.raw`\begin{array}{c|c} a & b \\ \hline c & d \end{array}`,
    ]
    for (const formula of formulas) {
      const { glyphs, width, ascent, descent } = await outlineOf(formula)
      expect(glyphs.length, formula).toBeGreaterThan(0)
      for (const value of [width, ascent + descent]) expect(value, formula).toBeGreaterThan(0)
    }
  })

  it('puts the parts of a fraction above and below its line', async () => {
    const { parts, ascent, descent } = await outlineOf(String.raw`\frac{a}{b}`)
    const [a, b] = ['a', 'b'].map(name => parts.find(({ latex }) => latex === name)!.box!)
    // y goes down, and the line is a little above the base line
    expect(a.max[1]).toBeLessThan(0)
    expect(b.min[1]).toBeGreaterThan(-0.3)
    expect(a.min[1]).toBeGreaterThan(-ascent)
    expect(b.max[1]).toBeLessThan(descent)
  })

  it('says which LaTeX a part is, and what it is a part of', async () => {
    const { parts } = await outlineOf(String.raw`x^2 + \sqrt{y}`)
    const names = parts.map(({ latex }) => latex)
    expect(names).toContain('x^2')
    expect(names).toContain(String.raw`\sqrt{y}`)
    const x = parts.find(({ latex }) => latex === 'x')!
    expect(parts[x.parent].latex).toBe('x^2')
  })

  it('keeps the colours of a formula, and nothing else that stands in their place', async () => {
    expect((await outlineOf(String.raw`\textcolor{#00ff00}{x} + y`)).glyphs.map(({ color }) => color)).toEqual(['#00ff00', undefined, undefined])
    // A canvas would draw these in the colour that it used before
    for (const colour of ['url(https://example.com/x)', 'inherit', '#12345', 'a']) expect(await problemOf(String.raw`\textcolor{${colour}}{x}`), colour).toContain(`no colour ${colour}`)
    vi.stubGlobal('CSS', { supports: (_: string, name: string) => name === 'red' })
    expect(await problemOf(String.raw`\color{redd}x`)).toBe('there is no colour redd')
    expect(await problemOf(String.raw`\color{red}x`)).toBeNull()
    vi.unstubAllGlobals()
  })

  it('draws the bar of a rule in the colour of the text around it', async () => {
    const colourOf = async (formula: string) => (await outlineOf(formula)).glyphs.map(({ color }) => color)
    expect(await colourOf(String.raw`\rule{1em}{1em}`)).toEqual([undefined])
    expect(await colourOf(String.raw`\color{red}\rule{1em}{1em}`)).toEqual(['red'])
    expect(await colourOf(String.raw`\color{black}\rule{1em}{1em}`)).toEqual(['black'])
    expect((await colourOf(String.raw`\colorbox{black}{x}`))[0]).toBe('black')
  })

  it('makes every kind of letter bold', async () => {
    const pointsOf = async (formula: string) => (await outlineOf(formula)).glyphs.map(({ shape }) => [...shape.points].join())
    for (const letter of ['x', '2', '+', String.raw`\theta`, String.raw`\sin`]) {
      expect(await pointsOf(String.raw`\boldsymbol{${letter}}`), letter).not.toEqual(await pointsOf(letter))
    }
  })

  it('says what it means for a screen reader', async () => {
    expect((await outlineOf(String.raw`\frac{a}{b+1}`)).meaning).toEqual(['math', ['mfrac', ['mi', 'a'], ['mrow', ['mi', 'b'], ['mo', '+'], ['mn', '1']]]])
  })

  it('leaves letters that the font does not have to the canvas', async () => {
    const { letters } = await outlineOf(String.raw`\text{日本 😀}`)
    expect(letters.map(({ text }) => text).join('')).toContain('日本')
  })

  it('loads the letters of other alphabets when a formula has one', async () => {
    const { glyphs, letters } = await outlineOf(String.raw`\text{Привіт}`)
    expect(letters).toEqual([])
    expect(glyphs).toHaveLength(6)
  })

  it('knows short commands that many people write', async () => {
    const meaningOf = async (formula: string) => (await outlineOf(formula)).meaning
    for (const [own, long] of [
      ['\\R', '\\mathbb{R}'], ['\\bm{v}', '\\boldsymbol{v}'], ['90\\degree', '90^\\circ'], ['\\Alpha', '\\mathrm{A}'], ['\\norm{x}', '\\left\\|x\\right\\|'],
    ]) expect(await meaningOf(own), own).toEqual(await meaningOf(long))
    for (const formula of [String.raw`\argmax_x f \coloneqq \abs{x}`, String.raw`A \xRightarrow{\text{so}} B \xmapsto{} C`, String.raw`\begin{dcases} x \\ y \end{dcases}`, String.raw`\begin{rcases} x \\ y \end{rcases}`]) {
      expect(await problemOf(formula), formula).toBeNull()
    }
  })

  it('reads commands in words', async () => {
    const textOf = (node: FormulaOutline['meaning'] | string): string => (typeof node === 'string' ? node : node.slice(1).map(one => textOf(one as string)).join(''))
    const shown = async (formula: string) => textOf((await outlineOf(formula)).meaning)
    expect(await shown(String.raw`\text{my\_name: 50\% \& more}`)).toBe('my_name: 50% & more')
    expect(await shown(String.raw`\text{a \textbf{b} $x^2$}`)).toBe('a b x2'.replace(/ /g, '\u00a0'))
  })

  it('draws the frame of a table as a line around it', async () => {
    const boxes = async (lines: string) => (await outlineOf(String.raw`\begin{array}{${lines}}\hline a & b \\ \hline\end{array}`)).glyphs.map(({ shape }) => shape.commands.length)
    // Two rectangles, one in the other, so the middle stays free. Without a frame it was four corners and an end
    expect((await boxes('|cc|')).at(-1)).toBe(2 * (await boxOnly()))
    const dashes = (await outlineOf(String.raw`\begin{array}{:cc:}\hdashline a & b \\ \hdashline\end{array}`)).glyphs.at(-1)!
    expect(dashes.shape.commands.length).toBeGreaterThan(3 * (await boxOnly()))
  })
  const boxOnly = async () => (await outlineOf(String.raw`\rule{1em}{1em}`)).glyphs[0].shape.commands.length

  it('turns the arrow of a term that goes to zero', async () => {
    // Three letters, the arrow and the zero
    const { glyphs: [,,, arrow] } = await outlineOf(String.raw`\cancelto{0}{xyz}`)
    const { min, max } = boxOfGlyph(arrow)!
    expect(max[0] - min[0]).toBeGreaterThan(1.5)
    // It goes up as it goes to the right, and is not a line through the letters
    expect(max[1] - min[1]).toBeGreaterThan(0.8)
  })

  it('has no gap in a long arrow or brace', async () => {
    // Above or below nothing, so that all outlines are pieces of it
    for (const command of ['xrightarrow', 'xleftrightarrow', 'overbrace', 'underbrace', 'overrightarrow']) {
      const { glyphs, width } = await outlineOf(`\\${command}{\\hspace{8em}}`)
      const pieces = glyphs.map(glyph => boxOfGlyph(glyph)!).sort((a, b) => a.min[0] - b.min[0])
      expect(pieces.length, command).toBeGreaterThan(1)
      let end = 0.1
      for (const { min, max } of pieces) {
        expect(min[0], command).toBeLessThanOrEqual(end)
        end = Math.max(end, max[0])
      }
      expect(end, command).toBeGreaterThan(width - 0.1)
    }
  })

  it('explains a mistake in a formula', async () => {
    expect(await problemOf(String.raw`\frac{1}`)).toMatch(/Missing argument/)
    expect(await problemOf(String.raw`\unknown`)).toMatch(/Undefined control sequence/)
  })
})

describe('hostile formulas', () => {
  const nested = (open: string, close: string, levels: number) => open.repeat(levels) + 'x' + close.repeat(levels)

  it('makes no link, picture or script', async () => {
    for (const formula of [
      String.raw`\href{javascript:alert(1)}{click}`, String.raw`\url{https://example.com}`, String.raw`\require{html}x`, String.raw`\includegraphics{https://example.com/x.png}`, String.raw`\text{\href{javascript:alert(1)}{x}}`, String.raw`\text{\style{color:red}{x}}`, String.raw`\text{\class{a}{x}}`,
    ]) expect(await problemOf(formula), formula).not.toBeNull()
    for (const formula of ['<img src=x onerror=alert(1)>', String.raw`\text{<script>alert(1)</script>}`, String.raw`\ref{a}`, String.raw`\mmlToken{mi}[href="javascript:alert(1)"]{x}`]) {
      // Numbers, colours and the names of a few elements are all that is left
      const { meaning } = await outlineOf(formula)
      const names = (node: typeof meaning): string[] => [node[0], ...node.slice(1).flatMap(one => (typeof one === 'string' ? [] : names(one as typeof meaning)))]
      expect(names(meaning).every(name => /^m[a-z]+$/.test(name)), formula).toBe(true)
    }
  })

  it('cannot define commands that grow without an end', async () => {
    for (const formula of [
      String.raw`\def\a{\a\a}\a`, String.raw`\gdef\a{x}`, String.raw`\newcommand{\a}{\a\a}\a`, String.raw`\renewcommand{\frac}{x}`, String.raw`\let\a=\b`, String.raw`\futurelet\a\b x`,
    ]) expect(await problemOf(formula), formula).toMatch(/cannot define commands/)
  })

  it('refuses many levels in each other, and keeps up to ten', async () => {
    expect(await problemOf(nested(String.raw`\sqrt{`, '}', 100))).toMatch(/more than 10 levels/)
    expect(await problemOf(nested('x^{', '}', 60))).toMatch(/more than 10 levels/)
    expect(await problemOf(nested('{', '}', 2400))).toMatch(/too many levels/)
    expect(await problemOf(nested(String.raw`\left(`, String.raw`\right)`, 380))).toMatch(/too many levels/)
    for (const open of [String.raw`\sqrt{`, 'x^{', String.raw`\frac{1}{`]) expect(await problemOf(nested(open, '}', 10))).toBeNull()
  })

  it('refuses formulas that are longer than any useful one', async () => {
    expect(await problemOf('x'.repeat(5001))).toMatch(/more than 5,000 characters/)
    expect(await problemOf('x^2+'.repeat(200) + 'x')).toBeNull()
  })

  it('refuses sizes that no screen has', async () => {
    expect(await problemOf(String.raw`\rule{99999999em}{99999999em}`)).toMatch(/too large/)
  })

  it('needs at most half a second for the slowest ones', async () => {
    const slow = {
      letters: 'x'.repeat(5000), powers: 'x^2'.repeat(1600), columns: String.raw`\begin{matrix}${'1&'.repeat(2400)}\end{matrix}`, rows: String.raw`\begin{matrix}${String.raw`1\\`.repeat(1600)}\end{matrix}`,
      hats: nested(String.raw`\hat{`, '}', 700), long: nested(String.raw`\overbrace{`, '}', 190), choices: String.raw`\mathchoice{x}{x}{x}{x}`.repeat(200), emoji: '😀'.repeat(2500), pluses: '+'.repeat(5000), primes: "x'".repeat(2500), equations: 'a=b+'.repeat(1250), norms: nested(String.raw`\norm{`, '}', 190), words: String.raw`\text{$x$}`.repeat(490), arrows: String.raw`\xmapsto{a}`.repeat(450),
      fractions: Array.from({ length: 9 }).reduce<string>(inside => String.raw`\frac{${inside}}{${inside}}`, 'x').slice(0, 5000),
    }
    await outlineOf('x')
    for (const [name, formula] of Object.entries(slow)) {
      // Other programs use the processor at the same time, so only the time of this one counts, and the fastest of three
      const times: number[] = []
      for (let round = 0; round < 3 && Math.min(...times) > 250; round++) {
        const start = process.threadCpuUsage()
        await problemOf(formula)
        const { user, system } = process.threadCpuUsage(start)
        times.push((user + system) / 1000)
      }
      expect(Math.min(...times), name).toBeLessThan(500)
    }
  }, 60_000)

  it('has no memory of the formula before', async () => {
    expect(await problemOf(String.raw`x\label{a}\tag{1}`)).toBeNull()
    expect(await problemOf(String.raw`x\label{a}\tag{1}`)).toBeNull()
  })
})
