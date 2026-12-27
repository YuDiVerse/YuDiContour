import { Suspense } from 'react'
import { useUi } from '../store/ui'
import { lazyPart } from '../ui/lazyPart'

const DIALOGS = {
  settings: lazyPart('settings', () => import('../features/dialogs/Settings')),
  shortcuts: lazyPart('list of keys', () => import('../features/dialogs/Shortcuts')),
  search: lazyPart('search', () => import('../features/dialogs/Search')),
  share: lazyPart('window for sharing', () => import('../features/dialogs/Share')),
  cloud: lazyPart('window about the account', () => import('../features/dialogs/CloudState')),
  assistant: lazyPart('settings of the assistant', () => import('../features/dialogs/AssistantSettings')),
  compare: lazyPart('comparison', () => import('../features/dialogs/Compare')),
  data: lazyPart('window for data', () => import('../features/dialogs/Data')),
  room: lazyPart('window about the number of boards', () => import('../features/dialogs/Room')),
  versions: lazyPart('older versions', () => import('../features/dialogs/Versions')),
}

export default function Dialogs() {
  const name = useUi(state => state.dialog)
  if (!name) return null
  const Open = DIALOGS[name]
  return <Suspense fallback={null}><Open /></Suspense>
}
