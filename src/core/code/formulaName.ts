/** Where a formula uses a name. A name after a point belongs to something else. */
export const inFormula = (name: string) => new RegExp(`(?<![\\w.])${name}(?!\\w)`, 'g')

/** A formula with another name for one of the sliders in it. Apart from `rename.ts`, because the first screen needs only this. */
export const renamedInFormula = (formula: string, name: string, to: string): string => formula.replace(inFormula(name), to)
