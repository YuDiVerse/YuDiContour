// Runs every local check. Used by `npm run verify` and by the pre-push hook.
// GitHub Actions does not run tests in this project: this is the only gate.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// VS Code starts shells in `y:\`, with a small drive letter. Vitest then loads itself twice, once for
// each spelling, and every test file fails. So the letter is always a capital here.
const root = fileURLToPath(new URL('..', import.meta.url)).replace(/^[a-z]:/, drive => drive.toUpperCase())

function run(name) {
  const started = Date.now()
  return new Promise(resolve => {
    const child = spawn(`npm run --silent ${name}`, { cwd: root, shell: true, stdio: ['ignore', 'pipe', 'pipe'] })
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
const tracks = [['typecheck'], ['lint'], ['test:unit'], ['build:app', 'test:e2e']]

const results = await Promise.all(tracks.map(async steps => {
  for (const step of steps) {
    const result = await run(step)
    if (!result.ok) return result
  }
  return { ok: true }
}))

const failed = results.filter(result => !result.ok)
if (failed.length > 0) {
  for (const { name, output } of failed) console.error(`\n===== ${name} =====\n${output}`)
  console.error(`\nFailed: ${failed.map(result => result.name).join(', ')}`)
  process.exit(1)
}
console.log('All checks passed.')
