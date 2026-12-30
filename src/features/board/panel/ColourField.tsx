import { PALETTES, usePreferences } from '../../../store/preferences'

interface ColourFieldProps {
  value: string | null
  onChange: (color: string | null) => void
  /** What the thing has without a colour, such as "By height". Null when it always has one. */
  none: string | null
}

const NAMES = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth']

/** The colours of the palette, and every other one. */
export default function ColourField({ value, onChange, none }: ColourFieldProps) {
  const palette = PALETTES[usePreferences(state => state.palette)]
  const base = value?.slice(0, 7)
  const swatch = 'relative w-7.5 h-7.5 pointer-coarse:w-10 pointer-coarse:h-10 rounded-full border-2 has-focus-visible:outline-2 has-focus-visible:outline-focus has-focus-visible:outline-offset-2'
  const isOther = value !== null && !(palette as readonly string[]).includes(base!)
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">Colour</legend>
      <div className="flex flex-wrap items-center gap-1 pointer-coarse:gap-1.5">
        {none !== null && (
          <label className={`${swatch} w-auto! px-3 flex items-center text-xs font-medium ${value === null ? 'border-text-primary' : 'border-line text-text-secondary'}`}>
            <input type="radio" name="colour" checked={value === null} onChange={() => onChange(null)} className="absolute inset-0 opacity-0 cursor-pointer" />
            {none}
          </label>
        )}
        {palette.map((color, index) => (
          <label key={color} className={`${swatch} ${base === color ? 'border-text-primary' : 'border-transparent'}`} style={{ background: color, backgroundClip: 'content-box', padding: 2 }}>
            <input type="radio" name="colour" aria-label={`${NAMES[index]} colour, ${color}`} checked={base === color} onChange={() => onChange(color)} className="absolute inset-0 opacity-0 cursor-pointer" />
          </label>
        ))}
        <label className={`${swatch} ${isOther ? 'border-text-primary' : 'border-line'} overflow-hidden`} title="Another colour">
          <input type="color" aria-label="Another colour" value={base ?? '#ffffff'} onChange={({ target }) => onChange(target.value)} className="absolute -inset-2 w-14 h-14 cursor-pointer" />
          {!isOther && <span className="absolute inset-0 flex items-center justify-center bg-raised text-text-secondary pointer-events-none" aria-hidden="true">+</span>}
        </label>
      </div>
    </fieldset>
  )
}
