// Starts Vitest from a path with a capital drive letter.
//
// VS Code starts shells in `y:\`, with a small letter. Vitest then loads itself twice, once for
// each spelling, and every test file fails with "failed to find the current suite".
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/^[a-z]:/, drive => drive.toUpperCase())
process.chdir(root)
// The pre-push hook runs in a subfolder that uses the packages of the main folder, so ask Node where they are
const vitest = dirname(createRequire(join(root, 'package.json')).resolve('vitest/package.json'))
await import(pathToFileURL(join(vitest, 'vitest.mjs')).href)
