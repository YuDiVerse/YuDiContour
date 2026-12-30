import type { AngleUnit } from '../core/math/ticks'
import { create } from 'zustand'
import type { ProviderName } from '../ai/provider'
import type { UpAxis } from '../core/board/space'

/** What the user likes. It belongs to this browser and not to a board, so a shared board changes nothing here. */
export interface Preferences {
  theme: 'system' | 'light' | 'dark'
  /** Which axis points up in 3D. It changes the view and not the data. */
  upAxis: UpAxis
  /** How the x axis of a 2D frame is numbered. Functions always count in radians. */
  angles: 'numbers' | 'pi' | 'degrees'
  showsGrid: boolean
  showsNumbers: boolean
  /** Whether numbers and names of axes and legends grow with their frame. Otherwise they have the same size in every zoom. */
  growsLabels: boolean
  /** The text of the code editor in pixels. */
  editorSize: number
  /** How much of the window the panel takes, in percent: beside the board, and below it on a small screen. */
  panelWidth: number
  panelHeight: number
  palette: keyof typeof PALETTES
  /** Shortcuts of one letter, such as W to move up. Speech control can press them by mistake. */
  usesSingleKeys: boolean
  /** When an animation plays without a press on play: once after a run, also when a shared board opens, or not at all. */
  playsAlone: 'run' | 'shared' | 'never'
  /** How the boards are shown, and which one comes first. */
  boardsAs: 'grid' | 'list'
  boardOrder: 'changed' | 'name'
  /** Who the assistant asks. */
  assistant: ProviderName
}

/** For new things, one after the other. Every colour can be seen on a light and on a dark board. */
export const PALETTES = {
  vivid: ['#ef5222', '#3b82f6', '#0d9f6e', '#8b5cf6', '#d6457f', '#b7791f', '#0891b2', '#ef4444'],
  /** After Okabe and Ito, for people who see fewer colours. */
  distinct: ['#0077bb', '#d55e00', '#009e73', '#c9679f', '#aa7a00', '#5b7fd1', '#b0413e', '#6b7280'],
  calm: ['#5b84b1', '#b56576', '#5f8f6b', '#b07d4f', '#8478a8', '#a65e5e', '#4f8a94', '#8a7f55'],
} as const

export const EDITOR_SIZES = [12, 13, 14, 16, 18, 20, 24] as const

/** The least and the most, so that both the board and the panel can always be used. */
export const PANEL_WIDTH = [22, 64] as const
export const PANEL_HEIGHT = [30, 74] as const

export const STANDARD_PREFERENCES: Preferences = {
  theme: 'system', upAxis: 'z', angles: 'numbers', showsGrid: true, showsNumbers: true, growsLabels: false,
  editorSize: 14, panelWidth: 32, panelHeight: 54, palette: 'vivid', usesSingleKeys: true, playsAlone: 'run',
  boardsAs: 'grid', boardOrder: 'changed', assistant: 'claude',
}

/** What a coordinate that is an angle gets when there is no choice. In radians it is a part of π. */
export const angleUnit = ({ angles }: Pick<Preferences, 'angles'>): AngleUnit => (angles === 'degrees' ? 'degrees' : 'pi')

const KEY = 'yudimath-preferences'

type Measure = 'panelWidth' | 'panelHeight'
const RANGES: Record<Measure, readonly [number, number]> = { panelWidth: PANEL_WIDTH, panelHeight: PANEL_HEIGHT }

const ALLOWED: { readonly [K in Exclude<keyof Preferences, Measure>]: readonly Preferences[K][] } = {
  theme: ['system', 'light', 'dark'], upAxis: ['z', 'y'], angles: ['numbers', 'pi', 'degrees'], showsGrid: [true, false], showsNumbers: [true, false], growsLabels: [false, true],
  editorSize: EDITOR_SIZES, palette: Object.keys(PALETTES) as Preferences['palette'][], usesSingleKeys: [true, false], playsAlone: ['run', 'shared', 'never'],
  boardsAs: ['grid', 'list'], boardOrder: ['changed', 'name'], assistant: ['claude', 'openai', 'gemini', 'compatible'],
}

function isAllowed(key: string, value: unknown): boolean {
  if (!Object.hasOwn(RANGES, key)) return (ALLOWED as Record<string, readonly unknown[]>)[key]?.includes(value)
  const [least, most] = RANGES[key as Measure]
  return typeof value === 'number' && value >= least && value <= most
}

function stored(): Preferences {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (typeof saved !== 'object' || saved === null) return STANDARD_PREFERENCES
    const good = Object.entries(saved).filter(([key, value]) => isAllowed(key, value))
    return { ...STANDARD_PREFERENCES, ...Object.fromEntries(good) }
  } catch {
    // Storage can be blocked. Then the choices last until the page closes
    return STANDARD_PREFERENCES
  }
}

export const usePreferences = create<Preferences>(stored)

const system = globalThis.matchMedia?.('(prefers-color-scheme: light)')

export const themeName = (): 'light' | 'dark' => {
  const { theme } = usePreferences.getState()
  if (theme !== 'system') return theme
  return system?.matches ? 'light' : 'dark'
}

/** The colours are CSS variables in `src/styles/index.css`, and the canvas reads them from there. */
const showTheme = () => { document.documentElement.dataset.theme = themeName() }

/** Call it before the first picture. */
export function startPreferences(): void {
  showTheme()
  system?.addEventListener('change', () => {
    showTheme()
    // The canvas has to read its colours again
    usePreferences.setState(preferences => ({ ...preferences }))
  })
}

export function prefer(changes: Partial<Preferences>): void {
  const next = { ...usePreferences.getState(), ...changes }
  // Before the others hear of it, because the canvas reads the colours from the page
  if (changes.theme) document.documentElement.dataset.theme = changes.theme === 'system' ? (system?.matches ? 'light' : 'dark') : changes.theme
  usePreferences.setState(next)
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch { /* See `stored` */ }
}

export const upAxis = () => usePreferences.getState().upAxis

/** The next colour for a new thing, when a frame has this many already. */
export const nextColour = (count: number) => {
  const palette = PALETTES[usePreferences.getState().palette]
  return palette[count % palette.length]
}

const stillness = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
/** True when the system asks for less movement. */
export const wantsStillness = () => stillness?.matches ?? false
