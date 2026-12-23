/**
 * True while the user has enlarged the page with a pinch. Browser zoom with Ctrl and plus does not
 * count. The board then leaves gestures to the browser. Otherwise a user who sees only the board
 * could not make the page smaller again.
 */
export function isPagePinched(): boolean {
  return (window.visualViewport?.scale ?? 1) > 1.01
}

export function onPagePinchChange(listener: () => void): () => void {
  window.visualViewport?.addEventListener('resize', listener)
  return () => window.visualViewport?.removeEventListener('resize', listener)
}
