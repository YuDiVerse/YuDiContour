const KEY = 'contour-asked-to-keep'
const AGAIN_MS = 7 * 24 * 3600 * 1000

/**
 * Asks the browser not to clean up our boards by itself, for example when the disk is full. Call it when there is work
 * to keep: Firefox asks the user. The others decide alone and can say yes later, so it asks again after a week.
 */
export async function askToKeep(now = Date.now()): Promise<void> {
  try {
    if (now - Number(localStorage.getItem(KEY)) < AGAIN_MS || await navigator.storage.persisted()) return
    localStorage.setItem(KEY, String(now))
    await navigator.storage.persist()
  } catch { /* An old browser, or one that blocks storage. The board is saved all the same */ }
}
