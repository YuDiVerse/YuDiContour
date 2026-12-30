import { FirebaseError, initializeApp } from 'firebase/app'
import {
  browserLocalPersistence, browserPopupRedirectResolver, connectAuthEmulator, GithubAuthProvider, GoogleAuthProvider, indexedDBLocalPersistence,
  initializeAuth, inMemoryPersistence, isSignInWithEmailLink, linkWithPopup, onAuthStateChanged, sendSignInLinkToEmail, signInWithEmailLink, signInWithPopup, signOut, unlink, type User,
} from 'firebase/auth'

/**
 * The sign-in of Firebase. It is large, so only `store/account` loads it, when the account page opens.
 * A build without the settings of a project uses the emulator, see scripts/cloud.ts.
 */

export type Provider = 'google.com' | 'github.com'
/** What the rest of the app may know. */
export interface Person { uid: string; email: string | null; name: string | null; providers: Provider[] }

const { VITE_FIREBASE_PROJECT: project, VITE_FIREBASE_KEY: apiKey, VITE_FIREBASE_DOMAIN: domain } = import.meta.env as Record<string, string | undefined>

const app = initializeApp(project ? { projectId: project, apiKey, authDomain: domain } : { projectId: 'demo-contour', apiKey: 'demo-key', authDomain: 'demo-contour.firebaseapp.com' })
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence], popupRedirectResolver: browserPopupRedirectResolver })
if (!project) connectAuthEmulator(auth, `http://127.0.0.1:${Number(location.port) + 3}`, { disableWarnings: true })
// The email with the link comes in this language
auth.languageCode = 'en'

const providerOf = (name: Provider) => {
  const provider = name === 'google.com' ? new GoogleAuthProvider() : new GithubAuthProvider()
  // Somebody with several Google accounts chooses one each time
  if (name === 'google.com') provider.setCustomParameters({ prompt: 'select_account' })
  return provider
}

const personOf = (user: User): Person => ({
  uid: user.uid, email: user.email, name: user.displayName,
  providers: user.providerData.map(({ providerId }) => providerId).filter((id): id is Provider => id === 'google.com' || id === 'github.com'),
})

const OTHER = 'contour/another-person'

const TEXTS: Record<string, string> = {
  'auth/popup-blocked': 'The browser blocked the window for signing in. Allow pop-up windows for this page and try again.',
  'auth/popup-closed-by-user': 'The window was closed before you were signed in.',
  'auth/cancelled-popup-request': 'The window was closed before you were signed in.',
  'auth/user-cancelled': 'You did not allow the sign-in, so nothing happened.',
  'auth/account-exists-with-different-credential': 'You have an account with this email address already. Sign in the way you did before. Then you can connect this one on the account page.',
  'auth/credential-already-in-use': 'This belongs to another account of Contour already.',
  'auth/email-already-in-use': 'This belongs to another account of Contour already.',
  'auth/quota-exceeded': 'We cannot send more emails today. Use Google or GitHub, or try again tomorrow.',
  'auth/too-many-requests': 'There were too many tries. Wait a few minutes, or use Google or GitHub.',
  'auth/network-request-failed': 'The sign-in service cannot be reached. Check your connection. An extension that blocks trackers can be the reason too.',
  'auth/invalid-email': 'This is not the email address that the link was sent to.',
  'auth/missing-email': 'Enter your email address.',
  'auth/invalid-action-code': 'This link was used already, or it is too old. Ask for a new one.',
  'auth/expired-action-code': 'This link is too old. Ask for a new one.',
  'auth/operation-not-allowed': 'This way of signing in is not turned on.',
  'auth/user-disabled': 'This account is blocked.',
  'auth/user-token-expired': 'You are not signed in any more. Sign in again.',
  [OTHER]: 'Somebody else signed in with another tab, or signed out. Nothing was changed.',
}

/** A text for the user. What we do not know goes to the console with its code. */
export function textOf(error: unknown): string {
  const known = error instanceof FirebaseError ? TEXTS[error.code] : undefined
  if (!known) console.error('[sign-in]', error)
  return known ?? 'Signing in did not work. Try again, or use another way.'
}

/** Nobody answered, which does not mean that somebody is signed out. */
export const isOffline = (error: unknown) => error instanceof FirebaseError && error.code === 'auth/network-request-failed'

/** Who is signed in on this browser. Null when nobody is. */
export async function whoIsThere(): Promise<Person | null> {
  await auth.authStateReady()
  return auth.currentUser && personOf(auth.currentUser)
}

/** Calls the listener with the id of who is signed in, now and after each change, also after one in another tab. */
export const onPerson = (listener: (uid: string | null) => void) => onAuthStateChanged(auth, user => listener(user?.uid ?? null))

/** All tabs share who is signed in. So each action says for whom it is, and does nothing for somebody else. */
function userOf({ uid }: Person): User {
  if (auth.currentUser?.uid !== uid) throw new FirebaseError(OTHER, 'This is another person')
  return auth.currentUser
}

/** Proves to our API who is there. Firebase renews it when it is old. */
export const tokenOf = async (person: Person) => userOf(person).getIdToken()

export const signInWith = async (provider: Provider) => personOf((await signInWithPopup(auth, providerOf(provider))).user)
export const connect = async (person: Person, provider: Provider) => personOf((await linkWithPopup(userOf(person), providerOf(provider))).user)
export const disconnect = async (person: Person, provider: Provider) => personOf(await unlink(userOf(person), provider))
export const leave = () => signOut(auth)

export const sendLink = (email: string, returnTo: string) => sendSignInLinkToEmail(auth, email, { url: returnTo, handleCodeInApp: true })
/** The code of the link can never work again. After other mistakes it still can. */
export const isLinkUsed = (error: unknown) => error instanceof FirebaseError && ['auth/invalid-action-code', 'auth/expired-action-code'].includes(error.code)
export const isLink = (address: string) => isSignInWithEmailLink(auth, address)
export const signInWithLink = async (email: string, address: string) => personOf((await signInWithEmailLink(auth, email, address)).user)
