import { FORM_SIDES, fieldsOf, PLACES, PLANES, type Form } from '../../../core/code/builders'
import type { Mode } from '../../../core/board/schema'
import { FONTS, USUAL_BACKGROUND, USUAL_SIZE, USUAL_UNITS } from '../../../core/board/text'
import { Checkbox, Choice } from '../../../ui/fields'
import Slider from '../../../ui/Slider'
import TextInput from './TextInput'

const PLACE_NAMES: Record<typeof PLACES[number], string> = {
  point: 'At a point', 'top left': 'In the top left corner', 'top right': 'In the top right corner',
  'bottom left': 'In the bottom left corner', 'bottom right': 'In the bottom right corner',
}
const FONT_NAMES: Record<typeof FONTS[number], string> = { sans: 'Plain', serif: 'Serif', mono: 'Code' }
const PLANE_NAMES: Record<typeof PLANES[number], string> = { xy: 'Lies flat, along x and y', xz: 'Stands along x and z', yz: 'Stands along y and z' }

/** As they lie around the point. */
const AROUND = ['above left', 'above', 'above right', 'left', 'center', 'right', 'below left', 'below', 'below right'] as const satisfies readonly typeof FORM_SIDES[number][]

interface Props {
  form: Form
  mode: Mode
  problems: Readonly<Record<string, string>>
  setValue: (name: string) => (value: string) => void
}

/** Where a text is and how it looks. Words, formulas and the numbers of a matrix have the same fields. */
export default function LookFields({ form, mode, problems, setValue }: Props) {
  const { values, way } = form
  const input = (name: string, label: string, usual = '') => (
    <TextInput label={label} value={values[name] ?? ''} placeholder={usual} problem={problems[name]} onChange={setValue(name)} />
  )
  const toggle = (name: string, label: string) => <Checkbox label={label} isOn={values[name] === 'True'} onChange={isOn => setValue(name)(isOn ? 'True' : '')} />
  const coordinates = fieldsOf(form, mode).filter(({ kind }) => kind === 'number')
  return (
    <>
      <div className="space-y-2">
        <label className="block text-sm font-medium">
          Place
          <select className="field mt-1 font-normal" value={values.place} onChange={({ target }) => setValue('place')(target.value)}>
            {PLACES.map(place => <option key={place} value={place}>{PLACE_NAMES[place]}</option>)}
          </select>
        </label>
        {coordinates.length > 0 && (
          <div className={`grid gap-2 ${coordinates.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {coordinates.map(({ name, label }) => (
              <TextInput key={name} label={label} name={`Coordinate ${name}`} value={values[name] ?? ''} problem={problems[name]} onChange={setValue(name)} />
            ))}
          </div>
        )}
      </div>
      {coordinates.length > 0 && <SideFields side={values.side} onChange={setValue('side')} distance={input('distance', 'Distance', values.side === 'free' ? '6' : '0')} />}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <div className="w-28">{input('size', 'Size', String(values.units ? USUAL_UNITS : USUAL_SIZE))}</div>
          {toggle('bold', 'Bold')}
          {way === 'words' && toggle('italic', 'Italic')}
        </div>
        {way === 'words' && <Choice label="Font" value={values.font as typeof FONTS[number]} options={FONTS.map(value => ({ value, text: FONT_NAMES[value] }))} onChange={setValue('font')} />}
      </div>
      <BackgroundField value={values.background} onChange={setValue('background')} />
      <details className="group" open={Object.keys(problems).some(name => ['width', 'turn', 'opacity'].includes(name)) || undefined}>
        <summary className="cursor-pointer text-sm font-medium">Border, turn and more</summary>
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {input('turn', 'Turn', '0°')}
            {input('opacity', 'Opacity', '1')}
            {way === 'words' && input('width', 'Width', 'free')}
          </div>
          <Checkbox label="Grows with the frame" help="The size counts in units of the frame, and not in pixels." isOn={values.units === 'True'} onChange={isOn => setValue('units')(isOn ? 'True' : '')} />
          <PaintField label="Border" value={values.border} onChange={setValue('border')} />
          {mode === '3d' && coordinates.length > 0 && (
            <label className="block text-sm font-medium">
              Direction
              <select className="field mt-1 font-normal" value={values.plane} onChange={({ target }) => setValue('plane')(target.value)}>
                <option value="">Turns to you</option>
                {PLANES.map(plane => <option key={plane} value={plane}>{PLANE_NAMES[plane]}</option>)}
              </select>
            </label>
          )}
        </div>
      </details>
    </>
  )
}

function SideFields({ side, onChange, distance }: { side: string; onChange: (side: string) => void; distance: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">Side of the point</legend>
      <div className="flex items-center gap-4">
        <div className="grid grid-cols-3 gap-0.5 p-1 rounded-[14px] bg-raised">
          {AROUND.map(one => (
            <label
              key={one} title={one}
              className={`relative flex items-center justify-center w-7 h-7 pointer-coarse:w-9 pointer-coarse:h-9 rounded-lg cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-focus ${side === one ? 'bg-(--solid)' : 'hover:bg-line'}`}
            >
              <input type="radio" name="side" aria-label={one} checked={side === one} onChange={() => onChange(one)} className="absolute inset-0 opacity-0 cursor-pointer" />
              <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${side === one ? 'bg-(--on-solid)' : 'bg-text-secondary'}`} />
            </label>
          ))}
        </div>
        <div className="flex-1 min-w-0 space-y-2">
          <label className="flex items-center gap-2.5 min-h-7 cursor-pointer text-sm">
            <input type="radio" name="side" checked={side === 'free'} onChange={() => onChange('free')} className="w-5 h-5 shrink-0" />
            Find a free side
          </label>
          {distance}
        </div>
      </div>
    </fieldset>
  )
}

