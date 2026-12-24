import { create } from 'zustand'
import { removePicture, storePicture } from '../storage/boards'
import { cloudPictured } from './cloud'
import { isBoardPage, routeNow, useRoute } from './route'
import { currentBoard, useApp } from './state'

/** Takes the pictures of the boards for the list of them. They are extra: without one, the list shows a sign in its place. */

/** After the last change. Every picture is drawn twice, so not each step of a slider gets one. */
const CALM_MS = 3000

/** The board that changed after its last picture. */
let waiting: string | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let isTaking = false

/** How often the picture of a board was taken in this visit, so that the list shows the newest one. */
export const usePictures = create<Record<string, number>>(() => ({}))

const isOnBoard = () => isBoardPage(routeNow().page)

/** Call it when a board was saved. */
export function pictureSoon(id: string): void {
  waiting = id
  clearTimeout(timer)
  // On another page the list may be there already
  timer = setTimeout(() => void take(), isOnBoard() ? CALM_MS : 0)
}

async function take(): Promise<void> {
  const id = waiting
  const { trialId, runs, history: { board } } = useApp.getState()
  if (id === null || isTaking) return
  if (board.id !== id) {
    waiting = null
    return
  }
  // The open form and the code change the picture again
  if (isOnBoard() && (trialId !== null || Object.values(runs).some(({ status }) => status === 'working'))) return pictureSoon(id)
  waiting = null
  isTaking = true
  try {
    const { makeCards } = await import('../export/picture')
    const cards = await makeCards()
    // Another board can be open by now
    if (currentBoard().id !== id) return
    if (cards) {
      await storePicture({ id, ...cards, stamp: null, takenAt: Date.now() })
      cloudPictured(id)
    }
    // The old picture would show frames that are gone
    else await removePicture(id)
    usePictures.setState(taken => ({ [id]: (taken[id] ?? 0) + 1 }))
  } catch (error) {
    console.error('[pictures]', error)
  } finally {
    isTaking = false
  }
  if (waiting !== null) pictureSoon(waiting)
}

/** Who leaves a board sees its new picture in the list. */
export const startPictures = () => useRoute.subscribe(() => {
  if (waiting !== null && !isOnBoard()) pictureSoon(waiting)
})
