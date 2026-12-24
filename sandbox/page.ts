import type { PageRequest } from '../src/runtime/protocol'

/**
 * The hidden page on the sandbox origin. It only starts and ends workers for the app. Everything else
 * goes straight between the app and the worker, through a port that the app sends with the order.
 */

/** Everybody may show `embed.html`, so each message has to say that it comes from the app. Without a build for a place, the app has the port before this one. */
const app = import.meta.env.VITE_APP_ORIGIN as string | undefined || `${location.protocol}//${location.hostname}:${Number(location.port) - 1}`

const workers = new Map<number, Worker>()

window.addEventListener('message', ({ source, origin, data, ports }: MessageEvent) => {
  if (source !== window.parent || origin !== app || typeof data !== 'object' || data === null) return
  const { type, worker: number } = data as PageRequest
  if (type === 'start' && ports[0] && !workers.has(number)) {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    workers.set(number, worker)
    // The worker could not even load. Its own errors come through the port, which is not here any more
    worker.onerror = () => window.parent.postMessage({ failedWorker: number }, app)
    worker.postMessage(null, [ports[0]])
  } else if (type === 'end') {
    workers.get(number)?.terminate()
    workers.delete(number)
  }
})

window.parent.postMessage('sandbox-ready', app)