/** The digits after `#rrggbb` that say how much of a colour there is. */
const withStrength = (colour: string, part: number) => colour.slice(0, 7) + (part < 1 ? Math.round(part * 255).toString(16).padStart(2, '0') : '')

/** What lies behind a text, and how much of the picture it hides. */
function BackgroundField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const isOwn = value.startsWith('#')
  const part = isOwn ? (value.length === 9 ? parseInt(value.slice(7), 16) / 255 : 1) : value === 'True' ? USUAL_BACKGROUND : Number(value)
  return (
    <div className="space-y-2">
      <PaintField label="Background" value={value} onChange={next => onChange(isOwn && next.startsWith('#') ? withStrength(next, part) : next)} />
      {value !== '' && (
        <label className="flex items-center gap-2 text-sm text-text-secondary">
          Strength
          <Slider
            className="flex-1 min-w-0" min={0} max={100} step={5} value={Math.round(100 * part)} aria-valuetext={`${Math.round(100 * part)}%`}
            onChange={percent => onChange(isOwn ? withStrength(value, percent / 100) : percent === 100 * USUAL_BACKGROUND ? 'True' : String(percent / 100))}
          />
          <span className="w-10 text-right tabular-nums">{Math.round(100 * part)}%</span>
        </label>
      )}
    </div>
  )
}

/** Nothing, the quiet colour of the theme, or a colour that the user chooses. */
function PaintField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const kind = value === '' ? 'none' : value.startsWith('#') ? 'own' : 'theme'
  return (
    <div className="flex items-end gap-2">
      <div className="flex-1">
        <Choice
          label={label} value={kind} options={[{ value: 'none', text: 'None' }, { value: 'theme', text: 'As the frame' }, { value: 'own', text: 'Colour' }]}
          onChange={next => onChange({ none: '', theme: 'True', own: '#fde68a' }[next])}
        />
      </div>
      {kind === 'own' && <input type="color" aria-label={`Colour of the ${label.toLowerCase()}`} value={value.slice(0, 7)} onChange={({ target }) => onChange(target.value)} className="w-9 h-9 shrink-0 rounded-lg cursor-pointer" />}
    </div>
  )
}
