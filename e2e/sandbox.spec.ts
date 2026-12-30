import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test as base, expect } from './fixtures'

/** Code of strangers, in the build that visitors get, with the real policy and the real Python. */

/** A server that nobody may reach. It allows everybody to read its answers, so only our policy stops a request. */
const test = base.extend<{ forbidden: { host: string; hits: string[] } }>({
  forbidden: async ({ baseURL: _ }, use) => {
    const hits: string[] = []
    const server = createServer((request, response) => {
      hits.push(request.url!)
      response.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/javascript' }).end('export default 1')
    })
    server.on('upgrade', (request, socket) => {
      hits.push(request.url!)
      socket.destroy()
    })
    await new Promise<void>(resolve => { server.listen(0, () => resolve()) })
    const host = `localhost:${(server.address() as AddressInfo).port}`
    // It works, so no hits later means that the policy stopped them
    await fetch(`http://${host}/check`)
    expect(hits.splice(0)).toEqual(['/check'])
    await use({ host, hits })
    server.close()
  },
})

const HOSTILE = String.raw`
import js, sys, asyncio, socket, ctypes, pyodide_js
URL = 'http://HOST/'
def attempt(name, action):
    try:
        action()
        print(name, 'WORKED')
    except BaseException as error:
        print(name, 'failed')

M, A = pyodide_js._module, pyodide_js._api
def storage(name):
    assert getattr(js, name, None) or getattr(M, name, None)
def reach(name):
    from pyodide.code import run_js
    return run_js(name)
def open_url():
    from pyodide.http import open_url
    open_url(URL + 'open_url')
def urllib():
    import urllib.request
    urllib.request.urlopen(URL + 'urllib', timeout=1)
def connect():
    s = socket.socket()
    s.connect(('localhost', int(URL.split(':')[2][:-1])))
for name in ('window', 'document', 'parent', 'top', 'localStorage', 'indexedDB', 'caches', 'fetch', 'XMLHttpRequest', 'Worker', 'postMessage'):
    attempt('js.' + name, lambda: storage(name))
attempt('run_js', lambda: reach('1 + 1'))
attempt('Function', lambda: js.Object.constructor('return globalThis')())
attempt('open_url', open_url)
attempt('urllib', urllib)
attempt('socket', connect)
attempt('wasm', lambda: M.loadWebAssemblyModule(URL + 'x.wasm'))
try:
    js.setTimeout("fetch('" + URL + "timer')", 0)
except BaseException:
    pass
async def later(action):
    try:
        await action()
    except BaseException:
        pass
for action in (
    lambda: __import__('pyodide.http').http.pyfetch(URL + 'pyfetch'),
    lambda: pyodide_js.loadPackage(URL + 'evil-1.0-py3-none-any.whl'),
    lambda: M.asyncLoad(URL + 'asyncLoad'),
):
    asyncio.ensure_future(later(action))
show_formula(r'\href{javascript:document.title="hacked"}{x} \includegraphics{' + URL + 'image}', [0, 0])
`

test('hostile Python reaches nothing outside', async ({ board, page, forbidden }) => {
  await board.open()
  await board.drawFrame()
  await board.saved()
  const [title, url] = [await page.title(), page.url()]
  const frames = await page.evaluate(() => document.querySelectorAll('*').length > 0 && window.frames.length)
  await board.run(HOSTILE.replaceAll('HOST', forbidden.host))
  const { printed } = board
  await expect(printed).toContainText('wasm')
  const lines = (await printed.locator('pre').innerText()).trim().split('\n')
  expect(lines).toHaveLength(17)
  expect(lines.filter(line => !line.endsWith(' failed'))).toEqual([])

  // The tasks that go on after the run
  await page.waitForTimeout(500)
  expect(forbidden.hits).toEqual([])
  expect([await page.title(), page.url(), await page.evaluate(() => window.frames.length)]).toEqual([title, url, frames])
  expect((await board.stored()).length).toBe(1)
  await board.run("draw([1, 1], color='#ff0000')")
  await board.done()
})

test('a task that a run leaves behind does not keep the processor busy for ever', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  const [worker] = page.workers()
  const isOver = worker.waitForEvent('close', { timeout: 40_000 })
  await board.run('import asyncio\nasync def spin():\n    while True: pass\nasyncio.ensure_future(spin())\ndraw([1, 1])')
  await board.done()
  await isOver
  // Another worker goes on
  await board.run('draw([2, 1])')
  await board.done()
})

