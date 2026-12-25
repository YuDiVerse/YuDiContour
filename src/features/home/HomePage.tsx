import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import PageShell from '../../app/PageShell'
import { EXAMPLES, type Example } from '../../examples/examples'
import { LESSONS } from '../../examples/lessons'
import { themeName, usePreferences } from '../../store/preferences'
import { useRoute, type Route } from '../../store/route'
import Link from '../../ui/Link'
import Slider from '../../ui/Slider'
import { ExampleCard, LessonTile } from './Cards'
import { STAGED, type Staged } from './scenes'
import StageView, { posterOf } from './StageView'

const exampleOf = ({ name }: Staged): Example => EXAMPLES.find(one => one.name === name)!
const sliderOf = (staged: Staged) => exampleOf(staged).sliders.find(({ name }) => name === staged.slider)!
const digitsOf = (step: number) => String(step).split('.')[1]?.length ?? 0

/** One thing to move, large, before anything has to be learned or loaded. */
function First() {
  const [chosen, setChosen] = useState({ staged: STAGED[0], value: sliderOf(STAGED[0]).value })
  const { staged, value } = chosen
  const { title, text } = exampleOf(staged)
  const { min, max, step } = sliderOf(staged)
  const [isChanged, setIsChanged] = useState(false)
  const theme = usePreferences(() => themeName())
  // The slider follows the finger, also when a surface takes longer. A scene and its value stay together
  const drawn = useDeferredValue(chosen)
  const scene = useMemo(() => drawn.staged.make(drawn.value), [drawn])

  const choose = (next: typeof chosen) => {
    setChosen(next)
    setIsChanged(true)
  }
  return (
    <section className="first" aria-labelledby="first-title">
      <StageView staged={drawn.staged} scene={scene} title={title} isChanged={isChanged} />
      <div role="group" aria-label="Choose what to see" className="first-strip">
        {STAGED.map(one => (
          <button key={one.name} aria-pressed={one === staged} onClick={() => choose({ staged: one, value: sliderOf(one).value })} className="first-pick" title={exampleOf(one).title}>
            <img src={posterOf(one.name, theme, true)} alt="" width={320} height={225} decoding="async" />
            <span>{exampleOf(one).title}</span>
          </button>
        ))}
      </div>
      <div className="first-text">
        <h1 id="first-title">{title}</h1>
        <p>{text}</p>
      </div>
      <div className="first-slider">
        {/* The value is no `output`: the label would belong to that, and the slider would have no name */}
        <label className="block">
          <span className="flex justify-between gap-3 mb-1.5">{staged.label}<span className="font-mono font-medium" aria-hidden="true">{value.toFixed(digitsOf(step))}</span></span>
          <Slider value={value} min={min} max={max} step={step} onChange={next => choose({ staged, value: next })} />
        </label>
      </div>
      <Link to={{ page: 'example', name: staged.name, values: { [staged.slider]: value } }} className="first-open key key-main key-large">Open this board</Link>
    </section>
  )
}

/** What it is, for somebody who has never heard of it. Each one leads to something that already works. */
const PEOPLE: readonly { who: string; text: string; link: string; to: Route; hash?: string }[] = [
  { who: 'Students', text: 'See why a formula is true: move a number, and watch what follows.', link: 'Start a lesson', to: { page: 'lesson', name: 'determinant' } },
  { who: 'Teachers', text: 'Send a link, or put a living picture into your own page. Nobody needs an account to use it.', link: 'How sharing works', to: { page: 'help' }, hash: '#share' },
  { who: 'Creators', text: 'Exact pictures for an article or a video, as PNG or SVG, in light and dark.', link: 'Look at a surface', to: { page: 'example', name: 'waves' } },
  { who: 'Developers', text: 'Real Python with NumPy, SciPy and SymPy, in the browser. Claude can make boards too.', link: 'All functions', to: { page: 'docs' } },
  { who: 'Data and AI', text: 'Load a table and take a method apart: components, clusters, gradient descent.', link: 'Walk downhill in fog', to: { page: 'lesson', name: 'descent' } },
]

function About() {
  return (
    <section aria-labelledby="about-title" className="page-width pt-14">
      <h2 id="about-title" className="text-4xl max-sm:text-3xl">Maths that you can move</h2>
      <p className="mt-3 max-w-2xl text-text-secondary">Contour is a board without an end for functions, vectors, surfaces and data in 2D and 3D. Fill in a short form or write Python, then drag a slider. It is free, you can make boards without an account, and it is made for adults.</p>
      <ul className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-5">
        {PEOPLE.map(({ who, text, link, to, hash }) => (
          <li key={who} className="flex flex-col">
            <h3 className="text-lg">{who}</h3>
            <p className="mt-1 mb-2 text-sm text-text-secondary">{text}</p>
            <Link to={to} hash={hash} className="link mt-auto py-1.5 self-start">{link}</Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function HomePage() {
  // Both have an address of their own
  const part = useRoute(({ route: { page } }) => (page === 'lessons' || page === 'examples' ? page : null))
  useEffect(() => { if (part) document.getElementById(part)?.scrollIntoView() }, [part])
  return (
    <PageShell isWide>
      <First />
      <About />
      <section id="lessons" aria-labelledby="lessons-title" className="page-width scroll-mt-20 pt-16">
        <h2 id="lessons-title" className="text-4xl max-sm:text-3xl">Lessons</h2>
        <p className="mt-3 max-w-xl text-text-secondary">Each one starts with a question and leads to the answer in a few steps. The picture moves with you, and you can move it too.</p>
        {[...new Set(LESSONS.map(({ field }) => field))].map(field => (
          <section key={field} aria-label={field} className="mt-8">
            <h3 className="text-xl">{field}</h3>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {LESSONS.filter(one => one.field === field).map(lesson => <LessonTile key={lesson.name} lesson={lesson} />)}
            </div>
          </section>
        ))}
      </section>
      <section id="examples" aria-labelledby="examples-title" className="page-width scroll-mt-20 pt-16">
        <h2 id="examples-title" className="text-4xl max-sm:text-3xl">All examples</h2>
        <p className="mt-3 max-w-xl text-text-secondary">Each one opens as a board of your own. Move its sliders, then look at the code and change it. You cannot break anything.</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {EXAMPLES.map(example => <ExampleCard key={example.name} example={example} />)}
        </div>
      </section>
    </PageShell>
  )
}
