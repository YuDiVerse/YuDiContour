import { dismiss } from '../store/actions'
import { useApp } from '../store/state'

/** What the user has to know, at the top of the window. */
export default function Notices() {
  const notices = useApp(state => state.notices)
  return (
    <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[70] w-[min(36rem,calc(100vw-2rem))] space-y-2">
      {notices.map(({ key, kind, text, action }) => (
        <div
          key={key}
          role={kind === 'error' ? 'alert' : 'status'}
          className={`flex items-center gap-3 px-4 py-2 rounded-lg border shadow-lg bg-panel-bg text-sm text-text-primary ${kind === 'error' ? 'border-error' : 'border-primary'}`}
        >
          <span className="flex-1">{text}</span>
          {action && (
            <button onClick={action.run} className="px-2 py-1 shrink-0 rounded-sm bg-primary hover:bg-blue-600 text-white text-xs font-medium">
              {action.label}
            </button>
          )}
          <button onClick={() => dismiss(key)} aria-label="Close this message" className="px-2 py-1 rounded-sm hover:bg-hover">×</button>
        </div>
      ))}
    </div>
  )
}
