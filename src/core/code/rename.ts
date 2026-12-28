/**
 * Gives a slider another name in the code that uses it. It reads only as much Python as this needs: names, texts,
 * brackets, statements, and where a name means something else.
 */

interface Token {
  kind: 'name' | 'number' | 'text' | 'sign' | 'end'
  text: string
  from: number
  /** The place of the bracket around it in the list of tokens. -1: none. */
  bracket: number
  /** Of a text: its parts without escapes and without the fields of an f-string. */
  parts?: [from: number, to: number][]
}

/** Opens a field of an f-string. No other token has this text. */
const FIELD = '{…'
const NAME = /[\p{L}_][\p{L}\p{N}_]*/uy
const NUMBER = /\d\w*(?:\.\w*)?|\.\d\w*/y
const SIGN = /\*\*=|\/\/=|>>=|<<=|[-+*/%@&|^<>=!:]=|->|\*\*|\/\/|<<|>>|[^\s\w]/uy

/** The tokens, and the place of the closing bracket for each opening one. */
function read(code: string): { tokens: Token[]; closing: Map<number, number> } {
  const tokens: Token[] = []
  const closing = new Map<number, number>()
  const open: number[] = []
  let at = 0

  const add = (kind: Token['kind'], text: string, from = at): Token => {
    const token: Token = { kind, text, from, bracket: open.at(-1) ?? -1 }
    tokens.push(token)
    return token
  }
  const start = (text: string) => {
    add('sign', text)
    open.push(tokens.length - 1)
    at++
  }
  const end = () => {
    const bracket = open.pop()
    if (bracket !== undefined) closing.set(bracket, tokens.length)
    add('sign', code[at])
    at++
  }

  function readField() {
    start(FIELD)
    const depth = open.length
    while (at < code.length) {
      if (open.length === depth) {
        if (code[at] === '}') return end()
        // `!r` is no name
        if (/^![a-z]/.test(code.slice(at, at + 2))) at += 2
        if (code[at] === ':') {
          while (at < code.length && code[at] !== '}') {
            if (code[at] === '{') readField()
            else at++
          }
          continue
        }
      }
      step()
    }
  }

  function readText(prefix: string) {
    const quote = code.startsWith(code[at].repeat(3), at) ? code[at].repeat(3) : code[at]
    const parts: [number, number][] = []
    add('text', quote, at - prefix.length).parts = parts
    at += quote.length
    let from = at
    const endPart = () => { if (at > from) parts.push([from, at]) }
    // A text with one quote ends with its line, so a forgotten quote does not hide the rest of the code
    while (at < code.length && !code.startsWith(quote, at) && !(quote.length === 1 && code[at] === '\n')) {
      const isField = /[ft]/i.test(prefix) && code[at] === '{'
      if (code[at] === '\\' || (isField && code[at + 1] === '{')) {
        endPart()
        at += 2
        from = at
      } else if (isField) {
        endPart()
        readField()
        from = at
      } else at++
    }
    endPart()
    if (code.startsWith(quote, at)) at += quote.length
  }

  function step() {
    const match = (pattern: RegExp) => {
      pattern.lastIndex = at
      return pattern.exec(code)?.[0]
    }
    const letter = code[at]
    if (letter === '\n') {
      if (open.length === 0) add('end', letter)
      at++
    } else if (letter === '\\' || /\s/.test(letter)) at += /^\\\r?\n/.exec(code.slice(at, at + 3))?.[0].length ?? 1
    else if (letter === '#') while (at < code.length && code[at] !== '\n') at++
    else if (letter === '"' || letter === "'") readText('')
    else if ('([{'.includes(letter)) start(letter)
    else if (')]}'.includes(letter)) end()
    else {
      const name = match(NAME)
      if (name && /^[rbuft]{1,2}$/i.test(name) && /["']/.test(code[at + name.length] ?? '')) {
        at += name.length
        return readText(name)
      }
      const number = name ? undefined : match(NUMBER)
      const text = name ?? number ?? match(SIGN) ?? letter
      if (text === ';' && open.length === 0) add('end', text)
      else add(name ? 'name' : number ? 'number' : 'sign', text)
      at += text.length
    }
  }

  while (at < code.length) step()
  return { tokens, closing }
}

interface Statement {
  /** The places of its first token and after its last one. */
  from: number
  to: number
  /** What stands behind the colon of its header is one half further in. */
  indent: number
}

const WITH_BLOCK = new Set(['for', 'while', 'if', 'elif', 'else', 'try', 'except', 'finally', 'with', 'def', 'class', 'async'])

function statementsOf(code: string, tokens: readonly Token[]): Statement[] {
  const statements: Statement[] = []
  let indent = 0
  for (let from = 0; from < tokens.length; from++) {
    if (from === 0 || tokens[from - 1].text === '\n') indent = tokens[from].from - code.lastIndexOf('\n', tokens[from].from - 1) - 1
    let to = from
    let lambdas = 0
    while (to < tokens.length && tokens[to].kind !== 'end') {
      const { text, bracket } = tokens[to++]
      if (bracket !== -1) continue
      if (text === 'lambda') lambdas++
      if (text === ':' && lambdas-- === 0 && WITH_BLOCK.has(tokens[from].text) && to < tokens.length && tokens[to].kind !== 'end') {
        statements.push({ from, to, indent })
        indent += 0.5
        from = to
      }
    }
    if (to > from) statements.push({ from, to, indent })
    from = to
  }
  return statements
}

/** The functions that read a text as a formula, in which the sliders have their names too. */
const TAKE_FORMULAS = new Set([
  'plot', 'plot_parametric', 'plot_implicit', 'plot_surface', 'plot_implicit_3d', 'plot_tangent', 'plot_derivative', 'plot_riemann',
  'fill_between', 'plot_limit', 'plot_taylor', 'plot_levels', 'plot_gradient', 'plot_tangent_plane', 'plot_field', 'plot_slopes',
  'plot_solution', 'plot_columns', 'plot_conic', 'plot_quadric',
])
/** Their arguments that are other texts. */
const OTHER_TEXTS = new Set(['color', 'kind'])
/** The place of `kind` when it has no name. A colour is never the name of a slider. */
const PLACE_OF_KIND = new Map([['plot_riemann', 4]])
const isOtherText = (called: string, name: string | null, place: number) => (name === null ? PLACE_OF_KIND.get(called) === place : OTHER_TEXTS.has(name))

/** They give back the texts that they get. */
const PASS_ON = new Set(['enumerate', 'zip', 'list', 'tuple', 'dict', 'reversed', 'sorted', 'array'])

/**
 * The places of the texts that a plot can get as a formula: in its brackets, or on the way there through variables,
 * lists, loops and the arguments of functions of this code. The way is followed back from the plots.
 */
function formulasIn(tokens: readonly Token[], closing: ReadonlyMap<number, number>, statements: readonly Statement[]): Set<number> {
  const textAt = (index: number) => tokens[index]?.text
  const found = new Set<number>()
  /** Variables that have formulas in them. */
  const names = new Set<string>()
  /** Which arguments of a function are formulas, by their places and names. */
  const takers = new Map<string, Set<number | string>>()

  /** The arguments or items between two brackets, as the places of their first token and after their last one. */
  const itemsOf = (bracket: number): [from: number, to: number][] => {
    const end = closing.get(bracket) ?? tokens.length
    const items: [number, number][] = []
    let from = bracket + 1
    for (let index = from; index <= end; index++) {
      if (index < end && !(tokens[index].bracket === bracket && textAt(index) === ',')) continue
      if (index > from) items.push([from, index])
      from = index + 1
    }
    return items
  }
  const isCompared = (index: number) => ['==', '!=', 'in'].includes(textAt(index - 1)!) || ['==', '!=', 'in'].includes(textAt(index + 1)!)
  /** An opening bracket that reads an item of something, and not a list. */
  const isItem = (index: number) => textAt(index) === '[' && index > 0 && (tokens[index - 1].kind === 'name' || ')]'.includes(tokens[index - 1].text)) &&
    !['in', 'return', 'and', 'or', 'not', 'if', 'else'].includes(textAt(index - 1)!)

  /** Every text and variable of a value that is a formula or has some in it. `place`: only this item of each inner list. */
  function follow(from: number, to: number, place: number | null = null) {
    if (textAt(from) === 'lambda') return
    for (let index = from; index < to; index++) {
      const { kind, text } = tokens[index]
      const end = closing.get(index)
      if (end !== undefined) {
        const isCall = text === '(' && tokens[index - 1]?.kind === 'name' && index > from
        if (text === FIELD || isItem(index) || (isCall && !PASS_ON.has(textAt(index - 1)!))) index = end
        else if (place !== null) {
          const items = itemsOf(index)
          if (isCall && textAt(index - 1) === 'enumerate') { if (place === 1) items.forEach(item => follow(...item)) }
          else if (isCall && textAt(index - 1) === 'zip') { if (items[place]) follow(...items[place]) }
          else {
            for (const [start, last] of items) {
              const inner = '(['.includes(textAt(start)!) ? itemsOf(start)[place] : undefined
              if (inner) follow(...inner)
              else follow(start, last)
            }
          }
          index = end
        }
        continue
      }
      // The name of an item, and not the item
      if (kind === 'text' && textAt(index + 1) !== ':' && !isCompared(index)) found.add(index)
      if (kind === 'name' && textAt(index + 1) !== '(' && !(textAt(index + 1) === '=' && tokens[index].bracket !== -1)) names.add(text)
    }
  }

  const step = () => {
    tokens.forEach(({ kind, text, bracket }, index) => {
      if (kind === 'name' && textAt(index + 1) === '(' && textAt(index - 1) !== '.' && textAt(index - 1) !== 'def') {
        const isPlot = TAKE_FORMULAS.has(text)
        const taken = takers.get(text)
        if (!isPlot && !taken) return
        itemsOf(index + 1).forEach(([from, to], place) => {
          const name = textAt(from + 1) === '=' ? textAt(from)! : null
          if (isPlot ? isOtherText(text, name, place) : !taken!.has(name ?? place)) return
          follow(name === null ? from : from + 2, to)
        })
      }
      if (text === 'def') {
        const taken = new Set(itemsOf(index + 2).flatMap(([from], place) => (names.has(textAt(from)!) ? [place, textAt(from)!] : [])))
        if (taken.size > 0) takers.set(textAt(index + 1)!, taken)
      }
      // The usual value of an argument
      if (kind === 'text' && bracket !== -1 && textAt(index - 1) === '=' && names.has(textAt(index - 2)!) && textAt(bracket - 2) === 'def') found.add(index)
      if (text !== 'for') return
      const end = closing.get(bracket) ?? tokens.length
      let start = index + 1
      while (start < end && !(textAt(start) === 'in' && tokens[start].bracket === bracket)) start++
      let last = start + 1
      while (last < end && !(tokens[last].bracket === bracket && [':', 'for', 'if', '\n'].includes(textAt(last)!))) last++
      const variables = tokens.slice(index + 1, start).filter(one => one.kind === 'name').map(one => one.text)
      variables.forEach((variable, place) => { if (names.has(variable)) follow(start + 1, last, variables.length > 1 ? place : null) })
    })
    for (const { from, to } of statements) {
      if (tokens[from].kind !== 'name' || !names.has(tokens[from].text)) continue
      let equals = from
      while (equals < to && !(tokens[equals].bracket === -1 && ['=', '+='].includes(textAt(equals)!))) equals++
      follow(equals + 1, to)
    }
  }
  for (let before = -1; before !== found.size + names.size + takers.size;) {
    before = found.size + names.size + takers.size
    step()
  }
  return found
}

const inFormula = (name: string) => new RegExp(`(?<![\\w.])${name}(?!\\w)`, 'g')

/** A formula with another name for one of the sliders in it. */
export const renamedInFormula = (formula: string, name: string, to: string): string => formula.replace(inFormula(name), to)

/**
 * The code with another name for one of its sliders, also in the formulas and in the fields of f-strings. A name after a
 * point, the name of an argument and the variable of a function belong to something else. So does a variable that the
 * code sets itself, as long as nothing of the slider can be in it. Otherwise the slider and that variable are the same one, and
 * it gets the new name everywhere.
 */
export function renamed(code: string, name: string, to: string): string {
  const { tokens, closing } = read(code)
  const statements = statementsOf(code, tokens)
  const textAt = (index: number) => tokens[index]?.text
  const opening = (index: number) => textAt(tokens[index].bracket)
  const places = tokens.flatMap(({ kind, text }, index) => (kind === 'name' && text === name && textAt(index - 1) !== '.' ? [index] : []))
  /** The places of the name between these tokens, without the second one. */
  const within = (from: number, end: number) => places.filter(index => index >= from && index < end)
  const find = (from: number, end: number, bracket: number, ...texts: string[]) => {
    for (let index = from; index < end; index++) if (tokens[index].bracket === bracket && texts.includes(tokens[index].text)) return index
    return end
  }

  // Formulas

  const formulas = formulasIn(tokens, closing, statements)
  const inFormulas = tokens.flatMap(({ parts = [] }, index) => {
    if (parts.length === 0 || code[parts[0][0]] === '#' || !formulas.has(index)) return []
    return parts.flatMap(([from, end]) => [...code.slice(from, end).matchAll(inFormula(name))]
      .map(match => ({ index, at: from + match.index })))
  })

  // Where the name means something else

  const others = new Set<number>()
  const leave = (indices: readonly number[]) => indices.forEach(index => others.add(index))
  /** Uses that happen later, when a function is called. */
  const late = new Set<number>()

  const isParameter = (index: number, bracket: number, before: string) =>
    tokens[index].bracket === bracket && [before, ',', '*', '**'].includes(textAt(index - 1)!)
  /** `a` in `a, b = …`, and not in `x[a] = …` or `a.b = …`. */
  const isTarget = (index: number): boolean => {
    if (['.', '(', '['].includes(textAt(index + 1)!)) return false
    for (let { bracket } = tokens[index]; bracket !== -1; bracket = tokens[bracket].bracket) {
      const before = tokens[bracket - 1]
      if (before && (before.kind === 'name' ? !['for', 'as'].includes(before.text) : ')]}'.includes(before.text))) return false
    }
    return true
  }
  /** Where a statement gives the name a new value, whatever it had before. */
  function targetsOf({ from, to: end }: Statement): number[] {
    const start = textAt(from) === 'async' ? from + 1 : from
    switch (textAt(start)) {
      case 'def': case 'class': return within(start + 1, start + 2)
      case 'for': return within(start, find(start, end, -1, 'in')).filter(isTarget)
      case 'with': case 'except': return within(start, end).filter(index => index > find(start, end, -1, 'as') && isTarget(index) && textAt(index + 1) !== 'as')
      case 'import': case 'from': return within(textAt(start) === 'from' ? find(start, end, -1, 'import') : start, end).filter(index => textAt(index + 1) !== 'as' && textAt(index + 1) !== '.')
    }
    let equals = -1
    for (let index = start; index < end; index++) if (tokens[index].bracket === -1 && textAt(index) === '=') equals = index
    return within(start, Math.min(equals, find(start, end, -1, ':'))).filter(isTarget)
  }
  const isChange = (index: number) => /^([-+*/%@&|^]|\*\*|\/\/|<<|>>|:)=$/.test(textAt(index + 1) ?? '')

  for (const index of places) {
    if (opening(index) === '(' && textAt(index + 1) === '=') others.add(index)
  }
  statements.forEach((statement, at) => {
    const { from, to: end, indent } = statement
    const start = textAt(from) === 'async' ? from + 1 : from
    if (textAt(start) === 'import' || textAt(start) === 'from') {
      const targets = targetsOf(statement)
      leave(within(from, end).filter(index => !targets.includes(index)))
    }
    if (textAt(start) !== 'def') return
    const next = statements.findIndex((one, index) => index > at && one.indent <= indent)
    const body = statements.slice(at + 1, next === -1 ? undefined : next)
    if (body.length === 0) return
    const inBody = within(body[0].from, body[body.length - 1].to)
    const parameters = within(from, end).filter(index => isParameter(index, find(start, end, -1, '('), '('))
    const isLocal = parameters.length > 0 || body.some(one => targetsOf(one).length > 0) || inBody.some(isChange)
    const isGlobal = body.some(one => ['global', 'nonlocal'].includes(textAt(one.from)!) && within(one.from, one.to).length > 0)
    if (isLocal && !isGlobal) leave([...parameters, ...inBody])
    else inBody.forEach(index => late.add(index))
  })
  tokens.forEach(({ text, bracket }, index) => {
    const end = closing.get(bracket) ?? tokens.length
    if (text === 'lambda') {
      const colon = find(index, end, bracket, ':')
      const body = within(colon, Math.min(find(colon, end, bracket, ',', 'for', '\n', ';'), end))
      const parameters = within(index, colon).filter(one => isParameter(one, bracket, 'lambda'))
      if (parameters.length > 0) leave([...parameters, ...body])
      else body.forEach(one => late.add(one))
    }
    if (text === 'for' && bracket !== -1) {
      const start = find(index, end, bracket, 'in')
      if (within(index, start).length === 0) return
      // What the first `for` goes through is outside
      const isFirst = find(bracket + 1, end, bracket, 'for') === index
      const outside = isFirst ? within(start, find(start, end, bracket, 'for', 'if', 'async')) : []
      leave(within(bracket, end).filter(one => !outside.includes(one)))
    }
  })

  // Variables of the code with the same name

  const uses = places.filter(index => !others.has(index))
  const settings = statements.map(statement => ({ ...statement, targets: targetsOf(statement).filter(index => !others.has(index)) }))
  /** From here on, the code has its own variable. */
  const own = settings.find(({ to: end, indent, targets }) => indent === 0 && targets.length > 0 &&
    inFormulas.every(({ index }) => index < end) && !uses.some(index => index < end && late.has(index)))
  const first = uses.filter(index => !own || (index < own.to && !own.targets.includes(index)))
  /** Inside of a block it has one, and everything that uses the name comes after that in the same block. */
  const isInBlock = (index: number) => settings.some(({ targets, to: end, indent }, at) => {
    if (targets.length === 0) return false
    const next = settings.findIndex((one, other) => other > at && one.indent < indent)
    return targets.includes(index) || (index >= end && (next === -1 || index < settings[next].from))
  })
  const isUnused = inFormulas.length === 0 && first.every(isInBlock)

  const changes = [...(isUnused ? [] : first.map(index => tokens[index].from)), ...inFormulas.map(({ at }) => at)].sort((a, b) => a - b)
  let result = ''
  let last = 0
  for (const at of changes) {
    result += code.slice(last, at) + to
    last = at + name.length
  }
  return result + code.slice(last)
}

/** The code of every frame with the new name, by the id of the frame. */
export const renamedCodes = (frames: readonly { id: string; code: string }[], name: string, to: string): Record<string, string> =>
  Object.fromEntries(frames.map(({ id, code }) => [id, renamed(code, name, to)]))
