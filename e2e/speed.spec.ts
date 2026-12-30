import { chromium, expect, test } from '@playwright/test'

/** The first visit, with an empty cache, on the network that the browser tools call "Fast 4G". */

const FAST_4G = { offline: false, latency: 165, downloadThroughput: (9_000_000 / 8) * 0.9, uploadThroughput: (1_500_000 / 8) * 0.9 }

test('can be used in less than two seconds on fast 4G, while Python still loads', async ({ baseURL }) => {
  const browser = await chromium.launch()
  try {
    const times: number[] = []
    // Other checks use the processor at the same time, and the test can press the button half a second late, so the best of three visits counts
    for (let visit = 0; visit < 3 && !(Math.min(...times) < 2000); visit++) {
      const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } })
      const page = await context.newPage()
      const client = await context.newCDPSession(page)
      await client.send('Network.enable')
      await client.send('Network.emulateNetworkConditions', FAST_4G)
      // The page itself says when the form had the focus. The test looks only now and then, and saw it a quarter of a second later
      await page.addInitScript(() => {
        document.addEventListener('focusin', ({ target }) => {
          if ((target as Element).closest('form')) document.documentElement.dataset.focusedAt ??= String(performance.timeOrigin + performance.now())
        })
      })
      const started = Date.now()
      await page.goto('/board/new', { waitUntil: 'commit' })
      await page.getByRole('button', { name: 'A function' }).click()
      await expect(page.getByRole('form').getByRole('textbox').first()).toBeFocused()
      times.push(Math.round(Number(await page.locator('html').getAttribute('data-focused-at')) - started))
      expect(times.at(-1)).toBeGreaterThan(500)
      await expect(page.getByText('Loading Python')).toBeVisible()
      await context.close()
    }
    expect(Math.min(...times), `all visits: ${times.join(', ')} ms`).toBeLessThan(2000)
  } finally {
    await browser.close()
  }
})
