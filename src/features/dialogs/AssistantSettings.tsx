import { openDialog } from '../../store/ui'
import Dialog from '../../ui/Dialog'
import AssistantKeys from '../account/AssistantKeys'

/** The same as on the page of the account, without leaving the board. */
export default function AssistantSettings() {
  return <Dialog title="Assistant" onClose={() => openDialog(null)}><AssistantKeys /></Dialog>
}
