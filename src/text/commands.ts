import BaseMethods from '@mathjax/src/js/input/tex/base/BaseMethods.js'
import { AmsMethods } from '@mathjax/src/js/input/tex/ams/AmsMethods.js'
import { Configuration } from '@mathjax/src/js/input/tex/Configuration.js'
import { HandlerType } from '@mathjax/src/js/input/tex/HandlerTypes.js'
import ParseMethods from '@mathjax/src/js/input/tex/ParseMethods.js'
import { CommandMap, EnvironmentMap } from '@mathjax/src/js/input/tex/TokenMap.js'
import type { ParseMethod } from '@mathjax/src/js/input/tex/Types.js'

/**
 * Commands that many people and AI models write, and that MathJax only has in packages with much more in them. A formula
 * cannot define commands, so without these it could not be shown at all.
 */

export const OWN_COMMANDS = 'contour'

type Command = [ParseMethod, ...(string | number)[]]
/** `#1` is what stands behind the command. */
const short = (latex: string, count = 0): Command => [BaseMethods.Macro, latex, ...(count ? [count] : [])]
/** An arrow as long as the words above it: its sign, and the free room on both sides. */
const arrow = (sign: number, left: number, right: number): Command => [AmsMethods.xArrow, sign, left, right]

const letters = Object.fromEntries(Object.entries({
  Alpha: 'A', Beta: 'B', Epsilon: 'E', Zeta: 'Z', Eta: 'H', Iota: 'I', Kappa: 'K', Mu: 'M', Nu: 'N', Omicron: 'O', Rho: 'P', Tau: 'T', Chi: 'X',
}).map(([name, letter]) => [name, short(`\\mathrm{${letter}}`)]))
const sets = Object.fromEntries([...'RNZQC'].map(letter => [letter, short(`\\mathbb{${letter}}`)]))

new CommandMap(`${OWN_COMMANDS}-commands`, {
  ...letters, ...sets,
  bm: short('\\boldsymbol{#1}', 1), abs: short('\\left|#1\\right|', 1), norm: short('\\left\\|#1\\right\\|', 1),
  degree: short('^\\circ'), argmax: short('\\operatorname*{arg\\,max}'), argmin: short('\\operatorname*{arg\\,min}'),
  coloneqq: short('\\mathrel{:=}'), eqqcolon: short('\\mathrel{=:}'), hdots: short('\\ldots'), empty: short('\\emptyset'), infin: short('\\infty'),
  xRightarrow: arrow(0x21d2, 7, 12), xLeftarrow: arrow(0x21d0, 12, 7), xLeftrightarrow: arrow(0x21d4, 12, 12), xleftrightarrow: arrow(0x2194, 10, 10), xmapsto: arrow(0x21a6, 10, 10),
})
const environment: ParseMethod = (parser, name, make: ParseMethod, all: unknown[]) => ParseMethods.environment(parser, String(name), make, all)
new EnvironmentMap(`${OWN_COMMANDS}-environments`, environment, {
  dcases: [BaseMethods.Array, null, '\\{', '', 'll', null, '.2em', 'D'],
  rcases: [BaseMethods.Array, null, '', '\\}', 'll', null, '.2em'],
})
Configuration.create(OWN_COMMANDS, {
  handler: { [HandlerType.MACRO]: [`${OWN_COMMANDS}-commands`], [HandlerType.ENVIRONMENT]: [`${OWN_COMMANDS}-environments`] },
})
