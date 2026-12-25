import { LEGAL } from './contact'
import Link from '../../ui/Link'
import { Contact, List, Operator, Part, TextPage, ValidFrom } from './Texts'

/** A draft for a lawyer, see docs/legal.md. */
export default function TermsPage() {
  return (
    <TextPage title="Terms of use" intro={<ValidFrom />}>
      <Part title="Who we are">
        <p>Contour (“the app”) is run by <Operator />. You reach us at <Contact />.</p>
      </Part>
      <Part title="Who may use it">
        <p>You have to be 18 or older, with an account or without one. When you create an account, you confirm this.</p>
      </Part>
      <Part title="What you get">
        <List>
          <li>The app is free. Without an account your boards are only in your browser, and you look after them yourself.</li>
          <li>With an account we store your boards within the limits that the app shows. The service can stop for the rest of a day when it is used a lot.</li>
          <li>We can change or end the service. If we end it, we tell account holders <mark className="px-1 rounded bg-(--ring) text-inherit">[how long before: for the lawyer]</mark> so that they can download their boards.</li>
        </List>
      </Part>
      <Part title="What belongs to you">
        <p>Your boards, your code and your data stay yours. You allow us to store, copy and show them as far as the app needs that: to you, and to others when you share a board. When you stop sharing, others cannot open it any more. People who made a copy keep it, and search engines and messengers can keep a title and a picture.</p>
      </Part>
      <Part title="What you may not do">
        <List>
          <li>Share something that is against the law, that hurts or deceives people, or that belongs to somebody else.</li>
          <li>Share data about other people without a right to do so.</li>
          <li>Attack the app or other people with it, or use it so much that it stops for others.</li>
        </List>
        <p>We can hide such a board and block the account. Everybody can report a shared board on its page. If you think that a decision is wrong, write to us.</p>
      </Part>
      <Part title="AI and other services">
        <p>The assistant uses a provider that you choose, with your own key and at your own cost. The terms of that provider apply between you and them. The same is true for apps that you connect. What a model or a connected app writes can be wrong.</p>
      </Part>
      <Part title="No guarantee">
        <p>The app is for learning and exploring. Results can be wrong, so do not rely on them where a mistake can hurt somebody or cost money. <mark className="px-1 rounded bg-(--ring) text-inherit">[Limits of liability, as the law of the country allows: for the lawyer]</mark></p>
      </Part>
      <Part title="The rest">
        <p>You can delete your account at any time. <Link to={{ page: 'privacy' }} className="link">The privacy policy</Link> says what we store. If we change these terms, we say so in the app before the change is valid. <mark className="px-1 rounded bg-(--ring) text-inherit">[Which law applies, and which court: for the lawyer]</mark></p>
        {LEGAL.validFrom === null && <p className="text-text-secondary">The marked places are open.</p>}
      </Part>
    </TextPage>
  )
}
