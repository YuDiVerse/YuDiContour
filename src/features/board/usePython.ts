import { useSyncExternalStore } from 'react'
import { onPythonStatus, pythonStatus } from '../../runtime/python'

export const usePython = () => useSyncExternalStore(onPythonStatus, pythonStatus)
