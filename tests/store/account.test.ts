import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiProblem } from '../../src/cloud/api'
import type { Person } from '../../src/cloud/firebase'
import { confirmLink, disconnect, goAway, lookAgain, openAccount, refuseAccount, removeAccount, useAccount } from '../../src/store/account'
import { rememberSignedIn, useSignedIn } from '../../src/store/signedIn'

/** What happens when something goes wrong between the browser, Firebase and our server. */

const fake = vi.hoisted(() => {
  const error = (code: string) => Object.assign(new Error(code), { code })
  const state = { user: null as Person | null, listener: (_: string | null) => {} }
  const mustBe = ({ uid }: Person) => { if (state.user?.uid !== uid) throw error('contour/another-person') }
  return {
    error, state,
    firebase: {
      onPerson: (listener: (uid: string | null) => void) => { state.listener = listener },
      whoIsThere: vi.fn(async () => state.user),
      tokenOf: vi.fn(async (person: Person) => { mustBe(person); return `token of ${person.uid}` }),
      leave: async () => { state.user = null },
      disconnect: async (person: Person) => { mustBe(person); return { ...person, providers: [] } },
      isLink: () => true,
      isLinkUsed: (problem: { code?: string }) => problem.code === 'auth/invalid-action-code',
      signInWithLink: vi.fn<(email: string) => Promise<Person>>(),
      textOf: (problem: { code?: string }) => problem.code ?? 'unknown',
    },
    api: { getAccount: vi.fn(), deleteAccount: vi.fn() },
    forgetAccount: vi.fn(async (_: string) => {}), leaveAccount: vi.fn(async () => 0),
  }
})
vi.mock('../../src/cloud/firebase', () => fake.firebase)
vi.mock('../../src/store/session', () => ({ forgetAccount: fake.forgetAccount, leaveAccount: fake.leaveAccount }))
vi.mock('../../src/cloud/api', async original => ({ ...await original<object>(), ...fake.api }))

const person = (uid: string): Person => ({ uid, email: `${uid}@example.com`, name: uid, providers: ['google.com'] })
const accountOf = (name: string) => ({ id: name, name, email: null, createdAt: 0, maxBoards: 1 })
const settled = () => vi.waitFor(() => { expect(useAccount.getState().isBusy).toBe(false); expect(useAccount.getState().step.name).not.toBe('loading') })
const now = () => useAccount.getState()

beforeEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/account')
  fake.state.user = null
  fake.api.getAccount.mockReset().mockImplementation(async (token: string) => accountOf(token.replace('token of ', '')))
  fake.api.deleteAccount.mockReset().mockResolvedValue({ id: null })
  fake.firebase.signInWithLink.mockReset()
  fake.forgetAccount.mockClear()
  useAccount.setState({ step: { name: 'loading' }, isBusy: false, said: null })
})

async function openAs(uid: string) {
  fake.state.user = person(uid)
  openAccount()
  await settled()
  expect(now().step).toMatchObject({ name: 'signed-in', account: { name: uid } })
}

describe('when another tab signs in somebody else', () => {
  it('deletes nobody, because the page shows another account', async () => {
    await openAs('ada')
    const shown = person('ada')
    fake.state.user = person('eve')
    await removeAccount(shown)
    expect(fake.api.deleteAccount).not.toHaveBeenCalled()
    expect(now().said).toEqual({ text: 'contour/another-person', isProblem: true })
  })

  it('shows the account that is there now, or the sign-in when nobody is', async () => {
    await openAs('ada')
    fake.state.user = person('eve')
    fake.state.listener('eve')
    await settled()
    expect(now().step).toMatchObject({ name: 'signed-in', person: { uid: 'eve' }, account: { name: 'eve' } })
    fake.state.user = null
    fake.state.listener(null)
    await settled()
    expect(now().step.name).toBe('signed-out')
  })

  it('does not load again when the same person is still there', async () => {
    await openAs('ada')
    fake.state.listener('ada')
    expect(now().step.name).toBe('signed-in')
    expect(fake.api.getAccount).toHaveBeenCalledTimes(1)
  })
})

