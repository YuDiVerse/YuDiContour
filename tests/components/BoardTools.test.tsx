import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BoardMenu from '../../src/components/BoardMenu'
import BoardTools from '../../src/components/BoardTools'
import Notices from '../../src/components/Notices'
import { newBoard } from '../../src/core/board/create'
import { writeBoard } from '../../src/core/board/file'
import { maximize } from '../../src/store/actions'
import { deleteBoard, openBoard, openImported } from '../../src/store/session'
import { currentBoard, useApp } from '../../src/store/state'
import { fileName } from '../../src/storage/files'
import { frameNow, frameOf, startWith } from '../store/helpers'

vi.mock('../../src/store/session', () => ({ createBoard: vi.fn(), deleteBoard: vi.fn(), openBoard: vi.fn(), openImported: vi.fn() }))

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
beforeEach(() => {
  vi.clearAllMocks()
  startWith(frameOf('a'))
  render(<><BoardMenu /><BoardTools isDrawing={false} onDrawingToggle={() => {}} /><Notices /></>)
})

describe('importing', () => {
  const choose = (text: string) => fireEvent.change(screen.getByLabelText('Board file'), { target: { files: [new File([text], 'board.json')] } })
  const good = { ...newBoard('x', 'Waves'), frames: [frameOf('a'), frameOf('b')] }

  it('says what is wrong with a file, and does not change the board', async () => {
    const before = currentBoard()
    choose(writeBoard({ ...good, frames: [frameOf('a', { gridStep: -1 })] }))
    const dialog = await screen.findByRole('dialog', { name: 'This file cannot be imported' })
    expect(dialog).toHaveTextContent('Your board did not change')
    expect(dialog).toHaveTextContent(/frames.*gridStep/)
    click('OK')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(currentBoard()).toBe(before)
  })

  it('does not read a file that is too large', async () => {
    const text = vi.spyOn(File.prototype, 'text')
    choose(' '.repeat(600 * 1024))
    expect(await screen.findByRole('dialog')).toHaveTextContent('The board has 600 KB. The limit is 512 KB.')
    expect(text).not.toHaveBeenCalled()
    text.mockRestore()
  })

  it('opens the file as a new board', async () => {
    choose(writeBoard(good))
    expect(await screen.findByRole('dialog', { name: 'Import a board' })).toHaveTextContent('"Waves" has 2 frames')
    click('Open as a new board')
    expect(openImported).toHaveBeenCalledWith(good)
  })

  it('adds the frames to this board, with new ids, in one step', async () => {
    choose(writeBoard(good))
    await screen.findByRole('dialog')
    click('Add to this board')
    expect(currentBoard().frames).toHaveLength(3)
    expect(new Set(currentBoard().frames.map(({ id }) => id)).size).toBe(3)
    expect(screen.getByRole('button', { name: 'Run all frames' })).toBeInTheDocument()
    click('Undo (Ctrl+Z)')
    expect(currentBoard().frames).toHaveLength(1)
  })
})

describe('the tools', () => {
  it('change the board, or the frame that fills the window', () => {
    const step = () => fireEvent.change(document.querySelector('input[type=range]')!, { target: { value: '100' } })
    step()
    expect(currentBoard().settings.gridStep).toBe(20)
    maximize('a')
    expect(frameNow('a')!.gridStep).toBe(1)
  })

  it('make a file name that every system accepts', () => {
    expect(fileName(newBoard('x', 'f(x) = a/b: "new"?'))).toBe('f(x) = a-b- -new-.json')
    expect(fileName(newBoard('x', '..'))).toBe('board.json')
  })
})

describe('the boards', () => {
  it('get another name while the user types, and never an empty one', () => {
    const field = screen.getByLabelText('Name of the board')
    fireEvent.change(field, { target: { value: 'My ' } })
    expect(field).toHaveValue('My ')
    expect(currentBoard().settings.name).toBe('My')
    fireEvent.change(field, { target: { value: 'My waves' } })
    expect(currentBoard().settings.name).toBe('My waves')
    fireEvent.change(field, { target: { value: ' ' } })
    fireEvent.blur(field)
    expect(field).toHaveValue('My waves')
  })

  it('are deleted only after a question, because that cannot be undone', () => {
    click('Delete board')
    expect(screen.getByRole('dialog')).toHaveTextContent('This cannot be undone')
    expect(deleteBoard).not.toHaveBeenCalled()
    click('Delete')
    expect(deleteBoard).toHaveBeenCalledOnce()
  })

  it('can be opened from the list', () => {
    fireEvent.change(screen.getByLabelText('Open a board'), { target: { value: currentBoard().id } })
    expect(openBoard).toHaveBeenCalledWith(currentBoard().id)
    expect(useApp.getState().boards).toEqual([])
  })
})
