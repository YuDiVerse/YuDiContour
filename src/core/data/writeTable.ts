import type { Column, Table } from './table'

/** Reading a file needs much more code than this, and every board can have data to store. So this has a file of its own. */

const MISSING = new Set(['', 'na', 'n/a', '#n/a', 'nan', 'null', '?'])
export const isMissing = (cell: string) => cell.length < 5 && MISSING.has(cell.toLowerCase())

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
