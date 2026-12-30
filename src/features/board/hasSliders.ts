import { freeSliders } from '../../core/board/lesson'
import { useApp, type AppState } from '../../store/state'

/** The frames whose sliders are shown. One that fills the board has the board for itself. */
export const withSliders = ({ history: { board: { frames, lesson } }, maximized }: AppState) => {
  const seen = maximized ? frames.filter(({ id }) => id === maximized.id) : frames
  return seen.filter(frame => freeSliders(lesson, seen, frame).length > 0)
}

export const useHasSliders = () => useApp(state => withSliders(state).length > 0)
