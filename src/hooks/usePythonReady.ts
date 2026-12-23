import { useSyncExternalStore } from 'react'
import { isPythonReady, onPythonReady } from '../runtime/python'

export const usePythonReady = () => useSyncExternalStore(onPythonReady, isPythonReady)
