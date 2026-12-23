import { useCallback, useRef } from 'react'
import { flushSync } from 'react-dom'
import { generateCode } from '../utils/codeGenerator'
import { clearQueuedExecutionsForFrame } from './usePyScript'
import { debounce } from '../utils/debounce'
import type { CoordinateFrame } from '../types'

type DrawingList =
  | 'vectors'
  | 'functions'
  | 'parametricPlots'
  | 'implicitPlots'
  | 'surfacePlots'
  | 'implicitSurfaces3D'
  | 'determinantFills'
  | 'formulas'

type UpdateFrame = (frameId: string, updates: Partial<CoordinateFrame>) => void

interface UseFrameUpdatesProps {
  frames: CoordinateFrame[]
  updateFrame: UpdateFrame
  setAutoExecuteCode: (code: string | null) => void
  setAutoExecuteFrameId: (frameId: string | null) => void
  isSliderTriggeredRef: React.RefObject<boolean>
}

function useUpdateHandler<K extends DrawingList>(list: K, frames: CoordinateFrame[], updateFrame: UpdateFrame) {
  return useCallback((frameId: string, items: CoordinateFrame[K], replace: boolean = false) => {
    const frame = frames.find(f => f.id === frameId)
    if (frame) {
      updateFrame(frameId, { [list]: replace ? items : [...frame[list], ...items] })
    }
  }, [list, frames, updateFrame])
}

function useClearHandler(list: DrawingList, updateFrame: UpdateFrame) {
  return useCallback((frameId: string) => {
    updateFrame(frameId, { [list]: [] })
  }, [list, updateFrame])
}

export function useFrameUpdates({
  frames,
  updateFrame,
  setAutoExecuteCode,
  setAutoExecuteFrameId,
  isSliderTriggeredRef,
}: UseFrameUpdatesProps) {
  const debouncedCodeGenerationRef = useRef<Map<string, ReturnType<typeof debounce>>>(new Map())

  const handleFrameUpdate = useCallback((frameId: string, updates: Partial<CoordinateFrame>) => {
    const currentFrame = frames.find(f => f.id === frameId)
    if (!currentFrame) return
    
    const updatedFrame = {
      ...currentFrame,
      ...updates,
    }
    
    // If origin, base vectors, or parameters changed, regenerate code while preserving user code
    if (updates.origin || updates.baseI || updates.baseJ || updates.parameters) {
      const isSliderChange = updates.parameters !== undefined || updates.baseI !== undefined || updates.baseJ !== undefined
      
      if (isSliderChange) {
        const regeneratedCode = generateCode(updatedFrame, currentFrame.code)
        
        updateFrame(frameId, updatedFrame)
        clearQueuedExecutionsForFrame(frameId)
        
        if (!debouncedCodeGenerationRef.current.has(frameId + '_slider')) {
          const debouncedFn = debounce((frameId: string, code: string) => {
            clearQueuedExecutionsForFrame(frameId)
            updateFrame(frameId, { code })
            requestAnimationFrame(() => {
              isSliderTriggeredRef.current = true
              flushSync(() => {
                setAutoExecuteCode(code)
                setAutoExecuteFrameId(frameId)
              })
            })
          }, 10)
          debouncedCodeGenerationRef.current.set(frameId + '_slider', debouncedFn)
        }
        
        const debouncedFn = debouncedCodeGenerationRef.current.get(frameId + '_slider')!
        debouncedFn(frameId, regeneratedCode)
      } else {
        if (!debouncedCodeGenerationRef.current.has(frameId)) {
          const debouncedFn = debounce((frameId: string, frame: CoordinateFrame, existingCode: string) => {
            const regeneratedCode = generateCode(frame, existingCode)
            const finalFrame = { ...frame, code: regeneratedCode }
            updateFrame(frameId, finalFrame)
            flushSync(() => {
              setAutoExecuteCode(regeneratedCode)
              setAutoExecuteFrameId(frameId)
            })
          }, 300)
          debouncedCodeGenerationRef.current.set(frameId, debouncedFn)
        }
        
        const debouncedFn = debouncedCodeGenerationRef.current.get(frameId)!
        debouncedFn(frameId, updatedFrame, currentFrame.code)
        updateFrame(frameId, updatedFrame)
      }
    } else {
      updateFrame(frameId, updatedFrame)
    }
  }, [frames, updateFrame, setAutoExecuteCode, setAutoExecuteFrameId, isSliderTriggeredRef])

  const handleCodeChange = useCallback((frameId: string, code: string) => {
    handleFrameUpdate(frameId, { code })
  }, [handleFrameUpdate])

  const handleVectorsUpdate = useUpdateHandler('vectors', frames, updateFrame)
  const handleFunctionsUpdate = useUpdateHandler('functions', frames, updateFrame)
  const handleParametricPlotsUpdate = useUpdateHandler('parametricPlots', frames, updateFrame)
  const handleImplicitPlotsUpdate = useUpdateHandler('implicitPlots', frames, updateFrame)
  const handleSurfacePlotsUpdate = useUpdateHandler('surfacePlots', frames, updateFrame)
  const handleImplicitSurfaces3DUpdate = useUpdateHandler('implicitSurfaces3D', frames, updateFrame)
  const handleDeterminantFillsUpdate = useUpdateHandler('determinantFills', frames, updateFrame)
  const handleFormulasUpdate = useUpdateHandler('formulas', frames, updateFrame)

  const handleVectorsClear = useClearHandler('vectors', updateFrame)
  const handleFunctionsClear = useClearHandler('functions', updateFrame)
  const handleParametricPlotsClear = useClearHandler('parametricPlots', updateFrame)
  const handleImplicitPlotsClear = useClearHandler('implicitPlots', updateFrame)
  const handleSurfacePlotsClear = useClearHandler('surfacePlots', updateFrame)
  const handleImplicitSurfaces3DClear = useClearHandler('implicitSurfaces3D', updateFrame)
  const handleDeterminantFillsClear = useClearHandler('determinantFills', updateFrame)
  const handleFormulasClear = useClearHandler('formulas', updateFrame)

  return {
    handleFrameUpdate,
    handleCodeChange,
    handleVectorsUpdate,
    handleFunctionsUpdate,
    handleParametricPlotsUpdate,
    handleImplicitPlotsUpdate,
    handleSurfacePlotsUpdate,
    handleImplicitSurfaces3DUpdate,
    handleDeterminantFillsUpdate,
    handleFormulasUpdate,
    handleVectorsClear,
    handleFunctionsClear,
    handleParametricPlotsClear,
    handleImplicitPlotsClear,
    handleSurfacePlotsClear,
    handleImplicitSurfaces3DClear,
    handleDeterminantFillsClear,
    handleFormulasClear,
  }
}

