import { useEffect, type ReactNode } from 'react'
import PageShell from '../../app/PageShell'
import { LIMITS } from '../../core/board/limits'
import { DRAWING_GROUPS } from '../../core/code/drawing'
import { isOptional, type DocumentedFunction } from '../../core/code/reference'
import { tryoutName } from '../../examples/tryouts'
import { useRoute } from '../../store/route'
import Icon from '../../ui/Icon'
import Link from '../../ui/Link'

/** The reference. The functions come from the docstrings of the Python package, so they cannot be out of date. */

function Code({ children }: { children: string }) {
  return <pre className="p-4 rounded-2xl bg-panel shadow-[0_0_0_1px_var(--ring)] text-sm font-mono overflow-x-auto" tabIndex={0}>{children}</pre>
}

function FunctionPart({ one: { name, summary, details, arguments: list, examples } }: { one: DocumentedFunction }) {
  return (
    <section id={name} tabIndex={-1} aria-labelledby={`${name}-title`} className="pt-6 border-t scroll-mt-16 outline-none">
      <h4 id={`${name}-title`} className="font-mono text-xl font-semibold break-words">
        {name}<span className="font-normal text-base text-text-secondary">({list.map(argument => (isOptional(argument) ? `${argument.name}=…` : argument.name)).join(', ')})</span>
      </h4>
      <p className="mt-2">{summary}</p>
      {details.map(text => <p key={text} className="mt-2 text-text-secondary">{text}</p>)}
      <dl className="mt-4 space-y-1.5 text-sm">
        {list.map(argument => (
          <div key={argument.name} className="sm:grid grid-cols-[8.5rem_1fr] gap-3">
            <dt className="font-mono font-semibold">{argument.name}</dt>
            <dd className="text-text-secondary">{argument.text || (isOptional(argument) ? 'You can leave it out.' : '')}</dd>
          </div>
        ))}
      </dl>
      {examples.length > 0 && (
        <div className="mt-4 space-y-3">
          <Code>{examples.join('\n')}</Code>
          <Link to={{ page: 'example', name: tryoutName(name) }} className="key"><Icon name="run" className="w-4 h-4" />Try {name}</Link>
        </div>
      )}
    </section>
  )
}

