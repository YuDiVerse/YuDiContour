import type { PageRequest } from '../src/runtime/protocol'

/**
 * The hidden page on the sandbox origin. It only starts and ends workers for the app. Everything else
 * goes straight between the app and the worker, through a port that the app sends with the order.
 */

const workers = new Map<number, Worker>()

window.addEventListener('message', ({ source, data, ports }: MessageEvent) => {
  // The policy lets only the app show this page, so the page around it is the app
  if (source !== window.parent || typeof data !== 'object' || data === null) return
  const { type, worker: number } = data as PageRequest
  if (type === 'start' && ports[0] && !workers.has(number)) {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    workers.set(number, worker)
    const [port] = ports
    // The worker could not even load. Its own errors come through the port
    worker.onerror = () => port.postMessage({ type: 'failed', message: 'Python could not start' })
    worker.postMessage(null, [port])
  } else if (type === 'end') {
    workers.get(number)?.terminate()
    workers.delete(number)
  }
})

window.parent.postMessage('sandbox-ready', '*')
