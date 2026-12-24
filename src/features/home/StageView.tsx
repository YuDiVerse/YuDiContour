import { useEffect, useRef, useState } from 'react'
import { mayLoad } from '../../app/ahead'
import type { Scene } from '../../core/board/scene'
import { themeName, usePreferences, wantsStillness } from '../../store/preferences'
import Icon from '../../ui/Icon'
import type { Staged } from './scenes'
import { createStage, type Stage } from './stage'

/** The page is there first. */
const CALM_MS = 400

export const posterOf = (name: string, theme: 'light' | 'dark', isSmall = false) => `${import.meta.env.BASE_URL}pictures/scenes/${name}-${theme}${isSmall ? '-small' : ''}.webp`

interface StageViewProps {
  staged: Staged
  scene: Scene
  title: string
  /** The visitor moved the slider, so the still picture is not enough any more. */
  isChanged: boolean
}

/** A still picture first, and the same thing alive as soon as the 3D view has loaded. */
export default function StageView({ staged, scene, title, isChanged }: StageViewProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const labels = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  const shown = useRef<Staged | null>(null)
  const [isReady, setIsReady] = useState(false)
  const [isMoving, setIsMoving] = useState(() => !wantsStillness() && mayLoad())
  const theme = usePreferences(() => themeName())

  useEffect(() => {
    const made = createStage({ canvas: canvas.current!, labels: labels.current!, onReady: () => setIsReady(true), onSlow: () => setIsMoving(false) })
    stage.current = made
    shown.current = null
    const timer = setTimeout(() => { if (!wantsStillness() && mayLoad()) made.wake() }, CALM_MS)
    return () => {
      clearTimeout(timer)
      made.remove()
    }
  }, [])

  useEffect(() => {
    stage.current!.show(scene, shown.current === staged ? undefined : staged.camera)
    shown.current = staged
  }, [staged, scene])
  useEffect(() => { if (isChanged) stage.current!.wake() }, [isChanged])
  useEffect(() => stage.current!.move(isMoving), [isMoving])
  useEffect(() => stage.current!.readColours(), [theme])

  return (
    <div className="stage" data-ready={isReady || undefined}>
      {!isReady && <img src={posterOf(staged.name, theme)} alt="" fetchPriority="high" className="absolute inset-0 w-full h-full" />}
      <canvas ref={canvas} role="img" aria-label={title} className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing touch-pan-y" />
      <div ref={labels} className="stage-words" />
      <button
        className="stage-pause key key-flat key-icon" aria-label={isMoving ? 'Stop the movement' : 'Start the movement'} title={isMoving ? 'Stop the movement' : 'Start the movement'}
        onClick={() => {
          stage.current!.wake()
          setIsMoving(!isMoving)
        }}
      >
        <Icon name={isMoving ? 'pause' : 'run'} className="w-4 h-4" />
      </button>
    </div>
  )
}
