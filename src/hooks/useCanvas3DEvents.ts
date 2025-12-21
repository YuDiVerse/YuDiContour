import { useEffect } from 'react'
import { selectFrame3D } from '../utils/frameSelection3D'
import { rotateCameraAroundPoint, zoomCameraDistance, panCamera } from '../utils/camera3D'
import { subtract3D, normalize3D, magnitude3D } from '../utils/vector3D'
import type { ViewportState, CoordinateFrame, CameraState } from '../types'
import * as THREE from 'three'

interface UseCanvas3DEventsProps {
  canvasRef: React.RefObject<HTMLCanvasElement>
  sceneRef: React.RefObject<THREE.Scene>
  hoveredFrameIdRef: React.MutableRefObject<string | null>
  isDraggingRef: React.MutableRefObject<boolean>
  lastMousePosRef: React.MutableRefObject<{ x: number; y: number } | null>
  initialMousePosRef: React.MutableRefObject<{ x: number; y: number } | null>
  draggingFrameIdRef: React.MutableRefObject<string | null>
  isRotatingRef: React.MutableRefObject<boolean>
  isPanningRef: React.MutableRefObject<boolean>
  initialCameraStateRef: React.MutableRefObject<CameraState | null>
  mouseDownPosRef: React.MutableRefObject<{ x: number; y: number } | null>
  mouseDownFrameIdRef: React.MutableRefObject<string | null>
  touchStateRef: React.MutableRefObject<{
    touches: TouchList | null
    initialDistance: number | null
    initialCamera: CameraState | null
  }>
  propsRef: React.MutableRefObject<{
    viewport: ViewportState
    frames: CoordinateFrame[]
    isDrawing: boolean
    onFrameSelected: ((frameId: string | null) => void) | undefined
    onViewportChange: ((viewport: ViewportState) => void) | undefined
    onDrawingModeChange: ((isDrawing: boolean) => void) | undefined
    handleDrawingMouseDown: ((x: number, y: number, width: number, height: number) => void) | undefined
    handleDrawingMouseMove: ((x: number, y: number, width: number, height: number) => void) | undefined
    handleDrawingMouseUp: ((x: number, y: number, width: number, height: number) => void) | undefined
    handleCancel: (() => void) | undefined
    selectedFrameId: string | null
  } | null>
  renderFrames: (scene: THREE.Scene, frames: CoordinateFrame[], selectedId: string | null) => void
  listenersAttachedRef: React.MutableRefObject<boolean>
}

