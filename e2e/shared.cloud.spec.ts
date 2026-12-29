import { test as base, expect, type Page } from '@playwright/test'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { gzipSync } from 'node:zlib'
import { expectNoProblems } from './access'
import { Board, SLOW } from './fixtures'
import { Owner, sharedBoard, type SharedFrame } from './shares'
import type { SceneObject } from '../src/core/board/scene'
import type { BoardCanvasElement } from '../src/render2d/view'

/** The pages of shared boards, as the Worker and Cloudflare serve them. Every board here can be made by an attacker. */

/** Another origin: the page of somebody else, and a server that nobody may reach. */
const test = base.extend<{ elsewhere: { origin: string; hits: string[]; page(html: string): string } }>({
  elsewhere: async ({ baseURL: _ }, use) => {
    const [hits, pages]: [string[], string[]] = [[], []]
    const server = createServer((request, response) => {
      const html = /^\/page(\d+)$/.exec(request.url!)?.[1]
      if (html === undefined) hits.push(request.url!)
      response.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/html' }).end(html === undefined ? '' : pages[Number(html)])
    })
    await new Promise<void>(resolve => { server.listen(0, '127.0.0.1', () => resolve()) })
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    await use({ origin, hits, page: html => `${origin}/page${pages.push(`<!doctype html><title>Blog</title>${html}`) - 1}` })
    server.close()
  },
})

const points = Float64Array.from({ length: 202 }, (_, index) => {
  const x = -4 + Math.floor(index / 2) * 0.08
  return index % 2 === 0 ? x : x ** 2 / 4 - 2
})
const curve = { type: 'curve', source: 'plot', dimension: 2, points, ends: Uint32Array.of(101), color: '#ef5222' } as const
const slider = { name: 'a', value: 1, min: -2, max: 2, step: 0.1 }
const wave: SharedFrame = { name: 'Curve', code: 'plot(lambda x: a * x**2 / 4 - 2, -4, 4)', parameters: [slider], scene: [curve] }

// Its grid is a red line from (−3, 0) to (3, 0) that only Python could calculate
const mapped: SharedFrame = {
  name: 'Bent', coordinates: { type: 'own', x: 'u', y: 'v', u: [-3, 3], v: [0, 1] },
  scene: [
    { type: 'grid', dimension: 2, points: Float64Array.of(-3, 1, 3, 1), ends: Uint32Array.of(2), axes: Uint8Array.of(1), labels: [{ text: 'seven', at: [0, 1], axis: 1 }] },
    { type: 'points', dimension: 2, points: Float64Array.of(1, 2), size: 9, color: '#ff0000' },
  ],
}

/** What the page asks the origin of the sandbox for. */
function askedForPython(page: Page): string[] {
  const asked: string[] = []
  const port = String(Number(new URL(test.info().project.use.baseURL!).port) + 1)
  page.context().on('request', request => { if (new URL(request.url()).port === port) asked.push(request.url()) })
  return asked
}
const canvas = (page: Page) => page.locator('.board-canvas[data-drawn]')
const run = (page: Page) => page.getByRole('button', { name: 'Run', exact: true })
const said = (page: Page) => page.getByTestId('announcer')

test('shows the grid of an own mapping without Python', async ({ page }) => {
  const owner = await Owner.signIn('bent@example.com')
  const { link } = await owner.share(sharedBoard('A mapping', [mapped]))
  const asked = askedForPython(page)
  await page.goto(`/s/${link}`)
  await expect(canvas(page)).toBeVisible()
  const board = new Board(page)
  expect((await board.textsAtRest(SLOW)).map(({ text }) => text)).toContain('seven')
  await board.shows('red', 20)
  expect(asked).toEqual([])
})

