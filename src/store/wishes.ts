import { create } from 'zustand'
import { nameOfFrame } from '../core/code/describe'
import type { Frame } from '../core/board/schema'
import { openPanel } from './ui'

/** Questions that the interface asks for the user. This file is small, so that a button does not load the assistant. */

export type WishName = 'explain' | 'fix' | 'exercise' | 'simplify'

export const WISHES: Readonly<Record<WishName, { label: string; question: (name: string) => string }>> = {
  explain: { label: 'Explain this frame', question: name => `Explain what the frame “${name}” shows, and what I can try with it.` },
  fix: { label: 'Fix this error', question: name => `The code of the frame “${name}” has a mistake. Correct it, and tell me what was wrong.` },
  exercise: { label: 'Make an exercise', question: name => `Make an exercise about what the frame “${name}” shows. Put it into a new frame, without the solution, and tell me what to do. Show me the solution when I ask for it.` },
  simplify: { label: 'Simplify the code', question: name => `Make the code of the frame “${name}” shorter and easier to read. The picture must stay the same.` },
}

/** `question`: the assistant asks it as soon as it is there. `draft`: what the user is writing, which stays when the panel shows something else. */
export const useWish = create<{ question: string | null; draft: string }>(() => ({ question: null, draft: '' }))

export function wish(name: WishName, frame: Frame): void {
  useWish.setState({ question: WISHES[name].question(nameOfFrame(frame)) })
  openPanel('assistant')
}
