import { MathJaxStix2Font } from '@mathjax/mathjax-stix2-font/js/svg.js'

/** The font of the formulas. Its usual letters are here, and those of other alphabets load when a formula has one. */
export const FormulaFont = MathJaxStix2Font

const parts = import.meta.glob('/node_modules/@mathjax/mathjax-stix2-font/mjs/svg/dynamic/*.js')

/** MathJax asks for a part of the font with the name of its file. */
export async function loadPart(name: string): Promise<unknown> {
  const file = /\/([\w-]+)\.js$/.exec(name)?.[1]
  const load = parts[`/node_modules/@mathjax/mathjax-stix2-font/mjs/svg/dynamic/${file}.js`]
  if (!load) throw new Error(`There is no part ${name} of the font`)
  return load()
}

/** For the build: what MathJax would use when it gets no font. Without this, a second font would be a part of the app. */
export const Font = { fontName: 'mathjax-stix2', DefaultFont: MathJaxStix2Font }