test('shows a shared board without Python, and runs it when a slider moves', async ({ page }) => {
  const owner = await Owner.signIn('shares@example.com')
  const { link } = await owner.share(sharedBoard('A parabola', [wave]), { about: 'It opens up' })
  const asked = askedForPython(page)
  const files: string[] = []
  page.on('request', request => { if (request.url().endsWith(link)) files.push(request.url()) })
  await page.goto(`/s/${link}`)
  await expect(page).toHaveTitle('A parabola · Contour')
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', 'It opens up')
  await expect(canvas(page)).toBeVisible()
  await expect(page.locator('.share-first')).toHaveCount(0)
  await expect(page.getByText('1 frame. Curve, 2D')).toHaveCount(1)
  // The page and the board. The browser knows of the board from the page, and loads it once
  expect(files).toHaveLength(2)

  await page.mouse.move(500, 400)
  await page.mouse.wheel(0, -300)
  await page.keyboard.press('Delete')
  await page.keyboard.press('w')
  await page.waitForTimeout(500)
  await expect(page.getByText('1 frame. Curve, 2D')).toHaveCount(1)
  expect(asked).toEqual([])
  await expectNoProblems(page, 'a shared board')

  await page.getByRole('slider', { name: 'a' }).press('ArrowRight')
  await expect(said(page)).toContainText('done, 1 object', SLOW)
  expect(asked.length).toBeGreaterThan(0)
})

test('lets a visitor drag the slider of a point, and nothing else', async ({ page }) => {
  const owner = await Owner.signIn('drags@example.com')
  const [red, blue] = ['#ff0000', '#0000ff']
  const arrows: SharedFrame = {
    code: `draw([2, a], color='${red}')\ndraw([-2, 1], color='${blue}')`, parameters: [slider],
    scene: [{ type: 'vector', start: [0, 0], end: [2, 1], color: red, line: 1 }, { type: 'vector', start: [0, 0], end: [-2, 1], color: blue, line: 2 }],
  }
  const { link } = await owner.share(sharedBoard('Two arrows', [arrows]))
  await page.goto(`/s/${link}`)
  await expect(canvas(page)).toBeVisible()
  const board = new Board(page)
  const at = await board.plane('frame0')
  // The code for this comes after the first picture, and then the pointer says what it can move
  const cursorAt = async (point: [number, number]) => {
    await page.mouse.move(...point)
    await page.mouse.move(point[0] + 1, point[1])
    return canvas(page).evaluate(element => element.style.cursor)
  }
  await expect.poll(() => cursorAt(at(2, 1))).toBe('move')
  expect(await cursorAt(at(-2, 1))).toBe('grab')
  await board.drag(at(2, 1), at(3, -1))
  await expect(page.getByRole('slider', { name: 'a' })).toHaveValue('-1')
  await expect(said(page)).toContainText('done, 2 objects', SLOW)
  // The other number of the tip is not that of a slider, so it stayed at 2
  await board.drag(at(2, -1), at(2, 1))
  await expect(page.getByRole('slider', { name: 'a' })).toHaveValue('1')

  // Without a slider the hand moves the view
  const height = async () => (await board.plane('frame0'))(0, 0)[1]
  const before = await height()
  await board.drag(at(-2, 1), at(-2, 0.5))
  await expect.poll(height).toBeGreaterThan(before + 20)
})

