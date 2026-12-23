import { useState, useEffect } from 'react'
import type { CoordinateFrame, Point2D, Point3D } from '../types'
import { is3DMode } from '../types'
import { normalizeVector, vectorMagnitude, orthogonalVector } from '../utils/vectorUtils'
import { isDegenerate } from '../core/math/affine'
import { point2DTo3D } from '../utils/modeCompatibility'

interface FramePropertiesEditorProps {
  selectedFrame: CoordinateFrame
  onFrameUpdate: (frameId: string, updates: Partial<CoordinateFrame>) => void
  onErrorChange: (error: string | null) => void
}

export function FramePropertiesEditor({
  selectedFrame,
  onFrameUpdate,
  onErrorChange,
}: FramePropertiesEditorProps) {
  const [originX, setOriginX] = useState<string>('0')
  const [originY, setOriginY] = useState<string>('0')
  const [originZ, setOriginZ] = useState<string>('0')
  const [baseIX, setBaseIX] = useState<number>(1)
  const [baseIY, setBaseIY] = useState<number>(0)
  const [baseIZ, setBaseIZ] = useState<number>(0)
  const [baseJX, setBaseJX] = useState<number>(0)
  const [baseJY, setBaseJY] = useState<number>(1)
  const [baseJZ, setBaseJZ] = useState<number>(0)
  const [baseKX, setBaseKX] = useState<number>(0)
  const [baseKY, setBaseKY] = useState<number>(0)
  const [baseKZ, setBaseKZ] = useState<number>(1)
  const [normalizeEnabled, setNormalizeEnabled] = useState<boolean>(false)

  // Update form when selected frame changes
  useEffect(() => {
    setOriginX(selectedFrame.origin[0].toString())
    setOriginY(selectedFrame.origin[1].toString())
    const origin3D = selectedFrame.origin3D || point2DTo3D(selectedFrame.origin, 0)
    setOriginZ(origin3D[2].toString())
    setBaseIX(selectedFrame.baseI[0])
    setBaseIY(selectedFrame.baseI[1])
    const baseI3D = selectedFrame.baseI3D
    const baseJ3D = selectedFrame.baseJ3D
    setBaseIZ(baseI3D ? baseI3D[2] : 0)
    setBaseJX(selectedFrame.baseJ[0])
    setBaseJY(selectedFrame.baseJ[1])
    setBaseJZ(baseJ3D ? baseJ3D[2] : 0)
    const baseK = selectedFrame.baseK || [0, 0, 1]
    setBaseKX(baseK[0])
    setBaseKY(baseK[1])
    setBaseKZ(baseK[2])
    onErrorChange(null)
  }, [selectedFrame, onErrorChange])

  const parseNumber = (value: string): number | null => {
    const parsed = parseFloat(value)
    return isNaN(parsed) ? null : parsed
  }

  const updateFrame = (
    newOriginX: string,
    newOriginY: string,
    newBaseIX: number,
    newBaseIY: number,
    newBaseJX: number,
    newBaseJY: number,
    normalize: boolean,
    changedVector: 'baseI' | 'baseJ' | 'none' = 'none',
    newOriginZ?: string,
    newBaseIZ?: number,
    newBaseJZ?: number,
    newBaseKX?: number,
    newBaseKY?: number,
    newBaseKZ?: number
  ) => {
    const originXNum = parseNumber(newOriginX)
    const originYNum = parseNumber(newOriginY)
    const originZNum = newOriginZ !== undefined ? parseNumber(newOriginZ) : null

    if (originXNum === null || originYNum === null) {
      onErrorChange('Origin X and Y values must be valid numbers')
      return
    }

    const is3D = is3DMode(selectedFrame.mode)
    
    if (is3D && newOriginZ !== undefined && originZNum === null) {
      onErrorChange('Origin Z value must be a valid number')
      return
    }

    const baseIZValue = newBaseIZ !== undefined ? newBaseIZ : (is3D ? baseIZ : 0)
    const baseJZValue = newBaseJZ !== undefined ? newBaseJZ : (is3D ? baseJZ : 0)
    
    let baseI: Point2D = [newBaseIX, newBaseIY]
    let baseJ: Point2D = [newBaseJX, newBaseJY]
    let baseK: Point3D | undefined = undefined
    
    if (is3D) {
      const baseI3D: Point3D = [newBaseIX, newBaseIY, baseIZValue]
      const baseJ3D: Point3D = [newBaseJX, newBaseJY, baseJZValue]
      
      if (newBaseKX !== undefined && newBaseKY !== undefined && newBaseKZ !== undefined) {
        baseK = [newBaseKX, newBaseKY, newBaseKZ]
        
        if (isDegenerate({ origin: [0, 0, 0], basis: [baseI3D, baseJ3D, baseK] })) {
          onErrorChange('Base vectors must form a valid 3D basis (not coplanar, non-zero)')
          return
        }
      }
    }

    if (normalize) {
      if (changedVector === 'baseI') {
        const normalizedI = normalizeVector(baseI)
        
        if (vectorMagnitude(normalizedI) < 1e-10) {
          onErrorChange('Base I vector cannot be zero')
          return
        }
        
        baseI = normalizedI
        baseJ = orthogonalVector(baseI)
        
        setBaseIX(baseI[0])
        setBaseIY(baseI[1])
        setBaseJX(baseJ[0])
        setBaseJY(baseJ[1])
      } else if (changedVector === 'baseJ') {
        const normalizedJ = normalizeVector(baseJ)
        
        if (vectorMagnitude(normalizedJ) < 1e-10) {
          onErrorChange('Base J vector cannot be zero')
          return
        }
        
        baseJ = normalizedJ
        baseI = orthogonalVector(baseJ)
        
        setBaseIX(baseI[0])
        setBaseIY(baseI[1])
        setBaseJX(baseJ[0])
        setBaseJY(baseJ[1])
      } else {
        const normalizedI = normalizeVector(baseI)
        const normalizedJ = normalizeVector(baseJ)
        
        if (vectorMagnitude(normalizedI) < 1e-10 || vectorMagnitude(normalizedJ) < 1e-10) {
          onErrorChange('Base vectors cannot be zero')
          return
        }
        
        baseI = normalizedI
        baseJ = normalizedJ
        
        setBaseIX(baseI[0])
        setBaseIY(baseI[1])
        setBaseJX(baseJ[0])
        setBaseJY(baseJ[1])
      }
    }

    const baseIMagnitude = Math.sqrt(baseI[0] ** 2 + baseI[1] ** 2)
    const baseJMagnitude = Math.sqrt(baseJ[0] ** 2 + baseJ[1] ** 2)
    const areZero = baseIMagnitude < 1e-10 && baseJMagnitude < 1e-10
    const areCollinear = !areZero && isDegenerate({ origin: [0, 0], basis: [baseI, baseJ] })
    
    if (areZero) {
      onErrorChange('Warning: Base vectors are zero - grid will collapse to a point')
    } else if (areCollinear) {
      onErrorChange('Warning: Base vectors are collinear - grid will collapse to a line')
    } else {
      onErrorChange(null)
    }

    const updates: Partial<CoordinateFrame> = {
      origin: [originXNum, originYNum],
      baseI,
      baseJ,
    }
    
    if (is3D) {
      if (originZNum !== null) {
        updates.origin3D = [originXNum, originYNum, originZNum]
      }
      if (baseK) {
        updates.baseK = baseK
      }
      updates.baseI3D = [newBaseIX, newBaseIY, baseIZValue]
      updates.baseJ3D = [newBaseJX, newBaseJY, baseJZValue]
    }
    
    onFrameUpdate(selectedFrame.id, updates)
  }

  const handleOriginXChange = (value: string) => {
    setOriginX(value)
    updateFrame(value, originY, baseIX, baseIY, baseJX, baseJY, normalizeEnabled, 'none')
  }

  const handleOriginYChange = (value: string) => {
    setOriginY(value)
    updateFrame(originX, value, baseIX, baseIY, baseJX, baseJY, normalizeEnabled, 'none')
  }

  const handleBaseIXChange = (value: number) => {
    setBaseIX(value)
    const is3D = is3DMode(selectedFrame.mode)
    if (is3D) {
      updateFrame(originX, originY, value, baseIY, baseJX, baseJY, normalizeEnabled, 'baseI', originZ, baseIZ, baseJZ, baseKX, baseKY, baseKZ)
    } else {
      updateFrame(originX, originY, value, baseIY, baseJX, baseJY, normalizeEnabled, 'baseI')
    }
  }

  const handleBaseIYChange = (value: number) => {
    setBaseIY(value)
    const is3D = is3DMode(selectedFrame.mode)
    if (is3D) {
      updateFrame(originX, originY, baseIX, value, baseJX, baseJY, normalizeEnabled, 'baseI', originZ, baseIZ, baseJZ, baseKX, baseKY, baseKZ)
    } else {
      updateFrame(originX, originY, baseIX, value, baseJX, baseJY, normalizeEnabled, 'baseI')
    }
  }

  const handleBaseIZChange = (value: number) => {
    setBaseIZ(value)
    const is3D = is3DMode(selectedFrame.mode)
    if (is3D) {
      updateFrame(originX, originY, baseIX, baseIY, baseJX, baseJY, normalizeEnabled, 'baseI', originZ, value, baseJZ, baseKX, baseKY, baseKZ)
    }
  }

  const handleBaseJXChange = (value: number) => {
    setBaseJX(value)
    const is3D = is3DMode(selectedFrame.mode)
    if (is3D) {
      updateFrame(originX, originY, baseIX, baseIY, value, baseJY, normalizeEnabled, 'baseJ', originZ, baseIZ, baseJZ, baseKX, baseKY, baseKZ)
    } else {
      updateFrame(originX, originY, baseIX, baseIY, value, baseJY, normalizeEnabled, 'baseJ')
    }
  }

  const handleBaseJYChange = (value: number) => {
    setBaseJY(value)
    const is3D = is3DMode(selectedFrame.mode)
    if (is3D) {
      updateFrame(originX, originY, baseIX, baseIY, baseJX, value, normalizeEnabled, 'baseJ', originZ, baseIZ, baseJZ, baseKX, baseKY, baseKZ)
    } else {
      updateFrame(originX, originY, baseIX, baseIY, baseJX, value, normalizeEnabled, 'baseJ')
    }
  }

  const handleBaseJZChange = (value: number) => {
    setBaseJZ(value)
    const is3D = is3DMode(selectedFrame.mode)
    if (is3D) {
      updateFrame(originX, originY, baseIX, baseIY, baseJX, baseJY, normalizeEnabled, 'baseJ', originZ, baseIZ, value, baseKX, baseKY, baseKZ)
    }
  }

  const handleOriginZChange = (value: string) => {
    setOriginZ(value)
    const is3D = is3DMode(selectedFrame.mode)
    if (is3D) {
      updateFrame(originX, originY, baseIX, baseIY, baseJX, baseJY, normalizeEnabled, 'none', value, baseIZ, baseJZ, baseKX, baseKY, baseKZ)
    }
  }

  const handleBaseKXChange = (value: number) => {
    setBaseKX(value)
    const is3D = is3DMode(selectedFrame.mode)
    if (is3D) {
      updateFrame(originX, originY, baseIX, baseIY, baseJX, baseJY, normalizeEnabled, 'none', originZ, baseIZ, baseJZ, value, baseKY, baseKZ)
    }
  }

  const handleBaseKYChange = (value: number) => {
    setBaseKY(value)
    const is3D = is3DMode(selectedFrame.mode)
    if (is3D) {
      updateFrame(originX, originY, baseIX, baseIY, baseJX, baseJY, normalizeEnabled, 'none', originZ, baseIZ, baseJZ, baseKX, value, baseKZ)
    }
  }

  const handleBaseKZChange = (value: number) => {
    setBaseKZ(value)
    const is3D = is3DMode(selectedFrame.mode)
    if (is3D) {
      updateFrame(originX, originY, baseIX, baseIY, baseJX, baseJY, normalizeEnabled, 'none', originZ, baseIZ, baseJZ, baseKX, baseKY, value)
    }
  }

  const handleNormalizeToggle = (enabled: boolean) => {
    setNormalizeEnabled(enabled)
    if (enabled && selectedFrame) {
      const is3D = is3DMode(selectedFrame.mode)
      if (is3D) {
        updateFrame(originX, originY, selectedFrame.baseI[0], selectedFrame.baseI[1], selectedFrame.baseJ[0], selectedFrame.baseJ[1], true, 'none', originZ, baseIZ, baseJZ, baseKX, baseKY, baseKZ)
      } else {
        updateFrame(originX, originY, selectedFrame.baseI[0], selectedFrame.baseI[1], selectedFrame.baseJ[0], selectedFrame.baseJ[1], true, 'none')
      }
    }
  }

  const is3D = is3DMode(selectedFrame.mode)

  return (
    <div className="space-y-4">
      {/* Origin */}
      <div>
        <label className="block text-sm font-medium text-text-secondary mb-2">
          Origin
        </label>
        <div className={`grid gap-2 ${is3D ? 'grid-cols-3' : 'grid-cols-2'}`}>
          <div>
            <label className="block text-xs text-text-secondary mb-1">X</label>
            <input
              type="number"
              step="any"
              value={originX}
              onChange={(e) => handleOriginXChange(e.target.value)}
              className="w-full px-2 py-1 bg-bg-primary border border-border rounded-sm text-text-primary text-sm focus:outline-hidden focus:ring-2 focus:ring-primary"
            />
          </div>
          <div>
            <label className="block text-xs text-text-secondary mb-1">Y</label>
            <input
              type="number"
              step="any"
              value={originY}
              onChange={(e) => handleOriginYChange(e.target.value)}
              className="w-full px-2 py-1 bg-bg-primary border border-border rounded-sm text-text-primary text-sm focus:outline-hidden focus:ring-2 focus:ring-primary"
            />
          </div>
          {is3D && (
            <div>
              <label className="block text-xs text-text-secondary mb-1">Z</label>
              <input
                type="number"
                step="any"
                value={originZ}
                onChange={(e) => handleOriginZChange(e.target.value)}
                className="w-full px-2 py-1 bg-bg-primary border border-border rounded-sm text-text-primary text-sm focus:outline-hidden focus:ring-2 focus:ring-primary"
              />
            </div>
          )}
        </div>
      </div>

      {/* Base I Vector */}
      <div>
        <label className="block text-sm font-medium mb-2" style={{ color: '#f97316' }}>
          Base I Vector
        </label>
        <div className="space-y-2">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs text-text-secondary">X</label>
              <span className="text-xs text-text-secondary">{baseIX.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min="-2"
              max="2"
              step="0.1"
              value={baseIX}
              onChange={(e) => handleBaseIXChange(parseFloat(e.target.value))}
              className="w-full h-2 bg-bg-primary rounded-lg appearance-none cursor-pointer accent-primary"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs text-text-secondary">Y</label>
              <span className="text-xs text-text-secondary">{baseIY.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min="-2"
              max="2"
              step="0.1"
              value={baseIY}
              onChange={(e) => handleBaseIYChange(parseFloat(e.target.value))}
              className="w-full h-2 bg-bg-primary rounded-lg appearance-none cursor-pointer accent-primary"
            />
          </div>
          {is3D && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs text-text-secondary">Z</label>
                <span className="text-xs text-text-secondary">{baseIZ.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="-2"
                max="2"
                step="0.1"
                value={baseIZ}
                onChange={(e) => handleBaseIZChange(parseFloat(e.target.value))}
                className="w-full h-2 bg-bg-primary rounded-lg appearance-none cursor-pointer accent-primary"
              />
            </div>
          )}
        </div>
      </div>

      {/* Base J Vector */}
      <div>
        <label className="block text-sm font-medium mb-2" style={{ color: '#10b981' }}>
          Base J Vector
        </label>
        <div className="space-y-2">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs text-text-secondary">X</label>
              <span className="text-xs text-text-secondary">{baseJX.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min="-2"
              max="2"
              step="0.1"
              value={baseJX}
              onChange={(e) => handleBaseJXChange(parseFloat(e.target.value))}
              className="w-full h-2 bg-bg-primary rounded-lg appearance-none cursor-pointer accent-primary"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs text-text-secondary">Y</label>
              <span className="text-xs text-text-secondary">{baseJY.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min="-2"
              max="2"
              step="0.1"
              value={baseJY}
              onChange={(e) => handleBaseJYChange(parseFloat(e.target.value))}
              className="w-full h-2 bg-bg-primary rounded-lg appearance-none cursor-pointer accent-primary"
            />
          </div>
          {is3D && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs text-text-secondary">Z</label>
                <span className="text-xs text-text-secondary">{baseJZ.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="-2"
                max="2"
                step="0.1"
                value={baseJZ}
                onChange={(e) => handleBaseJZChange(parseFloat(e.target.value))}
                className="w-full h-2 bg-bg-primary rounded-lg appearance-none cursor-pointer accent-primary"
              />
            </div>
          )}
        </div>
      </div>

      {/* Base K Vector (3D only) */}
      {is3D && (
        <div>
          <label className="block text-sm font-medium mb-2" style={{ color: '#3b82f6' }}>
            Base K Vector
          </label>
          <div className="space-y-2">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs text-text-secondary">X</label>
                <span className="text-xs text-text-secondary">{baseKX.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="-2"
                max="2"
                step="0.1"
                value={baseKX}
                onChange={(e) => handleBaseKXChange(parseFloat(e.target.value))}
                className="w-full h-2 bg-bg-primary rounded-lg appearance-none cursor-pointer accent-primary"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs text-text-secondary">Y</label>
                <span className="text-xs text-text-secondary">{baseKY.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="-2"
                max="2"
                step="0.1"
                value={baseKY}
                onChange={(e) => handleBaseKYChange(parseFloat(e.target.value))}
                className="w-full h-2 bg-bg-primary rounded-lg appearance-none cursor-pointer accent-primary"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs text-text-secondary">Z</label>
                <span className="text-xs text-text-secondary">{baseKZ.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="-2"
                max="2"
                step="0.1"
                value={baseKZ}
                onChange={(e) => handleBaseKZChange(parseFloat(e.target.value))}
                className="w-full h-2 bg-bg-primary rounded-lg appearance-none cursor-pointer accent-primary"
              />
            </div>
          </div>
        </div>
      )}

      {/* Normalization Toggle */}
      <div>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={normalizeEnabled}
            onChange={(e) => handleNormalizeToggle(e.target.checked)}
            className="w-4 h-4 text-primary bg-bg-primary border-border rounded-sm focus:ring-primary focus:ring-2"
          />
          <span className="text-sm text-text-secondary">
            Normalize base vectors
          </span>
        </label>
        <p className="text-xs text-text-secondary mt-1 ml-6">
          When enabled, base vectors will be normalized to unit length. Changing one vector adjusts the other to be orthogonal.
        </p>
      </div>
    </div>
  )
}

