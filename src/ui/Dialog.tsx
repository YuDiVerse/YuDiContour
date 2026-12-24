import { useEffect, useId, useRef, type ReactNode } from 'react'
import Icon from './Icon'

interface DialogProps {
  title: string
  onClose: () => void
  children: ReactNode
  /** The buttons at the end. */
  actions?: ReactNode
  /** Nothing inside takes the focus, so the text itself does, and the arrow keys scroll it. */
  isText?: boolean
}

/** A window above the page. The browser keeps the focus in it, closes it with Escape and gives the focus back. */
export default function Dialog({ title, onClose, children, actions, isText }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()

  useEffect(() => {
    const element = dialog.current!
    if (!element.open) element.showModal()
    return () => element.close()
  }, [])

  return (
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      onCancel={event => {
        // A field for a file sends the same event when the user chooses no file
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        onClose()
      }}
      // Only the area around the window is the dialog itself
      onClick={({ target }) => { if (target === dialog.current) onClose() }}
    >
      <div className="flex flex-col max-h-[inherit]">
        <header className="flex items-center gap-3 px-5 py-3 border-b">
          <h2 id={heading} className="flex-1 text-xl">{title}</h2>
          <button className="key key-flat key-icon" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </header>
        <div tabIndex={isText ? 0 : undefined} className="flex-1 min-h-0 overflow-y-auto px-5 py-4">{children}</div>
        {actions && <footer className="flex flex-wrap justify-end gap-3 px-5 pt-3 pb-4 border-t">{actions}</footer>}
      </div>
    </dialog>
  )
}
