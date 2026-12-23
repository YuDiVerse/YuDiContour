import { act, fireEvent, render, screen } from '@testing-library/react'
import { Profiler } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import FrameEditorPanel from '../../src/components/FrameEditorPanel'
import { dispatch, select, setBoardView, setFrameView } from '../../src/store/actions'
import { useApp } from '../../src/store/state'
import { frameOf, startWith } from '../store/helpers'

beforeEach(() => startWith(frameOf('b', { code: 'code of b' }), frameOf('a', { code: 'code of a' })))
const tab = (name: RegExp) => screen.getByRole('button', { name })
const editor = () => screen.findByDisplayValue(/code of/)

describe('FrameEditorPanel', () => {
  it('is only there when a frame is selected', () => {
    const { container } = render(<FrameEditorPanel />)
    expect(tab(/^Frame Properties/)).toBeInTheDocument()
    act(() => select(null))
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the properties first, and the code in the other tab', async () => {
    render(<FrameEditorPanel />)
    const code = (await editor()).closest('[inert]')
    expect(code).not.toBeNull()
    expect(screen.getByTestId('frame-panel')).toHaveStyle({ width: '320px' })
    fireEvent.click(tab(/^Code Editor/))
    expect((await editor()).closest('[inert]')).toBeNull()
    expect(screen.getByTestId('frame-panel')).toHaveStyle({ width: '500px' })
    fireEvent.keyDown(window, { key: 'e', ctrlKey: true })
    expect(screen.getByTestId('frame-panel')).not.toHaveStyle({ width: '500px' })
  })

  it('shows the frame that is selected', async () => {
    render(<FrameEditorPanel />)
    expect(await editor()).toHaveValue('code of a')
    act(() => select('b'))
    expect(await editor()).toHaveValue('code of b')
  })

  it('marks an error of the selected frame', () => {
    render(<FrameEditorPanel />)
    expect(tab(/^Code Editor/)).toHaveTextContent('Code Editor')
    act(() => useApp.setState({ runs: { b: { status: 'failed', error: { message: 'x', line: 1, details: '' }, output: '' } } }))
    expect(tab(/^Code Editor/)).not.toHaveTextContent('(1)')
    act(() => useApp.setState({ runs: { a: { status: 'failed', error: { message: 'x', line: 1, details: '' }, output: '' } } }))
    expect(tab(/^Code Editor/)).toHaveTextContent('(1)')
  })

  it('renders only when its own frame changes', async () => {
    const onRender = vi.fn()
    render(<Profiler id="panel" onRender={onRender}><FrameEditorPanel /></Profiler>)
    await editor()
    onRender.mockClear()

    act(() => { dispatch({ type: 'moveFrame', id: 'b', by: [1, 0, 0] }) })
    act(() => { dispatch({ type: 'setCode', id: 'b', code: 'other' }) })
    act(() => setFrameView('b', { x: 1, y: 1, zoom: 2 }))
    act(() => setBoardView({ x: 1, y: 1, zoom: 60 }))
    act(() => useApp.setState({ scenes: { b: [] }, runs: { b: { status: 'done', warnings: [], output: '' } } }))
    expect(onRender).not.toHaveBeenCalled()

    act(() => { dispatch({ type: 'moveFrame', id: 'a', by: [1, 0, 0] }) })
    expect(onRender).toHaveBeenCalled()
  })
})
