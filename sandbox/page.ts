import type { PageRequest } from '../src/runtime/protocol'
import workerFile from './worker.ts?worker&url'

/**
 * The hidden page on the sandbox origin. It only starts and ends workers for the app. Everything else
 * goes straight between the app and the worker, through a port that the app sends with the order.
 */

/** WordPress and others show a board in a frame without an origin of its own. Then this page has none either, and all of them have the name `null`. */
const hasOrigin = self.origin !== 'null'

/** Everybody may show `embed.html`, so each message has to say that it comes from the app. Without a build for a place, the app has the port before this one. */
const app = hasOrigin ? import.meta.env.VITE_APP_ORIGIN as string | undefined || `${location.protocol}//${location.hostname}:${Number(location.port) - 1}` : 'null'
/** Nobody can be named without an origin. The two messages to the app have nothing that is a secret. */
const target = hasOrigin ? app : '*'

/** Without an origin a page may only start a worker whose code is in the address. This one only loads the real one. */
const workerUrl = new URL(workerFile, location.href).href
const workerAddress = hasOrigin ? workerUrl : `data:text/javascript,${encodeURIComponent(`import ${JSON.stringify(workerUrl)}`)}`

const workers = new Map<number, Worker>()

window.addEventListener('message', ({ source, origin, data, ports }: MessageEvent) => {
  if (source !== window.parent || origin !== app || typeof data !== 'object' || data === null) return
  const { type, worker: number } = data as PageRequest
  if (type === 'start' && ports[0] && !workers.has(number)) {
    const worker = new Worker(workerAddress, { type: 'module' })
    workers.set(number, worker)
    // The worker could not even load. Its own errors come through the port, which is not here any more
    worker.onerror = () => window.parent.postMessage({ failedWorker: number }, target)
    worker.postMessage(null, [ports[0]])
  } else if (type === 'end') {
    workers.get(number)?.terminate()
    workers.delete(number)
  }
})

window.parent.postMessage('sandbox-ready', target)
