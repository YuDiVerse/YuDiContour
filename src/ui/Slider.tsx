import type { CSSProperties, InputHTMLAttributes } from 'react'

interface SliderProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'min' | 'max' | 'onChange'> {
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  /** Of the part to the left. Without it, the accent. */
  colour?: string
}

export default function Slider({ value, min, max, onChange, colour, className = '', ...rest }: SliderProps) {
  const part = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0
  // The middle of the thumb is not at the end of the track, but half of its 20 pixels before it
  const style = { '--part': `calc(10px + ${part} * (100% - 20px))`, ...(colour && { '--fill': colour }) } as CSSProperties
  return <input type="range" className={`slider ${className}`} style={style} value={value} min={min} max={max} onChange={({ target }) => onChange(Number(target.value))} {...rest} />
}