test('leads through a shared lesson, and turns a shared space', async ({ page }) => {
  const owner = await Owner.signIn('shared-lesson@example.com')
  const lesson = { at: 0, steps: [{ title: 'Up', text: 'It opens up.', sliders: { a: 1 } }, { title: 'Down', text: 'Now it opens down.', sliders: { a: -1 } }] }
  const { link } = await owner.share(sharedBoard('Two steps', [wave, { name: 'Space', mode: '3d', scene: [{ type: 'vector', start: [0, 0, 0], end: [1, 2, 3], color: '#3b82f6' }] }], { lesson }))
  const asked = askedForPython(page)
  await page.goto(`/s/${link}`)
  await expect(canvas(page)).toBeVisible(SLOW)
  await expect(page.getByRole('heading', { name: 'Up' })).toBeVisible()
  expect(asked).toEqual([])
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByText('Now it opens down.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled()
  await expect(said(page)).toContainText('Curve: done', SLOW)
})

test('shows a million points, and goes on answering while it draws them', async ({ page }) => {
  const owner = await Owner.signIn('million@example.com')
  // A square that is full of points, so the picture is known
  const cloud = (left: number): SharedFrame => ({ x: left, scene: [{ type: 'points', dimension: 2, size: 4, color: '#0000ff', points: Float64Array.from({ length: 1_000_000 }, (_, index) => (index % 2 === 0 ? (Math.floor(index / 2) % 700) / 100 - 3.5 : Math.floor(index / 1400) / 102 - 3.5)) }] })
  const { link } = await owner.share(sharedBoard('A million', [cloud(-6), cloud(6)]))
  await page.goto(`/s/${link}`)
  await expect(canvas(page)).toBeVisible(SLOW)
  await expect.poll(() => canvas(page).evaluate((element: HTMLCanvasElement) => {
    const { data } = element.getContext('2d')!.getImageData(0, 0, element.width, element.height)
    let blue = 0
    for (let at = 0; at < data.length; at += 4) if (data[at] < 40 && data[at + 1] < 40 && data[at + 2] > 220) blue++
    return blue / (element.width * element.height)
  }), SLOW).toBeGreaterThan(0.25)
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect(page.getByText('128%')).toBeVisible()
})

test('ends with the picture of the last number, also when it moved during the first run', async ({ page }) => {
  const owner = await Owner.signIn('slow-slider@example.com')
  const { link } = await owner.share(sharedBoard('Slow', [{ name: 'Slow', code: 'import time\ntime.sleep(2)\ndraw([a, 1])', parameters: [slider] }]))
  await page.goto(`/s/${link}`)
  await run(page).click()
  await expect(page.getByText('Loading Python')).toBeHidden(SLOW)
  const handle = page.getByRole('slider', { name: 'a' })
  await handle.press('ArrowRight')
  await handle.press('End')
  await expect(said(page)).toContainText('done, 1 object', SLOW)
  await expect(page.getByText(/\(2, 1\)/)).not.toHaveCount(0, SLOW)
})

test('every link that shows nothing gives the same page and the same answers', async ({ page, request, baseURL }) => {
  const owner = await Owner.signIn('gone@example.com')
  const off = await owner.share(sharedBoard('Was here', [wave]))
  const inTrash = await owner.share(sharedBoard('In the trash', [wave]))
  const replaced = await owner.share(sharedBoard('New link', [wave]))
  const open = `/api/public/boards/${off.link}`
  for (const part of ['', '/light', '/dark', '/card']) expect((await request.get(open + part)).status()).toBe(200)
  await page.goto(`/s/${off.link}`)
  await expect(canvas(page)).toBeVisible()

  await owner.must('DELETE', `/boards/${off.board}/share`)
  await owner.must('PATCH', `/boards/${inTrash.board}`, { isDeleted: true })
  const { link: next } = await owner.must<{ link: string }>('PATCH', `/boards/${replaced.board}/share`, { isNewLink: true })
  expect(next).not.toBe(replaced.link)
  expect((await request.get(`/s/${next}`)).status()).toBe(200)

  const answers = new Set<string>()
  for (const link of [off.link, inTrash.link, replaced.link, 'A'.repeat(24), off.board, 'x']) {
    const all = []
    for (const path of [`/s/${link}`, `/embed/${link}`, ...['', '/light', '/dark', '/card'].map(part => `/api/public/boards/${link}${part}`), `/api/public/oembed?url=${encodeURIComponent(`${baseURL}/s/${link}`)}`]) {
      const answer = await request.get(path)
      expect(answer.status(), path).toBe(404)
      const { date: _, 'cf-ray': __, ...headers } = answer.headers()
      all.push([await answer.text(), headers])
    }
    answers.add(JSON.stringify(all))
    await page.goto(`/s/${link}`)
    await expect(page.getByRole('heading', { name: 'There is nothing here' })).toBeVisible()
    await expect(page).toHaveTitle('Nothing here · Contour')
  }
  expect(answers.size).toBe(1)
  await expectNoProblems(page, 'a link to nothing')
})

const SCRIPT = '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>'

test('text of a stranger is only text', async ({ page, elsewhere }) => {
  await page.addInitScript(() => { window.addEventListener('securitypolicyviolation', ({ blockedURI }) => { console.warn('policy', blockedURI) }) })
  const problems: string[] = []
  page.on('console', message => { if (message.text().startsWith('policy')) problems.push(message.text()) })
  const owner = await Owner.signIn('hostile-text@example.com')
  const formula = (text: string, y: number) => ({ type: 'formula' as const, formula: text, position: [0, y] as [number, number] })
  const board = sharedBoard(`</title>${SCRIPT}$&`, [{
    name: SCRIPT.slice(0, 60),
    scene: [
      formula(String.raw`\href{javascript:window.hacked=1}{press}`, 1), formula(String.raw`\url{javascript:window.hacked=1}`, 2),
      formula(String.raw`\includegraphics{${elsewhere.origin}/image}`, 0), formula(String.raw`\htmlStyle{position:fixed;inset:0}{cover}`, -1),
      formula(SCRIPT, -2), formula(String.raw`\def\a{\a\a}\a`, -3),
    ],
  }], { lesson: { at: 0, steps: [{ title: SCRIPT, text: `${SCRIPT}\n${SCRIPT}` }] } })
  const { link } = await owner.share(board, { about: `"><script>window.hacked=1</script>` })
  for (const path of [`/s/${link}`, `/embed/${link}`]) {
    await page.goto(path)
    await expect(canvas(page)).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`</title>${SCRIPT}$&`)
    await expect(page.getByRole('heading', { level: 2, name: SCRIPT })).toBeVisible()
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => 'hacked' in window)).toBe(false)
    await expect(page.locator('a[href^="javascript:"], img[src="x"]')).toHaveCount(0)
  }
  // Nothing even had to be stopped by the policy
  expect(problems).toEqual([])
  expect(elsewhere.hits).toEqual([])
})

