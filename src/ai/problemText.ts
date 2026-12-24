import type { ProblemKind } from './provider'

/** What went wrong, and what the user can do. `who`: the name of the provider. */
export function problemText(kind: ProblemKind, who: string, seconds: number | null = null): string {
  switch (kind) {
    case 'wrong-key': return `${who} does not accept this key. Check it in the settings of the assistant, or make a new one.`
    case 'not-allowed': return `This key may not do that. Look at its rights at ${who}, or choose another model.`
    case 'no-credit': return `There is no credit left for this key. Add some at ${who}, or raise the limit that you have set there.`
    case 'rate-limit': return `${who} gets too many requests with this key. ${seconds === null ? 'Wait a little' : `Wait ${seconds} seconds`} and try again.`
    case 'busy': return `${who} has a problem or too much to do. Try again in a moment.`
    case 'too-long': return 'The conversation or the board is too long for this model. Start a new conversation, or choose another model.'
    case 'no-model': return `${who} does not have this model for your key. Choose another one in the settings of the assistant.`
    case 'refused': return `${who} did not answer this question. Ask it in another way.`
    case 'unreachable': return `${who} cannot be reached. Check your connection, and the address if you typed one.`
    case 'interrupted': return 'The connection ended before the answer was complete. Try again.'
    case 'stopped': return 'Stopped.'
    case 'other': return `${who} could not work with this request. Try again, or choose another model.`
  }
}
