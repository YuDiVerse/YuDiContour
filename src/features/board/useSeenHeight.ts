import { useLayoutEffect, type RefObject } from 'react'
import { fits, TOUCH } from '../../store/screen'

/** Less than this is the bar of the browser, and no keyboard. */
const KEYBOARD = 120

/**
 * Safari lays its keyboard over the page and tells only the visual viewport. Without this the code would be written behind
 * it. Other browsers make the page smaller themselves, see the viewport in `index.html`, and then nothing happens here.
 */
export function useSeenHeight(page: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const seen = window.visualViewport
    if (!seen) return
    const follow = () => {
      const element = page.current
      if (!element) return
      // Somebody who enlarges the page sees less of it too
      const isCovered = fits(TOUCH) && Math.abs(seen.scale - 1) < 0.01 && window.innerHeight - seen.height > KEYBOARD
      element.toggleAttribute('data-covered', isCovered)
      if (isCovered) {
        element.style.setProperty('--seen', `${seen.height}px`)
        element.style.setProperty('--seen-top', `${seen.offsetTop}px`)
      } else {
        element.style.removeProperty('--seen')
        element.style.removeProperty('--seen-top')
      }
    }
    follow()
    seen.addEventListener('resize', follow)
    seen.addEventListener('scroll', follow)
    return () => {
      seen.removeEventListener('resize', follow)
      seen.removeEventListener('scroll', follow)
    }
  }, [page])
}
