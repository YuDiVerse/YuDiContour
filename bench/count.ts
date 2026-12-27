import type { Page } from '@playwright/test'

/** Counts the answers of Python, and the points in them. */
interface Counts { results: number; points: number }
type Counting = typeof globalThis & Counts

/** Runs in the page, before the app. */
export function countResults() {
  const page = globalThis as Counting
  page.results = page.points = 0
  const Original = MessageChannel
  globalThis.MessageChannel = class extends Original {
    constructor() {
      super()
      this.port1.addEventListener('message', ({ data }) => {
        if (data?.type !== 'result') return
        page.results++
        // A text counts as one point
        for (const { type, points, positions, dimension = 3 } of data.scene) page.points += type === 'formula' || type === 'text' ? 1 : (points ?? positions ?? []).length / dimension
      })
    }
  }
}

export const resultsOf = (page: Page): Promise<Counts> =>
  page.evaluate(() => ({ results: (globalThis as Counting).results, points: (globalThis as Counting).points }))
