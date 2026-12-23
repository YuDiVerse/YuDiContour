import { beforeAll, describe, expect, it } from 'vitest'
import { formulaElement, loadFormulas } from '../../src/render2d/formula'

beforeAll(loadFormulas)

const problemOf = (formula: string) => formulaElement(formula).classList.contains('formula-problem') ? formulaElement(formula).textContent : null

describe('formulas', () => {
  it('shows usual ones, also with several levels', () => {
    const usual = [
      String.raw`\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}`,
      String.raw`\begin{bmatrix} 1 & 0.5 \\ \frac{1}{2} & x^{2} \end{bmatrix}`,
      String.raw`x = \cfrac{1}{1 + \cfrac{1}{1 + \cfrac{1}{1 + \cfrac{1}{x}}}}`,
      String.raw`\sum_{i=1}^{n} \left( \frac{x_i - \mu}{\sigma} \right)^2`,
    ]
    for (const formula of usual) {
      expect(problemOf(formula)).toBeNull()
      expect(formulaElement(formula).querySelector('.katex')).not.toBeNull()
    }
  })

  it('shows long derivations with many spaces and signs', () => {
    expect(problemOf(String.raw`\int_0^1 f(x)\,dx + `.repeat(20) + '0')).toBeNull()
    const line = String.raw`f(x) &\ne g(x)\,h(x) \implies x_1, \dots, x_n \iff a \not= b \\ `
    expect(problemOf(String.raw`\begin{aligned}${line.repeat(60)}\end{aligned}`)).toBeNull()
  })

  it('gives a new element each time, so that two frames can show the same formula', () => {
    expect(formulaElement('x+1')).not.toBe(formulaElement('x+1'))
    expect(formulaElement('x+1').isEqualNode(formulaElement('x+1'))).toBe(true)
  })

  it('tells what is wrong with a formula', () => {
    expect(problemOf(String.raw`\frac{1}{`)).toMatch(/^This formula cannot be shown: .*expected '\}'/)
    expect(problemOf(String.raw`\nothing`)).toMatch(/Undefined control sequence/)
  })
})

describe('hostile formulas', () => {
  it.each([
    String.raw`\href{javascript:alert(1)}{x}`, String.raw`\url{javascript:alert(1)}`, String.raw`\includegraphics{https://example.com/x.png}`,
    String.raw`\htmlStyle{position:fixed;inset:0}{x}`, String.raw`\htmlClass{fixed}{x}`, String.raw`\htmlData{x=y}{x}`,
    '<img src=x onerror=alert(1)>', String.raw`\text{<script>alert(1)</script>}`, String.raw`\nothing<img src=x onerror=alert(1)>`,
  ])('makes no link, picture or script of %s', formula => {
    const element = formulaElement(formula)
    expect(element.querySelectorAll('a, img, script, iframe, [href], [src], [onerror], .fixed, [data-x]')).toHaveLength(0)
    // The text of the formula is in the element for screen readers, so only its styles matter
    expect([...element.querySelectorAll<HTMLElement>('[style]')].filter(({ style }) => style.position === 'fixed')).toHaveLength(0)
  })

  it.each([
    String.raw`\def\a{\a\a}\a`, String.raw`\gdef\a{\a}\a`, String.raw`\newcommand{\a}[1]{#1#1}\a{\a{x}}`, String.raw`\renewcommand{\sin}{x}`,
    String.raw`\providecommand{\a}{x}`, String.raw`\edef\a{x}`, String.raw`\global\let\a=\sin`, String.raw`\futurelet\a\b c`, String.raw`x \text{\def\a{b}}`,
  ])('does not let %s define a command', formula => {
    expect(problemOf(formula)).toMatch(/a formula cannot define commands/)
  })

  it('refuses short formulas that would become very large', () => {
    const billion = String.raw`\def\a{xxxxxxxxxx}\def\b{\a\a\a\a\a\a\a\a\a\a}\def\c{\b\b\b\b\b\b\b\b\b\b}\def\d{\c\c\c\c\c\c\c\c\c\c}\def\e{\d\d\d\d\d\d\d\d\d\d}\e\e\e`
    expect(problemOf(billion)).not.toBeNull()
    // Each use of a long macro is only one expansion
    expect(problemOf(String.raw`\def\a{${'x'.repeat(5000)}}${String.raw`\a`.repeat(90)}`)).not.toBeNull()
  })

  it.each([
    ['roots', String.raw`\sqrt{`], ['exponents', 'x^{'], ['fractions', String.raw`\frac{1}{`], ['hats', String.raw`\hat{`],
  ])('refuses many %s in each other, which would stop the browser', (_, open) => {
    expect(problemOf(`${open.repeat(4)}x${'}'.repeat(4)}`)).toBeNull()
    for (const depth of [40, 100, 3000]) expect(problemOf(`${open.repeat(depth)}x${'}'.repeat(depth)}`)).toMatch(/levels in each other|more than/)
  })

  it('keeps sizes small and lengths limited', () => {
    expect(formulaElement(String.raw`\rule{1e9em}{1e9em}`).innerHTML).not.toMatch(/\d{4,}em/)
    expect(problemOf('x'.repeat(5001))).toMatch(/more than 5,000 characters/)
  })
})
