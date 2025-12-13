import { useState, useCallback, useEffect } from 'react'
import type { ViewportState, CoordinateFrame, WorkspaceState } from '../types'
import { inferFrameType } from '../utils/frameTypeUtils'
import { switchFrameMode } from '../utils/frameModeSwitching'
import { worldToScreen } from '../utils/coordinates'

const STORAGE_KEY = 'yudimath-workspace'

/**
 * Default viewport state
 */
const DEFAULT_VIEWPORT: ViewportState = {
  x: 0,
  y: 0,
  zoom: 50.0, // Default: 1 unit = 50px
  gridStep: 1, // Default to 1 unit - the fundamental coordinate system step
}

/**
 * Default workspace state
 */
const DEFAULT_WORKSPACE: WorkspaceState = {
  viewport: DEFAULT_VIEWPORT,
  frames: [],
  selectedFrameId: null,
  maximizedFrameId: null,
  defaultMode: '2d', // Default to 2D mode for backward compatibility
}

/**
 * Hook for managing workspace state (viewport, frames, selected frame)
 * Persists state to localStorage by default
 */
export function useWorkspace(options: { persist?: boolean } = {}) {
  const { persist = true } = options

  // Load initial state from localStorage if persistence is enabled
  // IMPORTANT: Only access localStorage if persist is true
  const loadInitialState = useCallback((): WorkspaceState => {
    if (!persist) {
      return DEFAULT_WORKSPACE
    }

    // Only access localStorage when persist is enabled
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored = localStorage.getItem(STORAGE_KEY)
        if (stored) {
          const parsed = JSON.parse(stored) as WorkspaceState
          // Validate structure
          if (
            parsed.viewport &&
            typeof parsed.viewport.x === 'number' &&
            typeof parsed.viewport.y === 'number' &&
            typeof parsed.viewport.zoom === 'number' &&
            typeof parsed.viewport.gridStep === 'number' &&
            Array.isArray(parsed.frames) &&
            (parsed.selectedFrameId === null || typeof parsed.selectedFrameId === 'string')
          ) {
            // Migration: ensure all frames have required arrays, 3D support, and frame types
            const migratedFrames = parsed.frames.map((frame: CoordinateFrame, _index: number, frames: CoordinateFrame[]) => {
              // Infer frame type if not present (backward compatibility)
              const frameType = frame.frameType || inferFrameType(frame, frames)
              
              return {
                ...frame,
                frameType,
                isMaximized: frame.isMaximized || false,
                parametricPlots: frame.parametricPlots || [],
                implicitPlots: frame.implicitPlots || [],
                surfacePlots: frame.surfacePlots || [],
                implicitSurfaces3D: frame.implicitSurfaces3D || [],
                determinantFills: frame.determinantFills || [],
                formulas: frame.formulas || [],
                mode: frame.mode || '2d', // Ensure mode is set (default to 2d for old workspaces)
                // baseK and origin3D will be added when needed in 3D mode
              }
            })
            return {
              ...parsed,
              frames: migratedFrames,
              defaultMode: parsed.defaultMode || '2d', // Ensure defaultMode is set
              maximizedFrameId: parsed.maximizedFrameId || null, // Ensure maximizedFrameId is set
            }
          }
        }
      } catch (error) {
        console.warn('[useWorkspace] Failed to load state from localStorage:', error)
      }
    }

    return DEFAULT_WORKSPACE
  }, [persist])

  const [workspace, setWorkspace] = useState<WorkspaceState>(loadInitialState)

  // Persist state to localStorage when it changes
  // IMPORTANT: Only access localStorage if persist is true
  // Skip persistence if workspace is default (to allow clearWorkspace to work properly)
  useEffect(() => {
    // Early return if persistence is disabled - don't access localStorage at all
    if (!persist) {
      return
    }

    // Only access localStorage when persist is enabled and window is available
    if (typeof window === 'undefined' || !window.localStorage) {
      return
    }

    // Only persist if not default workspace (allows clearWorkspace to remove from storage)
    const isDefault =
      workspace.viewport.x === DEFAULT_VIEWPORT.x &&
      workspace.viewport.y === DEFAULT_VIEWPORT.y &&
      workspace.viewport.zoom === DEFAULT_VIEWPORT.zoom &&
      workspace.viewport.gridStep === DEFAULT_VIEWPORT.gridStep &&
      workspace.frames.length === 0 &&
      workspace.selectedFrameId === null

    if (!isDefault) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace))
      } catch (error) {
        console.warn('[useWorkspace] Failed to save state to localStorage:', error)
      }
    } else {
      // If default state, remove from storage
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch (error) {
        console.warn('[useWorkspace] Failed to remove from localStorage:', error)
      }
    }
  }, [workspace, persist])

  // Viewport management
  const setViewport = useCallback((viewport: ViewportState | ((prev: ViewportState) => ViewportState)) => {
    setWorkspace((prev) => ({
      ...prev,
      viewport: typeof viewport === 'function' ? viewport(prev.viewport) : viewport,
    }))
  }, [])

  const updateViewport = useCallback((updates: Partial<ViewportState>) => {
    setWorkspace((prev) => ({
      ...prev,
      viewport: { ...prev.viewport, ...updates },
    }))
  }, [])

  // Frame management
  const addFrame = useCallback((frame: CoordinateFrame, parentFrameId: string | null) => {
    setWorkspace((prev) => {
      const newFrames = [...prev.frames, frame]

      // If there's a parent frame, update its childFrameIds
      if (parentFrameId) {
        const parentIndex = newFrames.findIndex((f) => f.id === parentFrameId)
        if (parentIndex !== -1) {
          newFrames[parentIndex] = {
            ...newFrames[parentIndex],
            childFrameIds: [...newFrames[parentIndex].childFrameIds, frame.id],
          }
        }
      }

      return {
        ...prev,
        frames: newFrames,
        selectedFrameId: frame.id, // Auto-select newly created frame
      }
    })
  }, [])

  const removeFrame = useCallback((frameId: string) => {
    setWorkspace((prev) => {
      const frameToRemove = prev.frames.find((f) => f.id === frameId)
      if (!frameToRemove) return prev

      // Remove frame and all its descendants recursively
      const removeFrameAndChildren = (id: string, frames: CoordinateFrame[]): CoordinateFrame[] => {
        const frame = frames.find((f) => f.id === id)
        if (!frame) return frames

        // First remove all children
        let remaining = frames.filter((f) => f.id !== id)
        for (const childId of frame.childFrameIds) {
          remaining = removeFrameAndChildren(childId, remaining)
        }

        // Update parent frame's childFrameIds if this frame had a parent
        if (frame.parentFrameId) {
          remaining = remaining.map((f) => {
            if (f.id === frame.parentFrameId) {
              return {
                ...f,
                childFrameIds: f.childFrameIds.filter((cid) => cid !== id),
              }
            }
            return f
          })
        }

        return remaining
      }

      const newFrames = removeFrameAndChildren(frameId, prev.frames)
      const newSelectedFrameId =
        prev.selectedFrameId === frameId ? null : prev.selectedFrameId

      return {
        ...prev,
        frames: newFrames,
        selectedFrameId: newSelectedFrameId,
      }
    })
  }, [])

  const updateFrame = useCallback((frameId: string, updates: Partial<CoordinateFrame>) => {
    setWorkspace((prev) => ({
      ...prev,
      frames: prev.frames.map((frame) => (frame.id === frameId ? { ...frame, ...updates } : frame)),
    }))
  }, [])

  const updateFrameViewport = useCallback((frameId: string, viewport: ViewportState) => {
    setWorkspace((prev) => {
      const frame = prev.frames.find((f) => f.id === frameId)
      if (!frame) return prev
      
      // If frame is maximized, update both maximizedViewport and frame.viewport
      // maximizedViewport is used for rendering (has effective zoom = rootZoom * frameZoom)
      // frame.viewport is the actual frame zoom (independent of root zoom)
      // When user zooms in maximized view, the viewport passed in has the new effective zoom
      // We need to convert it back to frame zoom: frameZoom = effectiveZoom / rootZoom
      if (frame.isMaximized) {
        const newFrameZoom = viewport.zoom / prev.viewport.zoom
        const newFrameViewport = {
          ...viewport,
          zoom: newFrameZoom, // Store the frame's zoom (not the effective zoom)
        }
        
        return {
          ...prev,
          frames: prev.frames.map((f) =>
            f.id === frameId
              ? { 
                  ...f, 
                  maximizedViewport: viewport, // Store effective zoom for rendering
                  viewport: newFrameViewport, // Store frame zoom (independent of root zoom)
                }
              : f
          ),
        }
      } else {
        // Otherwise, update viewport normally
        return {
          ...prev,
          frames: prev.frames.map((f) =>
            f.id === frameId
              ? { ...f, viewport }
              : f
          ),
        }
      }
    })
  }, [])

  const switchFrameModeMethod = useCallback((frameId: string, newMode: '2d' | '3d') => {
    setWorkspace((prev) => {
      const frame = prev.frames.find((f) => f.id === frameId)
      if (!frame) return prev

      try {
        const updatedFrame = switchFrameMode(frame, newMode, prev.frames)
        
        // If switching to 3D viewport mode, remove all child frames
        // (2D child frames can't exist in a 3D viewport)
        let framesToKeep = prev.frames.map((f) => (f.id === frameId ? updatedFrame : f))
        
        if (updatedFrame.frameType === '3d-viewport') {
          // Remove all child frames recursively
          const removeChildFrames = (parentId: string, frames: CoordinateFrame[]): CoordinateFrame[] => {
            const parent = frames.find(f => f.id === parentId)
            if (!parent) return frames
            
            let remaining = frames
            for (const childId of parent.childFrameIds) {
              // Remove child and its descendants
              remaining = removeChildFrames(childId, remaining.filter(f => f.id !== childId))
            }
            return remaining
          }
          
          framesToKeep = removeChildFrames(frameId, framesToKeep)
        }
        
        return {
          ...prev,
          frames: framesToKeep,
        }
      } catch (error) {
        console.error('[useWorkspace] Failed to switch frame mode:', error)
        return prev
      }
    })
  }, [])

  const maximizeFrame = useCallback((frameId: string) => {
    setWorkspace((prev) => {
      const frame = prev.frames.find((f) => f.id === frameId)
      if (!frame) return prev

      // Calculate the frame's screen size in the non-maximized view
      // We need to account for the fact that the frame only takes up a portion of the screen
      // When maximized, it takes up the full screen, so we need to adjust the zoom
      // Use a reasonable default for main canvas size (will be adjusted in MaximizedFrameView if needed)
      const mainCanvasWidth = 1200 // Default estimate
      const mainCanvasHeight = 800 // Default estimate
      
      // Calculate frame corners in world coordinates
      const frameTopLeft: [number, number] = [frame.bounds.x, frame.bounds.y + frame.bounds.height]
      const frameTopRight: [number, number] = [frame.bounds.x + frame.bounds.width, frame.bounds.y + frame.bounds.height]
      const frameBottomLeft: [number, number] = [frame.bounds.x, frame.bounds.y]
      const frameBottomRight: [number, number] = [frame.bounds.x + frame.bounds.width, frame.bounds.y]
      
      // Convert to screen coordinates using root viewport
      const screenTopLeft = worldToScreen(frameTopLeft[0], frameTopLeft[1], prev.viewport, mainCanvasWidth, mainCanvasHeight)
      const screenTopRight = worldToScreen(frameTopRight[0], frameTopRight[1], prev.viewport, mainCanvasWidth, mainCanvasHeight)
      const screenBottomLeft = worldToScreen(frameBottomLeft[0], frameBottomLeft[1], prev.viewport, mainCanvasWidth, mainCanvasHeight)
      const screenBottomRight = worldToScreen(frameBottomRight[0], frameBottomRight[1], prev.viewport, mainCanvasWidth, mainCanvasHeight)
      
      // Calculate frame screen size (handle rotation/skew by using bounding box)
      const screenXCoords = [screenTopLeft[0], screenTopRight[0], screenBottomLeft[0], screenBottomRight[0]]
      const screenYCoords = [screenTopLeft[1], screenTopRight[1], screenBottomLeft[1], screenBottomRight[1]]
      const frameScreenWidth = Math.max(...screenXCoords) - Math.min(...screenXCoords)
      const frameScreenHeight = Math.max(...screenYCoords) - Math.min(...screenYCoords)
      
      // Estimate maximized canvas size (will be adjusted in MaximizedFrameView)
      const maximizedCanvasWidth = 1920 // Default estimate
      const maximizedCanvasHeight = 1080 // Default estimate
      
      // Calculate zoom adjustment factor based on size ratio
      // If frame takes up 50% of screen width and now takes 100%, zoom should be doubled
      const widthRatio = maximizedCanvasWidth / Math.max(frameScreenWidth, 1)
      const heightRatio = maximizedCanvasHeight / Math.max(frameScreenHeight, 1)
      // Use the smaller ratio to ensure content fits (or average for better appearance)
      const sizeRatio = Math.min(widthRatio, heightRatio)
      
      // In normal view, the effective zoom is rootZoom * frameZoom
      // When maximizing, we need to preserve the visual appearance AND account for size change
      // So we calculate: effectiveZoom * sizeRatio
      const effectiveZoom = prev.viewport.zoom * frame.viewport.zoom
      const adjustedZoom = effectiveZoom * sizeRatio
      
      const maximizedViewport = {
        ...frame.viewport,
        zoom: adjustedZoom, // Use adjusted zoom to preserve visual appearance and account for size change
      }

      // Update frame to be maximized
      // IMPORTANT: Keep frame.viewport unchanged - it preserves the original frame zoom
      const updatedFrames = prev.frames.map((f) => {
        if (f.id === frameId) {
          return {
            ...f,
            isMaximized: true,
            maximizedViewport, // Store adjusted zoom for maximized view
            // frame.viewport stays unchanged (preserves original frame zoom for restore)
          }
        }
        // Unmaximize any other maximized frames
        if (f.isMaximized) {
          return {
            ...f,
            isMaximized: false,
          }
        }
        return f
      })

      return {
        ...prev,
        frames: updatedFrames,
        maximizedFrameId: frameId,
        selectedFrameId: frameId, // Automatically select the frame when maximized
        // prev.viewport stays unchanged (preserves main grid zoom)
      }
    })
  }, [])

  const minimizeFrame = useCallback(() => {
    setWorkspace((prev) => {
      if (!prev.maximizedFrameId) return prev

      const updatedFrames = prev.frames.map((f) => {
        if (f.id === prev.maximizedFrameId) {
          // When minimizing, the frame's original viewport is already preserved in frame.viewport
          // We just clear the maximizedViewport and unmaximize
          // The frame.viewport was never changed, so it still has the original frame zoom
          return {
            ...f,
            isMaximized: false,
            maximizedViewport: undefined,
            // frame.viewport is unchanged (still has original frame zoom)
          }
        }
        return f
      })

      return {
        ...prev,
        frames: updatedFrames,
        maximizedFrameId: null,
        // prev.viewport is unchanged (main grid zoom preserved)
      }
    })
  }, [])

  // Selected frame management
  const setSelectedFrameId = useCallback((frameId: string | null) => {
    setWorkspace((prev) => ({
      ...prev,
      selectedFrameId: frameId,
    }))
  }, [])

  const getSelectedFrame = useCallback((): CoordinateFrame | null => {
    return workspace.frames.find((f) => f.id === workspace.selectedFrameId) || null
  }, [workspace.frames, workspace.selectedFrameId])

  // Utility functions
  const clearWorkspace = useCallback(() => {
    setWorkspace(DEFAULT_WORKSPACE)
    // localStorage will be cleared by the useEffect when workspace becomes default
    // But also explicitly clear it if persist is enabled
    if (persist && typeof window !== 'undefined' && window.localStorage) {
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch (error) {
        console.warn('[useWorkspace] Failed to clear localStorage:', error)
      }
    }
  }, [persist])

  const resetViewport = useCallback(() => {
    setWorkspace((prev) => ({
      ...prev,
      viewport: DEFAULT_VIEWPORT,
    }))
  }, [])

  return {
    // State
    viewport: workspace.viewport,
    frames: workspace.frames,
    selectedFrameId: workspace.selectedFrameId,
    selectedFrame: getSelectedFrame(),
    maximizedFrameId: workspace.maximizedFrameId || null,

    // Viewport actions
    setViewport,
    updateViewport,

    // Frame actions
    addFrame,
    removeFrame,
    updateFrame,
    updateFrameViewport,
    switchFrameMode: switchFrameModeMethod,
    maximizeFrame,
    minimizeFrame,

    // Selection actions
    setSelectedFrameId,

    // Utility actions
    clearWorkspace,
    resetViewport,

    // Direct state setter (for advanced use cases)
    setWorkspace,
  }
}

