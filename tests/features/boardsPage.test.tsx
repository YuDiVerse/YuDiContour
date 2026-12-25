import { act, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import BoardsPage from '../../src/features/home/BoardsPage'
import { useCloud } from '../../src/store/cloud'

vi.mock('../../src/runtime/python', async () => (await import('../store/fakePython')).python)

it('says in the list of boards why the server does not answer', () => {
  render(<BoardsPage />)
  for (const [state, words] of [['offline', /cannot be reached/], ['resting', /goes on after midnight UTC/]] as const) {
    act(() => useCloud.setState({ state }))
    expect(screen.getAllByRole('status').map(({ textContent }) => textContent).join(' ')).toMatch(words)
  }
})
