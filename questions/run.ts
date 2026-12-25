// Asks the assistant twenty questions in the real app, and checks what is on the board after that.
//
// `npm run questions` uses made-up answers and costs nothing. It shows that the questions and their checks work.
// `npm run questions -- --real` asks a real model, which costs money. More words choose questions by their name.
//   AI_KEY       the key, or the file `ai.local` has it, which Git ignores. It is typed into the app like by a user, and never printed
//   AI_PROVIDER  claude, openai, gemini or compatible. AI_ADDRESS is the address of a compatible one
//   AI_MODEL     the id of a model from the list. Without it, the one that the app chooses
//   AI_MOST      no question begins that could cost more than this many dollars in all, 1 without it
import { chromium, type BrowserContext, type Page } from '@playwright/test'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { claudeSays, modelsOf } from '../tests/ai/recorded.ts'
import { newUser } from '../e2e/account.ts'
import { Board, boardFile } from '../e2e/fixtures.ts'
import { QUESTIONS, type Outcome, type TestQuestion } from './questions.ts'

const PORT = 4347
const ORIGIN = `http://localhost:${PORT}`
const AT_ONCE = 3
/** What one question can cost, in dollars. So much stays free for each one that has no answer yet. */
const RESERVE = 0.15
/** A model can think for minutes, and there are up to six answers for a question. */
const PATIENCE_MS = 8 * 60_000
const CHOICES: Record<string, string> = { claude: 'Claude', openai: 'OpenAI', gemini: 'Gemini', compatible: 'Other' }

const root = fileURLToPath(new URL('..', import.meta.url))
const { AI_PROVIDER: provider = 'claude', AI_ADDRESS: address, AI_MODEL: model, AI_MOST } = process.env
const most = Number(AI_MOST ?? 1)
const isReal = process.argv.includes('--real')
const keyFile = `${root}/ai.local`
const key = isReal ? process.env.AI_KEY ?? (existsSync(keyFile) ? readFileSync(keyFile, 'utf8').trim() : '') : 'made-up'
if (key === '' && provider !== 'compatible') throw new Error('There is no key in AI_KEY or in ai.local')
if (!(provider in CHOICES) || !(most > 0)) throw new Error('AI_PROVIDER or AI_MOST has a value that does not exist')

const wanted = process.argv.slice(2).filter(word => word !== '--real')
const list = QUESTIONS.filter(({ name }) => wanted.length === 0 || wanted.some(word => name.includes(word)))

let users = 0

/** The assistant needs an account, which is one of the emulator on this computer. */
async function setUp(page: Page): Promise<string> {
  const board = new Board(page)
  await newUser(page, `questions-${++users}@example.com`)
  // Until here nothing may leave this computer, and now a real model has to be reached
  await page.context().unrouteAll()
  await page.goto(`${ORIGIN}/board/new`)
  await board.tab('Assistant')
  await page.getByRole('button', { name: 'Set up the assistant' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('radio', { name: CHOICES[provider] }).check({ force: true })
  if (address) await dialog.getByRole('textbox', { name: 'Address' }).fill(address)
  await dialog.getByRole('textbox', { name: /^Key/ }).fill(key)
  await dialog.getByRole('button', { name: /^Save/ }).click()
  const [saved, problem] = [dialog.getByRole('combobox', { name: 'Model' }), dialog.getByRole('alert')]
  await saved.or(problem).waitFor()
  if (await problem.isVisible()) throw new Error(await problem.innerText())
  if (model) await saved.selectOption(model)
  const label = await saved.evaluate((element: HTMLSelectElement) => element.selectedOptions[0].text)
  // Each question opens a new page. So nothing is asked before a new page really has this model
  await page.waitForTimeout(500)
  await page.goto(`${ORIGIN}/board/new`)
  await board.tab('Assistant')
  const used = (await page.getByRole('button', { name: /change the model or the key/ }).innerText()).trim()
  if (!used.startsWith(label)) throw new Error(`The app uses ${used}, and not ${label}`)
  return label
}

/** Answers with the solution of the question. */
async function madeUp(page: Page, { solution: { say, calls = [] } }: TestQuestion) {
  const answers = calls.length > 0 ? [claudeSays('I draw it.', ...calls), claudeSays(say)] : [claudeSays(say)]
  await page.route('https://api.anthropic.com/v1/messages**', route =>
    route.fulfill({ headers: { 'access-control-allow-origin': '*', 'content-type': 'text/event-stream' }, body: answers.shift() ?? claudeSays('Nothing more.') }))
}

async function answer(page: Page, question: TestQuestion): Promise<Outcome> {
  const board = new Board(page)
  if (question.board) {
    await page.goto(`${ORIGIN}/boards`)
    await board.openFile(boardFile(question.board))
    await board.runAll()
  } else await board.open(`${ORIGIN}/board/new`)
  await board.tab('Assistant')
  const [field, log] = [page.getByRole('textbox', { name: 'Your question' }), page.getByRole('log')]
  await field.fill(question.ask)
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Stop', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Ask', exact: true }).waitFor({ timeout: PATIENCE_MS })

  const errors = await log.getByRole('alert').allInnerTexts()
  const said = (await log.locator('> div').filter({ hasText: /^Assistant: / }).allInnerTexts()).join('\n').replace(/^Assistant:\s*/gm, '').trim()
  const steps = await log.locator('> p').allInnerTexts()
  const proposal = page.getByRole('region', { name: 'Proposal' })
  const [added, changed]: [string[], string[]] = [[], []]
  if (await proposal.isVisible()) {
    for (const item of await proposal.locator('> ul > li').all()) (await item.locator('> p > span').innerText() === 'New' ? added : changed).push(await item.locator('> p > b').innerText())
    errors.push(...await proposal.locator('.tone-error').allInnerTexts())
    await proposal.getByRole('button', { name: 'Keep' }).click()
  }
  await board.tab('Objects')
  // A frame without a result says that it is empty, or that its code changed
  if (added.length + changed.length > 0) await page.getByRole('list', { name: /^Objects of/ }).first().waitFor()
  await page.waitForTimeout(1500)
  const objectsOf = async (name: string) => (await page.getByRole('list', { name: `Objects of ${name}`, exact: true }).locator('span[title]').allInnerTexts()).map(text => text.replaceAll('−', '-'))
  const frames = await Promise.all((await board.frames()).map(async ({ name = '', mode, code, parameters }) => ({ name, mode, code, sliders: parameters.map(one => one.name), objects: await objectsOf(name) })))
  return { frames, added, changed, objects: frames.flatMap(({ objects }) => objects).join('\n'), errors, said: said.replaceAll('−', '-'), steps }
}

