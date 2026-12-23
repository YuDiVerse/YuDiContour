import { memo, useEffect, useState } from 'react'
import type { Frame } from '../core/board/schema'
import { findFrame, useApp } from '../store/state'
import CodePanel from './CodePanel'
import PropertiesPanel from './PropertiesPanel'

/** Looking around changes the frame for every picture of the screen, and the panels show nothing of that. */
const looksSame = ({ frame: a }: { frame: Frame }, { frame: b }: { frame: Frame }) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Frame>
  return [...keys].every(key => key === 'view' || key === 'camera' || a[key] === b[key])
}
const Properties = memo(PropertiesPanel, looksSame)
const Code = memo(CodePanel, looksSame)

type Tab = 'properties' | 'code'

const TAB = 'px-4 py-3 text-sm font-medium transition-colors duration-75 border-b-2'
const ACTIVE = 'text-primary border-primary bg-bg-primary/50'
const INACTIVE = 'text-text-secondary border-transparent hover:text-text-primary hover:bg-bg-primary/30'

/** The panel of the selected frame. It renders only when that frame changes. */
export default function FrameEditorPanel() {
  const frame = useApp(state => findFrame(state, state.selectedId))
  const hasError = useApp(({ runs, selectedId }) => selectedId !== null && runs[selectedId]?.status === 'failed')
  const isAboveMaximized = useApp(state => state.maximized !== null)
  const [tab, setTab] = useState<Tab>('properties')
  const [isWide, setIsWide] = useState(false)
  const isVisible = frame !== undefined

  // Ctrl+E makes the code editor wider
  useEffect(() => {
    if (tab !== 'code' || !isVisible) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key !== 'e') return
      event.preventDefault()
      setIsWide(wide => !wide)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [tab, isVisible])

  if (!frame) return null

  const width = tab === 'properties' ? '320px' : isWide ? 'min(70vw, 900px)' : '500px'
  const content = (name: Tab) => `absolute inset-0 transition-opacity duration-75 ${tab === name ? 'opacity-100' : 'opacity-0 pointer-events-none'}`
  return (
    <div
      data-testid="frame-panel"
      className={`absolute top-4 right-4 ${isAboveMaximized ? 'z-[60]' : 'z-10'} h-[calc(100vh-2rem)] max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] bg-panel-bg border border-border rounded-lg shadow-lg flex flex-col transition-[width] duration-300 ease-out`}
      style={{ width }}
    >
      <div className="flex shrink-0">
        <button onClick={() => setTab('properties')} className={`flex-1 ${TAB} ${tab === 'properties' ? ACTIVE : INACTIVE}`}>
          Frame Properties
        </button>
        <button onClick={() => setTab('code')} className={`flex-1 ${TAB} ${tab === 'code' ? ACTIVE : INACTIVE}`}>
          Code Editor
          {hasError && <span className="ml-2 px-1.5 py-0.5 text-xs font-normal rounded-sm bg-error text-white">(1)</span>}
        </button>
        {tab === 'code' && (
          <button
            onClick={() => setIsWide(!isWide)}
            aria-pressed={isWide}
            className={`${TAB} ${isWide ? ACTIVE : INACTIVE}`}
            title={isWide ? 'Make the editor narrower (Ctrl+E)' : 'Make the editor wider (Ctrl+E)'}
          >
            {isWide ? '⇥' : '⇤'}
          </button>
        )}
      </div>

      {/* Another frame gets new panels, so that nothing typed for one frame reaches another */}
      <div key={frame.id} className="flex-1 overflow-hidden min-h-0 relative">
        <div className={content('properties')} inert={tab !== 'properties'}><Properties frame={frame} /></div>
        <div className={content('code')} inert={tab !== 'code'}><Code frame={frame} /></div>
      </div>
    </div>
  )
}
