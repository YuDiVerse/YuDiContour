import type { FindKey } from '../../worker/token'

/** Makes tokens as Firebase does, with a key of our own. */

export const PROJECT = 'contour-test'
export const NOW = 1_800_000_000

const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } as const
export const newKeys = () => crypto.subtle.generateKey({ ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['sign', 'verify'])

export const encode = (value: object | Uint8Array) => Buffer.from(value instanceof Uint8Array ? value : JSON.stringify(value)).toString('base64url')

export const goodClaims = (now = NOW) => ({
  iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: 'user-1', iat: now - 60, exp: now + 3540, auth_time: now - 60,
  email: 'ada@example.com', name: 'Ada', picture: 'https://example.com/ada.png',
})

export async function sign(keys: CryptoKeyPair, claims: object = goodClaims(), header: object = { alg: 'RS256', kid: 'key-1', typ: 'JWT' }) {
  const text = `${encode(header)}.${encode(claims)}`
  const signature = await crypto.subtle.sign(RSA.name, keys.privateKey, new TextEncoder().encode(text))
  return `${text}.${encode(new Uint8Array(signature))}`
}

export const only = (keys: CryptoKeyPair): FindKey => async id => (id === 'key-1' ? keys.publicKey : null)