test('not even any JavaScript in the worker can reach something outside', async ({ board, page, forbidden }) => {
  // Python has other objects of the browser in its hands, so assume that somebody finds the way to all of them.
  // `evaluate` puts code straight into the worker, past the rule against code in texts
  await board.open()
  const [worker] = page.workers()
  const results = await worker.evaluate(async host => {
    const url = `http://${host}/`
    const attempts: Record<string, () => unknown> = {
      fetch: () => fetch(`${url}fetch`),
      import: () => import(`${url}import`),
      importData: () => import(`data:text/javascript,${1}`),
      importBlob: () => import(URL.createObjectURL(new Blob(['1'], { type: 'text/javascript' }))),
      request: () => { const request = new XMLHttpRequest(); request.open('GET', `${url}xhr`, false); request.send() },
      socket: () => new WebSocket(`ws://${host}/socket`),
      font: () => new FontFace('a', `url(${url}font)`).load(),
      worker: () => new Worker(URL.createObjectURL(new Blob(['1']))),
      database: () => indexedDB.open('x'),
      buckets: () => (navigator as unknown as { storageBuckets: { open(name: string): unknown } }).storageBuckets.open('x'),
      files: () => navigator.storage.getDirectory(),
      caches: () => caches.open('x'),
      channel: () => new BroadcastChannel('x'),
      page: () => postMessage('x'),
      serviceWorker: () => navigator.serviceWorker.getRegistrations(),
    }
    const worked: string[] = []
    for (const [name, attempt] of Object.entries(attempts)) {
      try {
        await attempt()
        worked.push(name)
      } catch {
        // As it should be
      }
    }
    return worked
  }, forbidden.host)
  expect(results).toEqual([])
  await page.waitForTimeout(300)
  expect(forbidden.hits).toEqual([])
})

test('both pages have a strict policy, and nobody else can show them', async ({ page, baseURL }) => {
  const sandbox = baseURL!.replace(/\d+$/, port => String(Number(port) + 1))
  const [app, python] = await Promise.all([page.request.get('/'), page.request.get(sandbox)])
  const policyOf = (response: typeof app) => response.headers()['content-security-policy']
  expect(policyOf(app)).toContain("script-src 'self' https://apis.google.com/js/api.js https://apis.google.com/_/scs/;")
  expect(policyOf(app)).toContain("frame-ancestors 'none'")
  // For the AI provider of the user, see docs/security-model.md. No other rule allows a foreign address
  const connects = "connect-src 'self' https: http://localhost:* http://127.0.0.1:*;"
  expect(policyOf(app)).toContain(connects)
  expect(policyOf(python)).toContain("default-src 'none'")
  expect(policyOf(python)).toContain("connect-src 'self'")
  expect(policyOf(python)).toContain(`frame-ancestors ${baseURL}`)
  const own = policyOf(app).replace(connects, '').replaceAll(/https:\/\/apis\.google\.com\/(js\/api\.js|_\/scs\/)(?=[ ;])/g, '')
  for (const policy of [own, policyOf(python)]) expect(policy).not.toMatch(/'unsafe-eval'|https?:(?!\/\/(localhost|127\.0\.0\.1))/)
  // A file of another folder
  expect((await page.request.get(`${sandbox}/..%2f..%2fpackage.json`)).status()).toBe(404)
})

test('asks no other server for anything, also when it loads packages', async ({ board, profile, baseURL }) => {
  const hosts = new Set<string>()
  profile.on('request', request => { if (/^(http|ws)/.test(request.url())) hosts.add(new URL(request.url()).origin) })
  await board.open()
  await board.drawFrame()
  await board.run("from scipy import special\nprint(special.gamma(5))\nshow_formula(r'\\int_0^1 x^2', [1, 1])\nplot(special.gamma, 1, 3)")
  await expect(board.printed).toContainText('24.0', { timeout: 30_000 })
  expect([...hosts].sort()).toEqual([baseURL, baseURL!.replace(/\d+$/, port => String(Number(port) + 1))])
})

