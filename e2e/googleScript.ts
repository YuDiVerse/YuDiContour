import type { BrowserContext, Page } from '@playwright/test'

/**
 * Signing in with a window needs a script of Google, which connects the app with a hidden page of Firebase.
 * The tests reach no real service, so this stands in for it. It does the few things that Firebase and its
 * emulator use, on both sides. The real script is only used on the preview address.
 */
function script() {
  type Handler = (data: unknown) => unknown
  interface Message { gapi: 'ask' | 'answer' | 'ready'; id: number; name: string; data: unknown }
  const channel = (target: () => Window) => {
    const handlers = new Map<string, Handler>()
    const early: Message[] = []
    const waiting = new Map<number, (answers: unknown[]) => void>()
    let isReady: () => void
    const ready = new Promise<void>(done => { isReady = done })
    let last = 0
    const post = (message: Message) => target().postMessage(message, '*')
    const answer = async ({ id, name, data }: Message) => post({ gapi: 'answer', id, name, data: await handlers.get(name)!(data) })
    window.addEventListener('message', ({ data: message, source }: MessageEvent<Message>) => {
      if (source !== target() || typeof message !== 'object') return
      if (message.gapi === 'ready') isReady()
      else if (message.gapi === 'answer') waiting.get(message.id)?.([message.data])
      else if (message.gapi === 'ask') {
        if (handlers.has(message.name)) void answer(message)
        else early.push(message)
      }
    })
    return {
      register(name: string, handler: Handler) {
        handlers.set(name, handler)
        early.splice(0).forEach(message => { if (handlers.has(message.name)) void answer(message); else early.push(message) })
      },
      send(name: string, data: unknown, done: (answers: unknown[]) => void) {
        waiting.set(++last, done)
        post({ gapi: 'ask', id: last, name, data })
      },
      ping: (done: () => void) => ready.then(done),
      restyle: async () => {},
      sayReady: () => post({ gapi: 'ready', id: 0, name: '', data: null }),
    }
  }
  const context = {
    open({ url, where }: { url: string; where: HTMLElement }, opened: (frame: unknown) => unknown) {
      const frame = document.createElement('iframe')
      frame.src = url
      frame.hidden = true
      where.append(frame)
      return opened(channel(() => frame.contentWindow!))
    },
    getParentIframe() {
      const parent = channel(() => window.parent)
      parent.sayReady()
      return parent
    },
  }
  const iframes = { Iframe: class {}, CROSS_ORIGIN_IFRAMES_FILTER: {}, getContext: () => context }
  const load = (_: string, options: { callback: () => void }) => options.callback()
  Object.assign(window, { gapi: { load, iframes } })
  const name = new URL((document.currentScript as HTMLScriptElement).src).searchParams.get('onload') ?? 'gapi_onload'
  ;(window as unknown as Record<string, (() => void) | undefined>)[name]?.()
}

/** Nothing leaves this computer. Returns the addresses that somebody tried to reach. */
export async function stayHere(context: BrowserContext): Promise<string[]> {
  const others: string[] = []
  await context.route(url => !['localhost', '127.0.0.1'].includes(url.hostname) && url.protocol.startsWith('http'), route => {
    const url = route.request().url()
    if (url.startsWith('https://apis.google.com/js/api.js')) return route.fulfill({ contentType: 'text/javascript', body: `(${script.toString()})()` })
    others.push(url)
    return route.fulfill({ status: 200, contentType: url.endsWith('.js') ? 'text/javascript' : 'text/css', body: '' })
  })
  return others
}

/** Presses a button that opens the window for signing in, and is somebody there. */
export async function signInAs(page: Page, press: () => Promise<void>, email: string, name = 'Ada') {
  const opening = page.waitForEvent('popup')
  await press()
  const popup = await opening
  await popup.locator('.js-new-account').click()
  await popup.locator('#email-input').fill(email)
  await popup.locator('#display-name-input').fill(name)
  const closing = popup.waitForEvent('close')
  await popup.locator('#sign-in').click()
  await closing
}
