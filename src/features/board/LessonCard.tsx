import { useEffect, useRef } from 'react'
import { goToStep } from '../../store/lesson'
import { useApp } from '../../store/state'
import { useUi } from '../../store/ui'
import Icon from '../../ui/Icon'
import Link from '../../ui/Link'

export const useHasLesson = () => useApp(state => state.history.board.lesson !== undefined)

/** The present step of a lesson, above the sliders. */
export default function LessonCard() {
  const lesson = useApp(state => state.history.board.lesson)
  const name = useApp(state => state.history.board.settings.name)
  const isViewer = useUi(state => state.isViewer)
  const text = useRef<HTMLDivElement>(null)
  const at = lesson?.at
  useEffect(() => { if (text.current) text.current.scrollTop = 0 }, [at])
  if (!lesson) return null
  const { steps } = lesson
  const step = steps[lesson.at]
  const isLast = lesson.at === steps.length - 1
  return (
    <section aria-label={`Lesson: ${name}`} className="board-lesson">
      <div ref={text} className="lesson-text" role="group" aria-label="Text of the step" tabIndex={0}>
        {/* A screen reader reads the new step while the focus stays on the button */}
        <div role="status">
          <p className="text-sm text-text-secondary">Step {lesson.at + 1} of {steps.length}</p>
          <h2 className="mt-0.5 text-xl short:text-lg">{step.title}</h2>
          {step.text.split('\n').map((part, index) => <p key={index} className="mt-2">{part}</p>)}
        </div>
      </div>
      <div className="lesson-keys">
        <button className="key" disabled={lesson.at === 0} onClick={() => goToStep(lesson.at - 1)}>Back</button>
        {isLast && !isViewer
          ? <Link to={{ page: 'lessons' }} className="key"><Icon name="lesson" className="w-4 h-4" />More lessons</Link>
          : <button className="key key-main" disabled={isLast} onClick={() => goToStep(lesson.at + 1)}>Next</button>}
      </div>
    </section>
  )
}
