import { describe, expect, it, vi } from 'vitest'
import { packContent, unpackContent } from '../../src/core/board/content'
import { joinShare, LARGEST_SHARE, splitShown, type ShareFile } from '../../src/core/board/shareFile'
import { unpackScenes } from '../../src/core/board/snapshot'
import { clean } from '../../worker/boards'
import { TRASH_MS } from '../../worker/platform/boards'
import { MOST_SHARED_BYTES } from '../../worker/platform/shares'
import { jpeg, png, webpOf } from '../core/board/images'
import { beginAt, askFor, call, contentOf, list, patch, picture, put, server, share, shareOf } from './boardCalls'
import { MARK } from './shareFile'

/** Shared boards. What an attacker could want: a board that is not open, one that stays open, and a page with a script. */

const files = async () => (await server.pictures.list({ prefix: 'shared/' })).objects.map(({ key }) => key)
const update = async (id: string, visibility: string, code = 'new') => call('ada', 'PUT', `/api/boards/${id}/share${askFor(visibility)}`, await shareOf(code))
const openShown = (link: string) => call(null, 'GET', `/api/public/boards/${link}`)
/** All addresses that show something of a shared board. */
const oembedOf = (path: string, more = '') => `/api/public/oembed?url=${encodeURIComponent(`https://contour.test${path}`)}${more}`
const addressesOf = (link: string) => [`/api/public/boards/${link}`, ...['light', 'dark', 'card'].map(part => `/api/public/boards/${link}/${part}`), `/s/${link}`, `/embed/${link}`, oembedOf(`/s/${link}`)]
const answersOf = (link: string) => Promise.all(addressesOf(link).map(async address => {
  const { status, bytes, headers } = await call(null, 'GET', address)
  return { status, text: new TextDecoder().decode(bytes), headers: [...headers] }
}))
const approve = async (link: string) => {
  const { data } = await call('root', 'GET', '/api/admin')
  const { files: copy } = (data.boards as unknown as { link: string; files: string }[]).find(board => board.link === link)!
  return call('root', 'PATCH', `/api/admin/boards/${link}`, JSON.stringify({ review: 'approved', files: copy }))
}
const gallery = async (query = '') => (await call(null, 'GET', `/api/public/boards${query}`)).data as unknown as { boards: { link: string; title: string }[]; next: string | null }
/** Approved public boards without files. `together`: so many are of the same moment. */
async function fillGallery(uid: string, count: number, together: number) {
  const owner = await server.db.prepare("SELECT id FROM users WHERE firebase_uid = ?").bind(uid).first<string>('id')
  for (let index = 0; index < count; index++) {
    await server.db.prepare("INSERT INTO boards (owner, id, title, version, content_version, session, created_at, updated_at) VALUES (?, ?, '', 1, 1, 's', 1, 1)").bind(owner, `b${index}`).run()
    await server.db.prepare("INSERT INTO shares (owner, board, link, visibility, review, title, search, about, subject, mark, files, shared_at) VALUES (?, ?, ?, 'public', 'approved', '', '', '', 'AI', '', '', ?)")
      .bind(owner, `b${index}`, `${index}`.padStart(24, 'x'), 1000 + Math.floor(index / together)).run()
  }
}

