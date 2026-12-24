const UNITS = [['year', 365 * 24 * 3600], ['month', 30 * 24 * 3600], ['week', 7 * 24 * 3600], ['day', 24 * 3600], ['hour', 3600], ['minute', 60]] as const

const words = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

/** "3 hours ago" */
export function timeText(then: number, now: number): string {
  if (!(then > 0)) return ''
  const seconds = Math.max(0, (now - then) / 1000)
  const [unit, size] = UNITS.find(([, length]) => seconds >= length) ?? []
  return unit ? words.format(-Math.floor(seconds / size!), unit) : 'just now'
}
