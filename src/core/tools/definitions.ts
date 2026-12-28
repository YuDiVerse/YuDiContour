import * as z from 'zod/mini'
import { LIMITS } from '../board/limits'
import { describeIssues } from '../board/problems'
import { SHORT_GROUPS } from './drawingText'

/**
 * What an AI model can do with a board. The assistant and the MCP server share these tools. All of them end in the same
 * commands as the interface, and there is none that shares, publishes or deletes something.
 */

const say = (text: string) => z.describe(text)

const frameRef = (what = 'The frame') => z.string().check(z.minLength(1), z.maxLength(64), say(`${what}, by the value of "frame" in the board`))
const code = (what: string) => z.string().check(z.maxLength(LIMITS.codeBytes), say(what))
// Without tuples and unions, because not every provider reads them
const vector = (what: string) => z.array(z.number()).check(z.minLength(2), z.maxLength(3), say(what))
const range = (what: string) => z.array(z.number()).check(z.minLength(2), z.maxLength(2), say(what))
const mode = z.enum(['2d', '3d']).check(say('Flat, or in space'))
const name = z.string().check(z.minLength(1), z.maxLength(LIMITS.frameNameLength), say('A short name that says what it shows'))
const baseVectors = z.array(vector('A base vector')).check(z.minLength(2), z.maxLength(3),
  say('The base vectors i, j and in 3D also k, in the coordinates of the frame around it. The frame draws its grid and all of its content with them'))

// The rules for code say what each system means. This is in two tools, and the user pays for every word
const coordinates = z.strictObject({
  system: z.enum(['straight', 'polar', 'logarithmic', 'cylindrical', 'spherical', 'own']),
  log_axes: z.optional(z.enum(['x', 'y', 'both'])),
  base: z.optional(z.number()),
  formulas: z.optional(z.array(z.string().check(z.minLength(1), z.maxLength(LIMITS.mappingLength))).check(z.maxLength(3), say('Only for own: x, y and in 3D z, such as "u*cos(v)"'))),
  ranges: z.optional(z.array(range('From, to')).check(z.maxLength(3), say('Only for own: where the grid of u, v and in 3D w goes'))),
  bends_shapes: z.optional(z.boolean()),
}).check(say('What the numbers in the code mean. Without it x, y, z'))

const slider = z.strictObject({
  name: z.string().check(z.minLength(1), z.maxLength(40), say('The code uses the slider by this name. Not x, y, z or t')),
  value: z.number().check(say('The value at the start')),
  min: z.optional(z.number()), max: z.optional(z.number()), step: z.optional(z.number()),
})
const sliders = (what: string) => z.array(slider).check(z.maxLength(LIMITS.parameters), say(what))

/** The MCP server puts several of these into one request, see `clientTools.ts`. */
export const SCHEMAS = {
  read_board: z.strictObject({ frame: z.optional(frameRef('Only this frame, with all of its code')) }),
  add_frame: z.strictObject({
    name, mode,
    code: code('Python that draws in the frame'),
    sliders: z.optional(sliders('Numbers that the user can move while the picture follows')),
    inside: z.optional(frameRef('Puts the new frame inside this one, for example to show another basis. Leave it out for a frame of its own')),
    origin: z.optional(vector('Only with "inside": where the origin lies in the frame around it')),
    base_vectors: z.optional(baseVectors),
    coordinates: z.optional(coordinates),
    x_range: z.optional(range('The part of the x axis that has to be visible, from the smallest to the largest value.')),
    y_range: z.optional(range('The same for the y axis')),
  }),
  change_frame: z.strictObject({
    frame: frameRef(), name: z.optional(name), mode: z.optional(mode),
    origin: z.optional(vector('Moves the frame, so that its origin lies here in what is around it')),
    base_vectors: z.optional(baseVectors),
    coordinates: z.optional(coordinates),
  }),
  set_code: z.strictObject({ frame: frameRef(), code: code('All of the new code of the frame. It takes the place of the old one') }),
  set_sliders: z.strictObject({ frame: frameRef(), sliders: sliders('All sliders of the frame. One that is missing here is gone') }),
  run_frame: z.strictObject({ frame: frameRef() }),
  calculate: z.strictObject({ code: code('Python that prints the results. It draws nothing on the board') }),
  read_functions: z.strictObject({ group: z.enum(SHORT_GROUPS).check(say('The group of functions')) }),
}

export type ToolName = keyof typeof SCHEMAS
type Input<N extends ToolName> = z.infer<(typeof SCHEMAS)[N]>
export type ToolRequest = { [N in ToolName]: { name: N; input: Input<N> } }[ToolName]
export type SliderInput = z.infer<typeof slider>
export type CoordinatesInput = z.infer<typeof coordinates>

const DESCRIPTIONS: Record<ToolName, string> = {
  read_board: 'Reads the board as it is now, with your changes: its frames, their code and sliders, what each one shows, and its errors.',
  add_frame: 'Adds a new frame with its code. A free place for it is found by itself. The code runs, and you get what it drew, its warnings and its errors.',
  change_frame: 'Changes the name, the place, the base vectors, the coordinates or the kind of a frame. What you leave out stays.',
  set_code: 'Replaces the code of a frame. The code runs, and you get what it drew, its warnings and its errors.',
  set_sliders: 'Replaces the sliders of a frame, also to change a value. The code runs again.',
  run_frame: 'Runs the code of a frame that you did not change, and tells what it drew, what it printed, its warnings and its errors.',
  calculate: 'Runs Python with numpy as np and math, away from the board, and gives back what it printed. Use it for every number that you tell the user.',
  read_functions: 'Gives the arguments and examples of the drawing functions of one group.',
}

export interface ToolInfo {
  name: ToolName
  description: string
  /** JSON Schema of the input. */
  input: Record<string, unknown>
  /** It needs the Python of the browser, so the MCP server does not have it. */
  needsPython: boolean
}

function schemaOf(name: ToolName): Record<string, unknown> {
  const { $schema: _, ...schema } = z.toJSONSchema(SCHEMAS[name]) as Record<string, unknown>
  return schema
}

export const TOOLS: readonly ToolInfo[] = (Object.keys(SCHEMAS) as ToolName[]).map(one =>
  ({ name: one, description: DESCRIPTIONS[one], input: schemaOf(one), needsPython: one === 'run_frame' || one === 'calculate' }))

/** What the model asks for, after a check. Its input can be anything, and it can be cut off. */
export function readRequest(tool: string, input: unknown): { ok: true; request: ToolRequest } | { ok: false; message: string } {
  if (!Object.hasOwn(SCHEMAS, tool)) return { ok: false, message: `There is no tool with this name. The tools are ${Object.keys(SCHEMAS).join(', ')}.` }
  const result = SCHEMAS[tool as ToolName].safeParse(input)
  if (!result.success) return { ok: false, message: `The input is not right: ${describeIssues(result.error.issues, ['input']).slice(0, 3).join('; ')}.` }
  return { ok: true, request: { name: tool, input: result.data } as ToolRequest }
}
