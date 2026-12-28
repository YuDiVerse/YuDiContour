export const SUPERSCRIPTS = '⁰¹²³⁴⁵⁶⁷⁸⁹'

/** The angles have Greek letters on paper, and their names in Python. */
export const GREEK: readonly [name: string, letter: string][] = [['theta', 'θ'], ['phi', 'φ']]

/**
 * Python as people write it, for a form or a list: `x**2` is x². In `x**2**3` the 2 has a power of its own, and `2e+3` is a number.
 * Those of the `variables` that are angles get their Greek letters.
 */
export function fromPython(code: string, variables: readonly string[] = []): string {
  return GREEK.reduce((text, [name, letter]) => (variables.includes(name) ? text.replace(new RegExp(`\\b${name}\\b`, 'g'), letter) : text), code)
    .replace(/\b(np|math)\./g, '')
    .replace(/\bpi\b/g, 'π')
    .replace(/\s*\*\*\s*(\d+)(?![\d.]|\s*\*\*)/g, (_, digits: string) => [...digits].map(digit => SUPERSCRIPTS[Number(digit)]).join(''))
    .replace(/\*\*/g, '^')
    .replace(/(?<![\p{L}\d.])(\d+(?:\.\d+)?)\*(?![eE][+-]?\d)(?=[\p{L}(])/gu, '$1')
    .replace(/\*/g, '·')
}
