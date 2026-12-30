import { describe, expect, it } from 'vitest'
import { toPython } from '../../../src/core/code/formula'
import { fromPython } from '../../../src/core/code/fromPython'

const graph = (text: string, sliders: string[] = []) => toPython(text, { variables: ['x'], sliders, result: 'y' })
const equation = (text: string) => toPython(text, { variables: ['x', 'y'] })

describe('toPython', () => {
  it.each([
    ['x^2', 'x**2'],
    ['x²', 'x**2'],
    ['x⁻¹⁰', 'x**(-10)'],
    ['2x', '2*x'],
    ['2x^2 - 3x + 1', '2*x**2 - 3*x + 1'],
    ['(x+1)(x-1)', '(x + 1)*(x - 1)'],
    ['3(x+1)', '3*(x + 1)'],
    ['x(x+1)', 'x*(x + 1)'],
    ['sin(x)', 'sin(x)'],
    ['sin x', 'sin(x)'],
    ['sin 2x + 1', 'sin(2*x) + 1'],
    ['2sin x cos x', '2*sin(x)*cos(x)'],
    ['sin^2(x)', 'sin(x)**2'],
    ['sin²x', 'sin(x)**2'],
    ['sin cos x', 'sin(cos(x))'],
    ['sin⁻¹(x)', 'arcsin(x)'],
    ['sin^-1(x)', 'arcsin(x)'],
    ['sin^(-1)(x)', 'arcsin(x)'],
    ['cos⁻¹ 2x + 1', 'arccos(2*x) + 1'],
    ['np.tan^-1 x', 'np.arctan(x)'],
    ['2sinh⁻¹(x)cosh⁻¹(x)tanh⁻¹(x)', '2*arcsinh(x)*arccosh(x)*arctanh(x)'],
    ['sec⁻¹(x + 1)', 'arccos(1/(x + 1))'],
    ['csc⁻¹(x)', 'arcsin(1/(x))'],
    ['cot⁻¹(x)', '(pi/2 - arctan(x))'],
    ['sin cos⁻¹ x', 'sin(arccos(x))'],
    // Only the power -1 of a function that has an inverse means something else
    ['sin⁻²(x)', 'sin(x)**(-2)'],
    ['sin^-2 x', 'sin(x)**(-2)'],
    ['ln^-1(x)', 'ln(x)**(-1)'],
    ['sin(x)^-1', 'sin(x)**-1'],
    ['√x', 'sqrt(x)'],
    ['√(x+1)', 'sqrt(x + 1)'],
    ['|x|', 'abs(x)'],
    ['|x - |x+1||', 'abs(x - abs(x + 1))'],
    ['2πx', '2*pi*x'],
    ['e^x', 'e**x'],
    ['e^(-x^2)', 'e**(-x**2)'],
    ['e^-x', 'e**-x'],
    ['-x + 1', '-x + 1'],
    ['x × 2 ÷ 3', 'x*2/3'],
    ['1/x', '1/x'],
    ['y = x^2', 'x**2'],
    ['x^2 = y', 'x**2'],
    ['f(x) = x^2', 'x**2'],
    ['1.5e3x', '1.5e3*x'],
    // What is Python already stays the same
    ['np.sin(x)', 'np.sin(x)'],
    ['x**2 if x > 0 else -x', 'x**2 if x > 0 else -x'],
    ['where(x < 0, 1, x // 2)', 'where(x < 0, 1, x//2)'],
    ['2*pi*x', '2*pi*x'],
  ])('reads %s', (text, code) => {
    expect(graph(text)).toEqual({ code, unknown: [] })
  })

  it('multiplies the letters of a slider and a variable', () => {
    expect(graph('ax^2 + bx + c', ['a', 'b', 'c'])).toEqual({ code: 'a*x**2 + b*x + c', unknown: [] })
    expect(graph('a sin(bx)', ['a', 'b'])).toEqual({ code: 'a*sin(b*x)', unknown: [] })
  })

  it('names what it does not know, once each and in order', () => {
    expect(graph('ax + b + a')).toEqual({ code: 'a*x + b + a', unknown: ['a', 'b'] })
    expect(graph('speed * x').unknown).toEqual(['speed'])
  })

  it('brings an equation to one side', () => {
    expect(equation('x^2 + y^2 = 4').code).toBe('x**2 + y**2 - 4')
    expect(equation('y = x + 1').code).toBe('y - (x + 1)')
    expect(equation('x^2 - y = 0').code).toBe('x**2 - y')
    expect(equation('0 = xy - 1').code).toBe('x*y - 1')
    expect(equation('x*y - 1').code).toBe('x*y - 1')
  })

  it.each([
    ['', /Write a formula/],
    ['(x + 1', /closing bracket is missing/],
    ['x + 1)', /not opened/],
    ['|x + 1', /second \| is missing/],
    ['x^2 + y^2 = 4', /y has to stand alone/],
    ['y = x = 1', /more than one equals/],
    ['y =', /side of the equation is empty/],
    ['x $ 2', /"\$" has no meaning/],
    ['x + ', /missing after "\+"/],
    ['2(x -)', /missing after the minus sign/],
    ['x^', /missing after the power sign/],
    ['2 sin', /what sin is of/],
  ])('says what is wrong with "%s"', (text, message) => {
    expect(graph(text).problem).toMatch(message)
  })
})

describe('fromPython', () => {
  it.each([
    ['x**2 + 2*x', 'x² + 2x'],
    ['a*np.sin(b*x)', 'a·sin(b·x)'],
    ['x**12', 'x¹²'],
    ['x**0.5', 'x^0.5'],
    ['e**(-x)', 'e^(-x)'],
    ['2*pi*x', '2π·x'],
    ['1e3*x', '1e3·x'],
    ['x**2**3', 'x^2³'],
    ['2*e+3', '2·e+3'],
    ['2*e**x', '2e^x'],
  ])('writes %s as %s', (code, text) => {
    expect(fromPython(code)).toBe(text)
  })

  it('gives a text that means the same', () => {
    for (const code of ['x**2 + 2*x', 'a*sin(b*x)', '2*pi*x', 'e**(-x)', '3*(x + 1)', 'sqrt(x)/2', 'x**2**3', 'x**2**x', '2*e + 3', '2*e - 3*x', '1.5*e*x']) {
      expect(graph(fromPython(code), ['a', 'b']).code).toBe(code)
    }
  })
})
