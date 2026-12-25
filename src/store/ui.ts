import { create } from 'zustand'
import type { BuilderName } from '../core/code/builders'
import { fits, TOUCH, WIDE } from './screen'
import { select } from './actions'

/** What of the interface is open. It belongs to this visit only. */

export type PanelTab = 'objects' | 'code' | 'properties' | 'assistant'
export type DialogName = 'settings' | 'shortcuts' | 'share' | 'search' | 'cloud' | 'versions' | 'assistant' | 'compare' | 'data'

interface Ui {
  isPanelOpen: boolean
  /** The panel has most of the window, and all of it on a small screen. */
  isLarge: boolean
  tab: PanelTab
  dialog: DialogName | null
  /** The form in the panel that is no builder, see `building.ts` for the others. */
  form: 'frame' | 'parameter' | null
  /** The user is drawing a frame on the board. */
  isDrawing: boolean
  /** Where the code editor shall go. A new object each time, so that the same line works twice. */
  goTo: { id: string; line: number } | null
  /** The next picture shows all frames, because nobody has looked around on this board yet. */
  fitsNext: boolean
  /** This is the page of a shared board. One looks around there and moves the sliders, and nothing else changes. */
  isViewer: boolean
  /** The form that opens as soon as the board has its size, because the user chose it on another page. */
  opensTool: BuilderName | null
}

/** On a phone the panel would take half of the board, so it waits there until it is needed. */
const isWide = () => fits(WIDE, true)

export const useUi = create<Ui>(() => ({ isPanelOpen: isWide(), isLarge: false, tab: 'objects', dialog: null, form: null, isDrawing: false, goTo: null, fitsNext: false, isViewer: false, opensTool: null }))

export const openPanel = (tab: PanelTab) => useUi.setState({ isPanelOpen: true, tab })
/** The panel shows the list next time. A form opens above a closed panel, and on a phone the picture has more room after it. */
export const showList = () => useUi.setState({ tab: 'objects' })
export const togglePanel = () => useUi.setState(({ isPanelOpen }) => ({ isPanelOpen: !isPanelOpen, isLarge: false }))
export const toggleLarge = () => useUi.setState(({ isLarge }) => ({ isLarge: !isLarge }))
/** With the keyboard of a phone open, a sheet below the board has no room for code. */
export const makeRoomToWrite = () => { if (!isWide() && fits(TOUCH) && !useUi.getState().isLarge) useUi.setState({ isLarge: true }) }
/** On a small screen the picture is behind a large panel, and whoever runs the code wants to see it. */
export function showPicture(): void {
  if (isWide() || !useUi.getState().isLarge) return
  useUi.setState({ isLarge: false })
  // Closes the keyboard
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
}
export const openDialog = (dialog: DialogName | null) => useUi.setState({ dialog })
/** The form for a new frame is there as long as the user can draw one. */
export const setDrawing = (isDrawing: boolean) => useUi.setState(({ form }) => ({ isDrawing, form: isDrawing ? 'frame' : form === 'frame' ? null : form }))
/** The panel shows the code of the selected frame, so the frame of the line is selected too. */
export function goToLine(id: string, line: number): void {
  select(id)
  useUi.setState({ isPanelOpen: true, tab: 'code', goTo: { id, line } })
}