function Topic({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return <section id={id} tabIndex={-1} aria-labelledby={`${id}-title`} className="mt-10 space-y-3 scroll-mt-16 outline-none"><h2 id={`${id}-title`} className="text-2xl">{title}</h2>{children}</section>
}

const idOf = (title: string) => title.toLowerCase().replaceAll(' ', '-')

const TOPICS = [['start', 'How it works'], ['functions', 'Drawing functions'], ['animations', 'Animations'], ['space', 'In 3D'], ['coordinates', 'Other coordinates'], ['formulas', 'Functions and formulas'], ['detail', 'More detail'], ['breaks', 'Breaks'], ['runs', 'Runs']] as const

export default function DocsPage() {
  // The browser goes to such a place only when it loads the page itself. Every visit is a new route
  const route = useRoute(state => state.route)
  useEffect(() => {
    const place = location.hash && document.getElementById(location.hash.slice(1))
    if (!place) return
    place.scrollIntoView()
    place.focus({ preventScroll: true })
  }, [route])
  return (
    <PageShell>
      <div className="lg:grid grid-cols-[14rem_minmax(0,1fr)] gap-12 pt-6">
        <nav aria-label="On this page" className="max-lg:hidden sticky top-20 self-start max-h-[calc(100dvh-6rem)] overflow-y-auto text-sm">
          <ul className="space-y-1">
            {TOPICS.map(([id, title]) => (
              <li key={id}>
                <a href={`#${id}`} className="block py-1 font-medium hover:text-link">{title}</a>
                {id === 'functions' && DRAWING_GROUPS.map(group => (
                  <div key={group.title} className="ml-3 mb-2">
                    <a href={`#${idOf(group.title)}`} className="block py-0.5 text-text-secondary hover:text-text-primary">{group.title}</a>
                    <ul className="ml-3">{group.functions.map(({ name }) => <li key={name}><a href={`#${name}`} className="block py-0.5 font-mono text-text-secondary hover:text-text-primary">{name}</a></li>)}</ul>
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 max-w-2xl">
          <h1 className="text-5xl max-sm:text-4xl">Drawing with Python</h1>
          {/* The list at the side needs a wide window */}
          <label className="lg:hidden block mt-5 text-sm font-medium">
            Go to a function
            <select className="field mt-1 font-normal" value="" onChange={({ target }) => { location.hash = target.value }}>
              <option value="" disabled>Choose one</option>
              {DRAWING_GROUPS.map(group => <optgroup key={group.title} label={group.title}>{group.functions.map(({ name }) => <option key={name} value={name}>{name}</option>)}</optgroup>)}
            </select>
          </label>
          <Topic id="start" title="How it works">
            <p>You do not need Python to use a board. Every tool of a board writes one line of it for you, and here is what these lines mean.</p>
            <p>Each frame has its own code. It knows the functions on this page without an import. It also has NumPy as <code>np</code>, the module <code>math</code>, and the sliders of the frame by their names.</p>
            <Code>{"# With a slider a\nplot('sin(a*x)', -5, 5)\ndraw([1, a], color='#d6457f')"}</Code>
          </Topic>
          <Topic id="functions" title="Drawing functions">
            <p>Those that start with <code>plot</code> draw something with a formula. Everything that draws takes <code>color</code>. Many give back what they found, such as a slope or a point, so you can write <code>print(plot_tangent('x**2', 1))</code> or use it in the next line.</p>
            {DRAWING_GROUPS.map(({ title, functions }) => (
              <section key={title} id={idOf(title)} tabIndex={-1} aria-labelledby={`${idOf(title)}-title`} className="pt-4 scroll-mt-16 outline-none">
                <h3 id={`${idOf(title)}-title`} className="text-xl">{title}</h3>
                <div className="space-y-8 pt-4">{functions.map(one => <FunctionPart key={one.name} one={one} />)}</div>
              </section>
            ))}
          </Topic>
          <Topic id="animations" title="Animations">
            <p>The code runs once and says what changes, one <code>play</code> after the other. After that you play it below the board as often as you like, also backwards, and you can go to every moment. Python has nothing to do then.</p>
            <Code>{"v = draw([2, 1])\nplay(v.to([1, 3]), v.color('#ef4444'), time=2)\nwait(0.5)\nplay(v.rotate(np.pi/2))\n\np = plot('x**2', -2, 2)\nplay(p.to(plot('sin(x)', -2, 2)))"}</Code>
            <p>What is drawn before the first <code>play</code> is there from the start, and what is drawn later appears when the <code>play</code> above it ends. With <code>fade_in</code> it appears slowly. The changes in one <code>play</code> happen at the same time.</p>
            <p>Some functions give numbers and not a drawing, such as <code>fill_determinant</code>. Then a name for the drawing comes from <code>with drawing() as area:</code>, and everything below it belongs to that name.</p>
            <Code>{"with drawing() as area:\n    size = fill_determinant([[2, 1], [0, 1]])\nplay(area.opacity(0.3))"}</Code>
            <p>For everything else there is <code>change</code>. It calls your function with a number that goes from one value to another.</p>
            <Code>{"play(change(lambda t: draw([np.cos(t), np.sin(t)]), 0, 2*np.pi), time=3)"}</Code>
            <p>A formula becomes another one sign by sign: what both have moves to its new place. <code>pairs</code> says what belongs together when the signs are different. With <code>part</code> you point at a piece of it, and <code>write</code> draws a formula or a curve from its start to its end. A formula, a circle and <code>draw_polygon</code> can also become each other.</p>
            <Code>{"f = show_formula('a^2 + b^2 = c^2', [0, 2])\nplay(write(f))\nplay(f.part('c^2').box())\nplay(f.to(show_formula('a^2 = c^2 - b^2', [0, 2])), time=2)\n\ng = show_formula('y = 2x', [0, -1])\nplay(g.to(show_formula('y = 2t', [0, -1]), pairs={'x': 't'}))"}</Code>
            <p>The frame itself can change too. <code>space</code> moves its axes together with everything in it, except what you <code>keep</code>. In other coordinates it also makes straight axes round, with <code>bend</code>. <code>view</code> looks at another place of a flat frame, and <code>camera</code> goes around a frame in 3D.</p>
            <Code>{"v = draw([1, 1])\nspace.keep(v)\nplay(space.to([[2, 1], [0, 1]]), time=2)\nplay(view.to([1, 1], zoom=2))\nplay(view.reset())"}</Code>
            <p>Without Python: select a thing on the board, choose Animate, and move it to its end. The form writes the line with <code>play</code> for you.</p>
            <p>All frames of a board share one time. An animation can take {LIMITS.animationSeconds / 60} minutes and have {LIMITS.animationSteps} steps. In the settings you choose when it plays by itself.</p>
          </Topic>
          <Topic id="space" title="In 3D">
            <p>A frame is flat or in 3D, and you can change that in its properties. In 3D the axis z points up.</p>
            <p>Things with two coordinates, such as <code>draw([2, 1])</code>, lie in the plane z = 0 there. A flat frame shows points, vectors and curves with three coordinates from above. Surfaces need a frame in 3D.</p>
          </Topic>
          <Topic id="coordinates" title="Other coordinates">
            <p>The numbers in the code of a frame are x and y, and z in 3D. In its properties you can choose what they mean instead. Then the same functions draw with the new coordinates, and curves, areas and surfaces bend together with the grid.</p>
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Coordinates">
              <table className="w-full text-left text-sm">
                <thead><tr className="border-b"><th className="py-1.5 pr-4">Coordinates</th><th className="py-1.5 pr-4">A point</th><th className="py-1.5">A graph or a surface</th></tr></thead>
                <tbody>
                  {[['Polar', '(r, theta)', 'r over theta'], ['Logarithmic', '(x, y)', 'y over x'], ['Cylindrical, in 3D', '(r, theta, z)', 'z over r and theta'], ['Spherical, in 3D', '(r, theta, phi)', 'r over theta and phi'], ['Own', '(u, v) or (u, v, w)', 'the last one over the others']].map(([name, point, graph]) => <tr key={name} className="border-b"><td className="py-1.5 pr-4">{name}</td><td className="pr-4 font-mono">{point}</td><td>{graph}</td></tr>)}
                </tbody>
              </table>
            </div>
            <Code>{"# In a frame with polar coordinates\nplot('2*cos(2*theta)', 0, 2*np.pi)\ndraw((2, np.pi/4), color='#d6457f')"}</Code>
            <p>Angles are in radians. The angle θ goes around, and φ comes down from the z axis. An arrow is always straight, from the place of its start to the place of its end. In polar coordinates a negative r lies on the opposite side.</p>
            <p>For your own coordinates you write where a point lies, such as <code>x = u*cos(v)</code> and <code>y = u*sin(v)</code>. These formulas can use the sliders of the frame.</p>
            <p>Some values have no place, such as 0 on an axis with a logarithm. They are left out, and the board says how many there were. Circles, polygons and the like have straight sides or equal distances, so in such a frame they say why they are not drawn. “Bend shapes too” in the properties draws them anyway, with every point at its new place.</p>
          </Topic>
          <Topic id="formulas" title="Functions and formulas">
            <p>A curve or a surface needs a formula as text, or a function.</p>
            <p><b>A formula</b>, such as <code>'sin(a*x)'</code>, uses the operators of Python, so a power is <code>x**2</code>. It knows the variables of the plot, the sliders of the frame, <code>pi</code>, <code>e</code>, <code>tau</code> and the usual functions. In the forms of the tools you can also write x² or 2x.</p>
            <p><b>A function</b>, such as <code>lambda x: np.sin(x)</code>, gets a whole NumPy array at once. If it cannot take one, it is called once for each value, which is much slower. <code>plot_parametric</code> also takes one function that gives <code>[x, y]</code> or <code>[x, y, z]</code>.</p>
          </Topic>
          <Topic id="detail" title="More detail">
            <p><code>plot</code> and <code>plot_parametric</code> take more points where the curve bends, and calculate again after a zoom. The others work with cells, and <code>resolution</code> is the number of cells along each side of the range:</p>
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Resolutions">
              <table className="w-full text-left text-sm">
                <thead><tr className="border-b"><th className="py-1.5 pr-4">Function</th><th className="py-1.5 pr-4">Usual</th><th className="py-1.5">Most</th></tr></thead>
                <tbody className="font-mono">
                  {[['plot_implicit', 200, 1000], ['plot_levels', 200, 1000], ['plot_surface', 100, 500], ['plot_implicit_3d', 50, 120], ['plot_quadric', 50, 120]].map(([name, usual, most]) => <tr key={name} className="border-b"><td className="py-1.5 pr-4">{name}</td><td className="pr-4">{usual}</td><td>{most}</td></tr>)}
                </tbody>
              </table>
            </div>
            <p>A detail that is smaller than one cell can be missed. A place where the function touches zero without a change of its sign, such as <code>(x - y)**2</code>, is not drawn, and the board says so when it finds one.</p>
          </Topic>
          <Topic id="breaks" title="Breaks">
            <p>Curves and surfaces have a gap at a pole, at a jump and where the function has no value. When a curve has more poles than a screen can show, such as <code>tan(1/x)</code> near 0, a part is left out and the board says so.</p>
          </Topic>
          <Topic id="runs" title="Runs">
            <p>Every run starts with new variables. It ends after {LIMITS.runSeconds} seconds, or when you press Stop. <code>import scipy</code>, <code>sympy</code>, <code>pandas</code> and <code>sklearn</code> work too, and download the package the first time.</p>
          </Topic>
        </div>
      </div>
    </PageShell>
  )
}
