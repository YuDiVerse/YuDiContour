import { MathJaxStix2Font } from '@mathjax/mathjax-stix2-font/js/svg.js'

/** The font of the formulas. Its usual letters are here, and those of other alphabets load when a formula has one. */
export class FormulaFont extends MathJaxStix2Font {
  /** MathJax never asks again for a part that failed once. */
  static forgetFailure(file: string): void {
    Object.assign(this.dynamicFiles[file], { failed: false, promise: null })
  }
}

/** By the names of their files. The configuration says where `font-parts` is. */
const parts = Object.fromEntries(Object.entries(import.meta.glob('font-parts/*.js')).map(([path, load]) => [path.replace(/^.*\//, ''), load]))

/** MathJax asks for a part of the font with the name of its file. */
export async function loadPart(name: string): Promise<unknown> {
  const file = /\/([\w-]+)\.js$/.exec(name)?.[1]
  const load = parts[`${file}.js`]
  if (!file || !load) throw new Error(`There is no part ${name} of the font`)
  return load().catch((error: unknown) => {
    failed.add(file)
    throw error
  })
}

const failed = new Set<string>()
/** The next formula that needs such a part asks for it again. */
export function forgetFailures(): void {
  for (const file of failed) FormulaFont.forgetFailure(file)
  failed.clear()
}

/** For the build: what MathJax would use when it gets no font. Without this, a second font would be a part of the app. */
export const Font = { fontName: 'mathjax-stix2', DefaultFont: FormulaFont }
