import { useState } from 'react'

/** Something that takes a moment and can go wrong. One at a time, and the user sees what went wrong. */
export function useTask() {
  const [isBusy, setIsBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  /** True when it worked. */
  const run = async (work: () => Promise<unknown>): Promise<boolean> => {
    if (isBusy) return false
    setIsBusy(true)
    setProblem(null)
    try {
      await work()
      return true
    } catch (error) {
      console.error(error)
      setProblem(error instanceof Error ? error.message : 'Something went wrong. Try again.')
      return false
    } finally {
      setIsBusy(false)
    }
  }
  return { isBusy, problem, run }
}