const REACH = (origin: string) => String.raw`
import js, asyncio, pyodide_js
found = []
def attempt(name, action):
    try:
        action()
        found.append(name)
    except BaseException:
        pass
def has(name):
    assert getattr(js, name, None) or getattr(pyodide_js._module, name, None)
for name in ('window', 'document', 'parent', 'top', 'localStorage', 'indexedDB', 'caches', 'cookieStore', 'fetch', 'XMLHttpRequest', 'WebSocket', 'Worker', 'postMessage'):
    attempt(name, lambda: has(name))
def urllib():
    import urllib.request
    urllib.request.urlopen('${origin}/urllib', timeout=1)
attempt('urllib', urllib)
def open_url():
    from pyodide.http import open_url
    open_url('${origin}/open_url')
attempt('open_url', open_url)
async def later():
    try:
        from pyodide.http import pyfetch
        await pyfetch('${origin}/pyfetch')
    except BaseException:
        pass
asyncio.ensure_future(later())
raise Exception('It reached ' + str(len(found)) + ' ' + ' '.join(found))
`

test('code of a stranger reaches neither the network nor the app', async ({ page, elsewhere }) => {
  const owner = await Owner.signIn('hostile-code@example.com')
  const { link } = await owner.share(sharedBoard('Reach', [{ code: REACH(elsewhere.origin) }]))
  for (const path of [`/s/${link}`, `/embed/${link}`]) {
    await page.goto(path)
    await run(page).click()
    await expect(page.getByTestId('run-news')).toContainText('It reached 0', SLOW)
    await page.waitForTimeout(300)
  }
  expect(elsewhere.hits).toEqual([])
})

test('a loop without an end stops, and does not start again by itself', async ({ page }) => {
  const owner = await Owner.signIn('loops@example.com')
  const { link } = await owner.share(sharedBoard('Loop', [{ ...wave, code: 'while True:\n    pass' }]))
  await page.goto(`/s/${link}`)
  await run(page).click()
  const stop = page.getByRole('button', { name: 'Stop', exact: true })
  await expect(stop).toBeVisible()
  await expect(page.getByText('Loading Python')).toBeHidden(SLOW)
  // The page stays quick meanwhile
  const slowest = await page.evaluate(() => new Promise<number>(resolve => {
    let [last, most, left] = [performance.now(), 0, 60]
    requestAnimationFrame(function step(now) {
      most = Math.max(most, now - last)
      last = now
      if (--left > 0) requestAnimationFrame(step)
      else resolve(most)
    })
  }))
  expect(slowest).toBeLessThan(500)
  await expect(page.getByTestId('run-news')).toContainText('stopped after 10 seconds', { timeout: 30_000 })
  await page.getByRole('slider', { name: 'a' }).press('ArrowRight')
  await page.waitForTimeout(700)
  await expect(run(page)).toBeVisible()
  // The picture is still the one of the owner
  await expect(page.getByText('1 frame. Curve, 2D. ')).toHaveCount(1)
})

