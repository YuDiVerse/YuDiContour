import { create } from 'zustand'
import type { BuilderName } from '../core/code/builders'
import { fits, TOUCH, WIDE } from './screen'

/** What of the interface is open. It belongs to this visit only. */

export type PanelTab = 'objects' | 'code' | 'properties' | 'assistant'
export type DialogName = 'settings' | 'shortcuts' | 'share' | 'search' | 'cloud' | 'versions' | 'assistant' | 'compare' | 'data' | 'room'

interface Ui {
  isPanelOpen: boolean
  /** The panel has most of the window, and all of it on a small screen. */
  isLarge: boolean
  tab: PanelTab
  dialog: DialogName | null
  /** The form in the panel that is no builder, see `building.ts` for the others. */
  form: 'frame' | 'parameter' | 'animate' | null
  /** On a small screen: the form waits as one line of text while the user moves something in the picture. */
  isAsking: boolean
  /** The user is drawing a frame on the board. */
  isDrawing: boolean
  /** Where the code editor shall go. A new object each time, so that the same line works twice. */
  goTo: { id: string; line: number } | null
  /** The next picture shows all frames, because nobody has looked around on this board yet. */
  fitsNext: boolean
  /**
   * One looks around, moves the sliders and goes through the steps, and nothing else changes: on the page of a shared board, and
   * in a lesson or an example when there is no room for a board of one's own, see `session.ts`.
   */
  isViewer: boolean
  /** The page of a shared board has no panel. */
  hasPanel: boolean
  /** The form that opens as soon as the board has its size, because the user chose it on another page. */
  opensTool: BuilderName | null
}

/** On a phone the panel would take half of the board, so it waits there until it is needed. */
const isWide = () => fits(WIDE, true)

export const useUi = create<Ui>(() => ({ isPanelOpen: isWide(), isLarge: false, tab: 'objects', dialog: null, form: null, isAsking: false, isDrawing: false, goTo: null, fitsNext: false, isViewer: false, hasPanel: true, opensTool: null }))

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
/** Whether the open board can be changed. If not, a window says what helps. Ask before every change of the board. */
export function mayChange(): boolean {
  const { isViewer } = useUi.getState()
  if (isViewer) openDialog('room')
  return !isViewer
}
