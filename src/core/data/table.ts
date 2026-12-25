import { LIMITS } from '../board/limits'

/**
 * Tables of data: reads CSV and what a spreadsheet copies, and writes the form in which the app keeps them. A file can come from
 * a stranger. Its cells are only texts and numbers, and nothing here gives them a meaning beyond that.
 */

export type Kind = 'number' | 'text'
export interface ColumnAbout { name: string; kind: Kind }

/** `nan` is a missing number. A text is a number of `names`, of which '' is a missing one. */
export type Column = { name: string } & ({ kind: 'number'; values: Float64Array } | { kind: 'text'; names: string[]; codes: Uint32Array })
export interface Table { rows: number; columns: Column[] }

/** Where something is wrong, counted as in a spreadsheet: the first row is 1, and so is the first column. */
export interface Problem { row: number; column: number; text: string }

export const DELIMITERS = { ',': 'Commas', ';': 'Semicolons', '\t': 'Tabs', '|': 'Bars' } as const
export type Delimiter = keyof typeof DELIMITERS

const MISSING = new Set(['', 'na', 'n/a', '#n/a', 'nan', 'null', '?'])
const isMissing = (cell: string) => cell.length < 5 && MISSING.has(cell.toLowerCase())
/** Among numbers these mean nothing else. Among texts they can be an answer, such as “none”. */
const isNoNumber = (cell: string) => isMissing(cell) || cell === '-' || cell.toLowerCase() === 'none'

/** The sign before the decimals. The other one can divide thousands: `1,234.5` in English is `1.234,5` in most of Europe. */
export type DecimalSign = 'point' | 'comma'

const FORMS: Record<DecimalSign, { plain: RegExp; grouped: RegExp; thousands: string }> = {
  point: { plain: /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d{1,3})?$/i, grouped: /^[+-]?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/, thousands: ',' },
  comma: { plain: /^[+-]?(\d+,?\d*|,\d+)(e[+-]?\d{1,3})?$/i, grouped: /^[+-]?[1-9]\d{0,2}(\.\d{3})+(,\d*)?$/, thousands: '.' },
}

function numberOf(cell: string, decimals: DecimalSign): number | null {
  const { plain, grouped, thousands } = FORMS[decimals]
  // Some programs write a real minus sign
  const text = cell.startsWith('−') ? `-${cell.slice(1)}` : cell
  const bare = plain.test(text) ? text : grouped.test(text) ? text.replaceAll(thousands, '') : null
  const value = bare === null ? NaN : Number(bare.replace(',', '.'))
  return Number.isFinite(value) ? value : null
}

const isAnyNumber = (cell: string) => numberOf(cell, 'point') !== null || numberOf(cell, 'comma') !== null

/** Which sign the numbers of a table have. `1,234` alone can be both, and then the user has to look at it. */
function guessDecimals(rows: readonly string[][]): { decimals: DecimalSign; isUnsure: boolean } {
  const count = { point: 0, comma: 0, both: 0 }
  for (const row of rows) {
    for (const cell of row) {
      if (cell.length > 40 || !(cell.includes(',') || cell.includes('.'))) continue
      const [point, comma] = [numberOf(cell, 'point'), numberOf(cell, 'comma')]
      if (point !== null && comma !== null) count.both++
      else if (point !== null) count.point++
      else if (comma !== null) count.comma++
    }
  }
  return { decimals: count.comma > count.point ? 'comma' : 'point', isUnsure: count.both > 0 && count.comma === 0 && count.point === 0 }
}

interface Cells {
  rows: string[][]
  /** Which row of the file each one is. Empty lines are no rows of the table, but a spreadsheet counts them. */
  places: number[]
  problem: Problem | null
}

/** The cells of all rows. It ends after `most` rows, or at a mistake that makes everything after it wrong. */
function readCells(text: string, delimiter: string, most = Infinity): Cells {
  const rows: string[][] = []
  const places: number[] = []
  let row: string[] = []
  let place = 1
  let isQuoted = false
  let at = text.startsWith('\ufeff') ? 1 : 0
  const problem = (message: string) => ({ rows, places, problem: { row: place, column: row.length + 1, text: message } })
  const endRow = () => {
    // A line without anything is no row, but a quoted cell with nothing in it is one
    if (row.length > 1 || row[0] !== '' || isQuoted) {
      rows.push(row)
      places.push(place)
    }
    row = []
    isQuoted = false
    place++
  }
  while (at < text.length && rows.length < most) {
    if (text[at] === '"') {
      const start = at
      isQuoted = true
      let cell = ''
      for (;;) {
        const end = text.indexOf('"', at + 1)
        if (end < 0) return problem(`The quote before “${text.slice(start + 1, start + 21).split(/[\r\n]/)[0]}” has no end`)
        cell += text.slice(at + 1, end)
        at = end + 1
        if (text[at] !== '"') break
        cell += '"'
      }
      const next = text[at]
      if (next !== undefined && next !== delimiter && next !== '\n' && next !== '\r') return problem('There is text after a quote that ended. A quote inside of a cell is written twice')
      row.push(cell.trim())
    } else {
      let end = at
      while (end < text.length && text[end] !== delimiter && text[end] !== '\n' && text[end] !== '\r') end++
      row.push(text.slice(at, end).trim())
      at = end
    }
    if (at >= text.length) break
    if (text[at] === delimiter) {
      at++
      // The last cell of the file is empty
      if (at === text.length) row.push('')
      continue
    }
    at += text[at] === '\r' && text[at + 1] === '\n' ? 2 : 1
    endRow()
  }
  if (row.length > 0 && rows.length < most) endRow()
  return { rows, places, problem: null }
}

