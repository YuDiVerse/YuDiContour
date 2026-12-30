import { BUILDERS, type BuilderName } from '../../core/code/builders'
import { cancelBuilding, startBuilding, useBuilding } from '../../store/building'
import { mayChange, openDialog, setDrawing, useUi } from '../../store/ui'
import type { IconName } from '../../ui/Icon'

/** The tools of the dock. The number of a tool is its place here. */

export type ToolName = 'frame' | BuilderName | 'parameter' | 'data'

export const TOOLS: readonly { name: ToolName; label: string; icon: IconName; help: string }[] = [
  { name: 'frame', label: 'Frame', icon: 'frame', help: 'A window with its own coordinates' },
  { name: 'vector', label: 'Vector', icon: 'vector', help: 'An arrow. Click where it starts, and then where it points' },
  { name: 'function', label: 'Function', icon: 'function', help: 'The graph of y = f(x)' },
  { name: 'curve', label: 'Curve', icon: 'curve', help: 'A path of a point, or the curve of an equation' },
  { name: 'surface', label: 'Surface', icon: 'surface', help: 'A surface in 3D' },
  { name: 'matrix', label: 'Matrix', icon: 'matrix', help: 'The area that its columns span, or its numbers' },
  { name: 'text', label: 'Text', icon: 'text', help: 'Words or a formula, beside a point or in a corner' },
  { name: 'parameter', label: 'Slider', icon: 'parameter', help: 'A number that you can move' },
  { name: 'data', label: 'Data', icon: 'data', help: 'A table from a file or a spreadsheet, and its picture' },
]

const isBuilder = (name: ToolName): name is BuilderName => (BUILDERS as readonly string[]).includes(name)

/** The tool whose form is open. The form for animations belongs to a thing that is there already. */
export function useOpenTool(): ToolName | 'animate' | null {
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
  if (wasOpen || !mayChange()) return
  if (name === 'data') return openDialog('data')
  if (isBuilder(name)) startBuilding(name)
  else useUi.setState({ form: name, isDrawing: name === 'frame' })
}
