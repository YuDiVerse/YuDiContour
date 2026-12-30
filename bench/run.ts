// Measures the plots of docs/speed.md with the real Python in Chromium, and checks that their breaks are right.
//
// `npm run bench` runs every case. `npm run bench tan` runs the ones with "tan" in the name. Nothing
// else may use the computer meanwhile.
import { chromium, type Page } from '@playwright/test'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Reply, RunRequest } from '../src/runtime/protocol.ts'
import { CASES, DRAFT_TARGET, MOST_ROUNDS, problemsOf, axesOf, type Case } from './cases.ts'
import { DRAW_CASES, measureDrawing } from './draw.ts'
import { HELP_TARGET, measureHelp } from './help.ts'
import { dragSlider, FEWEST_UPDATES, SLIDER_CASES } from './slider.ts'

const WARM_UP = 3
const RUNS = 9
/** A case that is far too slow gets fewer runs. */
const MOST_MILLISECONDS = 8000
const PORT = 4337

type Result = Extract<Reply, { type: 'result' }>
type Measured = Result & { times: number[] }
type Bench = typeof globalThis & { run(request: Omit<RunRequest, 'id' | 'type'>, count: number, limit: number): Promise<Measured> }

/** Plays the part of the app: opens the sandbox and talks with one worker. Runs in the page. */
async function openSandbox(sandbox: string) {
  const frame = document.createElement('iframe')
  frame.src = sandbox
  const opened = new Promise(resolve => { window.addEventListener('message', resolve, { once: true }) })
  document.body.append(frame)
  await opened
  const { port1, port2 } = new MessageChannel()
  const next = (type: string) => new Promise<Result>((resolve, reject) => {
    port1.onmessage = ({ data }) => {
      if (data.type === type) resolve(data)
      else if (data.type === 'failed') reject(new Error(data.message))
    }
  })
  frame.contentWindow!.postMessage({ type: 'start', worker: 1 }, sandbox, [port2])
  await next('ready')
  ;(globalThis as Bench).run = async (request, count, limit) => {
    const times: number[] = []
    let result: Result
    const end = performance.now() + limit
    for (let id = 1; id <= count && (id === 1 || performance.now() < end); id++) {
      const answer = next('result')
      const started = performance.now()
      port1.postMessage({ ...request, type: 'run', id })
      result = await answer
      times.push(performance.now() - started)
    }
    return { ...result!, times }
  }
}

/** Playwright does not send typed arrays quickly, so they travel as text. */
async function measure(page: Page, one: Case, draft: boolean, count: number): Promise<Measured> {
  const json = await page.evaluate(async ([request, runs, limit]) => {
    const result = await (globalThis as Bench).run(request, runs, limit)
    return JSON.stringify(result, (_, value: unknown) => (ArrayBuffer.isView(value) ? { kind: value.constructor.name, values: Array.from(value as Float64Array) } : value))
  }, [{ frame: 'bench', code: one.code, sliders: {}, axes: axesOf(one.view), view: one.view, draft, coordinates: one.coordinates }, count, MOST_MILLISECONDS] as const)
  return JSON.parse(json, (_, value) => (value?.kind === 'Float64Array' ? Float64Array.from(value.values) : value?.kind === 'Uint32Array' ? Uint32Array.from(value.values) : value))
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1]

const root = fileURLToPath(new URL('..', import.meta.url))
const vite = join(dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'bin', 'vite.js')
const server = spawn(process.execPath, [vite, 'preview', '--host', 'localhost', '--port', String(PORT), '--strictPort'], { cwd: root })
process.on('exit', () => server.kill())
await new Promise<void>((resolve, reject) => {
  let said = ''
  server.stdout.on('data', data => { if (String(data).includes(String(PORT))) resolve() })
  server.stderr.on('data', data => { said += data })
  server.on('exit', () => reject(new Error(`The preview server ended: ${said}`)))
})

// With the real graphics card. Without this, the processor also draws the 3D frames
const launch = (more: string[] = []) =>
  chromium.launch({ args: [...(process.platform === 'win32' ? ['--use-angle=d3d11', '--enable-gpu'] : []), ...more] })
