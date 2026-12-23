import { lazy } from 'react'
import type { ComponentType } from 'react'

/**
 * A component whose code loads when it is first shown. If the download fails, a message takes the
 * place of that part, so that the rest of the app keeps working.
 */
export function lazyPart<Props>(name: string, load: () => Promise<{ default: ComponentType<Props> }>) {
  return lazy(async (): Promise<{ default: ComponentType<Props> }> => {
    try {
      return await load()
    } catch (error) {
      console.error(`Could not load the ${name}:`, error)
      return { default: () => <LoadError name={name} /> }
    }
  })
}

function LoadError({ name }: { name: string }) {
  return (
    <div role="alert" className="w-full h-full flex flex-col items-center justify-center gap-2 p-2 text-sm text-error">
      The {name} could not be loaded. Check your connection and reload the page.
      <button onClick={() => location.reload()} className="px-3 py-1 rounded-sm bg-primary text-white">
        Reload page
      </button>
    </div>
  )
}
