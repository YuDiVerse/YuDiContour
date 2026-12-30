import { openDialog } from '../../store/ui'
import { usePreferences } from '../../store/preferences'
import Dialog from '../../ui/Dialog'
import { SHORTCUTS } from '../board/shortcuts'

const POINTER: readonly [what: string, mouse: string, touch: string][] = [
  ['Move over the board', 'Drag', 'Drag with one finger'],
  ['Make larger or smaller', 'Turn the wheel', 'Pinch with two fingers'],
  ['Select a frame', 'Click on it', 'Tap on it'],
  ['Move a frame', 'Drag its border', 'Drag its border'],
  ['Fill the board with a frame', 'Double-click on it', 'Tap twice on it'],
  ['Turn a 3D frame', 'Drag inside it', 'Drag inside it'],
  ['Move inside a 3D frame', 'Drag with the right button', 'Drag with two fingers'],
]

const isMac = () => /Mac|iPhone|iPad/.test(navigator.userAgent)

/** All keys, and what the mouse and the fingers do. */
export default function Shortcuts() {
  const usesSingleKeys = usePreferences(state => state.usesSingleKeys)
  const shown = (key: string) => (isMac() && key === 'Ctrl' ? '⌘' : key)
  return (
    <Dialog isText title="Keyboard and mouse" onClose={() => openDialog(null)}>
      <div className="flex flex-col gap-6">
        {!usesSingleKeys && <p className="message tone-warning">The shortcuts with one key are off. You can turn them on in the settings.</p>}
        <div className="grid sm:grid-cols-2 gap-x-8 gap-y-5">
          {SHORTCUTS.map(({ title, keys }) => (
            <section key={title}>
              <h3 className="mb-2 text-base">{title}</h3>
              <dl className="space-y-1.5 text-sm">
                {keys.map(one => (
                  <div key={one.keys.join()} className="flex items-start gap-3">
                    <dt className="w-34 shrink-0 flex flex-wrap gap-1">{one.keys.map(key => <kbd key={key} className="kbd">{shown(key)}</kbd>)}</dt>
                    <dd className="text-text-secondary">{one.text}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <section className="pointer-coarse:order-first">
          <h3 className="mb-2 text-base">Mouse and touch</h3>
          <table className="w-full text-sm text-left">
            <thead><tr className="border-b"><th className="py-1 pr-2 font-semibold">What</th><th className="py-1 pr-2 font-semibold">Mouse</th><th className="py-1 font-semibold">Touch</th></tr></thead>
            <tbody>{POINTER.map(([what, mouse, touch]) => <tr key={what} className="border-b last:border-b-0"><th className="py-1.5 pr-2 font-medium">{what}</th><td className="py-1.5 pr-2 text-text-secondary">{mouse}</td><td className="py-1.5 text-text-secondary">{touch}</td></tr>)}</tbody>
          </table>
        </section>
      </div>
    </Dialog>
  )
}
