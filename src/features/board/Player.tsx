import { memo, useMemo } from 'react'
import { nameOfFrame } from '../../core/code/describe'
import { tellStep } from '../../core/code/steps'
import { SPEEDS, usePlaying, type Speed } from '../../store/clock'
import { goTo, goToMark, lengthOf, marksOf, nextMark, play, togglePlay } from '../../store/playing'
import { useApp } from '../../store/state'
import Icon from '../../ui/Icon'
import Slider from '../../ui/Slider'

/** Where the middle of the thumb of a slider is, for a part of its way. */
const leftOf = (part: number) => `calc(10px + ${part} * (100% - 20px))`

/** Where each `play` ends. */
const Marks = memo(function Marks({ marks, length }: { marks: readonly number[]; length: number }) {
  return (
    <span className="absolute inset-x-0 top-1/2 h-0" aria-hidden="true">
      {marks.map(mark => <i key={mark} className="player-mark" style={{ left: leftOf(mark / length) }} />)}
    </span>
  )
})

/** The number of the mark that was reached, or that the animation is on its way to. Null before anybody has played it. */
const markNow = (marks: readonly number[], time: number | null, isPlaying: boolean) => {
  if (time === null) return marks.length - 1
  const next = marks.findIndex(mark => mark > time + 1e-6)
  if (next < 0) return marks.length - 1
  return isPlaying ? next : next - 1
}

/** Tells people who cannot see the picture what each step does. */
function StepNews({ wasUsed }: { wasUsed: boolean }) {
  const { films, drawnBy, history: { board: { frames } } } = useApp()
  const marks = marksOf(films)
  const index = usePlaying(({ time, direction }) => markNow(marks, time, direction !== 0))
  const repeats = usePlaying(state => state.repeats && state.direction !== 0)
  const text = useMemo(() => {
    if (index === 0) return 'The start'
    const told = frames.flatMap(frame => {
      const film = films[frame.id]
      const isHere = (moment: number) => Math.abs(moment - marks[index]) < 1e-6
      const step = film?.timeline.steps.find(({ to }) => isHere(to)) ?? (film?.timeline.tracks.some(([{ at }]) => isHere(at)) ? { from: marks[index], to: marks[index] } : undefined)
      if (!film || !step) return []
      const said = tellStep(film, step, drawnBy[frame.id] === frame.code ? frame.code : null, frame)
      return Object.keys(films).length > 1 ? `${nameOfFrame(frame)}: ${said}` : said
    })
    return `Step ${index} of ${marks.length - 1}. ${told.join('. ')}`
  }, [films, marks, index, frames, drawnBy])
  // It is always there, because a screen reader does not read what comes together with its text. The same again and again helps nobody
  return <p role="status" className="sr-only" data-testid="step-news">{wasUsed && !repeats && text}</p>
}

/** Plays the animations of the board, below it. All of them share one time. See `PlayerPlace`. */
export default function Player() {
  const films = useApp(state => state.films)
  const { time, direction, speed, repeats } = usePlaying()
  const wasUsed = usePlaying(state => state.wasUsed)
  const length = lengthOf(films)
  const now = Math.min(time ?? length, length)
  const isPlaying = direction === 1
  return (
    <section aria-label="Animation" className="board-player">
      <div className="player-time">
        <div className="relative flex-1 min-w-0">
          {length > 0 && <Marks marks={marksOf(films)} length={length} />}
          <Slider
            className="relative" aria-label="Time" aria-valuetext={`${now.toFixed(1)} of ${length.toFixed(1)} seconds`} min={0} max={length} step={0.01} value={now} onChange={goTo}
            onKeyDown={event => {
              const by = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 } as const)[event.key]
              if (by) goToMark(by)
              else if (event.key === ' ') togglePlay()
              else return
              event.preventDefault()
            }}
          />
        </div>
        <span className="shrink-0 min-w-18 text-right font-mono text-xs text-text-secondary" aria-hidden="true">{now.toFixed(1)} / {length.toFixed(1)} s</span>
      </div>
      <div className="player-keys">
        <button className="key key-flat key-icon" disabled={nextMark(films, time, -1) === null} onClick={() => goToMark(-1)} aria-label="Step back" title="Step back (←)"><Icon name="before" className="w-4.5 h-4.5" /></button>
        <button className="key key-flat key-icon" aria-pressed={direction === -1} onClick={() => (direction === -1 ? togglePlay() : play(-1))} aria-label={direction === -1 ? 'Pause' : 'Play backwards'} title={direction === -1 ? 'Pause (Space)' : 'Play backwards'}>
          <Icon name={direction === -1 ? 'pause' : 'run'} className={`w-4 h-4 ${direction === -1 ? '' : '-scale-x-100'}`} />
        </button>
        <button className="key key-main key-icon" onClick={() => (direction === -1 ? play(1) : togglePlay())} aria-label={isPlaying ? 'Pause' : 'Play'} title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}><Icon name={isPlaying ? 'pause' : 'run'} className="w-4 h-4" /></button>
        <button className="key key-flat key-icon" disabled={nextMark(films, time, 1) === null} onClick={() => goToMark(1)} aria-label="Next step" title="Next step (→)"><Icon name="after" className="w-4.5 h-4.5" /></button>
        <button className="key key-flat key-icon" aria-pressed={repeats} onClick={() => usePlaying.setState({ repeats: !repeats })} aria-label="Repeat" title="Repeat"><Icon name="repeat" className="w-4.5 h-4.5" /></button>
        <select className="player-speed" aria-label="Speed" title="Speed" value={speed} onChange={({ target }) => usePlaying.setState({ speed: Number(target.value) as Speed })}>
          {SPEEDS.map(one => <option key={one} value={one}>{one}×</option>)}
        </select>
      </div>
      <StepNews wasUsed={wasUsed} />
    </section>
  )
}
