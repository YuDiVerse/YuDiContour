import { Hono } from 'hono'
import { HASH } from '../src/core/board/schema'
import type { Env } from './app'
import { Problem } from './errors'
import { readTable, storeTable } from './platform/tables'

/** The data of the boards of an account, below `/api/data`. The owner is the user of the token, so nobody can find out whether somebody else has a table. */
export function tableRoutes() {
  const app = new Hono<Env>()

  app.use('/:hash', async (context, next) => {
    if (!HASH.test(context.req.param('hash'))) throw new Problem('bad-request')
    await next()
  })

  app.get('/:hash', async context => {
    const bytes = await readTable(context.env.DB, context.env.PICTURES, context.get('user').id, context.req.param('hash'))
    if (!bytes) throw new Problem('not-found')
    return context.body(bytes, 200, { 'Content-Type': 'application/octet-stream' })
  })

  // Before the board that uses it, see `push` in src/store/sync.ts
  app.put('/:hash', async context => {
    const bytes = await context.req.arrayBuffer()
    if (bytes.byteLength === 0) throw new Problem('bad-request')
    const result = await storeTable(context.env.DB, context.env.PICTURES, context.get('user').id, context.req.param('hash'), bytes, Date.now())
    if (result !== 'stored') throw new Problem(result === 'no-room' ? 'no-room' : 'bad-request')
    return context.json({ isStored: true })
  })

  return app
}
