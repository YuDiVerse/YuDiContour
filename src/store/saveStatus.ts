import type { CloudRecord } from '../storage/boards'
import { isUnsent, useCloud, type CloudState } from './cloud'
import { useSignedIn } from './signedIn'
import { useApp, type AppState } from './state'
import { useUi, type DialogName } from './ui'

/** What the top bar says about the open board. */
export interface SaveStatus {
  text: string
  /** Goes on after the text, where there is room, and for screen readers. */
  detail?: string
  isProblem?: boolean
  /** There is more to say or to do, see `features/dialogs/CloudState`. */
  hasMore?: boolean
  /** The window that says it. */
  opens?: DialogName
}

const PROBLEMS: Record<Exclude<CloudRecord['problem'], null>, SaveStatus> = {
  conflict: { text: 'Conflict', detail: ' with another device', isProblem: true, hasMore: true },
  'in-trash': { text: 'In the trash', isProblem: true, hasMore: true },
  full: { text: 'No room', detail: ' in your account', isProblem: true, hasMore: true },
  'too-large': { text: 'Too large', detail: ' for your account', isProblem: true, hasMore: true },
  refused: { text: 'Not in your account', isProblem: true, hasMore: true },
}

const STATES: Partial<Record<CloudState, SaveStatus>> = {
  offline: { text: 'Offline', detail: ', saved in this browser', hasMore: true },
  locked: { text: 'Login ended', detail: ', saved in this browser', isProblem: true, hasMore: true },
  resting: { text: 'Server at its limit', detail: ', saved in this browser', hasMore: true },
  'signed-out': { text: 'Signed out', detail: ', saved in this browser', isProblem: true, hasMore: true },
  blocked: { text: 'Account blocked', detail: ', saved in this browser', isProblem: true, hasMore: true },
}

/** `updatedAt`: of the stored board, or null when it is not stored yet. */
export function statusOf(saving: AppState['saving'], updatedAt: number | null, record: CloudRecord | undefined, state: CloudState): SaveStatus {
  // Nothing is worse than work that is not even in this browser
  if (saving === 'failed' || saving === 'off') return { text: 'Not saved', isProblem: true }
  if (record?.problem) return PROBLEMS[record.problem]
  if (saving === 'pending') return { text: 'Saving…' }
  if (updatedAt === null) return { text: 'New' }
  if (!record) return { text: 'Saved', detail: ' in this browser' }
  if (!isUnsent(record, updatedAt) && record.lacking.length > 0) return { text: 'Data only here', detail: ', the board is in your account', isProblem: true, hasMore: true }
  if (!isUnsent(record, updatedAt)) return { text: 'Saved', detail: ' in your account', hasMore: true }
  return STATES[state] ?? { text: 'Saving…' }
}

/** Who else can see a board, in a few words, and its sign. */
const SEEN_BY = {
  private: { text: 'Only you', icon: 'lock' }, link: { text: 'With the link', icon: 'link' }, public: { text: 'Everybody', icon: 'globe' },
  hidden: { text: 'Hidden by an administrator', icon: 'lock' },
} as const
export const seenBy = (share: CloudRecord['share'] | undefined) => SEEN_BY[!share ? 'private' : share.review === 'hidden' ? 'hidden' : share.visibility]

/** The record of the open board, when it belongs to who is signed in. */
export function useOpenRecord(): CloudRecord | undefined {
  const id = useApp(state => state.history.board.id)
  const accountId = useSignedIn(state => state.accountId)
  const record = useCloud(state => state.records[id])
  return record?.owner === accountId ? record : undefined
}

export function useSaveStatus(): SaveStatus {
  const saving = useApp(state => state.saving)
  const updatedAt = useApp(({ boards, history }) => boards.find(({ id }) => id === history.board.id)?.updatedAt ?? null)
  const state = useCloud(cloud => cloud.state)
  const record = useOpenRecord()
  if (useUi(ui => ui.isViewer)) return { text: 'Read only', detail: ', not one of your boards', hasMore: true, opens: 'room' }
  return statusOf(saving, updatedAt, record, state)
}
