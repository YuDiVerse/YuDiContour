import type { ReactNode } from 'react'
import PageShell from '../../app/PageShell'
import { LEGAL } from './contact'

/** What the pages with text only share. */

export function TextPage({ title, intro, children }: { title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <PageShell>
      <div className="max-w-2xl mx-auto pt-8">
        <h1 className="text-5xl max-sm:text-4xl">{title}</h1>
        <div className="mt-4 text-text-secondary">{intro}</div>
        {children}
      </div>
    </PageShell>
  )
}

export function Part({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return <section id={id} tabIndex={id ? -1 : undefined} className="mt-10 space-y-3 scroll-mt-16 outline-none"><h2 className="text-2xl">{title}</h2>{children}</section>
}

export const List = ({ children }: { children: ReactNode }) => <ul className="list-disc pl-5 space-y-2">{children}</ul>

/** Something that has to be filled in before visitors read it. */
const Gap = ({ children }: { children: string }) => <mark className="px-1 rounded bg-(--ring) text-inherit">[{children}]</mark>

export const Contact = () => (LEGAL.contact ? <a className="link" href={`mailto:${LEGAL.contact}`}>{LEGAL.contact}</a> : <Gap>contact address: not decided yet</Gap>)
export const Operator = () => (LEGAL.operator ? <>{LEGAL.operator}</> : <Gap>name and postal address of who runs Contour: not filled in yet</Gap>)

export const ValidFrom = () => (LEGAL.validFrom
  ? <p>Valid from {LEGAL.validFrom}.</p>
  : <p role="note" className="message tone-warning text-text-primary"><b className="font-medium">This is a draft for a lawyer.</b> Nobody has checked it, and it is not valid yet.</p>)