describe('without a connection', () => {
  it.each([['Firebase', () => fake.firebase.tokenOf.mockRejectedValueOnce(fake.error('auth/network-request-failed'))], ['the server', () => fake.api.getAccount.mockRejectedValueOnce(new ApiProblem('offline'))]])('to %s, somebody who is signed in can try again', async (_, breakIt) => {
    fake.state.user = person('ada')
    breakIt()
    openAccount()
    await settled()
    expect(now()).toMatchObject({ step: { name: 'failed' }, said: { isProblem: true } })
    openAccount()
    await settled()
    expect(now().step.name).toBe('signed-in')
  })
})

describe('the link of an email', () => {
  const open = async () => {
    history.replaceState(null, '', '/account?mode=signIn&oobCode=secret')
    openAccount()
    await settled()
  }

  it('can be used with another address when the stored one was wrong', async () => {
    localStorage.setItem('contour-email-for-link', 'old@example.com')
    fake.firebase.signInWithLink.mockRejectedValueOnce(fake.error('auth/invalid-email'))
    await open()
    const { step } = now()
    expect(step).toMatchObject({ name: 'whose-link', address: expect.stringContaining('oobCode=secret') })
    expect(location.search).toBe('')
    fake.firebase.signInWithLink.mockImplementation(async () => fake.state.user = person('ada'))
    if (step.name === 'whose-link') await confirmLink('ada@example.com', step.address)
    expect(now().step).toMatchObject({ name: 'signed-in' })
    expect(localStorage.getItem('contour-email-for-link')).toBeNull()
  })

  it('is over when it was used', async () => {
    localStorage.setItem('contour-email-for-link', 'ada@example.com')
    fake.firebase.signInWithLink.mockRejectedValueOnce(fake.error('auth/invalid-action-code'))
    await open()
    expect(now()).toMatchObject({ step: { name: 'signed-out' }, said: { text: 'auth/invalid-action-code' } })
  })
})

it('removes also a row that this page does not know, when somebody wants no account', async () => {
  fake.state.user = person('ada')
  fake.api.getAccount.mockRejectedValueOnce(new ApiProblem('no-account'))
  openAccount()
  await settled()
  expect(now().step.name).toBe('new')
  await refuseAccount(person('ada'))
  expect(fake.api.deleteAccount).toHaveBeenCalledWith('token of ada')
  expect(now().step.name).toBe('signed-out')
  expect(useSignedIn.getState().accountId).toBeNull()
})

describe('the boards of this browser', () => {
  it('stay with their account when somebody else signs in and wants no account', async () => {
    rememberSignedIn('ada')
    fake.state.user = person('eve')
    fake.api.getAccount.mockRejectedValueOnce(new ApiProblem('no-account'))
    openAccount()
    await settled()
    // Nobody sees the boards of the other one
    expect(useSignedIn.getState().accountId).toBeNull()
    await refuseAccount(person('eve'))
    expect(fake.forgetAccount).not.toHaveBeenCalled()
  })

  it('lose their account when that is the one that was deleted', async () => {
    rememberSignedIn('somebody')
    fake.state.user = person('ada')
    fake.api.deleteAccount.mockResolvedValueOnce({ id: 'id of ada' })
    await removeAccount(person('ada'))
    expect(fake.forgetAccount.mock.calls).toEqual([['id of ada']])
  })

  it('do not keep anybody from signing out', async () => {
    await openAs('ada')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    fake.leaveAccount.mockRejectedValueOnce(new Error('The database is broken'))
    await goAway()
    expect(now()).toMatchObject({ step: { name: 'signed-out' }, said: { text: expect.stringContaining('could not be taken out of this browser'), isProblem: true } })
    expect([fake.state.user, useSignedIn.getState().accountId]).toEqual([null, null])
  })
})

it('asks for a new sign-in when the server wants one', async () => {
  await openAs('ada')
  fake.api.deleteAccount.mockRejectedValueOnce(new ApiProblem('sign-in-again'))
  await removeAccount(person('ada'))
  expect(now()).toMatchObject({ step: { name: 'signed-out' }, said: { text: expect.stringContaining('sign in once more'), isProblem: true } })
})

it('keeps what is on the page when a change does not work', async () => {
  await openAs('ada')
  await disconnect(person('eve'), 'google.com', 'Google')
  expect(now()).toMatchObject({ step: { name: 'signed-in', person: { providers: ['google.com'] } }, said: { isProblem: true } })
  lookAgain()
  await settled()
  expect(now().step.name).toBe('signed-in')
})
