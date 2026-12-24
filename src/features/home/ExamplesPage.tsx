import PageShell from '../../app/PageShell'
import { EXAMPLES } from '../../examples/examples'
import ExampleCard from './ExampleCard'

export default function ExamplesPage() {
  return (
    <PageShell>
      <h1 className="pt-10 max-sm:pt-6 text-4xl max-sm:text-3xl">Examples</h1>
      <p className="mt-3 max-w-xl text-text-secondary">Each one opens as a new board of your own. Move its sliders, then look at the code and change it. You cannot break anything.</p>
      <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {EXAMPLES.map((example, index) => <ExampleCard key={example.name} example={example} isFirst={index < 3} />)}
      </div>
    </PageShell>
  )
}