export function useCanvas3DEvents({
  canvasRef,
  sceneRef,
  hoveredFrameIdRef,
  isDraggingRef,
  lastMousePosRef,
  initialMousePosRef,
  draggingFrameIdRef,
  isRotatingRef,
  isPanningRef,
  initialCameraStateRef,
  mouseDownPosRef,
  mouseDownFrameIdRef,
  touchStateRef,
  propsRef,
  renderFrames,
  listenersAttachedRef,
}: UseCanvas3DEventsProps) {
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || listenersAttachedRef.current) return

    const wrappedMouseDown = (e: MouseEvent) => {
      const props = propsRef.current
      if (!props) return
      if (!canvas || !props.viewport?.camera3D) return
      
      const rect = canvas.getBoundingClientRect()
      const canvasWidth = canvas.width || rect.width || 800
      const canvasHeight = canvas.height || rect.height || 600
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      
      if (props.isDrawing && e.button === 0 && props.handleDrawingMouseDown) {
        props.handleDrawingMouseDown(x, y, canvasWidth, canvasHeight)
        return
      }
      
      mouseDownPosRef.current = { x, y }
      
      if (e.button === 0 && props.onFrameSelected) {
        const selectedId = selectFrame3D(
          x,
          y,
          props.frames,
          props.viewport.camera3D!,
          canvasWidth,
          canvasHeight
        )
        mouseDownFrameIdRef.current = selectedId
        
        if (selectedId) {
          draggingFrameIdRef.current = selectedId
        } else {
          draggingFrameIdRef.current = null
        }
      } else {
        mouseDownFrameIdRef.current = null
      }
      
      if (e.button === 0) {
        if (props.viewport.camera3D) {
          initialCameraStateRef.current = { ...props.viewport.camera3D }
          initialMousePosRef.current = { x, y }
          isRotatingRef.current = true
        }
      } else if (e.button === 1) {
        e.preventDefault()
        if (props.viewport.camera3D) {
          initialCameraStateRef.current = { ...props.viewport.camera3D }
          initialMousePosRef.current = { x, y }
          isPanningRef.current = true
        }
      }
      
      isDraggingRef.current = true
      lastMousePosRef.current = { x, y }
    }

    const wrappedMouseMove = (e: MouseEvent) => {
      const props = propsRef.current
      if (!props) return
      if (!canvas) return
      
      const rect = canvas.getBoundingClientRect()
      const canvasWidth = canvas.width || rect.width || 800
      const canvasHeight = canvas.height || rect.height || 600
      const scaleX = canvas.width / rect.width
      const scaleY = canvas.height / rect.height
      const x = (e.clientX - rect.left) * scaleX
      const y = (e.clientY - rect.top) * scaleY
      
      if (props.isDrawing && props.handleDrawingMouseMove) {
        props.handleDrawingMouseMove(x, y, canvasWidth, canvasHeight)
      }
      
      if (!isDraggingRef.current && !props.isDrawing && props.viewport.camera3D && sceneRef.current) {
        const hoveredId = selectFrame3D(x, y, props.frames, props.viewport.camera3D, canvasWidth, canvasHeight)
        if (hoveredId !== hoveredFrameIdRef.current) {
          hoveredFrameIdRef.current = hoveredId
          renderFrames(sceneRef.current, props.frames, props.selectedFrameId)
        }
      } else if ((isDraggingRef.current || props.isDrawing) && hoveredFrameIdRef.current !== null) {
        hoveredFrameIdRef.current = null
        if (sceneRef.current) {
          renderFrames(sceneRef.current, props.frames, props.selectedFrameId)
        }
      }
      
      if (isRotatingRef.current && isDraggingRef.current && props.viewport.camera3D && props.onViewportChange && initialCameraStateRef.current && initialMousePosRef.current) {
        if (!draggingFrameIdRef.current) {
          const sensitivity = 0.003
          const pixelDx = x - initialMousePosRef.current.x
          const pixelDy = y - initialMousePosRef.current.y
          const angleDx = pixelDx * sensitivity
          const angleDy = pixelDy * sensitivity
          const newCamera = rotateCameraAroundPoint(
            initialCameraStateRef.current,
            initialCameraStateRef.current.target,
            -angleDx,
            -angleDy
          )
          props.onViewportChange({ ...props.viewport, camera3D: newCamera })
        }
      }
      
      if (isPanningRef.current && isDraggingRef.current && props.viewport.camera3D && props.onViewportChange && initialCameraStateRef.current && initialMousePosRef.current) {
        if (!draggingFrameIdRef.current) {
          const panSensitivity = 0.015
          const pixelDx = x - initialMousePosRef.current.x
          const pixelDy = y - initialMousePosRef.current.y
          const panX = -pixelDx * panSensitivity
          const panY = pixelDy * panSensitivity
          const newCamera = panCamera(initialCameraStateRef.current, panX, panY, 0)
          props.onViewportChange({ ...props.viewport, camera3D: newCamera })
        }
      }
      
      lastMousePosRef.current = { x, y }
    }

    const wrappedMouseUp = (e: MouseEvent) => {
      const props = propsRef.current
      if (!props) return
      if (!canvas) return
      
      const rect = canvas.getBoundingClientRect()
      const canvasWidth = canvas.width || rect.width || 800
      const canvasHeight = canvas.height || rect.height || 600
      const scaleX = canvas.width / rect.width
      const scaleY = canvas.height / rect.height
      const x = (e.clientX - rect.left) * scaleX
      const y = (e.clientY - rect.top) * scaleY
      
      if (props.isDrawing && props.handleDrawingMouseUp) {
        props.handleDrawingMouseUp(x, y, canvasWidth, canvasHeight)
      }
      
      if (e.button === 0 && props.onFrameSelected && mouseDownPosRef.current) {
        const movement = Math.sqrt(
          Math.pow(x - mouseDownPosRef.current.x, 2) + 
          Math.pow(y - mouseDownPosRef.current.y, 2)
        )
        if (movement < 5) {
          props.onFrameSelected(mouseDownFrameIdRef.current)
        }
      }
      
      isDraggingRef.current = false
      isRotatingRef.current = false
      isPanningRef.current = false
      lastMousePosRef.current = null
      initialMousePosRef.current = null
      draggingFrameIdRef.current = null
      initialCameraStateRef.current = null
      mouseDownPosRef.current = null
      mouseDownFrameIdRef.current = null
    }
    
    const wrappedMouseLeave = () => {
      const props = propsRef.current
      if (!props) return
      if (hoveredFrameIdRef.current !== null && sceneRef.current) {
        hoveredFrameIdRef.current = null
        renderFrames(sceneRef.current, props.frames, props.selectedFrameId)
      }
    }
    
    const wrappedKeyDown = (e: KeyboardEvent) => {
      const props = propsRef.current
      if (!props) return
      if (props.isDrawing && e.key === 'Escape' && props.handleCancel) {
        props.handleCancel()
        if (props.onDrawingModeChange) {
          props.onDrawingModeChange(false)
        }
        e.preventDefault()
      }
    }
    
    const wrappedWheel = (e: WheelEvent) => {
      const props = propsRef.current
      if (!props || !props.viewport.camera3D || !props.onViewportChange) return
      
      e.preventDefault()
      
      const hasHorizontalMovement = Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.3
      const hasSignificantMovement = Math.abs(e.deltaX) > 1 || Math.abs(e.deltaY) > 1
      
      if (e.ctrlKey || e.metaKey || (hasHorizontalMovement && hasSignificantMovement)) {
        const panSensitivity = 0.015
        const panX = -e.deltaX * panSensitivity
        const panY = -e.deltaY * panSensitivity
        const currentCamera = props.viewport.camera3D
        const newCamera = panCamera(currentCamera, panX, panY, 0)
        props.onViewportChange({ ...props.viewport, camera3D: newCamera })
        return
      }
      
      const currentCamera = props.viewport.camera3D
      const forward = subtract3D(currentCamera.target, currentCamera.position)
      const forwardDist = magnitude3D(forward)
      let zoomDir: [number, number, number]
      if (forwardDist > 0.001) {
        zoomDir = normalize3D(forward) as [number, number, number]
      } else {
        zoomDir = [0, 0, 1]
      }
      
      const linearZoomSpeed = 0.1
      const delta = -e.deltaY * linearZoomSpeed
      const newCamera = zoomCameraDistance(currentCamera, delta, zoomDir)
      props.onViewportChange({ ...props.viewport, camera3D: newCamera })
    }
    
    const wrappedTouchStart = (e: TouchEvent) => {
      const props = propsRef.current
      if (!props || !props.viewport.camera3D) return

      const touches = e.touches
      const rect = canvas.getBoundingClientRect()
      const canvasWidth = canvas.width || rect.width || 800
      const canvasHeight = canvas.height || rect.height || 600

      if (props.isDrawing && touches.length === 1 && props.handleDrawingMouseDown) {
        const touch = touches[0]
        const scaleX = canvas.width / rect.width
        const scaleY = canvas.height / rect.height
        const x = (touch.clientX - rect.left) * scaleX
        const y = (touch.clientY - rect.top) * scaleY
        props.handleDrawingMouseDown(x, y, canvasWidth, canvasHeight)
        e.preventDefault()
        return
      }

      e.preventDefault()

      if (touches.length === 1) {
        const touch = touches[0]
        const x = touch.clientX - rect.left
        const y = touch.clientY - rect.top

        mouseDownPosRef.current = { x, y }

        if (props.onFrameSelected) {
          const scaleX = canvas.width / rect.width
          const scaleY = canvas.height / rect.height
          const scaledX = x * scaleX
          const scaledY = y * scaleY
          const selectedId = selectFrame3D(
            scaledX,
            scaledY,
            props.frames,
            props.viewport.camera3D,
            canvasWidth,
            canvasHeight
          )
          mouseDownFrameIdRef.current = selectedId
        } else {
          mouseDownFrameIdRef.current = null
        }

        initialCameraStateRef.current = { ...props.viewport.camera3D }
        initialMousePosRef.current = { x, y }
        isRotatingRef.current = true
        isDraggingRef.current = true
        touchStateRef.current = { touches, initialDistance: null, initialCamera: props.viewport.camera3D }
      } else if (touches.length === 2) {
        const touch1 = touches[0]
        const touch2 = touches[1]
        const dx = touch2.clientX - touch1.clientX
        const dy = touch2.clientY - touch1.clientY
        const distance = Math.sqrt(dx * dx + dy * dy)

        const midX = (touch1.clientX + touch2.clientX) / 2 - rect.left
        const midY = (touch1.clientY + touch2.clientY) / 2 - rect.top

        mouseDownPosRef.current = { x: midX, y: midY }
        mouseDownFrameIdRef.current = null

        initialCameraStateRef.current = { ...props.viewport.camera3D }
        initialMousePosRef.current = { x: midX, y: midY }
        isPanningRef.current = true
        isDraggingRef.current = true
        touchStateRef.current = { touches, initialDistance: distance, initialCamera: props.viewport.camera3D }
      }
    }

    const wrappedTouchMove = (e: TouchEvent) => {
      const props = propsRef.current
      if (!props || !props.viewport.camera3D) return

      const touches = e.touches
      const rect = canvas.getBoundingClientRect()
      const canvasWidth = canvas.width || rect.width || 800
      const canvasHeight = canvas.height || rect.height || 600

      if (props.isDrawing && touches.length === 1 && props.handleDrawingMouseMove) {
        const touch = touches[0]
        const scaleX = canvas.width / rect.width
        const scaleY = canvas.height / rect.height
        const x = (touch.clientX - rect.left) * scaleX
        const y = (touch.clientY - rect.top) * scaleY
        props.handleDrawingMouseMove(x, y, canvasWidth, canvasHeight)
        e.preventDefault()
        return
      }

      if (props.isDrawing) {
        e.preventDefault()
        return
      }

      if (!props.onViewportChange) return

      e.preventDefault()

      if (touches.length === 1 && isRotatingRef.current && initialCameraStateRef.current && initialMousePosRef.current) {
        const touch = touches[0]
        const x = touch.clientX - rect.left
        const y = touch.clientY - rect.top

        const sensitivity = 0.005
        const pixelDx = x - initialMousePosRef.current.x
        const pixelDy = y - initialMousePosRef.current.y

        const angleDx = pixelDx * sensitivity
        const angleDy = pixelDy * sensitivity

        const newCamera = rotateCameraAroundPoint(
          initialCameraStateRef.current,
          initialCameraStateRef.current.target,
          -angleDx,
          -angleDy
        )

        props.onViewportChange({
          ...props.viewport,
          camera3D: newCamera
        })
      } else if (touches.length === 2 && isPanningRef.current) {
        const touch1 = touches[0]
        const touch2 = touches[1]

        const dx = touch2.clientX - touch1.clientX
        const dy = touch2.clientY - touch1.clientY
        const distance = Math.sqrt(dx * dx + dy * dy)

        const midX = (touch1.clientX + touch2.clientX) / 2 - rect.left
        const midY = (touch1.clientY + touch2.clientY) / 2 - rect.top

        let distanceChange = 0
        let midpointMovement = 0

        if (touchStateRef.current.initialDistance && touchStateRef.current.initialDistance > 0) {
          distanceChange = Math.abs(touchStateRef.current.initialDistance - distance)
        }

        if (initialMousePosRef.current) {
          const pixelDx = midX - initialMousePosRef.current.x
          const pixelDy = midY - initialMousePosRef.current.y
          midpointMovement = Math.sqrt(pixelDx * pixelDx + pixelDy * pixelDy)
        }

        const isZoomGesture = distanceChange > 0 && midpointMovement > 0 && (distanceChange / midpointMovement) > 0.3
        const isPanGesture = midpointMovement > 5

        let currentCamera = touchStateRef.current.initialCamera || props.viewport.camera3D

        if (isZoomGesture && touchStateRef.current.initialDistance && touchStateRef.current.initialDistance > 0) {
          const linearZoomSpeed = 0.1
          const totalPixelDelta = touchStateRef.current.initialDistance - distance
          const zoomDelta = -totalPixelDelta * linearZoomSpeed

          const initialForward = subtract3D(currentCamera.target, currentCamera.position)
          const initialForwardDist = magnitude3D(initialForward)
          let zoomDir: [number, number, number]
          if (initialForwardDist > 0.001) {
            zoomDir = normalize3D(initialForward) as [number, number, number]
          } else {
            zoomDir = [0, 0, 1]
          }

          currentCamera = zoomCameraDistance(currentCamera, zoomDelta, zoomDir)
        }

        if (isPanGesture && initialMousePosRef.current && initialCameraStateRef.current) {
          const panSensitivity = 0.015
          const pixelDx = midX - initialMousePosRef.current.x
          const pixelDy = midY - initialMousePosRef.current.y

          const panX = -pixelDx * panSensitivity
          const panY = pixelDy * panSensitivity

          const pannedCamera = panCamera(
            initialCameraStateRef.current,
            panX,
            panY,
            0
          )

          if (isZoomGesture && touchStateRef.current.initialDistance && touchStateRef.current.initialDistance > 0) {
            const totalPixelDelta = touchStateRef.current.initialDistance - distance
            const zoomDelta = -totalPixelDelta * 0.1
            const initialForward = subtract3D(pannedCamera.target, pannedCamera.position)
            const initialForwardDist = magnitude3D(initialForward)
            let zoomDir: [number, number, number]
            if (initialForwardDist > 0.001) {
              zoomDir = normalize3D(initialForward) as [number, number, number]
            } else {
              zoomDir = [0, 0, 1]
            }
            currentCamera = zoomCameraDistance(pannedCamera, zoomDelta, zoomDir)
          } else {
            currentCamera = pannedCamera
          }
        } else if (isZoomGesture && !isPanGesture) {
          // Only zoom, no panning
        }

        props.onViewportChange({
          ...props.viewport,
          camera3D: currentCamera
        })
      }
    }

    const wrappedTouchEnd = (e: TouchEvent) => {
      const props = propsRef.current
      if (!props) return

      const rect = canvas.getBoundingClientRect()
      const canvasWidth = canvas.width || rect.width || 800
      const canvasHeight = canvas.height || rect.height || 600

      if (props.isDrawing && props.handleDrawingMouseUp) {
        if (e.changedTouches.length > 0) {
          const touch = e.changedTouches[0]
          const scaleX = canvas.width / rect.width
          const scaleY = canvas.height / rect.height
          const x = (touch.clientX - rect.left) * scaleX
          const y = (touch.clientY - rect.top) * scaleY
          props.handleDrawingMouseUp(x, y, canvasWidth, canvasHeight)
        }
        e.preventDefault()
        return
      }

      if (e.changedTouches.length === 1 && props.onFrameSelected && mouseDownPosRef.current && props.viewport.camera3D) {
        const touch = e.changedTouches[0]
        const x = touch.clientX - rect.left
        const y = touch.clientY - rect.top

        const movement = Math.sqrt(
          Math.pow(x - mouseDownPosRef.current.x, 2) +
          Math.pow(y - mouseDownPosRef.current.y, 2)
        )
        if (movement < 10) {
          props.onFrameSelected(mouseDownFrameIdRef.current)
        }
      }

      e.preventDefault()
      isDraggingRef.current = false
      isRotatingRef.current = false
      isPanningRef.current = false
      lastMousePosRef.current = null
      initialMousePosRef.current = null
      draggingFrameIdRef.current = null
      initialCameraStateRef.current = null
      touchStateRef.current = { touches: null, initialDistance: null, initialCamera: null }
      mouseDownPosRef.current = null
      mouseDownFrameIdRef.current = null
    }
    
    canvas.addEventListener('mousedown', wrappedMouseDown)
    canvas.addEventListener('mousemove', wrappedMouseMove)
    canvas.addEventListener('mouseup', wrappedMouseUp)
    canvas.addEventListener('mouseleave', wrappedMouseLeave)
    canvas.addEventListener('wheel', wrappedWheel, { passive: false })
    canvas.addEventListener('touchstart', wrappedTouchStart, { passive: false })
    canvas.addEventListener('touchmove', wrappedTouchMove, { passive: false })
    canvas.addEventListener('touchend', wrappedTouchEnd, { passive: false })
    canvas.addEventListener('touchcancel', wrappedTouchEnd, { passive: false })
    window.addEventListener('keydown', wrappedKeyDown)
    
    listenersAttachedRef.current = true
    
    return () => {
      canvas.removeEventListener('mousedown', wrappedMouseDown)
      canvas.removeEventListener('mousemove', wrappedMouseMove)
      canvas.removeEventListener('mouseup', wrappedMouseUp)
      canvas.removeEventListener('mouseleave', wrappedMouseLeave)
      canvas.removeEventListener('wheel', wrappedWheel)
      canvas.removeEventListener('touchstart', wrappedTouchStart)
      canvas.removeEventListener('touchmove', wrappedTouchMove)
      canvas.removeEventListener('touchend', wrappedTouchEnd)
      canvas.removeEventListener('touchcancel', wrappedTouchEnd)
      window.removeEventListener('keydown', wrappedKeyDown)
      listenersAttachedRef.current = false
    }
  }, [canvasRef, sceneRef, hoveredFrameIdRef, isDraggingRef, lastMousePosRef, initialMousePosRef, draggingFrameIdRef, isRotatingRef, isPanningRef, initialCameraStateRef, mouseDownPosRef, mouseDownFrameIdRef, touchStateRef, propsRef, renderFrames, listenersAttachedRef])
}

