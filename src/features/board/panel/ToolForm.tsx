import type { useOpenTool } from '../tools'
import AnimateForm from './AnimateForm'
import BuilderForm from './BuilderForm'
import FrameForm from './FrameForm'
import SliderForm from './SliderForm'

/** The form of the tool that is open. Nobody needs one to see a board, so they load after it. */
export default function ToolForm({ tool }: { tool: NonNullable<ReturnType<typeof useOpenTool>> }) {
  return tool === 'frame' ? <FrameForm /> : tool === 'parameter' ? <SliderForm /> : tool === 'animate' ? <AnimateForm /> : <BuilderForm />
}