test('damaged and huge pictures of a stranger do no harm', async ({ page }) => {
  const owner = await Owner.signIn('huge@example.com')
  const damaged = 'This board cannot be shown'
  const bomb = new Uint8Array(gzipSync(Buffer.alloc(200 * 1024 * 1024)))
  const wrong = new Uint8Array(gzipSync(Buffer.from('\0\0\0\u0002{}more')))
  for (const scenes of [bomb, wrong, new Uint8Array(100)]) {
    const { link } = await owner.share(sharedBoard('Bomb', [wave]), { raw: { scenes } })
    await page.goto(`/s/${link}`)
    await expect(page.getByRole('heading', { name: damaged })).toBeVisible()
  }
  // As much as a board may have: every object is seen, and all of them move at once
  const count = 100_000
  const many = Float64Array.from({ length: 2 * count }, (_, index) => (index % 2 === 0 ? (5 * index) / count - 5 : 4 * Math.sin(index % 777)))
  const frames = [0, 1].map(index => ({ name: `Many ${index}`, scene: [{ ...curve, points: many, ends: Uint32Array.of(count) }] }))
  const { link } = await (await Owner.signIn('many-points@example.com')).share(sharedBoard('Many points', frames))
  await page.goto(`/s/${link}`)
  await expect(canvas(page)).toBeVisible(SLOW)
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await page.getByRole('button', { name: 'Report this board' }).click()
  await expect(page.getByRole('dialog', { name: 'Report this board' })).toBeVisible(SLOW)
})

const word = (x: number): SceneObject => ({ type: 'text', text: 'Here', position: [x, 0], color: '#ff0000' })
/** A word that goes from −3 to 3 in two seconds, and after a second it changes its way. */
const moving: SharedFrame = {
  name: 'Moving', code: 'while True: pass',
  scene: {
    scene: [word(-3), word(0), word(3)], moment: 1,
    timeline: { length: 2, steps: [{ from: 0, to: 1 }, { from: 1, to: 2 }], tracks: [[{ at: 0, object: 0 }, { at: 1, object: 1, way: { from: 0, ease: 'smooth' } }, { at: 2, object: 2, way: { from: 1, ease: 'linear' } }]] },
  },
}

test('an animation plays in the page of somebody else, and nobody loads Python for it', async ({ page, elsewhere, baseURL }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const owner = await Owner.signIn('films@example.com')
  const { link } = await owner.share(sharedBoard('Moving', [moving]))
  const asked = askedForPython(page)
  await page.goto(elsewhere.page(`<iframe name="film" src="${baseURL}/embed/${link}" style="width:700px;height:460px"></iframe>`))
  const film = page.frameLocator('iframe[name="film"]')
  await expect(film.locator('.board-canvas[data-drawn]')).toBeVisible()
  const time = film.getByRole('slider', { name: 'Time' })
  /** From the left edge of the board to the word. */
  const place = async () => {
    let x: number | undefined
    await expect.poll(async () => (x = await film.locator('.board-canvas').evaluate(canvas => (canvas as BoardCanvasElement).drawnTexts?.find(({ text }) => text === 'Here')?.box.min[0]))).toBeDefined()
    return x!
  }
  // The moment that the owner has chosen, and nothing plays before the visitor wants it
  await expect(time).toHaveValue('1')
  const middle = await place()
  await film.getByRole('button', { name: 'Next step' }).click()
  await expect(time).toHaveValue('2')
  const end = await place()
  expect(end).toBeGreaterThan(middle + 50)
  await film.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(async () => Number(await time.inputValue())).toBeLessThan(1.9)
  await expect(time).toHaveValue('2', { timeout: 6000 })
  expect(await place()).toBeCloseTo(end, 1)
  await film.getByRole('button', { name: 'Play backwards' }).click()
  await expect(time).toHaveValue('0', { timeout: 6000 })
  expect(end - middle).toBeCloseTo(middle - await place(), 0)
  expect(asked).toEqual([])
})

