import { useEffect, useRef, useState } from 'react'
import { nameOfFrame } from '../../core/code/describe'
import { makePicture, type PictureOrder } from '../../export/picture'
import { download, fileName } from '../../storage/files'
import { usePlaying } from '../../store/clock'
import { chosenMoment, goTo } from '../../store/playing'
import { isBoardPage, useRoute } from '../../store/route'
import { saveAsFile } from '../../store/session'
import { currentBoard, useApp } from '../../store/state'
import { openDialog, useUi } from '../../store/ui'
import Dialog from '../../ui/Dialog'
import { Choice } from '../../ui/fields'
import Icon from '../../ui/Icon'
import OpenFile from './OpenFile'
import ShareLink from './ShareLink'

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'The picture could not be made.')

/** What will be saved, as it will look. Undefined while it is being drawn. */
function usePreview(frameId: string | null, isEmpty: boolean): string | undefined {
  const moment = usePlaying(chosenMoment)
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (isEmpty) return
    let made: string | undefined
    let isOver = false
    makePicture({ frameId, format: 'png', scale: 1 }).then(blob => {
      if (isOver) return
      made = URL.createObjectURL(blob)
      setUrl(made)
    }).catch(error => console.error('[export]', error))
    return () => {
      isOver = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [frameId, isEmpty, moment])
  return url
}

function Picture() {
  const frames = useApp(state => state.history.board.frames)
  const selectedId = useApp(state => state.maximized?.id ?? state.selectedId)
  const [frameId, setFrameId] = useState<string | null>(selectedId)
  const [format, setFormat] = useState<PictureOrder['format']>('png')
  const [scale, setScale] = useState<'1' | '2' | '4'>('2')
  const [said, setSaid] = useState<{ text: string; isProblem?: boolean } | null>(null)
  const isBusy = useRef(false)
  const isEmpty = frames.length === 0
  const url = usePreview(frameId, isEmpty)

  if (isEmpty) return <p className="text-sm text-text-secondary">The board is empty. As soon as it has a frame, you can save it as a picture.</p>
  const frame = frames.find(({ id }) => id === frameId)
  const make = (order: Partial<PictureOrder>) => makePicture({ frameId, format, scale: Number(scale) as PictureOrder['scale'], ...order })
  const run = (action: () => Promise<string>) => async () => {
    if (isBusy.current) return
    isBusy.current = true
    setSaid({ text: 'Drawing the picture…' })
    try {
      setSaid({ text: await action() })
    } catch (error) {
      console.error('[export]', error)
      setSaid({ text: messageOf(error), isProblem: true })
    }
    isBusy.current = false
  }
  const save = run(async () => {
    const name = fileName(frame ? nameOfFrame(frame) : currentBoard().settings.name, format)
    download(await make({}), name)
    return `Saved as ${name}`
  })
  const copy = run(async () => {
    // Safari wants the promise, so that the copying starts with the press
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': make({ format: 'png' }) })])
    return 'Copied. You can paste it into a document or a chat.'
  })
  return (
    <div className="grid sm:grid-cols-[1fr_1.1fr] gap-5">
      <div className="flex items-center justify-center min-h-40 max-h-64 p-2 rounded-lg border bg-board">
        {url ? <img src={url} alt="How the picture will look" className="max-w-full max-h-60 object-contain" /> : <p className="text-xs text-text-secondary">Drawing the picture…</p>}
      </div>
      <div className="space-y-3 min-w-0">
        <label className="block text-sm font-medium">
          What
          <select className="field mt-1 font-normal" value={frameId ?? ''} onChange={({ target }) => setFrameId(target.value || null)}>
            <option value="">The whole board</option>
            {frames.map(one => <option key={one.id} value={one.id}>{nameOfFrame(one)}</option>)}
          </select>
        </label>
        <Choice label="Kind of picture" value={format} onChange={setFormat} options={[{ value: 'png', text: 'PNG' }, { value: 'svg', text: 'SVG' }]} />
        {format === 'png'
          ? <Choice label="Size" value={scale} onChange={setScale} options={[{ value: '1', text: 'Small' }, { value: '2', text: 'Medium' }, { value: '4', text: 'Large' }]} />
          : <p className="text-xs text-text-secondary">SVG stays sharp at every size. Surfaces in 3D are pictures in it.</p>}
        <div className="flex flex-wrap gap-2.5">
          <button className="key key-main" onClick={save}>Save picture</button>
          {'ClipboardItem' in globalThis && <button className="key" onClick={copy}><Icon name="copy" className="w-4 h-4" />Copy</button>}
        </div>
        <p role={said?.isProblem ? 'alert' : 'status'} className={`text-sm ${said?.isProblem ? 'text-error' : 'text-text-secondary'}`}>{said?.text}</p>
      </div>
    </div>
  )
}

/** An animation can be anywhere, and the user has to know what others get. */
function Moment() {
  const moment = usePlaying(chosenMoment)
  if (moment === null) return null
  return (
    <div className="message flex flex-wrap items-center gap-3 mb-5">
      <p className="flex-1 min-w-48">Pictures show the animation after {moment.toFixed(1)} seconds, where you stopped it, and visitors see that first.</p>
      <button className="key" onClick={() => goTo(null)}>Show its end</button>
    </div>
  )
}

/** Only a board of one's own has a link. */
const NotMine = () => (
  <section>
    <h3 className="mb-2 text-base">As a link</h3>
    <p className="mb-3 text-sm text-text-secondary">This is not one of your boards, so it cannot get a link of yours. The address of this page works for everybody.</p>
    <button className="key" onClick={() => openDialog('room')}>Make it a board of mine</button>
  </section>
)

export default function Share() {
  const isOpen = useApp(state => state.isOpen)
  const id = useApp(state => state.history.board.id)
  const isViewer = useUi(state => state.isViewer)
  const isHere = useRoute(({ route }) => isBoardPage(route.page))
  // The board could not open, and the list of the boards says why
  useEffect(() => { if (!isHere) openDialog(null) }, [isHere])
  // While a board opens, the state still has the last one, and nobody wants to share that
  if (!isOpen) return <Dialog title="Share" onClose={() => openDialog(null)}><p role="status" className="text-text-secondary">Loading…</p></Dialog>
  return (
    <Dialog title="Share" onClose={() => openDialog(null)}>
      <Moment />
      {isViewer ? <NotMine /> : <ShareLink key={id} />}
      <section className="mt-7">
        <h3 className="mb-3 text-base">As a picture</h3>
        <Picture />
      </section>
      <section className="mt-6">
        <h3 className="mb-1 text-base">As a file</h3>
        <p className="mb-3 text-sm text-text-secondary">The file has the whole board with its code and sliders. Others can open it in Contour and go on with it.</p>
        <div className="flex flex-wrap gap-2.5">
          <button className="key" onClick={() => void saveAsFile()}><Icon name="share" className="w-4 h-4" />Save as a file</button>
          <OpenFile canAdd={!isViewer} />
        </div>
      </section>
    </Dialog>
  )
}
