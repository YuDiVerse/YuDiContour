import type { ReactNode } from 'react'
import PageShell from '../../app/PageShell'
import Copied from '../../ui/Copied'
import Link from '../../ui/Link'

/** How to use the boards from Claude and other apps that speak MCP. */

function Part({ title, children }: { title: string; children: ReactNode }) {
  return <section className="mt-10 space-y-3"><h2 className="text-2xl">{title}</h2>{children}</section>
}

const Steps = ({ children }: { children: ReactNode }) => <ol className="list-decimal pl-5 space-y-2">{children}</ol>
const Menu = ({ children }: { children: string }) => <b className="font-medium">{children}</b>

export default function SetupPage() {
  const address = `${location.origin}/mcp`
  return (
    <PageShell>
      <div className="max-w-2xl mx-auto pt-8">
        <h1 className="text-5xl max-sm:text-4xl">Contour in Claude and other apps</h1>
        <p className="mt-4 text-text-secondary">Tell an AI app what you want to see, and it makes a board for you. It can also read your boards and change them. You need an account here, because the app works with the boards in it.</p>
        <div className="mt-6"><Copied label="The address of Contour for apps" text={address} /></div>

        <Part title="Claude">
          <p className="text-text-secondary">On the web and in the desktop app. In a team, an owner adds it once for everybody.</p>
          <Steps>
            <li>Open <a className="link" href="https://claude.ai/customize/connectors" target="_blank" rel="noopener">the connectors of Claude</a>.</li>
            <li>Choose <Menu>Add</Menu> and then <Menu>Add custom connector</Menu>.</li>
            <li>Paste the address from above. Leave the other settings as Claude chooses them.</li>
            <li>Choose <Menu>Connect</Menu>. Contour opens and asks you whether Claude may use your boards.</li>
          </Steps>
        </Part>

        <Part title="Claude Code">
          <Copied label="Run this in a terminal" text={`claude mcp add --transport http contour ${address}`} />
          <p>Then start Claude Code, type <code className="font-mono">/mcp</code>, choose <Menu>contour</Menu> and sign in.</p>
        </Part>

        <Part title="Other apps">
          <p>Every app that connects to remote MCP servers over HTTP can use the address, when it identifies itself with a client ID metadata document. Apps that need to be registered first, or that ask for a key, cannot be connected.</p>
        </Part>

        <Part title="What you can ask for">
          <ul className="list-disc pl-5 space-y-2">
            <li>“Make a Contour board that shows why the determinant is an area, with sliders for the matrix.”</li>
            <li>“Look at my board about Fourier series and explain the second frame.”</li>
            <li>“Add a frame with the derivative to that board.”</li>
          </ul>
        </Part>

        <Part title="Good to know">
          <ul className="list-disc pl-5 space-y-2">
            <li>The app gives you a link to the board. Its code runs in your browser, after you have pressed Run. The app does not see the picture, so tell it when something is wrong.</li>
            <li>Each piece of work is a version of its own. You go back to the one from before in the history of the board.</li>
            <li>The app cannot share, publish or delete boards. Whoever runs the app gets to see the boards that it reads.</li>
            <li>You see all connected apps in <Link to={{ page: 'account' }} className="link">your account</Link>, and you can disconnect them there. They stop at once.</li>
          </ul>
        </Part>
      </div>
    </PageShell>
  )
}
