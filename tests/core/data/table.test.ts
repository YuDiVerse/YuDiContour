import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LIMITS } from '../../../src/core/board/limits'
import { packTable, unpackTable } from '../../../src/core/data/packed'
import { DATASETS } from '../../../src/core/data/datasets'
import { readKept, readTable, type ReadOptions, type ReadTable, type Table } from '../../../src/core/data/table'
import { cellText, writeTable } from '../../../src/core/data/writeTable'

function read(text: string, options?: ReadOptions): ReadTable {
  const result = readTable(text, options)
  if ('problem' in result) throw new Error(JSON.stringify(result.problem))
  return result
}
function problemOf(text: string, options?: ReadOptions) {
  const result = readTable(text, options)
  if (!('problem' in result)) throw new Error('It has no problem')
  return result.problem
}
const valuesOf = ({ rows, columns }: Table) =>
  Object.fromEntries(columns.map(column => [column.name, Array.from({ length: rows }, (_, row) => (column.kind === 'number' ? column.values[row] : cellText(column, row)))]))

describe('reading a table', () => {
  it('knows names, numbers and texts', () => {
    const { table, delimiter, hasNames } = read('name,size\nAda,1.5\nBob,-2e3\n')
    expect(valuesOf(table)).toEqual({ name: ['Ada', 'Bob'], size: [1.5, -2000] })
    expect([delimiter, hasNames, table.rows]).toEqual([',', true, 2])
  })

  it('reads what a spreadsheet copies, with every end of a line', () => {
    for (const end of ['\n', '\r\n', '\r']) expect(valuesOf(read(['a\tb', '1\tx y', '2\tz'].join(end)).table)).toEqual({ a: [1, 2], b: ['x y', 'z'] })
  })

  it('finds the sign between the cells', () => {
    expect(read('a;b\n1,5;2\n3;4').delimiter).toBe(';')
    expect(read('a|b\n1|2').delimiter).toBe('|')
    expect(read('"a, b";c\n"1, 2";3').delimiter).toBe(';')
  })

  it('reads quotes with everything that can be inside of them', () => {
    expect(valuesOf(read('a,b\n"x, ""y""\nz",1\n').table)).toEqual({ a: ['x, "y"\nz'], b: [1] })
  })

  it('gives columns without a name, or with the same one, their own names', () => {
    expect(read('1,2\n3,4').table.columns.map(({ name }) => name)).toEqual(['column 1', 'column 2'])
    expect(read('a,a,a\n1,2,3').table.columns.map(({ name }) => name)).toEqual(['a', 'a (2)', 'a (3)'])
    expect(read('a,,b\n1,2,3', { hasNames: true }).table.columns.map(({ name }) => name)).toEqual(['a', 'column 2', 'b'])
  })

  it('ignores a mark at the start and empty lines, and the last line can have no end', () => {
    expect(valuesOf(read('\ufeffa,b\n\n1,2\n\n3,').table)).toEqual({ a: [1, 3], b: [2, NaN] })
  })
})

describe('missing cells', () => {
  it('stay missing and never become 0', () => {
    const { table, reports } = read('a,b\n1,x\n,NA\nNaN,\n-,none\n0,y')
    expect(valuesOf(table)).toEqual({ a: [1, NaN, NaN, NaN, 0], b: ['x', '', '', 'none', 'y'] })
    expect(reports.map(({ missing }) => missing)).toEqual([3, 2])
  })
})