describe('sharing a board', () => {
  it('gives everybody with the link what was shared, and not what is saved later', async () => {
    const { link, review, visibility } = await share('ada', 'one')
    expect([link.length, review, visibility]).toEqual([24, 'waiting', 'link'])
    await put('ada', 'one', 1, 's', 'a secret change')
    const { status, bytes, headers } = await openShown(link)
    expect([status, headers.get('Cache-Control')]).toEqual([200, 'no-store'])
    const parts = splitShown(bytes)!
    const read = await unpackContent(parts.content)
    expect(read.ok && read.content.board.frames[0].code).toBe('code')
    expect(Object.keys((await unpackScenes(parts.scenes))!)).toEqual(['a'])
    expect((await call(null, 'GET', `/api/public/boards/${link}/light`)).headers.get('Content-Type')).toBe('image/webp')
    expect((await call(null, 'GET', `/api/public/boards/${link}/card`)).headers.get('Content-Type')).toBe('image/jpeg')
  })

  it('takes JPEG too, because Safari has no WebP and its PNG can be too large', async () => {
    await put('ada', 'one', 0, 's', 'x')
    const file = joinShare({ content: await packContent(contentOf('shared', 'x')), scenes: new Uint8Array(3), light: jpeg(960, 600), dark: webpOf(960, 600), card: jpeg(1200, 630), data: null })
    const { link } = (await call('ada', 'PUT', `/api/boards/one/share${askFor('link')}`, file)).data as unknown as { link: string }
    expect((await call(null, 'GET', `/api/public/boards/${link}/light`)).headers.get('Content-Type')).toBe('image/jpeg')
  })

  it('makes links that nobody can guess', async () => {
    const links = new Set<string>()
    await put('ada', 'one', 0, 's', 'x')
    links.add((await update('one', 'link')).data.link as unknown as string)
    for (let turn = 0; turn < 20; turn++) links.add((await call('ada', 'PATCH', '/api/boards/one/share', '{"isNewLink":true}')).data.link as unknown as string)
    expect(links.size).toBe(21)
    // 24 signs with 6 bits each
    for (const link of links) expect(link).toMatch(/^[A-Za-z0-9_-]{24}$/)
  })

  it('updates the copy under the same link, and leaves no old files', async () => {
    const { link } = await share('ada', 'one')
    const before = await files()
    expect((await update('one', 'link', 'newer')).data.link).toBe(link)
    const read = await unpackContent(splitShown((await openShown(link)).bytes)!.content)
    expect(read.ok && read.content.board.frames[0].code).toBe('newer')
    const after = await files()
    expect(after).toHaveLength(4)
    expect(after.filter(key => before.includes(key))).toEqual([])
  })

  it('is in the list of the boards of the owner, and of nobody else', async () => {
    const { link } = await share('ada', 'one', 'link', 'Name', 'About it')
    const of = async (who: string) => (await call(who, 'GET', '/api/boards')).data.shares
    expect(await of('ada')).toMatchObject([{ board: 'one', link, about: 'About it', subject: 'Calculus', mark: MARK }])
    expect(await of('eve')).toEqual([])
    expect((await call('ada', 'GET', '/api/account/data')).data.shared).toMatchObject([{ board: 'one', link }])
    expect((await call('ada', 'GET', '/api/boards?after=one')).data.shares).toBeUndefined()
  })

  it('refuses what is no board, no picture or not complete, and keeps nothing of it', async () => {
    await put('ada', 'one', 0, 's', 'x')
    const good: ShareFile = { content: await packContent(contentOf('shared', 'x')), scenes: new Uint8Array(3), light: webpOf(10, 10), dark: webpOf(10, 10), card: jpeg(10, 10), data: null }
    const script = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
    for (const change of [{ content: new Uint8Array(9) }, { light: script }, { dark: script }, { card: script }, { card: png(10, 10) }, { dark: png(50_000, 50_000) }]) {
      expect((await call('ada', 'PUT', `/api/boards/one/share${askFor('link')}`, joinShare({ ...good, ...change }))).status).toBe(400)
    }
    for (const query of ['', askFor('private'), askFor('link', '', 'Nonsense'), askFor('link', 'x'.repeat(301)), askFor('link').replace(MARK, 'no')]) {
      expect((await call('ada', 'PUT', `/api/boards/one/share${query}`, joinShare(good))).status).toBe(400)
    }
    expect((await call('ada', 'PUT', `/api/boards/one/share${askFor('link')}`, new Uint8Array(LARGEST_SHARE + 1))).status).toBe(413)
    expect(await files()).toEqual([])
    expect((await list()).boards).toHaveLength(1)
  })

  it('has a limit for each account, and says so', async () => {
    const [{ id }] = (await server.db.prepare("SELECT id FROM users WHERE firebase_uid = 'ada'").all<{ id: string }>()).results
    await put('ada', 'last', 0, 's', 'x')
    const shareMore = async (index: number) => {
      await server.db.prepare("INSERT INTO boards (owner, id, title, version, content_version, session, created_at, updated_at) VALUES (?, ?, '', 1, 1, 's', 1, 1)").bind(id, `b${index}`).run()
      await server.db.prepare("INSERT INTO shares (owner, board, link, visibility, title, search, about, subject, mark, files, shared_at) VALUES (?, ?, ?, 'link', '', '', '', 'AI', '', '', 1)").bind(id, `b${index}`, `link${index}`).run()
    }
    for (const index of [0, 1, 2]) await shareMore(index)
    expect((await update('last', 'link')).data.error?.code).toBe('too-many-shared')
    expect(await files()).toEqual([])
    // One that is shared can still get its update, also when the account shares more than it could now
    expect((await update('b1', 'link')).status).toBe(200)
    for (const index of [3, 4]) await shareMore(index)
    expect((await update('b1', 'link')).status).toBe(200)
    for (const board of ['b0', 'b2']) expect((await call('ada', 'DELETE', `/api/boards/${board}/share`)).status).toBe(200)
    expect((await update('last', 'link')).data.error?.code).toBe('too-many-shared')
    // A board in the trash keeps its place, because its link works again as soon as it is taken out
    await patch('ada', 'b3', { isDeleted: true })
    expect((await update('last', 'link')).data.error?.code).toBe('too-many-shared')
    expect((await call('ada', 'DELETE', '/api/boards/b3/share')).status).toBe(200)
    expect((await update('last', 'link')).status).toBe(200)
  })

  it('has room for three boards also when they are shared at the same moment', async () => {
    const names = ['one', 'two', 'three', 'four', 'five']
    for (const name of names) await put('ada', name, 0, 's', 'x')
    const answers = await Promise.all(names.map(name => update(name, 'link')))
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 200, 200, 409, 409])
  })

  it('counts the bytes of all copies of an account, and refuses what is too much', async () => {
    await share('ada', 'one')
    const sizes = async () => (await server.db.prepare('SELECT board, bytes FROM shares ORDER BY board').all<{ board: string; bytes: number }>()).results
    const [{ bytes }] = await sizes()
    const stored = await Promise.all((await files()).map(async name => (await server.pictures.get(name))!.size))
    expect(bytes).toBe(stored.reduce((sum, one) => sum + one, 0))

    // Compressing gives some bytes more or less for another board
    const about = bytes + 100
    await put('ada', 'two', 0, 's', 'x')
    await server.db.prepare('UPDATE shares SET bytes = ?').bind(MOST_SHARED_BYTES - bytes + 100).run()
    const before = await files()
    expect((await update('two', 'link')).data.error?.code).toBe('too-many-shared')
    expect(await files()).toEqual(before)
    await server.db.prepare('UPDATE shares SET bytes = ?').bind(MOST_SHARED_BYTES - about).run()
    expect((await update('two', 'link')).status).toBe(200)
    // A new copy of the large one counts in place of the old one
    expect((await update('one', 'link')).status).toBe(200)
    for (const one of await sizes()) expect(Math.abs(one.bytes - bytes)).toBeLessThan(100)
  })
})

