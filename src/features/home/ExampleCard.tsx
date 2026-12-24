import { pictureOf, type Example } from '../../examples/examples'
import { themeName, usePreferences } from '../../store/preferences'
import Link from '../../ui/Link'

export default function ExampleCard({ example: { name, title, text, subject }, isFirst }: { example: Example; /** Its picture is at the top of the page. */ isFirst?: boolean }) {
  // Renders again when the system changes its theme too
  const theme = usePreferences(() => themeName())
  return (
    <Link to={{ page: 'example', name }} className="group flex flex-col rounded-xl overflow-hidden border-2 bg-panel hover:border-primary focus-visible:border-primary transition-[border-color,transform] hover:-translate-y-0.5">
      <img src={pictureOf(name, theme)} alt="" width={640} height={400} loading={isFirst ? 'eager' : 'lazy'} decoding="async" className="w-full aspect-8/5 object-cover border-b bg-board" />
      <span className="flex-1 flex flex-col p-4">
        <span className="text-xs font-semibold text-text-secondary">{subject}</span>
        <strong className="mt-0.5 text-lg leading-tight [font-stretch:110%] group-hover:text-primary">{title}</strong>
        <span className="mt-1.5 text-sm text-text-secondary">{text}</span>
      </span>
    </Link>
  )
}