const browser = await launch()
const failures: string[] = []
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(30_000)
  // The page of the app without the app, which would start its own Python
  await page.route(url => url.port === String(PORT) && url.pathname.endsWith('.js'), route => route.abort())
  await page.goto(`http://localhost:${PORT}`)
  await page.evaluate(openSandbox, `http://localhost:${PORT + 1}`)
  console.log(`${'case'.padEnd(36)} ${'ms'.padStart(7)} ${'target'.padStart(7)} ${'rounds'.padStart(7)} ${'draft'.padStart(7)}`)

  const wanted = process.argv.slice(2)
  const isWanted = ({ name }: { name: string }) => wanted.length === 0 || wanted.some(word => name.includes(word))
  const cases = CASES.filter(isWanted)
  for (const one of cases) {
    process.stdout.write(one.name.padEnd(37))
    const problems: string[] = []
    const check = async (draft: boolean, target: number | undefined) => {
      const result = await measure(page, one, draft, WARM_UP + RUNS)
      const time = median(result.times.slice(result.times.length > RUNS ? WARM_UP : 0))
      const label = draft ? 'draft: ' : ''
      if (result.error) problems.push(label + result.error.message)
      else problems.push(...problemsOf(one, result.scene, result.warnings).map(text => label + text))
      if (target !== undefined && time > target) problems.push(`${label}${time.toFixed(0)} ms is over the target of ${target} ms`)
      if (result.rounds > MOST_ROUNDS) problems.push(`${label}${result.rounds} rounds`)
      return { time, rounds: result.rounds }
    }
    const fine = await check(false, one.target)
    const draft = await check(true, DRAFT_TARGET[one.view.mode])
    console.log(`${fine.time.toFixed(1).padStart(7)} ${String(one.target ?? '').padStart(7)} ${String(fine.rounds).padStart(7)} ${draft.time.toFixed(1).padStart(7)}  ${problems.join('; ')}`)
    failures.push(...problems.map(text => `${one.name}: ${text}`))
  }
  await page.close()

  const sliders = SLIDER_CASES.filter(one => isWanted({ name: `slider ${one.name}` }))
  if (sliders.length > 0) console.log(`\n${'slider in the app'.padEnd(36)} ${'pictures for each second'.padStart(15)}`)
  for (const one of sliders) {
    const updates = await dragSlider(browser, `http://localhost:${PORT}`, one)
    const fewest = FEWEST_UPDATES[one.mode]
    const problem = updates < fewest ? `${updates.toFixed(0)} pictures for each second instead of ${fewest}` : ''
    console.log(`${one.name.padEnd(36)} ${updates.toFixed(0).padStart(7)} ${String(fewest).padStart(7)}  ${problem}`)
    if (problem) failures.push(`${one.name}: ${problem}`)
  }

  if (isWanted({ name: 'help of the editor' })) {
    const { first, median, slow, worst } = await measureHelp(browser, `http://localhost:${PORT}`)
    const problem = median > HELP_TARGET ? `${median.toFixed(0)} ms is over the target of ${HELP_TARGET} ms` : ''
    console.log(`\n${'from key to list'.padEnd(36)} ${'ms'.padStart(7)} ${'target'.padStart(7)} ${'slow'.padStart(7)}`)
    console.log(`${'help of the editor'.padEnd(36)} ${median.toFixed(0).padStart(7)} ${String(HELP_TARGET).padStart(7)} ${slow.toFixed(0).padStart(7)}  The first took ${first.toFixed(0)} ms, the slowest came after "${worst}". ${problem}`)
    if (problem) failures.push(`help: ${problem}`)
  }

  const draws = DRAW_CASES.filter(isWanted)
  if (draws.length > 0) {
    console.log(`\n${'drawing in the app'.padEnd(36)} ${'ms'.padStart(7)} ${'target'.padStart(7)} ${'slow'.padStart(7)}`)
    const unlimited = await launch(['--disable-frame-rate-limit', '--disable-gpu-vsync'])
    try {
      for (const one of draws) {
        const { median, slow } = await measureDrawing(unlimited, `http://localhost:${PORT}`, one)
        // One picture in twenty may take longer than `slow`
        const problem = slow > one.target ? `${slow.toFixed(1)} ms is over the target of ${one.target} ms` : ''
        console.log(`${one.name.padEnd(36)} ${median.toFixed(1).padStart(7)} ${String(one.target).padStart(7)} ${slow.toFixed(1).padStart(7)}  ${problem}`)
        if (problem) failures.push(`${one.name}: ${problem}`)
      }
    } finally {
      await unlimited.close()
    }
  }
} finally {
  await browser.close()
  server.removeAllListeners('exit')
  server.kill()
}
console.log(failures.length === 0 ? '\nAll targets are met, and all breaks are right.' : `\n${failures.length} problems`)
process.exitCode = failures.length === 0 ? 0 : 1