describe('a board that nobody may see', () => {
  it('gives the same answer for every reason, on every address', async () => {
    const unknown = await answersOf('A'.repeat(24))
    expect(unknown.map(({ status }) => status)).toEqual(Array(7).fill(404))

    const { link: off } = await share('ada', 'off')
    await call('ada', 'DELETE', '/api/boards/off/share')
    const { link: old } = await share('ada', 'replaced')
    await call('ada', 'PATCH', '/api/boards/replaced/share', '{"isNewLink":true}')
    const { link: trash } = await share('ada', 'trash')
    await patch('ada', 'trash', { isDeleted: true })
    const { link: hidden } = await share('ada', 'hidden', 'public')
    await call('root', 'PATCH', `/api/admin/boards/${hidden}`, '{"review":"hidden","files":""}')
    const { link: blocked } = await share('eve', 'blocked')
    await server.db.exec("UPDATE users SET blocked_at = 1 WHERE firebase_uid = 'eve'")
    await put('ada', 'private', 0, 's', 'x')

    // An empty link is the gallery, and below it there is nothing that anybody could ask for
    expect((await answersOf('')).slice(1).map(({ status }) => status)).toEqual(Array(6).fill(404))
    for (const link of [off, old, trash, hidden, blocked, 'private', '../account', `${off}/x`, "' OR 1=1 --", '%00', 'A'.repeat(5000)]) {
      expect(await answersOf(encodeURIComponent(link)), link).toEqual(unknown)
    }
  })

  it('is gone at once after it was turned off, with its picture and its files', async () => {
    const { link } = await share('ada', 'one', 'public')
    await approve(link)
    expect((await answersOf(link)).map(({ status }) => status)).toEqual(Array(7).fill(200))
    expect((await gallery()).boards).toHaveLength(1)
    expect((await call('ada', 'DELETE', '/api/boards/one/share')).status).toBe(200)
    expect((await answersOf(link)).map(({ status }) => status)).toEqual(Array(7).fill(404))
    expect((await gallery()).boards).toEqual([])
    expect(await files()).toEqual([])
    // The answer can get lost, and then the browser asks again
    expect((await call('ada', 'DELETE', '/api/boards/one/share')).status).toBe(200)
    // Sharing it again makes another link
    expect((await update('one', 'link')).data.link).not.toBe(link)
    expect((await openShown(link)).status).toBe(404)
  })

  it('keeps its files when the database did it and only the answer got lost', async () => {
    const { link } = await share('ada', 'one')
    const { DB } = server.env
    const lost = (sql: string) => {
      const statement = DB.prepare(sql)
      return !sql.startsWith('INSERT INTO shares') ? statement : { bind: (...values: unknown[]) => ({ first: async () => { await statement.bind(...values).first(); throw new Error('lost') } }) }
    }
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    Object.assign(server.env, { DB: { ...DB, prepare: lost } })
    try {
      expect((await update('one', 'link', 'second')).status).toBe(500)
    } finally {
      Object.assign(server.env, { DB })
    }
    for (const address of addressesOf(link)) expect((await call(null, 'GET', address)).status, address).toBe(200)
  })

  it('comes back with its link when the board leaves the trash', async () => {
    const { link } = await share('ada', 'one')
    await patch('ada', 'one', { isDeleted: true })
    expect((await openShown(link)).status).toBe(404)
    expect((await update('one', 'link')).data.error?.code).toBe('in-trash')
    await patch('ada', 'one', { isDeleted: false })
    expect((await openShown(link)).status).toBe(200)
  })

  it('leaves no files when the board, its trash or its account goes', async () => {
    for (const id of ['one', 'two', 'three']) await share('ada', id)
    await call('ada', 'PUT', '/api/boards/two/picture', picture())
    await patch('ada', 'one', { isDeleted: true })
    await call('ada', 'DELETE', '/api/boards/one')
    expect(await files()).toHaveLength(8)
    await patch('ada', 'two', { isDeleted: true })
    expect(await clean(server.env, Date.now() + TRASH_MS + 1000)).toBe(1)
    expect(await files()).toHaveLength(4)
    await call('ada', 'DELETE', '/api/account')
    expect(await files()).toEqual([])
    expect((await server.db.prepare('SELECT COUNT(*) AS count FROM shares').first('count'))).toBe(0)
  })
})

