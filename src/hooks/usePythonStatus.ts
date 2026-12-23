import { useSyncExternalStore } from 'react'
import { onPythonStatus, pythonStatus } from '../runtime/python'

export const usePythonStatus = () => useSyncExternalStore(onPythonStatus, pythonStatus)
