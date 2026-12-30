import { describe, expect, it } from 'vitest'
import { DOCUMENTED } from '../../src/core/code/drawing'
import { tryoutBoard, tryoutName } from '../../src/examples/tryouts'
import { navigate, pathOf, readPath, replaceRoute, routeNow, startRoutes, type Route } from '../../src/store/route'

describe('an address', () => {
  it.each<[string, Route]>([
    ['/', { page: 'home' }],
    ['/board/new', { page: 'board', id: null }],
    ['/board/4f1c-9', { page: 'board', id: '4f1c-9' }],
    ['/examples', { page: 'examples' }],
    ['/examples/', { page: 'examples' }],
    ['/examples/ripple', { page: 'example', name: 'ripple' }],
    ['/lessons', { page: 'lessons' }],
    ['/lessons/taylor', { page: 'lesson', name: 'taylor' }],
    ['/docs', { page: 'docs' }],
    ['/account', { page: 'account' }],
    ['/gallery', { page: 'gallery' }],
    ['/admin', { page: 'admin' }],
    ['/connect', { page: 'connect' }],
    ['/authorize', { page: 'authorize' }],
    ['/help', { page: 'help' }],
    ['/terms', { page: 'terms' }],
    ['/privacy', { page: 'privacy' }],
  ])('%s names a page, and the page gives the address', (path, route) => {
    expect(readPath(path)).toEqual(route)
    expect(readPath(pathOf(route))).toEqual(route)
  })

  it('of every tryout of the reference leads back to it, also for a method', () => {
    for (const { name } of DOCUMENTED) {
      const route = { page: 'example' as const, name: tryoutName(name) }
      expect(readPath(pathOf(route))).toEqual(route)
      expect(tryoutBoard(route.name)?.settings.name).toBe(`Trying ${name}`)
    }
  })

  it.each(['/board', '/board/a/b', '/board/%3Cscript%3E', '/docs/plot', '/other', `/board/${'a'.repeat(65)}`])('%s is no page', path => {
    expect(readPath(path)).toEqual({ page: 'missing' })
  })
})

it('changes the address, and follows the back button', async () => {
  startRoutes()
  replaceRoute({ page: 'home' })
  navigate({ page: 'docs' }, '#plot')
  expect([location.pathname, location.hash]).toEqual(['/docs', '#plot'])
  const back = new Promise(resolve => window.addEventListener('popstate', resolve, { once: true }))
  history.back()
  await back
  expect(routeNow()).toEqual({ page: 'home' })
})
