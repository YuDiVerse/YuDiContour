/** The names that a formula knows, with what they are in LaTeX. */

/** The Greek letters that are written as words, as in Python. */
export const GREEK_LETTERS: ReadonlySet<string> = new Set((
  'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi rho sigma tau phi chi psi omega pi ' +
  'Gamma Delta Theta Lambda Xi Pi Sigma Phi Psi Omega').split(' '))

/** The functions that LaTeX has a command for, by their names in Python. */
export const COMMANDS: Readonly<Record<string, string>> = {
  ...Object.fromEntries('sin cos tan sinh cosh tanh arcsin arccos arctan cot sec csc exp ln log min max'.split(' ').map(name => [name, `\\${name}`])),
  log2: '\\log_{2}', log10: '\\log_{10}',
}

/** Those whose small number above the name is a power of the result, as in sin² x. */
export const WITH_POWER: ReadonlySet<string> = new Set('sin cos tan sinh cosh tanh cot sec csc ln log'.split(' '))
/** What the power -1 of a function means. */
export const INVERSE: Readonly<Record<string, string>> = Object.fromEntries('sin cos tan sinh cosh tanh'.split(' ').map(name => [name, `arc${name}`]))

/** The signs between two sides: as Python writes them, and as LaTeX does. */
export const RELATIONS: Readonly<Record<string, string>> = { '=': '=', '<': '<', '>': '>', '<=': '\\le', '>=': '\\ge', '!=': '\\ne', ',': ',' }
