import { dismiss } from '../store/actions'
import { useApp } from '../store/state'
import Icon from '../ui/Icon'

/** What the user has to know. Each message stays until it is closed or its cause is gone. */
export default function Notices() {
  const notices = useApp(state => state.notices)
  if (notices.length === 0) return null
  return (
    <div className="fixed z-20 top-18 left-1/2 -translate-x-1/2 w-[min(34rem,calc(100vw-1.5rem))] space-y-2">
      {notices.map(({ key, kind, text, action }) => (
        <div key={key} role={kind === 'error' ? 'alert' : 'status'} className={`message shadow-(--float) flex flex-wrap items-center gap-x-3 gap-y-2 pr-1 ${kind === 'error' ? 'tone-error' : 'tone-warning'}`}>
          <p className="flex-1 min-w-48">{text}</p>
          {action && <button onClick={action.run} className="key">{action.label}</button>}
          <button onClick={() => dismiss(key)} aria-label="Close this message" className="key key-flat key-icon"><Icon name="close" className="w-4 h-4" /></button>
        </div>
      ))}
    </div>
  )
}
