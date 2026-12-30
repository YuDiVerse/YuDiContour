import type { AnchorHTMLAttributes, MouseEvent } from 'react'
import { navigate, pathOf, type Route } from '../store/route'

interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: Route
  /** A place on the page, with its #. */
  hash?: string
}

/** A real link, so that it can open in a new tab. A plain click stays in the app. */
export default function Link({ to, hash = '', onClick, ...rest }: LinkProps) {
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event)
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate(to, hash)
  }
  return <a href={pathOf(to) + hash} onClick={follow} {...rest} />
}
