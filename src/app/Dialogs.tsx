import { Suspense } from 'react'
import { useUi } from '../store/ui'
import { lazyPart } from '../ui/lazyPart'

const DIALOGS = {
  settings: lazyPart('settings', () => import('../features/dialogs/Settings')),
  shortcuts: lazyPart('list of keys', () => import('../features/dialogs/Shortcuts')),
  share: lazyPart('window for sharing', () => import('../features/dialogs/Share')),
}

export default function Dialogs() {
  const name = useUi(state => state.dialog)
  if (!name) return null
  const Open = DIALOGS[name]
  return <Suspense fallback={null}><Open /></Suspense>
}
