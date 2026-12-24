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
      <header className="flex items-center gap-2.5 px-4 h-14 shrink-0 border-b">
        <Icon name={icon} className="w-6 h-6 text-primary" />
        <h2 className="flex-1 text-lg">{title}</h2>
        <button type="button" className="key key-flat key-icon" onClick={onCancel} aria-label="Close the form"><Icon name="close" /></button>
      </header>
      <div className="flex-1 p-4 space-y-4">{children}</div>
      <footer className="sticky bottom-0 flex gap-3 px-4 pt-3 pb-4 border-t bg-panel">
        <button type="submit" className="key key-main flex-1" disabled={!isReady}>{action}</button>
        <button type="button" className="key" onClick={onCancel}>Cancel</button>
      </footer>
    </form>
  )
}