describe('the decimal sign', () => {
  it('can be a comma', () => {
    const { table, decimals } = read('a;b\n1,5;1.234,5\n-0,25;12.345,75')
    expect([decimals, valuesOf(table)]).toEqual(['comma', { a: [1.5, -0.25], b: [1234.5, 12345.75] }])
  })

  it('never makes a thousand times less of a number with a comma between the thousands', () => {
    for (const text of ['a\tb\n1,234\t0.5', 'a,b\n"1,234",0.5', 'a;b\n1,234;1,234,567.5']) {
      expect(valuesOf(read(text).table).a).toEqual([1234])
    }
  })

  it('says when the numbers do not tell which one it is, and the user can choose', () => {
    const { isDecimalsUnsure, table } = read('a\tb\n1,234\tx')
    expect([isDecimalsUnsure, valuesOf(table).a]).toEqual([true, [1234]])
    expect(valuesOf(read('a\tb\n1,234\tx', { decimals: 'comma' }).table).a).toEqual([1.234])
    expect(read('a\n1.5\n2').isDecimalsUnsure).toBe(false)
  })

  it('can come with a real minus sign', () => {
    expect(valuesOf(read('a\n−1.5\n2').table).a).toEqual([-1.5, 2])
  })
})

describe('a bad file', () => {
  it.each([
    ['a row that is too short', 'a,b,c\n1,2,3\n4,5\n', 3, 3, 'The row has 2 cells, and the first one has 3'],
    ['a row that is too long', 'a,b\n1,2\n3,4,5\n', 3, 3, 'The row has 3 cells, and the first one has 2'],
    ['a row after an empty line', 'a,b\n\n1,2\n\n3\n', 5, 2, 'The row has 1 cell, and the first one has 2'],
    ['a quote without an end', 'a,b\n1,2\n3,"open\n5,6\n', 3, 2, 'The quote before “open” has no end'],
    ['text after a quote', 'a,b\n"x"y,2\n', 2, 1, 'There is text after a quote that ended. A quote inside of a cell is written twice'],
    ['nothing', '\n\n', 1, 1, 'There is nothing in it'],
    ['only names', 'a,b\n', 2, 1, 'There are names of columns, but no rows below them'],
    ['no text', 'PK\u0003\u0004\u0000\u0000', 1, 1, 'This is not a text file. Save it as CSV first'],
  ])('with %s gives the row and the column', (_, text, row, column, message) => {
    expect(problemOf(text, { delimiter: ',', hasNames: text.startsWith('a') })).toEqual({ row, column, text: message })
  })

  it('with too many columns says how many there can be', () => {
    expect(problemOf(`${'a,'.repeat(150)}a\n`)).toMatchObject({ row: 1, column: LIMITS.dataColumns + 1 })
  })

  it('gives the place of a cell that is not a number, and as numbers it is missing', () => {
    const text = 'a,b\n1,1\n2,2\n\n3,oops\n4,4\n5,5\n6,6'
    const { table, reports } = read(text)
    expect(table.columns.map(({ kind }) => kind)).toEqual(['number', 'text'])
    expect(reports[1]).toEqual({ missing: 0, wrong: 1, first: { row: 5, column: 2, text: '“oops” is not a number' }, hasCodes: false })
    expect(valuesOf(read(text, { kinds: { 1: 'number' } }).table).b).toEqual([1, 2, NaN, 4, 5, 6])
  })

  it('has nothing wrong in a column of names', () => {
    expect(read('a\nx\n1\ny').reports[0]).toEqual({ missing: 0, wrong: 0, first: null, hasCodes: false })
  })

  it('keeps the digits of postcodes and of very long numbers, unless the user wants numbers', () => {
    const text = 'code,account,zero,large\n01234,12345678901234567890,0,9007199254740991\n98765,NA,0.5,1e20\n'
    const { table, reports } = read(text)
    expect(table.columns.map(({ kind }) => kind)).toEqual(['text', 'text', 'number', 'number'])
    expect(reports.map(({ hasCodes }) => hasCodes)).toEqual([true, true, false, false])
    expect(valuesOf(table)).toMatchObject({ code: ['01234', '98765'], account: ['12345678901234567890', ''] })
    const chosen = read(text, { kinds: { 0: 'number' } })
    expect([chosen.reports[0].hasCodes, valuesOf(chosen.table).code]).toEqual([false, [1234, 98765]])
  })
})