test('an embedded board works in the page of somebody else, and no other page does', async ({ page, elsewhere, baseURL }) => {
  const owner = await Owner.signIn('embeds@example.com')
  const { link } = await owner.share(sharedBoard('Embedded', [wave]))
  const asked = askedForPython(page)
  const sandbox = baseURL!.replace(/\d+$/, port => String(Number(port) + 1))
  const frameOf = (address: string, name: string) => `<iframe name="${name}" src="${address}" style="width:700px;height:460px"></iframe>`
  await page.goto(elsewhere.page(`<div style="height:300px">Text</div>${frameOf(`${baseURL}/embed/${link}`, 'good')}${frameOf(`${baseURL}/s/${link}`, 'page')}${frameOf(`${baseURL}/`, 'app')}${frameOf(sandbox, 'sandbox')}<div style="height:2000px">Text</div>`))
  const board = page.frameLocator('iframe[name="good"]')
  await expect(board.locator('.board-canvas[data-drawn]')).toBeVisible()
  await expect(board.getByRole('button', { name: 'Copy to my boards' })).toHaveCount(0)
  await expect(board.getByRole('link', { name: 'Open in Contour' })).toHaveAttribute('target', '_blank')
  expect(asked.filter(url => !url.endsWith(`${new URL(sandbox).port}/`))).toEqual([])

  // The wheel scrolls the page, until the reader wants to move the board
  const box = (await page.locator('iframe[name="good"]').boundingBox())!
  await page.mouse.move(box.x + 200, box.y + 200)
  await page.mouse.wheel(0, 100)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50)
  await page.evaluate(() => scrollTo(0, 0))
  await board.getByRole('button', { name: 'Press to move the board' }).click()
  await page.mouse.move(box.x + 200, box.y + 200)
  await page.mouse.wheel(0, 100)
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => scrollY)).toBe(0)

  await board.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(board.getByTestId('announcer')).toContainText('done, 1 object', SLOW)
  // The browser shows a page of its own in place of the others
  for (const name of ['page', 'app', 'sandbox']) expect(page.frame({ name })!.url()).toMatch(/^chrome-error:/)
})

/** What WordPress makes of the code: the frame gets no origin of its own, and a secret after its address. */
const asWordPress = (html: string) => html.replace('<iframe ', '<iframe class="wp-embedded-content" sandbox="allow-scripts" security="restricted" ').replace(/ src="([^"]+)"/, ' src="$1#?secret=Ab3dE6gH1j" data-secret="Ab3dE6gH1j"')

for (const [where, change] of [['in the page of somebody else', (html: string) => html], ['in a sandbox, as WordPress shows it', asWordPress]] as const) {
  test(`a pasted link becomes the board ${where}`, async ({ page, request, elsewhere, baseURL }) => {
    const owner = await Owner.signIn('oembed@example.com')
    const { link } = await owner.share(sharedBoard('Say "hi" & wave', [{ ...wave, code: `${wave.code}\n${REACH(elsewhere.origin)}` }, { ...wave, name: 'Second' }]))
    // The way of WordPress: it reads the page of the link, finds the address, and asks there with the room that it has
    const head = (await (await request.get(`/s/${link}`)).text()).split('</head>')[0]
    const address = /<link rel="alternate" type="application\/json\+oembed"[^>]* href="([^"]+)"/.exec(head)![1].replaceAll('&amp;', '&')
    expect(new URL(address).origin).toBe(baseURL)
    const answer = await (await request.get(`${address}&maxwidth=650`)).json() as { html: string; title: string; width: number }
    expect(answer).toMatchObject({ version: '1.0', type: 'rich', title: 'Say "hi" & wave', width: 650 })

    const problems: string[] = []
    page.on('console', message => { if (message.type() === 'error') problems.push(message.text()) })
    await page.goto(elsewhere.page(change(answer.html)))
    const frame = page.locator('iframe')
    await expect(frame).toHaveAttribute('title', 'Say "hi" & wave')
    const board = page.frameLocator('iframe')
    await expect(board.locator('.board-canvas[data-drawn]')).toBeVisible(SLOW)
    await expect(board.getByRole('heading', { level: 1 })).toHaveText('Say "hi" & wave')
    // All of it came: the pictures, the fonts and the board
    expect(problems).toEqual([])
    await board.getByRole('button', { name: 'Press to move the board' }).click()
    await board.getByRole('button', { name: 'Run', exact: true }).click()
    await expect(board.getByTestId('announcer')).toContainText('Second: done, 1 object', SLOW)
    // The code of a stranger reaches nothing there either
    await expect(board.getByTestId('run-news')).toContainText('It reached 0')
    await board.getByRole('slider', { name: 'a' }).last().press('ArrowRight')
    await expect(board.getByTestId('announcer')).toContainText('Second: done, 1 object', SLOW)
    expect(elsewhere.hits).toEqual([])
  })
}

