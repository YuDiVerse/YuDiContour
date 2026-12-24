import { BUILDERS, type BuilderName } from '../../core/code/builders'
import { cancelBuilding, startBuilding, useBuilding } from '../../store/building'
import { setDrawing, useUi } from '../../store/ui'
import type { IconName } from '../../ui/Icon'

/** The tools of the belt below the board. The number of a tool is its place here. */

export type ToolName = 'frame' | BuilderName | 'parameter'

export const TOOLS: readonly { name: ToolName; label: string; icon: IconName; help: string }[] = [
  { name: 'frame', label: 'Frame', icon: 'frame', help: 'A window with its own coordinates' },
  { name: 'vector', label: 'Vector', icon: 'vector', help: 'An arrow from the origin' },
  { name: 'function', label: 'Function', icon: 'function', help: 'The graph of y = f(x)' },
  { name: 'curve', label: 'Curve', icon: 'curve', help: 'A path of a point, or the curve of an equation' },
  { name: 'surface', label: 'Surface', icon: 'surface', help: 'A surface in 3D' },
  { name: 'matrix', label: 'Matrix', icon: 'matrix', help: 'The area that its columns span, or its numbers' },
  { name: 'parameter', label: 'Slider', icon: 'parameter', help: 'A number that you can move' },
]

const isBuilder = (name: ToolName): name is BuilderName => (BUILDERS as readonly string[]).includes(name)

/** The tool whose form is open. */
export function useOpenTool(): ToolName | null {
  const builder = useBuilding(({ building }) => building?.form.builder ?? null)
  const form = useUi(({ form }) => form)
  return builder ?? form
}

export function closeTool(): void {
  cancelBuilding()
  setDrawing(false)
  useUi.setState({ form: null })
}

/** The same tool again puts it away. */
export function pressTool(name: ToolName): void {
  const wasOpen = (useBuilding.getState().building?.form.builder ?? useUi.getState().form) === name
  closeTool()
  if (wasOpen) return
  if (isBuilder(name)) startBuilding(name)
  else useUi.setState({ form: name, isDrawing: name === 'frame' })
}
