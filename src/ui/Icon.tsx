/** Icons of 24 by 24 units, drawn with lines in the colour of the text. */
const PATHS = {
  frame: 'M4 4h16v16H4zM4 12h16M12 4v16',
  vector: 'M5 19 18 6M10 6h8v8M5 19h.01',
  function: 'M3 20V4M3 12h18M4 17c3 0 4-11 8-11s5 11 9 11',
  curve: 'M12 12c-3-4-8-3-8 0s5 4 8 0 8-3 8 0-5 4-8 0z',
  surface: 'M3 9c4-4 6 2 9 0s5-4 9-1M3 14c4-4 6 2 9 0s5-4 9-1M3 19c4-4 6 2 9 0s5-4 9-1M3 9v10M21 8v10M12 9v10',
  matrix: 'M7 4H4v16h3M17 4h3v16h-3M9 9h.01M15 9h.01M9 15h.01M15 15h.01',
  parameter: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  undo: 'M9 14 4 9l5-5M4 9h10a5.5 5.5 0 0 1 0 11h-3',
  redo: 'm15 14 5-5-5-5M20 9H10a5.5 5.5 0 0 0 0 11h3',
  run: 'M7 4v16l13-8z',
  stop: 'M6 6h12v12H6z',
  pause: 'M8 5v14M16 5v14',
  share: 'M12 3v12M7 8l5-5 5 5M5 13v7h14v-7',
  settings: 'M10 3h4l.6 2.6 1.9 1.1 2.5-.8 2 3.4-1.9 1.8v1.8l1.9 1.8-2 3.4-2.5-.8-1.9 1.1L14 21h-4l-.6-2.6-1.9-1.1-2.5.8-2-3.4 1.9-1.8v-1.8L3 9.3l2-3.4 2.5.8 1.9-1.1zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  help: 'M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 18h.01M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z',
  panel: 'M3 4h18v16H3zM15 4v16',
  sheet: 'M4 3h16v18H4zM4 13h16',
  close: 'M6 6l12 12M18 6 6 18',
  back: 'M19 12H5M11 6l-6 6 6 6',
  next: 'M5 12h14M13 6l6 6-6 6',
  up: 'm6 15 6-6 6 6',
  down: 'm6 9 6 6 6-6',
  larger: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  smaller: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  fit: 'M8 8h8v8H8zM4 7V4h3M20 7V4h-3M4 17v3h3M20 17v3h-3',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  code: 'm8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
  objects: 'M12 3 3 8l9 5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5',
  book: 'M4 5c3-1 6-1 8 1v14c-2-2-5-2-8-1zM20 5c-3-1-6-1-8 1v14c2-2 5-2 8-1z',
  dice: 'M4 4h16v16H4zM8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01',
  open: 'M3 19V5h6l2 3h10v11z',
  repeat: 'M17 2l4 4-4 4M21 6H8a5 5 0 0 0-5 5M7 22l-4-4 4-4M3 18h13a5 5 0 0 0 5-5',
} as const

export type IconName = keyof typeof PATHS

export default function Icon({ name, className = 'w-5 h-5' }: { name: IconName; className?: string }) {
  // A point is a line without a length, which only round ends show
  const isFilled = name === 'run' || name === 'stop'
  return (
    <svg viewBox="0 0 24 24" fill={isFilled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
