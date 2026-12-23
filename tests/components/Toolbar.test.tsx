import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Toolbar from '../../src/components/Toolbar'

const props = {
  gridStep: 1, onGridStepChange: vi.fn(),
  zoom: 50, canZoomIn: true, canZoomOut: true, onZoomIn: vi.fn(), onZoomOut: vi.fn(), onZoomReset: vi.fn(),
  canUndo: true, canRedo: true, onUndo: vi.fn(), onRedo: vi.fn(),
  onExport: vi.fn(), onImport: vi.fn(), onClear: vi.fn(),
  theme: 'dark' as const, onThemeChange: vi.fn(),
  isDrawing: false, onDrawingToggle: vi.fn(),
}
beforeEach(() => vi.clearAllMocks())

describe('Toolbar', () => {
  it.each([
    ['Zoom In', 'onZoomIn'], ['Zoom Out', 'onZoomOut'], ['Reset Zoom', 'onZoomReset'],
    ['Undo (Ctrl+Z)', 'onUndo'], ['Redo (Ctrl+Shift+Z)', 'onRedo'],
    ['Export Board', 'onExport'], ['Import Board', 'onImport'], ['Clear Board', 'onClear'], ['Draw Frame', 'onDrawingToggle'],
  ] as const)('has a button "%s"', (name, action) => {
    render(<Toolbar {...props} />)
    fireEvent.click(screen.getByRole('button', { name }))
    expect(props[action]).toHaveBeenCalledOnce()
  })

  it.each([
    ['Zoom In', { canZoomIn: false }], ['Zoom Out', { canZoomOut: false }],
    ['Undo (Ctrl+Z)', { canUndo: false }], ['Redo (Ctrl+Shift+Z)', { canRedo: false }],
  ])('disables "%s" when it can do nothing', (name, change) => {
    render(<Toolbar {...props} {...change} />)
    expect(screen.getByRole('button', { name })).toBeDisabled()
  })

  it('changes between light and dark', () => {
    const { rerender } = render(<Toolbar {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Light Theme' }))
    expect(props.onThemeChange).toHaveBeenLastCalledWith('light')
    rerender(<Toolbar {...props} theme="light" />)
    fireEvent.click(screen.getByRole('button', { name: 'Dark Theme' }))
    expect(props.onThemeChange).toHaveBeenLastCalledWith('dark')
  })

  it('shows the zoom and the grid step', () => {
    render(<Toolbar {...props} zoom={123.456} gridStep={2.5} />)
    expect(screen.getByText('123.5x')).toBeInTheDocument()
    for (const [zoom, text] of [[0.7, '0.7x'], [2e-6, '2.0e-6x'], [1e6, '1.0e6x']] as const) {
      const { getByText, unmount } = render(<Toolbar {...props} zoom={zoom} />)
      expect(getByText(text)).toBeInTheDocument()
      unmount()
    }
    expect(screen.getByText('2.50')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('slider'), { target: { value: '50' } })
    expect(props.onGridStepChange).toHaveBeenCalled()
  })

  it('shows that the user is drawing', () => {
    render(<Toolbar {...props} isDrawing />)
    expect(screen.getByRole('button', { name: 'Draw Frame' })).toHaveAttribute('aria-pressed', 'true')
  })
})
