// `npm run dev`: the app at port 3000, the sandbox at 3001, the API at 3002 and the emulator of the sign-in at 3003.
import { createServer } from 'vite'
import { startCloud } from './cloud.ts'

const server = await createServer()
await server.listen()
server.printUrls()
server.bindCLIShortcuts({ print: true })
try {
  await startCloud({ app: 3000, api: 3002 })
  console.log('  Signing in works at http://localhost:3000/account, with made-up users.')
} catch (error) {
  // The app works without it, as it does for visitors when the API is down
  console.error('Signing in does not work:', error instanceof Error ? error.message : error)
}
