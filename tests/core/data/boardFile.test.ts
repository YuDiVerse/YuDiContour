import { describe, expect, it } from 'vitest'
import { newBoard } from '../../../src/core/board/create'
import { pack } from '../../../src/core/board/gzip'
import { LIMITS } from '../../../src/core/board/limits'
import type { Board } from '../../../src/core/board/schema'
import { readBoardFile, writeBoardFile } from '../../../src/core/data/boardFile'
import { packTable, unpackTable } from '../../../src/core/data/packed'
import { readTable } from '../../../src/core/data/table'

const tableOf = (text: string) => {
  const read = readTable(text)
  if ('problem' in read) throw new Error(read.problem.text)
  return read.table
}
const packed = async (name = 'mine') => (await packTable(name, tableOf('height,<b>name</b>\n1.5,"a ""quote"", ü"\n,x\n')))!
const boardWith = (...data: NonNullable<Board['data']>): Board => ({ ...newBoard('board'), data })

describe('a packed table', () => {
  it('has a name that belongs to its bytes, and the board knows only its columns', async () => {
    const { about, bytes } = await packed()
    expect(about).toEqual({ name: 'mine', hash: expect.stringMatching(/^[0-9a-f]{64}$/) as string, columns: [{ name: 'height', kind: 'number' }, { name: '<b>name</b>', kind: 'text' }], rows: 2, bytes: bytes.length })
    expect(await unpackTable(bytes, about.hash)).toBe('"height","<b>name</b>"\n1.5,"a ""quote"", ü"\n,x\n')
    expect((await packed('another name')).about.hash).toBe(about.hash)
  })

  it('is refused when a byte is different, and when it would become huge', async () => {
    const { about, bytes } = await packed()
    expect(await unpackTable(bytes.map((byte, at) => (at === 20 ? byte ^ 1 : byte)), about.hash)).toBeNull()
    const bomb = await pack('0'.repeat(2 * LIMITS.dataBytes + 1))
    expect(bomb.length).toBeLessThan(100_000)
    const hash = Buffer.from(await crypto.subtle.digest('SHA-256', bomb)).toString('hex')
    expect(await unpackTable(bomb, hash)).toBeNull()
  })
})

describe('a file with a board and its data', () => {
  it('comes back as it was', async () => {
    const { about, bytes } = await packed()
    const read = await readBoardFile(writeBoardFile(boardWith(about), new Map([[about.hash, bytes]])))
    if (!read.ok) throw new Error(read.problems[0])
    expect(read.board.data).toEqual([about])
    expect(await unpackTable(read.tables.get(about.hash)!, about.hash)).toContain('1.5')
  })

  it('can be without its data, and without any', async () => {
    const { about } = await packed()
    const read = await readBoardFile(writeBoardFile(boardWith(about), new Map()))
    expect(read.ok && [read.board.data, read.tables.size]).toEqual([[about], 0])
    const plain = await readBoardFile(writeBoardFile(newBoard('board'), new Map()))
    expect(plain.ok && plain.tables.size).toBe(0)
  })

  it('says which data is damaged, and ignores what the board does not name', async () => {
    const { about, bytes } = await packed()
    const file = (tables: unknown) => `${writeBoardFile(boardWith(about), new Map()).slice(0, -1)},"tables":${JSON.stringify(tables)}}`
    const good = btoa(String.fromCharCode(...bytes))
    for (const wrong of [{ [about.hash]: 'no base64!' }, { [about.hash]: 5 }, { [about.hash]: btoa('other bytes') }]) {
      expect(await readBoardFile(file(wrong))).toEqual({ ok: false, problems: ['The data “mine” in this file is damaged.'] })
    }
    const more = await readBoardFile(file({ [about.hash]: good, ['0'.repeat(64)]: good, __proto__: null }))
    expect(more.ok && [...more.tables.keys()]).toEqual([about.hash])
    for (const odd of [null, 'text', [], 7]) expect((await readBoardFile(file(odd))).ok).toBe(true)
    expect((await readBoardFile('{"tables":')).ok).toBe(false)
  })
})