/** The sign that divides the first rows into the same count of cells, and into the most. */
function guessDelimiter(text: string): Delimiter {
  const start = text.slice(0, 100_000)
  let [best, most] = [',' as Delimiter, 0]
  for (const one of Object.keys(DELIMITERS) as Delimiter[]) {
    const { rows } = readCells(start, one, 20)
    const same = rows.filter(row => row.length === rows[0].length).length
    const score = rows.length > 0 && rows[0].length > 1 ? (same / rows.length) * (1 + Math.min(rows[0].length, 100) / 1000) : 0
    if (score > most) [best, most] = [one, score]
  }
  return best
}

/** The first row has names when none of its cells is a number, and none is empty. */
const looksLikeNames = ([first, second]: string[][]) =>
  second !== undefined && first.every(cell => !isMissing(cell) && !isAnyNumber(cell))

export interface ReadOptions {
  delimiter?: Delimiter
  hasNames?: boolean
  decimals?: DecimalSign
  /** The names are those of a table that was read before, so they stay as they are. */
  areNamesReady?: boolean
  /** What the user chose for a column, by its place. */
  kinds?: Readonly<Record<number, Kind>>
}

export interface ColumnReport {
  missing: number
  /** Cells that are not numbers in a column that has mostly numbers. As a number they are missing. */
  wrong: number
  first: Problem | null
  /** Its cells look like numbers, but some would lose digits, so it is text unless the user says something else. */
  hasCodes: boolean
}

export interface ReadTable {
  table: Table
  delimiter: Delimiter
  hasNames: boolean
  decimals: DecimalSign
  /** Nothing in the file says whether `1,234` is a bit more than one or more than a thousand. */
  isDecimalsUnsure: boolean
  reports: ColumnReport[]
  /** How many rows of the file did not fit. */
  cut: number
  /** How many texts were too long and lost their end. */
  shortened: number
}

/** Most cells of a column are numbers, so the rest can be a mistake. */
const MOSTLY = 0.8

/** Half of an emoji is no text, so it goes too. */
const shorter = (text: string, most: number) => (text.length > most ? `${text.slice(0, most - 1).replace(/[\ud800-\udbff]$/, '')}…` : text)

/** A postcode such as 01234 or a long number of an account. As a number it would lose its zeros or its last digits. */
const isCode = (cell: string) => /^0\d+$/.test(cell) || (cell.length > 15 && /^[+-]?\d+$/.test(cell) && !Number.isSafeInteger(Number(cell)))

/** Names that are all different, not empty and not too long. */
function namesFor(cells: readonly string[]): string[] {
  const used = new Set<string>()
  return cells.map((cell, index) => {
    const name = shorter(cell.replace(/\s+/g, ' ').trim(), LIMITS.columnName - 6) || `column ${index + 1}`
    let own = name
    for (let count = 2; used.has(own); count++) own = `${name} (${count})`
    used.add(own)
    return own
  })
}

