// Checks the commits being pushed, not the files in the working folder.
//
// Git sends one line per ref on stdin: <local ref> <local sha> <remote ref> <remote sha>
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()

const root = git('rev-parse', '--show-toplevel')
const commits = new Set()
for (const line of readFileSync(0, 'utf8').split('\n')) {
  const sha = line.trim().split(/\s+/)[1]
  // An all-zero sha means the ref is being deleted
  if (sha && !/^0+$/.test(sha)) commits.add(git('rev-parse', `${sha}^{commit}`))
}

// Git sets GIT_DIR and similar for hooks. They would point child git commands at the wrong place.
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))

function sh(command, cwd) {
  return spawnSync(command, { cwd, env, shell: true, stdio: ['ignore', 'inherit', 'inherit'] }).status === 0
}

const verifyIn = cwd => sh('node scripts/verify.mjs', cwd)

function verifyCommit(sha) {
  const clean = git('status', '--porcelain') === ''
  if (clean && git('rev-parse', 'HEAD') === sha) {
    console.log(`pre-push: checking ${sha.slice(0, 8)} in place`)
    return verifyIn(root)
  }

  // Inside the repository, so Node finds the installed node_modules in the parent folder
  const folder = join(root, '.pre-push', sha)
  console.log(`pre-push: checking ${sha.slice(0, 8)} in a clean copy, uncommitted changes are left out`)
  const remove = () => {
    spawnSync('git', ['worktree', 'remove', '--force', folder], { cwd: root, env })
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    spawnSync('git', ['worktree', 'prune'], { cwd: root, env })
  }
  remove()
  try {
    execFileSync('git', ['worktree', 'add', '--detach', '--quiet', folder, sha], { cwd: root, env })
    if (!existsSync(join(folder, 'scripts/verify.mjs'))) {
      console.error('pre-push: this commit has no scripts/verify.mjs, so it cannot be checked.')
      return false
    }
    const lock = path => readFileSync(join(path, 'package-lock.json'), 'utf8').replace(/\r\n/g, '\n')
    if (lock(folder) !== lock(root) && !sh('npm ci --ignore-scripts --no-audit --no-fund', folder)) return false
    return verifyIn(folder)
  } finally {
    remove()
  }
}

for (const sha of commits) {
  if (!verifyCommit(sha)) {
    console.error('\npre-push: push stopped, the checks above failed.')
    process.exit(1)
  }
}
