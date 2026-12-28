import { nextClick, useBuilding } from '../../store/building'
import { TOUCH } from '../../store/screen'
import { useMedia } from './useMedia'

/** What the next click of a new object does. Null when no form waits for one. */
export function useClickText(): string | null {
  const click = useBuilding(({ building }) => building && nextClick(building))
  const isTouch = useMedia(TOUCH)
  return click && `${isTouch ? 'Tap' : 'Click'} ${click}.`
}