/** Reads a file, or what somebody pasted. A problem says where the file is wrong. */
export function readTable(source: string, options: ReadOptions = {}): ReadTable | { problem: Problem } {
  // What is pasted can have halves of an emoji, which no file can keep
  const text = /\p{Surrogate}/u.test(source) ? source.replace(/\p{Surrogate}/gu, '\ufffd') : source
  const wrong = (row: number, column: number, message: string) => ({ problem: { row, column, text: message } })
  if (text.includes('\u0000')) return wrong(1, 1, 'This is not a text file. Save it as CSV first')
  const delimiter = options.delimiter ?? guessDelimiter(text)
  const { rows: all, places, problem } = readCells(text, delimiter)
  if (problem) return { problem }
  if (all.length === 0) return wrong(1, 1, 'There is nothing in it')
  const hasNames = options.hasNames ?? looksLikeNames(all)
  const width = all[0].length
  if (width > LIMITS.dataColumns) return wrong(places[0], LIMITS.dataColumns + 1, `A table can have up to ${LIMITS.dataColumns} columns, and this one has ${width}`)
  const uneven = all.findIndex(row => row.length !== width)
  if (uneven >= 0) {
    const { length } = all[uneven]
    return wrong(places[uneven], Math.min(length, width) + 1, `The row has ${length} ${length === 1 ? 'cell' : 'cells'}, and the first one has ${width}`)
  }
  const names = options.areNamesReady ? all[0] : namesFor(hasNames ? all[0] : all[0].map(() => ''))
  const first = hasNames ? 1 : 0
  if (all.length === first) return wrong(places[0] + 1, 1, 'There are names of columns, but no rows below them')
  const rows = Math.min(all.length - first, LIMITS.dataRows)
  const guess = guessDecimals(all)
  const decimals = options.decimals ?? guess.decimals
  let shortened = 0
  const reports: ColumnReport[] = []
  const columns = names.map((name, column): Column => {
    const cells = Array.from({ length: rows }, (_, row) => all[row + first][column])
    const values = new Float64Array(rows)
    const report: ColumnReport = { missing: 0, wrong: 0, first: null, hasCodes: false }
    cells.forEach((cell, row) => {
      const value = isNoNumber(cell) ? NaN : numberOf(cell, decimals) ?? Infinity
      if (Number.isNaN(value)) report.missing++
      else if (value === Infinity) {
        report.wrong++
        report.first ??= { row: places[row + first], column: column + 1, text: `“${shorter(cell, 40)}” is not a number` }
      }
      values[row] = value === Infinity ? NaN : value
    })
    const there = rows - report.missing
    const chosen = options.kinds?.[column]
    report.hasCodes = chosen === undefined && there > 0 && report.wrong === 0 && cells.some(isCode)
    const kind = chosen ?? (there > 0 && report.wrong === 0 && !report.hasCodes ? 'number' : 'text')
    const isMostlyNumbers = there > 0 && (there - report.wrong) / there >= MOSTLY
    // In a column of names nothing is wrong
    if (!isMostlyNumbers && kind === 'text') Object.assign(report, { wrong: 0, first: null })
    if (kind === 'text') {
      report.missing = cells.filter(isMissing).length
      shortened += cells.filter(cell => cell.length > LIMITS.dataCell).length
    }
    reports.push(report)
    return kind === 'number' ? { name, kind, values } : { name, kind, ...codesOf(cells) }
  })
  return { table: { rows, columns }, delimiter, hasNames, decimals, isDecimalsUnsure: guess.isUnsure, reports, cut: all.length - first - rows, shortened }
}

function codesOf(cells: readonly string[]): { names: string[]; codes: Uint32Array } {
  const places = new Map<string, number>()
  const codes = Uint32Array.from(cells, cell => {
    const name = isMissing(cell) ? '' : shorter(cell, LIMITS.dataCell)
    let place = places.get(name)
    if (place === undefined) places.set(name, place = places.size)
    return place
  })
  return { names: [...places.keys()], codes }
}

/** A cell as text. A missing one is empty. */
export function cellText(column: Column, row: number): string {
  if (column.kind === 'text') return column.names[column.codes[row]]
  return Number.isNaN(column.values[row]) ? '' : String(column.values[row])
}

const quoted = (text: string) => (/[",\r\n]/.test(text) || isMissing(text) !== (text === '') ? `"${text.replaceAll('"', '""')}"` : text)

/** The form in which tables are kept: commas, points in numbers, and nothing for a missing cell. */
export function writeTable({ rows, columns }: Table): string {
  const lines = [columns.map(({ name }) => `"${name.replaceAll('"', '""')}"`).join(',')]
  const texts = columns.map(column => (column.kind === 'text' ? column.names.map(quoted) : []))
  // One column with a missing cell would be an empty line, which is no row
  const empty = columns.length === 1 ? '""' : ''
  for (let row = 0; row < rows; row++) {
    lines.push(columns.map((column, index) => (column.kind === 'text' ? texts[index][column.codes[row]] : cellText(column, row)) || empty).join(','))
  }
  return `${lines.join('\n')}\n`
}

/** Reads what `writeTable` wrote. Null when it is something else. */
export function readKept(text: string, about: readonly ColumnAbout[]): Table | null {
  const kinds = Object.fromEntries(about.map(({ kind }, index) => [index, kind]))
  const read = readTable(text, { delimiter: ',', hasNames: true, decimals: 'point', areNamesReady: true, kinds })
  if ('problem' in read || read.cut > 0 || read.table.columns.length !== about.length) return null
  return read.table.columns.every(({ name }, index) => name === about[index].name) ? read.table : null
}
