import { Suspense, useRef } from 'react'
import { openPanel, toggleLarge, togglePanel, useUi, type PanelTab } from '../../../store/ui'
import Icon, { type IconName } from '../../../ui/Icon'
import { useOpenTool } from '../tools'
import { lazyPart } from '../../../ui/lazyPart'
import BuilderForm from './BuilderForm'
import CodeTab from './CodeTab'
import FrameForm from './FrameForm'
import ObjectsTab from './ObjectsTab'
import SliderForm from './SliderForm'

const TABS: readonly { name: PanelTab; label: string; icon: IconName }[] = [
  { name: 'objects', label: 'Objects', icon: 'objects' },
  { name: 'code', label: 'Code', icon: 'code' },
  { name: 'properties', label: 'Properties', icon: 'parameter' },
  { name: 'assistant', label: 'Assistant', icon: 'spark' },
]

const AssistantTab = lazyPart('assistant', () => import('./AssistantTab'))
const PropertiesTab = lazyPart('properties', () => import('./PropertiesTab'))

/** On a wide screen at the right side, and on a phone a sheet at the bottom. The form of a tool takes the place of the tabs. */
export default function SidePanel() {
  const tab = useUi(state => state.tab)
  const isLarge = useUi(state => state.isLarge)
  const tool = useOpenTool()
  const list = useRef<HTMLDivElement>(null)

  /** As in every row of tabs: the arrows change the tab, and Tab goes on into its content. */
  const move = (by: number) => {
    const next = TABS[(TABS.findIndex(({ name }) => name === tab) + by + TABS.length) % TABS.length]
    openPanel(next.name)
    list.current?.querySelector<HTMLElement>(`#tab-${next.name}`)?.focus()
  }

  if (tool) {
    return (
      <div className="h-full overflow-y-auto">
        {tool === 'frame' ? <FrameForm /> : tool === 'parameter' ? <SliderForm /> : <BuilderForm />}
      </div>
    )
  }
  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="panel-tabs @container flex items-center shrink-0 p-2">
        <div
          ref={list} role="tablist" aria-label="Panel" className="flex flex-1 min-w-0 gap-0.5 p-1 rounded-[14px] bg-raised"
          onKeyDown={event => {
            if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
            event.preventDefault()
            move(event.key === 'ArrowRight' ? 1 : -1)
          }}
        >
          {TABS.map(({ name, label, icon }) => (
            <button key={name} id={`tab-${name}`} role="tab" aria-selected={tab === name} aria-controls="tab-panel" tabIndex={tab === name ? 0 : -1} className="tab" onClick={() => openPanel(name)}>
              <span className="inline-flex items-center gap-1.5"><Icon name={icon} className="w-4 h-4 @max-[26rem]:hidden" />{label}</span>
            </button>
          ))}
        </div>
        <button className="key key-flat key-icon" onClick={toggleLarge} aria-pressed={isLarge} aria-label="Large panel" title={isLarge ? 'Make the panel small again (Esc)' : 'Give the panel most of the window'}><Icon name={isLarge ? 'smaller' : 'larger'} className="w-4.5 h-4.5" /></button>
        <button className="key key-flat key-icon lg:hidden" onClick={togglePanel} aria-label="Close the panel"><Icon name="down" /></button>
      </div>
      <div id="tab-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="flex-1 min-h-0 overflow-y-auto">
        <Suspense fallback={<p role="status" className="p-4 text-sm text-text-secondary">Loading…</p>}>
          {tab === 'objects' ? <ObjectsTab /> : tab === 'code' ? <CodeTab /> : tab === 'properties' ? <PropertiesTab /> : <AssistantTab />}
        </Suspense>
      </div>
    </div>
  )
}
