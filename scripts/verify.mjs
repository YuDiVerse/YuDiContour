// Runs every local check. Used by `npm run verify` and by the pre-push hook.
// GitHub Actions does not run tests in this project: this is the only gate.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))

// VERIFY_GENTLY=1 runs the same checks one after another and with fewer workers, for a computer that has other work to do
const isGentle = process.env.VERIFY_GENTLY === '1'
const env = isGentle ? { E2E_WORKERS: '3', VITEST_MAX_WORKERS: '4', ...process.env } : process.env

function run(name) {
  const started = Date.now()
  return new Promise(resolve => {
    const child = spawn(`npm run --silent ${name}`, { cwd: root, env, shell: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    child.stdout.on('data', data => { output += data })
    child.stderr.on('data', data => { output += data })
    child.on('close', code => {
      const seconds = ((Date.now() - started) / 1000).toFixed(1)
      console.log(`${code === 0 ? 'pass' : 'FAIL'}  ${name} (${seconds}s)`)
      resolve({ name, ok: code === 0, output })
    })
  })
}

// Tracks do not depend on each other and run at the same time. Steps in one track run in order,
// and the first one that fails ends its track.
const tracks = [['typecheck'], ['typecheck:worker'], ['lint'], ['unused'], ['test:unit'], ['build:app', 'test:e2e']]

async function runTrack(steps) {
  for (const step of steps) {
    const result = await run(step)
    if (!result.ok) return result
  }
  return { ok: true }
}

const results = []
if (isGentle) for (const steps of tracks) results.push(await runTrack(steps))
else results.push(...await Promise.all(tracks.map(runTrack)))

const failed = results.filter(result => !result.ok)
if (failed.length > 0) {
  for (const { name, output } of failed) console.error(`\n===== ${name} =====\n${output}`)
  console.error(`\nFailed: ${failed.map(result => result.name).join(', ')}`)
  process.exit(1)
}
console.log('All checks passed.')
