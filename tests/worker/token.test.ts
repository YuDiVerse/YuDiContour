import { createHmac } from 'node:crypto'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { googleKeys } from '../../worker/keys'
import { checkToken } from '../../worker/token'
import { encode, goodClaims, newKeys, NOW, only, PROJECT, sign } from './tokens'

let keys: CryptoKeyPair
beforeAll(async () => { keys = await newKeys() })
const check = (token: string) => checkToken(token, PROJECT, only(keys), NOW)

describe('a token', () => {
  it('that Google signed for this project tells who sent it', async () => {
    expect(await check(await sign(keys))).toEqual({ uid: 'user-1', email: 'ada@example.com', name: 'Ada', picture: 'https://example.com/ada.png', signedInAt: NOW - 60 })
  })

  it('needs no email, name or picture', async () => {
    const { email: _email, name: _name, picture: _picture, ...claims } = goodClaims()
    expect(await check(await sign(keys, claims))).toMatchObject({ uid: 'user-1', email: null, name: null, picture: null })
  })

  it('may come from a clock that is a few seconds ahead', async () => {
    expect(await check(await sign(keys, { ...goodClaims(), iat: NOW + 5, auth_time: NOW + 5 }))).not.toBeNull()
  })

  it.each<[string, object]>([
    ['of another project', { aud: 'other' }],
    ['from another issuer', { iss: 'https://securetoken.google.com/other' }],
    ['of an issuer that only begins like ours', { iss: `https://securetoken.google.com/${PROJECT}.evil.example` }],
    ['for several projects', { aud: [PROJECT] }],
    ['that expired', { exp: NOW - 1 }],
    ['that expires now', { exp: NOW }],
    ['without an end', { exp: undefined }],
    ['with a text as its end', { exp: String(NOW + 999) }],
    ['issued in the future', { iat: NOW + 3600 }],
    ['without a time of issue', { iat: undefined }],
    ['of a sign-in in the future', { auth_time: NOW + 3600 }],
    ['without a time of sign-in', { auth_time: undefined }],
    ['with an empty sub', { sub: '' }],
    ['without a sub', { sub: undefined }],
    ['with a number as sub', { sub: 7 }],
    ['with a very long sub', { sub: 'a'.repeat(129) }],
  ])('%s is refused, although its signature is right', async (_, change) => {
    expect(await check(await sign(keys, { ...goodClaims(), ...change }))).toBeNull()
  })

  it('signed with another key is refused', async () => {
    expect(await check(await sign(await newKeys()))).toBeNull()
  })

  it('with a changed content is refused', async () => {
    const [header, , signature] = (await sign(keys)).split('.')
    expect(await check(`${header}.${encode({ ...goodClaims(), sub: 'user-2' })}.${signature}`)).toBeNull()
  })

  it.each([{ alg: 'none' }, { alg: 'none', kid: 'key-1' }, { alg: 'None', kid: 'key-1' }, { alg: 'RS512', kid: 'key-1' }, { kid: 'key-1' }])('with the header %o is refused', async header => {
    expect(await check(`${encode(header)}.${encode(goodClaims())}.`)).toBeNull()
    expect(await check(await sign(keys, goodClaims(), header))).toBeNull()
  })

  it('signed with the public key as a password is refused', async () => {
    const text = `${encode({ alg: 'HS256', kid: 'key-1' })}.${encode(goodClaims())}`
    const known = Buffer.from(await crypto.subtle.exportKey('spki', keys.publicKey))
    expect(await check(`${text}.${createHmac('sha256', known).update(text).digest('base64url')}`)).toBeNull()
  })

  it.each([{ alg: 'RS256', kid: 'key-2' }, { alg: 'RS256' }, { alg: 'RS256', kid: '' }, { alg: 'RS256', kid: ['key-1'] }])('with the unknown key of %o is refused', async header => {
    expect(await check(await sign(keys, goodClaims(), header))).toBeNull()
  })

  it.each(['', '.', '..', 'a.b.c', '!.!.!', 'null.null.null', `${encode({ alg: 'RS256', kid: 'key-1' })}.${encode([1])}.x`, 'a'.repeat(100_000)])('that is only %.20s is refused', async text => {
    expect(await check(text)).toBeNull()
  })

  it('with a fourth part or without a signature is refused', async () => {
    const good = await sign(keys)
    expect(await check(`${good}.x`)).toBeNull()
    expect(await check(good.slice(0, good.lastIndexOf('.')))).toBeNull()
    expect(await check(good.slice(0, good.lastIndexOf('.') + 1))).toBeNull()
  })
})

describe('the keys of Google', () => {
  const answer = async (...ids: string[]) => {
    const jwk = await crypto.subtle.exportKey('jwk', keys.publicKey)
    return Response.json({ keys: ids.map(kid => ({ ...jwk, kid, use: 'sig' })) }, { headers: { 'Cache-Control': 'public, max-age=600, must-revalidate' } })
  }

  it('are kept as long as their answer allows', async () => {
    let now = 0
    const ask = vi.fn(() => answer('key-1'))
    const find = googleKeys(ask, () => now)
    expect(await checkToken(await sign(keys), PROJECT, find, NOW)).not.toBeNull()
    now = 599_000
    expect(await find('key-1')).not.toBeNull()
    expect(ask).toHaveBeenCalledTimes(1)
    now = 600_000
    expect(await find('key-1')).not.toBeNull()
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('are asked for again when a token has a new one, but at most once a minute', async () => {
    let now = 0
    const ask = vi.fn(() => answer(...(now < 60_000 ? ['key-1'] : ['key-1', 'key-2'])))
    const find = googleKeys(ask, () => now)
    for (let i = 0; i < 20; i++) expect(await find(`forged-${i}`)).toBeNull()
    expect(ask).toHaveBeenCalledTimes(1)
    now = 60_000
    expect(await find('key-2')).not.toBeNull()
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('stop the request when Google does not answer, instead of letting it through', async () => {
    const find = googleKeys(async () => new Response('', { status: 500 }))
    await expect(find('key-1')).rejects.toThrow('500')
  })
})
