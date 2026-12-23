// Runs after `npm install`. Points git at the versioned hooks in .githooks.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'

// No .git in Docker builds or downloaded archives: nothing to set up
if (existsSync('.git')) {
  const { status } = spawnSync('git', ['config', 'core.hooksPath', '.githooks'])
  if (status !== 0) console.warn('Could not enable the pre-push hook. Run: git config core.hooksPath .githooks')
}
