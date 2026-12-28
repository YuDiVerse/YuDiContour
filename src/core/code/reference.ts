/**
 * Reads the drawing functions out of the Python sources: their arguments, and what the docstrings say. The
 * reference page, the completion and the help of the editor all come from here, so they cannot differ
 * from what the functions do. A test compares this with what Python itself says.
 */

export interface DocumentedArgument {
  name: string
  /** As in the code, or null when it has to be given. */
  standard: string | null
  text: string
}

export interface DocumentedFunction {
  /** For a method of what was drawn with `v` before it, such as `v.move`. */
  name: string
  /** One sentence. */
  summary: string
  /** Paragraphs. */
  details: string[]
  arguments: DocumentedArgument[]
  /** Code that works as it stands, each with one or more lines. */
  examples: string[]
}

/** The methods are those of a class that says what drawing functions give, so they come after its name. */
const DEFINITION = /^( {4})?def ([a-z]\w*)\((?:self(?:, )?)?([^)]*)\):\n\1? {4}(r?)"""([^]*?)"""/gm

/** Other classes have methods too, and those are described where the function is that gives them. */
const isShown = ([, indent, , , , inside]: RegExpMatchArray) => indent === undefined || inside.includes('>>> ')
const definitionsIn = (source: string) => [...source.replace(/\r\n/g, '\n').matchAll(DEFINITION)].filter(isShown)

/** The part of a source that `readReference` reads. The build puts only this into the app, because the code runs in the sandbox. */
export const onlyDocs = (source: string): string => definitionsIn(source).map(([text]) => text).join('\n')

export function readReference(source: string): DocumentedFunction[] {
  return definitionsIn(source).map(([, indent, name, list, raw, inside]) => {
    const text = raw ? inside : inside.replace(/\\\\/g, '\\')
    const [summary, ...lines] = text.split('\n').map(line => line.trim())
    // `*lists` takes as many as the user gives
    const names = list.split(',').map(one => one.trim().replace(/^\*/, '')).filter(Boolean).map(one => one.split('=') as [string, string?])
    const described = new Map<string, string>()
    const examples: string[] = []
    const details: string[] = []
    let isNew = true
    for (const line of lines) {
      const [, argument, meaning] = /^(\w+): (.+)$/.exec(line) ?? []
      if (line.startsWith('>>> ')) examples.push(line.slice(4))
      else if (line.startsWith('... ')) examples[examples.length - 1] += `\n${line.slice(4)}`
      else if (argument && names.some(([one]) => one === argument)) described.set(argument, meaning)
      else if (line) {
        if (isNew) details.push(line)
        else details[details.length - 1] += ` ${line}`
      }
      isNew = line === ''
    }
    return {
      name: indent === undefined ? name : `v.${name}`, summary, details, examples,
      arguments: names.map(([one, standard]) => ({ name: one, standard: standard ?? null, text: described.get(one) ?? '' })),
    }
  })
}

/** `plot(formula, x_min, x_max, color=…)`: what has to be given, and the names of the rest. */
export function signatureOf({ name, arguments: list }: DocumentedFunction): string {
  return `${name}(${list.map(one => (isOptional(one) ? `${one.name}=…` : one.name)).join(', ')})`
}

/** It belongs to what a drawing function gives. */
export const isMethod = ({ name }: DocumentedFunction) => name.includes('.')

/** It draws something that a flat frame cannot show. */
export const needsSpace = ({ summary }: DocumentedFunction) => /in a frame in 3D/.test(summary)

/** The ends of a range have a default in Python only to give a better message when they are missing. */
export const isOptional = ({ name, standard }: DocumentedArgument) => standard !== null && !/_(min|max)$|^y_func$/.test(name)
