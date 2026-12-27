import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect } from './fixtures'

/** Every rule of WCAG 2.2 A and AA that a program can check, and the advice of axe that is serious. */
export async function expectNoProblems(page: Page, where: string, without: string[] = []) {
  // A colour that is still changing has another contrast
  await page.evaluate(() => Promise.allSettled(document.getAnimations().filter(({ effect }) => Number.isFinite(effect?.getComputedTiming().endTime)).map(({ finished }) => finished)))
  const { violations } = await new AxeBuilder({ page }).disableRules(without).analyze()
  const problems = violations
    .filter(({ impact, tags }) => impact === 'serious' || impact === 'critical' || tags.some(tag => tag.startsWith('wcag')))
    .flatMap(({ id, nodes }) => nodes.slice(0, 3).map(({ target, failureSummary }) => `${where}: ${id} at ${target.join(' ')}: ${failureSummary}`))
  expect(problems).toEqual([])
}
