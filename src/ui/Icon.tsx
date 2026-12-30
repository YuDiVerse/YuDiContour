/** Icons of 24 by 24 units, drawn with lines in the colour of the text. */
const PATHS = {
  frame: 'M4 4h16v16H4zM4 12h16M12 4v16',
  vector: 'M5 19 18 6M10 6h8v8M5 19h.01',
  function: 'M3 20V4M3 12h18M4 17c3 0 4-11 8-11s5 11 9 11',
  curve: 'M12 12c-3-4-8-3-8 0s5 4 8 0 8-3 8 0-5 4-8 0z',
  surface: 'M3 9c4-4 6 2 9 0s5-4 9-1M3 14c4-4 6 2 9 0s5-4 9-1M3 19c4-4 6 2 9 0s5-4 9-1M3 9v10M21 8v10M12 9v10',
  matrix: 'M7 4H4v16h3M17 4h3v16h-3M9 9h.01M15 9h.01M9 15h.01M15 15h.01',
  text: 'M5 7V4h14v3M12 4v16M9 20h6',
  parameter: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  data: 'M4 4v16h16M8.5 15h.01M12 12.5h.01M10.5 8.5h.01M15.5 9.5h.01M18.5 6h.01M16.5 15h.01',
  undo: 'M9 14 4 9l5-5M4 9h10a5.5 5.5 0 0 1 0 11h-3',
  redo: 'm15 14 5-5-5-5M20 9H10a5.5 5.5 0 0 0 0 11h3',
  run: 'M7 4v16l13-8z',
  stop: 'M6 6h12v12H6z',
  before: 'M18 5v14L8 12zM5 5v14',
  after: 'M6 5v14l10-7zM19 5v14',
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
  animate: 'M15.5 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM3 8h4M2 12h4M3 16h4',
  objects: 'M12 3 3 8l9 5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5',
  book: 'M4 5c3-1 6-1 8 1v14c-2-2-5-2-8-1zM20 5c-3-1-6-1-8 1v14c2-2 5-2 8-1z',
  lesson: 'm2 9 10-5 10 5-10 5zM6 11.5V16c3.5 2.7 8.5 2.7 12 0v-4.5M22 9v6',
  dice: 'M4 4h16v16H4zM8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01',
  open: 'M3 19V5h6l2 3h10v11z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z',
  compass: 'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19zM15.5 8.5l-2 5-5 2 2-5z',
  boards: 'M4 4h7v9H4zM14 4h6v5h-6zM14 12h6v8h-6zM4 16h7v4H4z',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20',
  cube: 'M12 3 4 7.5v9L12 21l8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-4 3.5-6.5 8-6.5s8 2.5 8 6.5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  list: 'M4 6h16M4 12h16M4 18h16',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.5 2',
  flag: 'M5 21V4h13l-3 4 3 4H5',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
  link: 'M10 14a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l1-1',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  spark: 'M11 4c.8 5 2.2 6.4 7 7-4.8.8-6.2 2.2-7 7-.8-4.8-2.2-6.2-7-7 4.8-.6 6.2-2 7-7zM19 3v4M17 5h4M19 18v3M17.5 19.5h3',
  straight: 'M4 4v16h16M4 14.5h16M4 9h16M9.5 4v16M15 4v16',
  bent: 'M4 4v16h16M4 13.5a6.5 6.5 0 0 1 6.5 6.5M4 7.5A12.5 12.5 0 0 1 16.5 20',
  repeat: 'M17 2l4 4-4 4M21 6H8a5 5 0 0 0-5 5M7 22l-4-4 4-4M3 18h13a5 5 0 0 0 5-5',
} as const

export type IconName = keyof typeof PATHS

export default function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  // A point is a line without a length, which only round ends show
  const isFilled = name === 'run' || name === 'stop'
  return (
    <svg viewBox="0 0 24 24" fill={isFilled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${/(^| )w-/.test(className) ? '' : 'w-5 h-5'} ${className}`} aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
