import { pictureOf, type Example } from '../../examples/examples'
import { lessonPicture, type Lesson } from '../../examples/lessons'
import { themeName, usePreferences } from '../../store/preferences'
import type { Route } from '../../store/route'
import Link from '../../ui/Link'

/** A board to open, with its picture. */
function Card({ to, picture, title, text, subject }: { to: Route; picture: (theme: 'light' | 'dark') => string; title: string; text: string; subject?: string }) {
  // Renders again when the system changes its theme too
  const theme = usePreferences(() => themeName())
  return (
    <Link to={to} className="tile group flex flex-col">
      <span className="shrink-0 overflow-hidden"><img src={picture(theme)} alt="" width={640} height={400} loading="lazy" decoding="async" className="tile-picture w-full aspect-8/5 object-cover" /></span>
      <span className="flex-1 flex flex-col px-5 pt-4 pb-5">
        <span className="flex items-baseline justify-between gap-3">
          <strong className="text-lg leading-tight font-semibold">{title}</strong>
          {subject && <span className="shrink-0 text-xs text-text-secondary">{subject}</span>}
        </span>
        <span className="mt-1.5 text-sm text-text-secondary">{text}</span>
      </span>
    </Link>
  )
}

export const ExampleCard = ({ example: { name, title, text, subject } }: { example: Example }) =>
  <Card to={{ page: 'example', name }} picture={theme => pictureOf(name, theme)} title={title} text={text} subject={subject} />

export const LessonTile = ({ lesson: { name, title, text } }: { lesson: Lesson }) =>
  <Card to={{ page: 'lesson', name }} picture={theme => lessonPicture(name, theme)} title={title} text={text} />
