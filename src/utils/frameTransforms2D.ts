import type { CoordinateFrame, ViewportState, Point2D } from '../types'

/**
 * Transform a point from frame coordinates to screen coordinates
 * Accounts for frame's viewport pan and zoom
 * @param point Point in frame coordinates [u, v]
 * @param frame The coordinate frame
 * @param parentViewport Parent viewport state
 * @param canvasWidth Canvas width in pixels
 * @param canvasHeight Canvas height in pixels
 * @returns Point in screen coordinates [x, y]
 */
export function frameToScreen(
  point: Point2D,
  frame: CoordinateFrame,
  parentViewport: ViewportState,
  canvasWidth: number,
  canvasHeight: number
): Point2D {
  const [u, v] = point
  const { viewport: frameViewport } = frame
  
  const [originX, originY] = frame.origin
  const [iX, iY] = frame.baseI
  const [jX, jY] = frame.baseJ
  
  const frameU = u - frameViewport.x
  const frameV = v - frameViewport.y
  
  const scaledU = frameU * frameViewport.zoom
  const scaledV = frameV * frameViewport.zoom
  
  const parentX = originX + scaledU * iX + scaledV * jX
  const parentY = originY + scaledU * iY + scaledV * jY
  
  const centerX = canvasWidth / 2
  const centerY = canvasHeight / 2
  const isMaximizedRoot = frame.isMaximized && !frame.parentFrameId
  const viewportsMatch = frameViewport.x === parentViewport.x && 
                         frameViewport.y === parentViewport.y && 
                         frameViewport.zoom === parentViewport.zoom
  
  if (isMaximizedRoot && viewportsMatch) {
    const screenX = centerX + (parentX - parentViewport.x)
    const screenY = centerY - (parentY - parentViewport.y)
    return [screenX, screenY]
  }
  
  const screenX = centerX + (parentX - parentViewport.x) * parentViewport.zoom
  const screenY = centerY - (parentY - parentViewport.y) * parentViewport.zoom
  
  return [screenX, screenY]
}

/**
 * Transform a point from screen coordinates to frame coordinates
 * Inverse of frameToScreen
 */
export function screenToFrame(
  screenPoint: Point2D,
  frame: CoordinateFrame,
  parentViewport: ViewportState,
  canvasWidth: number,
  canvasHeight: number
): Point2D {
  const [screenX, screenY] = screenPoint
  const { viewport: frameViewport } = frame
  
  const centerX = canvasWidth / 2
  const centerY = canvasHeight / 2
  const parentX = parentViewport.x + (screenX - centerX) / parentViewport.zoom
  const parentY = parentViewport.y - (screenY - centerY) / parentViewport.zoom
  
  const [originX, originY] = frame.origin
  const [iX, iY] = frame.baseI
  const [jX, jY] = frame.baseJ
  
  const relX = parentX - originX
  const relY = parentY - originY
  
  const determinant = iX * jY - iY * jX
  if (Math.abs(determinant) < 1e-10) {
    return [0, 0]
  }
  
  const scaledU = (relX * jY - relY * jX) / determinant
  const scaledV = (relY * iX - relX * iY) / determinant
  
  const frameU = scaledU / frameViewport.zoom
  const frameV = scaledV / frameViewport.zoom
  
  const u = frameU + frameViewport.x
  const v = frameV + frameViewport.y
  
  return [u, v]
}

/**
 * Transform a point from frame coordinates to parent (world) coordinates
 * Applies frame viewport pan/zoom before transforming
 */
export function frameToParent(point: Point2D, frame: CoordinateFrame): Point2D {
  const [u, v] = point
  const { viewport: frameViewport } = frame
  const [originX, originY] = frame.origin
  const [iX, iY] = frame.baseI
  const [jX, jY] = frame.baseJ
  
  const frameU = u - frameViewport.x
  const frameV = v - frameViewport.y
  const scaledU = frameU * frameViewport.zoom
  const scaledV = frameV * frameViewport.zoom
  const parentX = originX + scaledU * iX + scaledV * jX
  const parentY = originY + scaledU * iY + scaledV * jY
  
  return [parentX, parentY]
}

/**
 * Transform a point from frame coordinates to parent (world) coordinates
 * WITHOUT applying frame viewport pan/zoom
 */
export function frameCoordsToParentWorld(point: Point2D, frame: CoordinateFrame): Point2D {
  const [u, v] = point
  const [originX, originY] = frame.origin
  const [iX, iY] = frame.baseI
  const [jX, jY] = frame.baseJ
  
  const parentX = originX + u * iX + v * jX
  const parentY = originY + u * iY + v * jY
  
  return [parentX, parentY]
}

/**
 * Transform a point from parent (world) coordinates to frame coordinates
 * Inverse of frameToParent (without viewport pan/zoom)
 */
