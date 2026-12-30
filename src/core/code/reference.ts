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
  /** For a method of what was drawn with `v` before it, such as `v.move`, and for one of the frame with its name, such as `space.to`. */
  name: string
  /** One sentence. */
  summary: string
  /** Paragraphs. */
  details: string[]
  arguments: DocumentedArgument[]
  /** Code that works as it stands, each with one or more lines. */
  examples: string[]
}

/** A function, or a method. The methods come after the name of their class. */
const DEFINITION = /^(?:class (\w+).*:$|( {4})?def ([a-z]\w*)\((?:self(?:, )?)?([^)]*)\):\n\2? {4}(r?)"""([^]*?)""")/gm

/** Other classes have methods too, and those are described where the function is that gives them. */
const isShown = ([, , indent, , , , inside]: RegExpMatchArray) => indent === undefined || inside.includes('>>> ')
const definitionsIn = (source: string) => [...source.replace(/\r\n/g, '\n').matchAll(DEFINITION)].filter(isShown)

/** The part of a source that `readReference` reads. The build puts only this into the app, because the code runs in the sandbox. */
export const onlyDocs = (source: string): string => definitionsIn(source).map(([text]) => text).join('\n')

export function readReference(source: string): DocumentedFunction[] {
  let owner = ''
  return definitionsIn(source).flatMap(([, className, indent, name, list, raw, inside]) => {
    if (className !== undefined) {
      // The class of everything that is drawn has no name in the code of a frame
      owner = className === 'Drawn' ? 'v' : className.toLowerCase()
      return []
    }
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
    return [{
      name: indent === undefined ? name : `${owner}.${name}`, summary, details, examples,
      arguments: names.map(([one, standard]) => ({ name: one, standard: standard ?? null, text: described.get(one) ?? '' })),
    }]
  })
}

/** `plot(formula, x_min, x_max, color=…)`: what has to be given, and the names of the rest. */
export function signatureOf({ name, arguments: list }: DocumentedFunction): string {
  return `${name}(${list.map(one => (isOptional(one) ? `${one.name}=…` : one.name)).join(', ')})`
}

/** It belongs to what a drawing function gives, or to the frame. */
export const isMethod = ({ name }: DocumentedFunction) => name.includes('.')

/** It draws something that a flat frame cannot show. */
export const needsSpace = ({ summary }: DocumentedFunction) => /in a frame in 3D/.test(summary)

/** It is for a frame whose axes are not straight. */
export const needsCoordinates = ({ summary }: DocumentedFunction) => /the coordinates of the frame|a frame with other coordinates/.test(summary)

/** The ends of a range have a default in Python only to give a better message when they are missing. */
export const isOptional = ({ name, standard }: DocumentedArgument) => standard !== null && !/_(min|max)$|^y_func$/.test(name)
