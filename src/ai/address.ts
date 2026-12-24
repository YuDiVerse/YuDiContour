import { ProviderProblem, PROVIDERS, type Access } from './provider'

/** The address that the user typed for a provider we do not know. The key goes there, so it is checked. */

const HERE = new Set(['localhost', '127.0.0.1', '[::1]'])

/** The same address in its normal form, or why it is not possible. */
export function checkAddress(typed: string): { ok: true; address: string } | { ok: false; message: string } {
  const refuse = (message: string) => ({ ok: false as const, message })
  let url: URL
  try {
    url = new URL(typed.trim())
  } catch {
    return refuse('Enter the whole address, such as https://openrouter.ai/api/v1.')
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && HERE.has(url.hostname))) {
    return refuse('The address has to begin with https://, so that nobody on the way can read your key. Only a model on this computer can use http://localhost.')
  }
  if (url.username || url.password) return refuse('The address must not have a name or a password in it. The key has a field of its own.')
  if (url.search || url.hash) return refuse('The address must not have a ? or a # in it.')
  const known = Object.values(PROVIDERS).find(({ address }) => address === url.origin)
  if (known) return refuse(`This is the address of ${known.label}, which has an entry of its own.`)
  return { ok: true, address: (url.origin + url.pathname).replace(/\/+$/, '').replace(/\/chat\/completions$/, '') }
}

/** Checked again before each request, because the stored one can have been changed. */
export function baseOf({ address }: Access): string {
  const result = checkAddress(address ?? '')
  if (!result.ok) throw new ProviderProblem('other', result.message)
  return result.address
}

/** Who gets the key and the board. */
export function hostOf({ provider, address }: Pick<Access, 'provider' | 'address'>): string {
  try {
    return new URL(PROVIDERS[provider].address ?? address ?? '').host
  } catch {
    return ''
  }
}