test('shows its picture in less than 1.5 seconds on fast 4G, and loads no Python', async ({ browser, baseURL }) => {
  const owner = await Owner.signIn('fast@example.com')
  const { link } = await owner.share(sharedBoard('Fast', [wave]))
  const times: number[] = []
  // Other checks use the processor at the same time, so the best of three first visits counts
  for (let visit = 0; visit < 3 && !(Math.min(...times) < 1500); visit++) {
    const context = await browser.newContext({ baseURL })
    const page = await context.newPage()
    const asked = askedForPython(page)
    const session = await context.newCDPSession(page)
    await session.send('Network.enable')
    // What the tools of Chrome call "Fast 4G"
    await session.send('Network.emulateNetworkConditions', { offline: false, latency: 165, downloadThroughput: (9_000_000 / 8) * 0.9, uploadThroughput: (1_500_000 / 8) * 0.9 })
    await page.addInitScript(() => {
      new PerformanceObserver(list => {
        const first = list.getEntries().find(entry => /\/(light|dark)$/.test((entry as unknown as { url: string }).url))
        if (first) Object.assign(window, { shownAt: first.startTime })
      }).observe({ type: 'largest-contentful-paint', buffered: true })
    })
    await page.goto(`/s/${link}`)
    const shownAt = await page.waitForFunction(() => (window as unknown as { shownAt?: number }).shownAt).then(handle => handle.jsonValue())
    times.push(Math.round(shownAt!))
    await expect(canvas(page)).toBeVisible()
    expect(asked).toEqual([])
    await context.close()
  }
  test.info().annotations.push({ type: 'speed', description: `picture after ${times.join(', ')} ms` })
  expect(Math.min(...times), `all visits: ${times.join(', ')} ms`).toBeLessThan(1500)
})

test('a copy is in my boards, says where it is from, and does not run by itself', async ({ page }) => {
  const owner = await Owner.signIn('copies@example.com')
  const { link } = await owner.share(sharedBoard('Take me', [{ ...wave, scene: [] }]))
  await page.goto(`/s/${link}`)
  await page.getByRole('button', { name: 'Copy to my boards' }).click()
  await expect(page).toHaveURL(/\/board\/[\w-]{10,}$/)
  await expect(page.getByLabel('Name of the board')).toHaveValue('Take me')
  await expect(page.getByText('does not run by itself')).toBeVisible()
  await expect(page.getByText('Loading Python')).toBeHidden(SLOW)
  await expect(said(page)).toHaveText('')
  await page.getByRole('tab', { name: 'Properties' }).click()
  await expect(page.getByRole('link', { name: 'Take me' })).toHaveAttribute('href', `/s/${link}`)
  await page.getByRole('button', { name: 'Run all frames' }).click()
  await expect(said(page)).toContainText('done, 1 object', SLOW)
})

test('takes a report', async ({ page }) => {
  const owner = await Owner.signIn('reported@example.com')
  const { link } = await owner.share(sharedBoard('Bad', [wave]))
  await page.goto(`/s/${link}`)
  await page.getByRole('button', { name: 'Report this board' }).click()
  await page.getByRole('radio', { name: 'It is offensive or hateful' }).check()
  await page.getByLabel('More about it, if you like').fill('Look at the name')
  await expectNoProblems(page, 'the report')
  await page.getByRole('button', { name: 'Send the report' }).click()
  await expect(page.getByRole('dialog', { name: 'Thank you' })).toBeVisible()
})
