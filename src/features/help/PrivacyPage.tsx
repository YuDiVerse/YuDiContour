import type { ReactNode } from 'react'
import Link from '../../ui/Link'
import { Contact, List, Operator, Part, TextPage, ValidFrom } from './Texts'

/** A draft for a lawyer, see docs/legal.md. Everything here has to be true for the code: change both together. */

const STORED: readonly [what: string, why: string, howLong: string][] = [
  ['Your email address, your name and the address of your profile picture, from the way you sign in', 'To know that it is you, and to show you which account it is', 'Until you delete the account'],
  ['When you confirmed that you are 18 or older', 'To prove that we asked', 'Until you delete the account'],
  ['Your boards, up to ten older versions of each, their pictures and their data', 'So that you have them on all your devices', 'Until you delete them. Boards in the trash go after 30 days'],
  ['What you share: a copy of the board with its title, text and pictures', 'So that others can open it', 'Until you stop sharing it'],
  ['Which apps you connected, and when they were last used', 'So that they can work with your boards, and so that you can stop them', 'Until you disconnect them, or 31 days after the last use'],
  ['A random secret for your account, if you use the assistant', 'Your browser needs it to open the AI key that it keeps. The key itself never reaches us', 'Until you delete the account'],
  ['How much your account wrote today', 'To protect the service from too much use', 'Until the next day on which you save something'],
]

const Row = ({ cells: [first, ...rest], as: Cell = 'td' }: { cells: readonly ReactNode[]; as?: 'td' | 'th' }) => (
  <tr className="border-t align-top"><Cell className="py-2 pr-4 text-left font-medium">{first}</Cell>{rest.map((cell, index) => <Cell key={index} className={`py-2 pr-4 text-left ${Cell === 'th' ? 'font-medium' : ''}`}>{cell}</Cell>)}</tr>
)

export default function PrivacyPage() {
  return (
    <TextPage title="Privacy" intro={<ValidFrom />}>
      <Part title="In short">
        <List>
          <li>Without an account we store nothing about you. Your boards stay in your browser.</li>
          <li>No advertisements, no analytics, no cookies.</li>
          <li>Keys for AI providers never reach us.</li>
        </List>
      </Part>
      <Part title="Who is responsible">
        <p><Operator />. Contact: <Contact />.</p>
      </Part>
      <Part title="What we store when you have an account">
        <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="What we store">
          <table className="w-full min-w-120 text-sm">
            <thead><Row as="th" cells={['What', 'Why', 'How long']} /></thead>
            <tbody>{STORED.map(cells => <Row key={cells[0]} cells={cells} />)}</tbody>
          </table>
        </div>
        <p>Once a week we make a copy of the database for emergencies. It is deleted after at most five weeks. So what you delete can be in such a copy for that long, and nobody uses it for anything else.</p>
        <p>If we block an account, we keep the id of the user, the email address with the sign-in service, and the times of the confirmation, the account and the block, also after the account is deleted. Without them, a new account would end the block.</p>
      </Part>
      <Part title="Everybody who opens the app">
        <List>
          <li>Our host Cloudflare gets the network address of every visitor, as every server does. We use it for some seconds to count requests, so that one computer cannot stop the service. We do not store it.</li>
          <li>When something fails on the server, a log keeps the kind of the error for some days. It has no board, no key and no address.</li>
          <li>When you report a board, we store the reason and your text, and not who you are.</li>
          <li>Your browser stores your boards, your settings and, if you want, your AI key, which stays there encrypted after you sign out. You can delete them in the settings of the browser.</li>
        </List>
      </Part>
      <Part title="Who else gets something">
        <List>
          <li><b className="font-medium">Cloudflare</b> runs the server and stores the boards, in data centres in the European Union.</li>
          <li><b className="font-medium">Google (Firebase)</b> does the sign-in and stores your email address for it. That can be in the USA. Only the account page loads it, and when you are signed in. If you sign in with GitHub, GitHub knows about it.</li>
          <li><b className="font-medium">The AI provider that you choose</b> gets your questions and the open board directly from your browser. We do not see them.</li>
          <li><b className="font-medium">Apps that you connect</b> read the boards that they ask for.</li>
        </List>
        <p>We sell nothing and give nothing to anybody else, except when the law makes us.</p>
      </Part>
      <Part title="Your rights">
        <p>In <Link to={{ page: 'account' }} className="link">your account</Link> you can download what we know about you and your boards with their data, change your name, and delete everything. You can ask us what we have about you, have it corrected, or object. The download does not have the older versions of your boards, their pictures, the copies that you share and the secret for your AI key. Ask us if you want these too. You can also complain to the data protection authority of your country.</p>
        <p><mark className="px-1 rounded bg-(--ring) text-inherit">[Legal basis for each row of the table, contracts with Cloudflare and Google, and transfer to the USA: for the lawyer]</mark></p>
      </Part>
      <Part title="Changes">
        <p>If this changes, we say so in the app before the change is valid.</p>
      </Part>
    </TextPage>
  )
}