describe('big files', () => {
  it('with a long text lose its end, and it says how many', () => {
    const fits = 'x'.repeat(LIMITS.dataCell)
    const { table: { columns: [column] }, shortened } = read(`a,b\n${fits},1\n${fits}x,2\n${fits}yz,3\n`)
    expect(shortened).toBe(2)
    expect([0, 1, 2].map(row => cellText(column, row))).toEqual([fits, ...Array(2).fill(`${'x'.repeat(LIMITS.dataCell - 1)}…`)])
  })
  it('never have half of an emoji, so what is kept is the same text', async () => {
    const half = '😀'.slice(0, 1)
    const { table } = read(`a${half}b,c\n${'x'.repeat(LIMITS.dataCell - 2)}😀😀,${half}\n`)
    expect(cellText(table.columns[0], 0)).toBe(`${'x'.repeat(LIMITS.dataCell - 2)}…`)
    const { about, bytes } = (await packTable('mine', table))!
    expect(readKept((await unpackTable(bytes, about.hash))!, about.columns)).toEqual(table)
  })

  it('are refused when their text is too large to be read again, also when that is only so in bytes', async () => {
    const text = 'я'.repeat(200)
    const rows = 60_000
    // 12 million characters are 24 million bytes, and they are very small when they are compressed
    const table: Table = { rows, columns: [{ name: 'a', kind: 'text', names: [text], codes: new Uint32Array(rows) }] }
    expect(writeTable(table).length).toBeLessThan(2 * LIMITS.dataBytes)
    expect(await packTable('mine', table)).toBeNull()
  })

  it('are cut after the last row that fits, and it says how many are missing', () => {
    const { table, cut } = read(`a,b\n${'1,2\n'.repeat(LIMITS.dataRows + 7)}`)
    expect([table.rows, cut]).toEqual([LIMITS.dataRows, 7])
  })

  it('of 10 MB take no more than a few seconds', () => {
    const line = '12.345,-0.5,some text,"a quoted one",1e-3,99999,2024-01-01,x,,7\n'
    const text = 'a,b,c,d,e,f,g,h,i,j\n' + line.repeat(Math.floor(LIMITS.dataBytes / line.length))
    const start = performance.now()
    expect(read(text).table.rows).toBe(LIMITS.dataRows)
    expect(performance.now() - start).toBeLessThan(5000)
  })
})

describe('the kept form', () => {
  const about = ({ columns }: Table) => columns.map(({ name, kind }) => ({ name, kind }))

  it('gives the same table again', () => {
    const { table } = read('a;"x ""1"", y";c\n1,5;NA;"<img src=x onerror=alert(1)>"\n;2;"two\nlines"\n1e-7;"=1+1";', { kinds: { 1: 'text' } })
    const kept = writeTable(table)
    expect(readKept(kept, about(table))).toEqual(table)
    expect(writeTable(readKept(kept, about(table))!)).toBe(kept)
  })

  it('works for one column with missing cells, for names that are all long, and for texts that look like numbers', () => {
    const long = 'n'.repeat(80)
    for (const [text, kinds] of [['a\n1\nNA\n3', {}], [`${long},${long}\n1,2`, {}], ['a,b\n007,"1,5"', { 0: 'text', 1: 'text' }]] as const) {
      const { table } = read(text, { kinds })
      expect(readKept(writeTable(table), about(table))).toEqual(table)
    }
  })

  it('is null for something else', () => {
    const { table } = read('a,b\n1,2')
    expect(readKept('a,b\n1', about(table))).toBeNull()
    expect(readKept('a,c\n1,2', about(table))).toBeNull()
    expect(readKept('', about(table))).toBeNull()
  })
})

describe('the built-in data', () => {
  it.each(DATASETS)('$name is in its file as the list says', ({ name, rows, columns, licence, source }) => {
    const text = readFileSync(`sandbox/datasets/${name}.csv`, 'utf8')
    const table = readKept(text, columns)
    expect(table?.rows).toBe(rows)
    expect(writeTable(table!)).toBe(text)
    expect(licence && source).toBeTruthy()
  })
})

it('never takes a number below 1 for thousands', () => {
  expect(valuesOf(read('a;b\n0,123;1\n0,456;2').table)).toEqual({ a: [0.123, 0.456], b: [1, 2] })
})
