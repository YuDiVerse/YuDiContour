import type { ReactNode } from 'react'
import { EDITOR_SIZES, PALETTES, prefer, usePreferences, wantsStillness, type Preferences } from '../../store/preferences'
import { fits, TOUCH } from '../../store/screen'
import { openDialog } from '../../store/ui'
import Dialog from '../../ui/Dialog'
import { Checkbox, Choice } from '../../ui/fields'
import Icon from '../../ui/Icon'

const PALETTE_NAMES: Record<Preferences['palette'], string> = { vivid: 'Vivid', distinct: 'Easy to tell apart', calm: 'Calm' }

/** Safari on a phone enlarges the whole page for a field with smaller text. `index.css` has the same for the editor. */
const LEAST_ON_TOUCH = 16

function Part({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-3 [&+&]:mt-6"><h3 className="text-base">{title}</h3>{children}</section>
}

/** What the user likes, on every board in this browser. */
export default function Settings() {
  const now = usePreferences()
  return (
    <Dialog title="Settings" onClose={() => openDialog(null)}>
      <p className="mb-5 text-sm text-text-secondary">These belong to this browser. A board that you share does not change them for others.</p>
      <Part title="Look">
        <Choice label="Theme" value={now.theme} onChange={theme => prefer({ theme })} options={[{ value: 'system', text: 'Automatic' }, { value: 'light', text: 'Light' }, { value: 'dark', text: 'Dark' }]} />
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Colours for new things</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {(Object.keys(PALETTES) as Preferences['palette'][]).map(name => (
              <label key={name} className={`relative p-3 rounded-2xl border-2 text-sm font-medium cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-focus ${now.palette === name ? 'border-primary' : 'border-line hover:border-edge'}`}>
                <input type="radio" name="palette" checked={now.palette === name} onChange={() => prefer({ palette: name })} className="absolute inset-0 opacity-0 cursor-pointer" />
                {PALETTE_NAMES[name]}
                <span className="flex mt-2 h-4 rounded-md overflow-hidden" aria-hidden="true">{PALETTES[name].map(color => <i key={color} className="flex-1" style={{ background: color }} />)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </Part>
      <Part title="Board">
        <Choice label="Numbers on the x axis" value={now.angles} onChange={angles => prefer({ angles })} options={[{ value: 'numbers', text: '1, 2, 3' }, { value: 'pi', text: 'π/2, π' }, { value: 'degrees', text: '90°, 180°' }]} />
        {now.angles === 'degrees' && <p className="text-xs text-text-secondary">Only the labels change. In formulas and in code, angles are always in radians, so sin(π/2) is 1.</p>}
        <Checkbox label="Show the grid" isOn={now.showsGrid} onChange={showsGrid => prefer({ showsGrid })} />
        <Checkbox label="Show the numbers on the axes" isOn={now.showsNumbers} onChange={showsNumbers => prefer({ showsNumbers })} />
        <Choice label="Size of numbers, axis names and legends" value={now.growsLabels ? 'frame' : 'screen'} onChange={size => prefer({ growsLabels: size === 'frame' })} options={[{ value: 'screen', text: 'Always the same' }, { value: 'frame', text: 'Grows with the frame' }]} />
        <Choice label="Axis that points up in 3D" value={now.upAxis} onChange={upAxis => prefer({ upAxis })} options={[{ value: 'z', text: 'z, as in maths' }, { value: 'y', text: 'y, as in games' }]} />
      </Part>
      <Part title="Animations">
        <Choice label="Play without a press on play" value={now.playsAlone} onChange={playsAlone => prefer({ playsAlone })} options={[{ value: 'run', text: 'Once after Run and in lessons' }, { value: 'shared', text: 'Also in shared boards' }, { value: 'never', text: 'Never' }]} />
        {wantsStillness() && <p className="text-xs text-text-secondary">Your system asks for less movement, so nothing plays by itself, and play goes from step to step.</p>}
      </Part>
      <Part title="Code and keys">
        <label className="block text-sm font-medium">
          Size of the text in the editor
          <select className="field mt-1 font-normal" value={fits(TOUCH) ? Math.max(LEAST_ON_TOUCH, now.editorSize) : now.editorSize} onChange={({ target }) => prefer({ editorSize: Number(target.value) })}>
            {EDITOR_SIZES.filter(size => !fits(TOUCH) || size >= LEAST_ON_TOUCH).map(size => <option key={size} value={size}>{size} pixels</option>)}
          </select>
        </label>
        <Checkbox label="Shortcuts with one key" help="Such as W to move up. Turn them off when you control the computer with your voice, or when you press them by mistake." isOn={now.usesSingleKeys} onChange={usesSingleKeys => prefer({ usesSingleKeys })} />
        <button className="key" onClick={() => openDialog('shortcuts')}><Icon name="help" className="w-4 h-4" />What keys, mouse and fingers do</button>
      </Part>
    </Dialog>
  )
}