const problemsOf = (question: TestQuestion, outcome: Outcome) =>
  [...outcome.errors, outcome.said === '' && 'There is no answer', ...question.check(outcome)].filter(one => one !== false)

// The app with its API, as for the browser tests
const server = spawn(process.execPath, [`${root}/scripts/cloud.ts`, String(PORT)], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] })
process.on('exit', () => server.kill())
await new Promise<void>((resolve, reject) => {
  server.stdout.on('data', data => { if (String(data).includes('The app runs at')) resolve() })
  server.on('exit', () => reject(new Error('The app did not start')))
})
const browser = await chromium.launch()

let [right, asked, spent, isPriceKnown] = [0, 0, 0, true]
/**
 * Also after a question that failed, because its answers cost money too. The app shows whole cents, so this rounds up. When nobody
 * knows the cost, it counts as much as a question can cost.
 */
async function count(page: Page): Promise<string> {
  await new Board(page).tab('Assistant')
  const stop = page.getByRole('button', { name: 'Stop', exact: true })
  const isCut = await stop.isVisible()
  if (isCut) await stop.click()
  const line = page.getByText(/^[\d,]+ tokens/)
  const used = await line.isVisible() ? await line.innerText() : 'no tokens'
  isPriceKnown &&= used.includes('$')
  const cents = used.includes('less than') ? 0.01 : Number(/about \$([\d.]+)/.exec(used)?.[1] ?? NaN) + 0.005
  if (isReal) spent += (Number.isNaN(cents) ? RESERVE : cents) + (isCut ? RESERVE : 0)
  return used
}

let running = 0
/** Each of them has a browser of its own, so that they do not see the boards of the others. */
async function work(context: BrowserContext, waiting: TestQuestion[], isFirst: boolean) {
  const page = await context.newPage()
  page.setDefaultTimeout(60_000)
  if (!isReal) await page.route('https://api.anthropic.com/v1/models**', route => route.fulfill({ ...modelsOf('claude'), headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' } }))
  const label = await setUp(page)
  if (isFirst) console.log(isReal ? `${label}, at most about $${most}\n` : 'Made-up answers. With --real it asks a real model, which costs money\n')
  while (waiting.length > 0 && spent + (running + 1) * RESERVE <= most) {
    const question = waiting.shift()!
    asked++
    running++
    if (!isReal) await madeUp(page, question)
    try {
      const outcome = await answer(page, question)
      const problems = problemsOf(question, outcome)
      if (problems.length === 0) right++
      console.log(`${problems.length === 0 ? 'right' : 'WRONG'}  ${question.name}`)
      for (const problem of problems) console.log(`       ${problem}`)
      if (problems.length > 0) console.log(`       It said: ${outcome.said.slice(0, 600)}\n       Objects: ${outcome.objects.replaceAll('\n', '; ').slice(0, 400)}`)
    } catch (error) {
      console.log(`WRONG  ${question.name}\n       ${error instanceof Error ? error.message.split('\n')[0] : 'Unknown problem'}`)
    }
    console.log(`       ${await count(page)}`)
    running--
    if (!isReal) await page.unroute('https://api.anthropic.com/v1/messages**')
  }
}

try {
  const waiting = [...list]
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, list.length) }, async (_, index) => work(await browser.newContext({ baseURL: ORIGIN, viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }), waiting, index === 0)))
} catch (error) {
  // The log of a step that failed can have what was typed
  console.log(String(error).replaceAll(key || '\n\n', '<key>'))
} finally {
  await browser.close()
  server.removeAllListeners('exit')
  server.kill()
}
console.log(`\n${right} of ${asked} right${asked < list.length ? `. ${list.length - asked} were not asked, because of the limit` : ''}${isReal ? `. About $${spent.toFixed(2)}${isPriceKnown ? '' : ', and the real price is not known'}` : ''}`)
process.exitCode = right === list.length ? 0 : 1
