import { frameSchema, type Parameter } from '../../../core/board/schema'
import { describeIssues } from '../../../core/board/problems'

const list = frameSchema.shape.parameters

/** Why a slider is not possible beside the others, in words for the form, or null. */
export function problemWithSlider(slider: Parameter, others: readonly Parameter[]): string | null {
  if (!slider.name) return 'A slider needs a name.'
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(slider.name)) return 'The name can have letters from a to z, digits and _, and starts with a letter.'
  if (['x', 'y', 'z', 't'].includes(slider.name)) return `${slider.name} is the variable of a plot. Choose another name.`
  if (others.some(({ name }) => name === slider.name)) return `This frame has a slider ${slider.name} already.`
  const result = list.safeParse([slider])
  if (result.success) return null
  return `${describeIssues(result.error.issues)[0].replace(/^\[0\](\.\w+)?/, (_, part?: string) => `The ${part?.slice(1) ?? 'slider'}`)}.`
}
