import { pictureOf, type Example } from '../../examples/examples'
import { themeName, usePreferences } from '../../store/preferences'
import Link from '../../ui/Link'

export default function ExampleCard({ example: { name, title, text, subject } }: { example: Example }) {
  // Renders again when the system changes its theme too
  const theme = usePreferences(() => themeName())
  return (
    <Link to={{ page: 'example', name }} className="tile group flex flex-col">
      <span className="shrink-0 overflow-hidden"><img src={pictureOf(name, theme)} alt="" width={640} height={400} loading="lazy" decoding="async" className="tile-picture w-full aspect-8/5 object-cover" /></span>
      <span className="flex-1 flex flex-col px-5 pt-4 pb-5">
        <span className="flex items-baseline justify-between gap-3">
          <strong className="text-lg leading-tight font-semibold">{title}</strong>
          <span className="shrink-0 text-xs text-text-secondary">{subject}</span>
        </span>
        <span className="mt-1.5 text-sm text-text-secondary">{text}</span>
      </span>
    </Link>
  )
}