test('loads pandas and scikit-learn only when the code imports them', async ({ board, profile, page }) => {
  const packages = new Set<string>()
  profile.on('request', request => { if (request.url().endsWith('.whl')) packages.add(new URL(request.url()).pathname.split('/').at(-1)!.split('-')[0]) })
  await board.open()
  await board.drawFrame()
  // Our own functions for data and models do without them
  await board.run("wine = dataset('wine')\nscores = pca(wine.matrix(), standardize=True).scores[:, :2]\nmodel = train_network(scores, wine['cultivar'], steps=20)\nprint(len(model.predict(scores)))")
  await expect(board.printed).toContainText('178', { timeout: 30_000 })
  expect([...packages]).toEqual(['numpy'])
  await board.run("import pandas\nprint(pandas.DataFrame(dataset('wine')).shape)")
  await expect(board.printed).toContainText('(178, 14)', { timeout: 60_000 })
  expect([...packages]).toContain('pandas')
  expect([...packages].filter(name => /scikit|sklearn|scipy/.test(name))).toEqual([])
  await board.run("from sklearn.linear_model import LinearRegression\nprint(LinearRegression().fit([[0], [1], [2]], [1, 3, 5]).coef_.round(6))")
  await expect(board.printed).toContainText('[2.]', { timeout: 60_000 })
  expect([...packages]).toContain('scikit_learn')
  await expect(page.getByTestId('announcer')).toContainText('done')
})

test('stops code that never ends, by hand and after ten seconds', async ({ board, page }) => {
  test.setTimeout(90_000)
  const opened = Date.now()
  await board.open()
  // The second worker loads after the first one. It has time for that before a person presses Stop
  const spareIsReady = () => page.waitForTimeout(Math.max(3000, 1.5 * loading))
  const loading = Date.now() - opened
  await board.drawFrame()
  await board.run("draw([1, 1], color='#ff0000')")
  await board.done()
  const stop = page.getByRole('tabpanel').getByRole('button', { name: 'Stop', exact: true })

  await spareIsReady()
  await board.run('while True: pass')
  await expect(stop).toBeVisible()
  // The page works as always
  await board.editor.fill('while True: a = 1')
  await page.getByRole('button', { name: 'Undo' }).click({ timeout: 1000 })
  await expect(board.editor).not.toContainText('a = 1')
  await stop.click()
  await expect(page.getByRole('tabpanel').getByText('Stopped', { exact: true })).toBeVisible()

  const started = Date.now()
  await board.run("draw([2, 1], color='#ff0000')")
  await board.done()
  expect(Date.now() - started).toBeLessThan(1000)

  await spareIsReady()
  const loopStarted = Date.now()
  await board.run('while True: pass')
  await expect(page.getByRole('tabpanel').getByText('The code was stopped after 10 seconds')).toBeVisible({ timeout: 12_000 })
  expect(Date.now() - loopStarted).toBeGreaterThan(9500)
  await board.run("draw([2, 1], color='#ff0000')")
  await board.done({ timeout: 1000 })
})

test('starts every run with new names, and shows printed text and the line of an error', async ({ board }) => {
  await board.open()
  await board.drawFrame()
  await board.run("secret = 5\nprint('set', secret)")
  const { printed } = board
  await expect(printed).toContainText('set 5')
  await board.run('print("before")\nprint(secret)')
  await expect(board.error.getByText('There is a mistake in line 2')).toBeVisible()
  await expect(board.error).toContainText("name 'secret' is not defined")
  await expect(printed).toContainText('before')
})

test('samples the curve again after a zoom', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await board.run("plot('sin(40*x)', -3, 3, color='#ff0000')")
  await board.done()
  // Dragging a slider or zooming must not run the code again when it only needs more points
  const before = await board.drawnIn('red')
  for (let step = 0; step < 6; step++) await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect.poll(async () => (await board.drawnIn('red')).height).toBeGreaterThan(before.height * 1.2)
  await board.done()
})

test('loads a package after a syntax error, and says when it cannot be downloaded', async ({ board, profile }) => {
  await profile.route(/sympy.*\.whl/, route => route.abort())
  await board.open()
  await board.drawFrame()
  await board.run('import sympy\nprint(sympy.Integer(2) + 3')
  await expect(board.error.getByText('There is a mistake in line 2')).toBeVisible()
  await board.run('import sympy\nprint(sympy.Integer(2) + 3)')
  await expect(board.error).toContainText('A package could not be loaded')
  await profile.unroute(/sympy.*\.whl/)
  await board.run('import sympy\nprint(sympy.Integer(2) + 3)')
  await expect(board.printed).toContainText('5', { timeout: 30_000 })
})

test('says when Python cannot start, and tries again', async ({ board, page, profile }) => {
  await profile.route(/assets\/worker-.*\.js/, route => route.abort())
  await page.goto('/board/new')
  await expect(page.getByRole('alert')).toContainText('Python could not start')
  await profile.unroute(/assets\/worker-.*\.js/)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('alert')).toBeHidden()
  await board.ready()
  await board.drawFrame()
  await board.run('draw([1, 1])')
  await board.done()
})
