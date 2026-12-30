import { loadProviders } from '../../store/providers'
import Link from '../../ui/Link'

/** The keys are here, and what opens them did not come. */
export default function KeyProblem({ text }: { text: string }) {
  return (
    <div role="alert" className="message tone-error text-sm text-text-primary">
      <p>{text}</p>
      <div className="flex flex-wrap gap-2 mt-2">
        <button className="key" onClick={() => void loadProviders()}>Try again</button>
        <Link to={{ page: 'account' }} className="key">Your account</Link>
      </div>
    </div>
  )
}