export function parentToFrame(point: Point2D, frame: CoordinateFrame): Point2D {
  const [px, py] = point
  const [originX, originY] = frame.origin
  const dx = px - originX
  const dy = py - originY
  const [iX, iY] = frame.baseI
  const [jX, jY] = frame.baseJ
  
  const determinant = iX * jY - iY * jX
  if (Math.abs(determinant) < 1e-10) {
    return [0, 0]
  }
  
  const u = (dx * jY - dy * jX) / determinant
  const v = (dy * iX - dx * iY) / determinant
  
  return [u, v]
}

/**
 * Transform a point from a nested frame's coordinate system to screen coordinates
 * Recursively transforms through all parent frames
 */
export function nestedFrameToScreen(
  point: Point2D,
  frame: CoordinateFrame,
  allFrames: CoordinateFrame[],
  rootViewport: ViewportState,
  canvasWidth: number,
  canvasHeight: number
): Point2D {
  if (frame.parentFrameId) {
    const parentFrame = allFrames.find(f => f.id === frame.parentFrameId)
    if (parentFrame) {
      const parentWorldPoint = frameToParent(point, frame)
      const parentFramePoint = parentToFrame(parentWorldPoint, parentFrame)
      return nestedFrameToScreen(parentFramePoint, parentFrame, allFrames, rootViewport, canvasWidth, canvasHeight)
    }
  }
  
  return frameToScreen(point, frame, rootViewport, canvasWidth, canvasHeight)
}

/**
 * Transform a point from parent (world) coordinates to frame coordinates
 * WITHOUT applying frame viewport pan/zoom
 */
export function parentWorldToFrameCoords(point: Point2D, frame: CoordinateFrame): Point2D {
  return parentToFrame(point, frame)
}

/**
 * Transform a point from screen coordinates to nested frame coordinates
 * Recursively transforms through all parent frames, accounting for each frame's viewport
 * Inverse of nestedFrameToScreen
 */
export function screenToNestedFrame(
  screenPoint: Point2D,
  frame: CoordinateFrame,
  allFrames: CoordinateFrame[],
  rootViewport: ViewportState,
  canvasWidth: number,
  canvasHeight: number
): Point2D {
  if (frame.parentFrameId) {
    const parentFrame = allFrames.find(f => f.id === frame.parentFrameId)
    if (parentFrame) {
      const centerX = canvasWidth / 2
      const centerY = canvasHeight / 2
      let currentWorld: Point2D = [
        rootViewport.x + (screenPoint[0] - centerX) / rootViewport.zoom,
        rootViewport.y - (screenPoint[1] - centerY) / rootViewport.zoom
      ]
      
      const frameChain: CoordinateFrame[] = []
      let f: CoordinateFrame | undefined = parentFrame
      while (f) {
        frameChain.unshift(f)
        f = f.parentFrameId ? allFrames.find(fr => fr.id === f!.parentFrameId) : undefined
      }
      
      for (const chainFrame of frameChain) {
        const frameCoordsRaw = parentToFrame(currentWorld, chainFrame)
        
        const { viewport: chainViewport } = chainFrame
        const [originX, originY] = chainFrame.origin
        const [iX, iY] = chainFrame.baseI
        const [jX, jY] = chainFrame.baseJ
        
        const isMaximizedRoot = chainFrame.isMaximized && !chainFrame.parentFrameId
        const viewportsMatch = chainViewport.x === rootViewport.x && 
                               chainViewport.y === rootViewport.y &&
                               chainViewport.zoom === rootViewport.zoom
        
        if (isMaximizedRoot && viewportsMatch) {
          const frameU = frameCoordsRaw[0] - chainViewport.x
          const frameV = frameCoordsRaw[1] - chainViewport.y
          const scaledU = frameU * chainViewport.zoom
          const scaledV = frameV * chainViewport.zoom
          
          currentWorld = [
            originX + scaledU * iX + scaledV * jX,
            originY + scaledU * iY + scaledV * jY
          ]
        } else {
          const frameU = frameCoordsRaw[0] - chainViewport.x
          const frameV = frameCoordsRaw[1] - chainViewport.y
          const scaledU = frameU * chainViewport.zoom
          const scaledV = frameV * chainViewport.zoom
          
          currentWorld = [
            originX + scaledU * iX + scaledV * jX,
            originY + scaledU * iY + scaledV * jY
          ]
        }
      }
      
      const [originX, originY] = frame.origin
      const [iX, iY] = frame.baseI
      const [jX, jY] = frame.baseJ
      const { viewport: frameViewport } = frame
      
      const relX = currentWorld[0] - originX
      const relY = currentWorld[1] - originY
      
      const determinant = iX * jY - iY * jX
      if (Math.abs(determinant) < 1e-10) {
        return [0, 0]
      }
      
      const scaledU = (relX * jY - relY * jX) / determinant
      const scaledV = (relY * iX - relX * iY) / determinant
      
      const u = scaledU / frameViewport.zoom + frameViewport.x
      const v = scaledV / frameViewport.zoom + frameViewport.y
      
      return [u, v]
    }
  }
  
  return screenToFrame(screenPoint, frame, rootViewport, canvasWidth, canvasHeight)
}

