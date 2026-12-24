import type { FormEvent, ReactNode } from 'react'
import Icon, { type IconName } from '../../../ui/Icon'

interface FormShellProps {
  title: string
  icon: IconName
  /** What the button at the end does, such as "Add". */
  action: string
  isReady: boolean
  onSubmit: () => void
  onCancel: () => void
  children: ReactNode
}

/** The form of a tool: a title, the fields, and the two ways out. Enter adds and Escape cancels. */
export default function FormShell({ title, icon, action, isReady, onSubmit, onCancel, children }: FormShellProps) {
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (isReady) onSubmit()
  }
  return (
    <form aria-label={title} onSubmit={submit} noValidate className="flex flex-col min-h-full">
      <header className="flex items-center gap-3 pl-5 pr-2 pt-2 min-h-14 shrink-0">
        <Icon name={icon} className="w-6 h-6 text-link" />
        <h2 className="flex-1 text-xl">{title}</h2>
        <button type="button" className="key key-flat key-icon" onClick={onCancel} aria-label="Close the form"><Icon name="close" /></button>
      </header>
      <div className="flex-1 px-5 pt-1 pb-4 space-y-4">{children}</div>
      <footer className="sticky bottom-0 flex gap-3 px-5 pt-2 pb-5 bg-panel">
        <button type="submit" className="key key-main flex-1" disabled={!isReady}>{action}</button>
        <button type="button" className="key" onClick={onCancel}>Cancel</button>
      </footer>
    </form>
  )
}