describe('the page of a shared board', () => {
  const pageOf = async (path: string) => {
    const { bytes, headers, status } = await call(null, 'GET', path)
    return { status, headers, html: new TextDecoder().decode(bytes) }
  }

  it('has the title, the text and the picture for messengers', async () => {
    const { link } = await share('ada', 'one', 'link', 'Waves', 'How two waves add up')
    const { html, headers } = await pageOf(`/s/${link}`)
    expect(html).toContain('<title>Waves · Contour</title>')
    expect(html).toContain('<meta property="og:description" content="How two waves add up">')
    expect(html).toContain(`<meta property="og:image" content="https://contour.test/api/public/boards/${link}/card">`)
    expect(html).toContain(`src="/api/public/boards/${link}/dark"`)
    expect(headers.get('Content-Type')).toBe('text/html; charset=utf-8')
    expect(headers.get('Cache-Control')).toBe('no-store')
  })

  it('never has a part of the page from a title or a text', async () => {
    const evil = `"><script>alert(1)</script><img src=x onerror='alert(2)'>\`$& $1 $\``
    const { link } = await share('ada', 'one', 'link', evil, `</title><script>alert(3)</script>${evil}`)
    for (const path of [`/s/${link}`, `/embed/${link}`]) {
      const { html, status } = await pageOf(path)
      expect(status).toBe(200)
      expect(html.match(/<script/g)).toHaveLength(1)
      expect(html).not.toMatch(/onerror='|<img src=x|alert\(3\)<\/script>/)
      expect(html).toContain('&#60;script&#62;alert(1)')
      // Nothing was put in place of the signs that a replacement would understand
      expect(html).toContain('$&#38; $1 $&#96;')
    }
  })

  it('may only be in the page of somebody else as the embedded one, and reaches nothing but us', async () => {
    const { link } = await share('ada', 'one')
    for (const address of [link, 'unknown']) {
      const [own, embedded] = [(await pageOf(`/s/${address}`)).headers.get('Content-Security-Policy')!, (await pageOf(`/embed/${address}`)).headers.get('Content-Security-Policy')!]
      expect(own).toContain("frame-ancestors 'none'")
      // A page without an origin can only be allowed by saying nothing
      expect(embedded).not.toContain('frame-ancestors')
      for (const [policy, files] of [[own, "'self'"], [embedded, "'self' https://contour.test"]]) {
        expect(policy).toContain(`script-src ${files};`)
        expect(policy).toContain(`connect-src ${files};`)
        expect(policy).toContain('frame-src https://sandbox.test;')
      }
    }
    expect((await call(null, 'GET', `/api/public/boards/${link}`)).headers.get('Content-Security-Policy')).toBe("default-src 'none'; frame-ancestors 'none'")
  })

  it('is only there under its own address, and not under another spelling of it', async () => {
    const { link } = await share('ada', 'one')
    for (const path of ['/%65mbed/', '/%73/']) expect((await call(null, 'GET', path + link)).status, path).toBe(404)
  })

  it('is a page too when something goes wrong, and may still be in the page of somebody else', async () => {
    const { link } = await share('ada', 'one')
    server.limits.visitor = false
    expect((await openShown(link)).status).toBe(200)
    server.limits.view = false
    for (const path of ['s', 'embed']) {
      const { status, headers, bytes } = await call(null, 'GET', `/${path}/${link}`)
      expect([status, headers.get('Content-Type'), headers.get('Retry-After')]).toEqual([429, 'text/html; charset=utf-8', '60'])
      expect(headers.get('Content-Security-Policy')!.includes("frame-ancestors 'none'")).toBe(path === 's')
      expect(new TextDecoder().decode(bytes)).toContain('Wait a minute')
    }
    expect((await openShown(link)).data.error?.code).toBe('too-many')
  })

  it('is only for search engines when an administrator has approved it', async () => {
    const isHidden = async (link: string) => {
      const { html, headers } = await pageOf(`/s/${link}`)
      expect(html.includes('<meta name="robots" content="noindex">')).toBe(headers.get('X-Robots-Tag') === 'noindex')
      return headers.get('X-Robots-Tag') === 'noindex'
    }
    const { link } = await share('ada', 'one')
    expect(await isHidden(link)).toBe(true)
    await call('ada', 'PATCH', '/api/boards/one/share', '{"visibility":"public"}')
    expect(await isHidden(link)).toBe(true)
    await approve(link)
    expect(await isHidden(link)).toBe(false)
  })
})

describe('the gallery', () => {
  it('has only public boards that were approved, and loses them with every change', async () => {
    const { link } = await share('ada', 'one', 'public')
    await share('ada', 'two')
    expect((await gallery()).boards).toEqual([])
    await approve(link)
    expect((await gallery()).boards.map(board => board.link)).toEqual([link])
    // Else somebody could put something else in the place of what was approved
    await update('one', 'public', 'something else')
    expect((await gallery()).boards).toEqual([])
    await approve(link)
    await call('ada', 'PATCH', '/api/boards/one/share', '{"visibility":"link"}')
    expect((await gallery()).boards).toEqual([])
    await call('ada', 'PATCH', '/api/boards/one/share', '{"visibility":"public"}')
    expect((await gallery()).boards).toEqual([])
  })

  it('finds titles without looking at capitals and accents, and by subject', async () => {
    for (const [id, name] of [['one', 'Éllipse and Parabola'], ['two', '100% of a_circle'], ['three', 'ellipse again']]) await approve((await share('ada', id, 'public', name)).link)
    const find = async (query: string) => (await gallery(`?${query}`)).boards.map(({ title }) => title).sort()
    expect(await find('q=ELLIPSE')).toEqual(['ellipse again', 'Éllipse and Parabola'])
    expect(await find('q=%25')).toEqual(['100% of a_circle'])
    expect(await find("q=' OR 1=1")).toEqual([])
    expect(await find('subject=Calculus&q=circle')).toHaveLength(1)
    expect(await find('subject=AI')).toEqual([])
    expect((await call(null, 'GET', '/api/public/boards?subject=x')).status).toBe(400)
    expect((await call(null, 'GET', '/api/public/boards?after=x')).status).toBe(400)
  })

  it('comes in pages without a board twice or missing', async () => {
    await fillGallery('ada', 60, 40)
    const seen: string[] = []
    let next: string | null = null
    do {
      const page = await gallery(next === null ? '' : `?after=${next}`)
      seen.push(...page.boards.map(({ link }) => link))
      next = page.next
    } while (next !== null)
    expect(seen).toHaveLength(60)
    expect(new Set(seen).size).toBe(60)
  })
})

describe('a report', () => {
  const send = (link: string, body: object, headers = {}) => call(null, 'POST', `/api/public/boards/${link}/report`, JSON.stringify(body), headers)

  it('reaches the administrators without saying who it was, and only so many of them', async () => {
    const { link } = await share('ada', 'one')
    expect((await send(link, { reason: 'private', text: 'My\u202e address\n<b>' })).status).toBe(200)
    const boards = async () => (await call('root', 'GET', '/api/admin')).data.boards as unknown as { reports: object[] }[]
    expect((await boards())[0].reports).toEqual([{ reason: 'private', text: 'My address<b>', reportedAt: expect.any(Number) }])
    for (let index = 0; index < 30; index++) await send(link, { reason: 'other' })
    expect((await boards())[0].reports).toHaveLength(20)
    await call('root', 'DELETE', `/api/admin/boards/${link}/reports`)
    expect(await boards()).toEqual([])
  })

  it('is still there when the owner ends the sharing and begins again', async () => {
    const { link } = await share('ada', 'one')
    await send(link, { reason: 'offensive' })
    await call('ada', 'DELETE', '/api/boards/one/share')
    expect((await call('root', 'GET', '/api/admin')).data.boards).toEqual([])
    const again = (await update('one', 'link')).data as unknown as { link: string }
    expect(again.link).not.toBe(link)
    expect((await call('root', 'GET', '/api/admin')).data.boards).toMatchObject([{ link: again.link, reports: [{ reason: 'offensive' }] }])
  })

  it('is refused without a reason, from another page, too often, and for a board that is not there', async () => {
    const { link } = await share('ada', 'one')
    expect((await send(link, { reason: 'toString' })).status).toBe(400)
    expect((await send(link, { reason: 'other', text: 'x'.repeat(501) })).status).toBe(400)
    for (const site of ['cross-site', 'same-site', 'none']) expect((await send(link, { reason: 'other' }, { 'Sec-Fetch-Site': site })).status).toBe(400)
    expect((await send(link, { reason: 'other' }, { 'Sec-Fetch-Site': 'same-origin' })).status).toBe(200)
    expect((await send('A'.repeat(24), { reason: 'other' })).status).toBe(404)
    server.limits.report = false
    expect((await send(link, { reason: 'other' })).status).toBe(429)
  })
})

describe('a link that somebody pastes into another page', () => {
  const ask = async (path: string, more = '') => {
    const { status, data, headers } = await call(null, 'GET', oembedOf(path, more))
    return { status, headers, data: data as unknown as Record<string, unknown> }
  }

  it('says how to show the board, as https://oembed.com wants it', async () => {
    const { link } = await share('ada', 'one', 'link', 'A "good" <wave>')
    for (const path of [`/s/${link}`, `/embed/${link}`, `/s/${link}/`, `/s/${link}?from=mail#top`]) {
      const { status, data, headers } = await ask(path, '&format=json')
      expect(status).toBe(200)
      expect(headers.get('Content-Type')).toMatch(/^application\/json/)
      expect(data).toEqual({
        version: '1.0', type: 'rich', provider_name: 'Contour', provider_url: 'https://contour.test', title: 'A "good" <wave>', width: 800, height: 480,
        html: `<iframe src="https://contour.test/embed/${link}" title="A &#34;good&#34; &#60;wave&#62;" width="800" height="480" frameborder="0" loading="lazy" allowfullscreen></iframe>`,
        thumbnail_url: `https://contour.test/api/public/boards/${link}/card`, thumbnail_width: 1200, thumbnail_height: 630,
      })
    }
  })

  it('is named in the page of the board, and not in one that shows nothing', async () => {
    const { link } = await share('ada', 'one', 'link', '"><script>')
    const read = async (path: string) => new TextDecoder().decode((await call(null, 'GET', path)).bytes)
    const [, address] = /<link rel="alternate" type="application\/json\+oembed" title="&#34;&#62;&#60;script&#62;" href="([^"]+)">/.exec(await read(`/s/${link}`))!
    expect(address.replace('&amp;', '&')).toBe(`https://contour.test${oembedOf(`/s/${link}`, '&format=json')}`)
    expect(await read(`/s/${'A'.repeat(24)}`)).not.toContain('oembed')
  })

  it('stays inside the room that the page has, with the picture only when it fits', async () => {
    const { link } = await share('ada', 'one')
    const small = (await ask(`/s/${link}`, '&maxwidth=500&maxheight=300')).data
    expect(small).toMatchObject({ width: 500, height: 300, html: expect.stringContaining('width="500" height="300"') })
    expect(Object.keys(small).filter(name => name.startsWith('thumbnail'))).toEqual([])
    expect((await ask(`/s/${link}`, '&maxwidth=1200&maxheight=630')).data).toMatchObject({ width: 800, height: 480, thumbnail_width: 1200 })
    for (const odd of ['0', '-5', 'x', '1e3', '']) expect((await ask(`/s/${link}`, `&maxwidth=${odd}`)).data).toMatchObject({ width: 800 })
  })

  it('has no answer for other addresses, and no other format', async () => {
    const { link } = await share('ada', 'one')
    for (const path of ['', '/', '/gallery', '/s/', `/board/${link}`, `/s/${link}/more`, `/s/${'A'.repeat(24)}`]) expect((await ask(path)).status, path).toBe(404)
    for (const url of ['', 'x', `https://evil.test/s/${link}`, `javascript:/s/${link}`]) expect((await call(null, 'GET', `/api/public/oembed?url=${encodeURIComponent(url)}`)).status, url).toBe(404)
    expect((await ask(`/s/${link}`, '&format=xml')).status).toBe(501)
  })

  it('can be loaded by a page without an origin, and nothing else can', async () => {
    const { link } = await share('ada', 'one', 'public')
    const openTo = async (path: string) => {
      const { headers } = await call(null, 'GET', path)
      return [headers.get('Access-Control-Allow-Origin'), headers.get('Cross-Origin-Resource-Policy')]
    }
    for (const one of [link, 'A'.repeat(24)]) for (const path of [`/api/public/boards/${one}`, `/api/public/boards/${one}/light`, `/api/public/boards/${one}/data`, oembedOf(`/s/${one}`)]) expect(await openTo(path), path).toEqual(['*', 'cross-origin'])
    for (const path of ['/api/public/boards', '/api/boards', '/api/account', '/api/health', `/s/${link}`]) expect(await openTo(path), path).toEqual([null, 'same-origin'])
    expect((await call(null, 'POST', `/api/public/boards/${link}/report`, '{"reason":"other"}')).headers.get('Access-Control-Allow-Origin')).toBeNull()
  })
})

