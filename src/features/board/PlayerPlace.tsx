import { Suspense } from 'react'
import { usePlaying } from '../../store/clock'
import { hasPlayer } from '../../store/playing'
import { useApp } from '../../store/state'
import { lazyPart } from '../../ui/lazyPart'

const Player = lazyPart('player', () => import('./Player'))

/** The player below the board. It loads with the first animation. */
export default function PlayerPlace() {
  const isShown = [useApp(hasPlayer), usePlaying(state => state.isComing)].includes(true)
  return isShown && <Suspense fallback={null}><Player /></Suspense>
}
