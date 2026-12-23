/** Light or dark. The colours are CSS variables in `src/styles/index.css`, and the canvas reads them from there. */
export type ThemeName = 'light' | 'dark'

const KEY = 'yudimath-theme'
const listeners = new Set<() => void>()
const system = globalThis.matchMedia?.('(prefers-color-scheme: light)')

function chosen(): ThemeName | null {
  try {
    const name = localStorage.getItem(KEY)
    return name === 'light' || name === 'dark' ? name : null
  } catch {
    // Storage can be blocked. Then the choice lasts until the page closes
    return null
  }
}

let current: ThemeName = chosen() ?? (system?.matches ? 'light' : 'dark')

function show(name: ThemeName) {
  current = name
  document.documentElement.dataset.theme = name
  listeners.forEach(listener => listener())
}

/** Call it before the first picture. The system decides until the user does. */
export function startTheme(): void {
  show(current)
  system?.addEventListener('change', () => { if (!chosen()) show(system.matches ? 'light' : 'dark') })
}

export const themeName = () => current

export function chooseTheme(name: ThemeName): void {
  try {
    localStorage.setItem(KEY, name)
  } catch { /* See `chosen` */ }
  show(name)
}

export function onThemeChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