it('asks the database for few rows, so that many visitors cost nothing', async () => {
  const { link } = await share('ada', 'one', 'public')
  await approve(link)
  for (const address of addressesOf(link)) {
    const { rowsRead, rowsWritten } = await server.costOf(() => call(null, 'GET', address))
    expect(rowsRead, address).toBeLessThanOrEqual(5)
    expect(rowsWritten).toBe(0)
  }
})

it('costs what docs/costs.md says', async () => {
  beginAt(1)
  const { link } = await share('ada', 'one')
  await fillGallery('eve', 100, 1)
  const cost = {
    share: await server.costOf(async () => { await put('ada', 'two', 0, 's', 'x'); return update('two', 'link') }),
    update: await server.costOf(() => update('one', 'public')),
    page: await server.costOf(() => call(null, 'GET', `/s/${link}`)),
    report: await server.costOf(() => call(null, 'POST', `/api/public/boards/${link}/report`, '{"reason":"other"}')),
    approve: await server.costOf(() => approve(link)),
    'new link': await server.costOf(() => call('ada', 'PATCH', '/api/boards/one/share', '{"isNewLink":true}')),
    'gallery of 100': await server.costOf(() => gallery()),
    'search in 100': await server.costOf(() => gallery('?q=nothing')),
    'make it private': await server.costOf(() => call('ada', 'DELETE', '/api/boards/one/share')),
  }
  const most = {
    share: [22, 5], update: [13, 3], page: [3, 0], report: [5, 1], approve: [113, 2], 'new link': [5, 3],
    'gallery of 100': [103, 0], 'search in 100': [102, 0], 'make it private': [8, 2],
  }
  // The ids are random, and a search in an index can look at the row beside it. So it can be some rows less
  for (const [name, { rowsRead, rowsWritten }] of Object.entries(cost)) {
    const [read, written] = most[name as keyof typeof most]
    expect(rowsRead, name).toBeLessThanOrEqual(read)
    expect(rowsWritten, name).toBe(written)
  }
})

it('finds every shared board with an index, except for the search', async () => {
  const asked = [...server.statements].filter(sql => /\b(shares|reports|switches)\b/.test(sql) && !/^SELECT link, title, about, subject, visibility/.test(sql))
  expect(asked.length).toBeGreaterThanOrEqual(12)
  for (const sql of asked) {
    const { results } = await server.db.prepare(`EXPLAIN QUERY PLAN ${sql.replace(/\?\d*/g, '1')}`).all<{ detail: string }>()
    // The page of the administrators reads all reports and nothing else does
    expect(results.map(({ detail }) => detail).filter(detail => detail.startsWith('SCAN') && detail !== 'SCAN CONSTANT ROW'), sql).toEqual([])
  }
})
