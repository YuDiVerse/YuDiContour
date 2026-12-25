import { useRef, useState, type ReactNode } from 'react'
import { LIMITS } from '../../core/board/limits'
import type { TableAbout } from '../../core/board/schema'
import { DATASETS } from '../../core/data/datasets'
import { addData, drawData, drawDataset, removeData } from '../../store/adding'
import { useOpenRecord } from '../../store/saveStatus'
import { useApp } from '../../store/state'
import { openDialog } from '../../store/ui'
import { DATA_FILES, readDataFile } from '../../storage/files'
import Dialog from '../../ui/Dialog'
import Icon from '../../ui/Icon'
import { useTask } from '../../ui/useTask'
import DataPreview, { type Taken } from './DataPreview'

const close = () => openDialog(null)

const count = (number: number, one: string) => `${number.toLocaleString('en')} ${one}${number === 1 ? '' : 's'}`

/** One table with its buttons. */
function Item({ title, children, buttons }: { title: string; children: ReactNode; buttons: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <div className="flex-1 min-w-56">
        <h4 className="font-medium break-words">{title}</h4>
        <div className="text-sm text-text-secondary">{children}</div>
      </div>
      <div className="flex gap-2">{buttons}</div>
    </li>
  )
}

function OnBoard({ tables, onDraw }: { tables: readonly TableAbout[]; onDraw: (table: TableAbout) => void }) {
  const lacking = useOpenRecord()?.lacking ?? []
  return (
    <section aria-labelledby="data-here" className="mt-6">
      <h3 id="data-here" className="text-lg">On this board</h3>
      <ul className="divide-y divide-line">
        {tables.map(table => (
          <Item
            key={table.name} title={table.name}
            buttons={(
              <>
                <button className="key" aria-label={`Draw it: ${table.name}`} onClick={() => onDraw(table)}>Draw it</button>
                <button className="key key-flat key-icon" aria-label={`Remove ${table.name}`} title="Remove" onClick={() => void removeData(table.name)}><Icon name="trash" /></button>
              </>
            )}
          >
            <p>{count(table.rows, 'row')}, {count(table.columns.length, 'column')}. In the code it is <code className="font-mono break-all">dataset({JSON.stringify(table.name)})</code></p>
            {lacking.includes(table.hash) && <p className="text-warning">Your account has no room for it, so it is only in this browser.</p>}
          </Item>
        ))}
      </ul>
    </section>
  )
}

function ForEverybody({ onDrawn }: { onDrawn: () => void }) {
  return (
    <section aria-labelledby="data-ready" className="mt-6">
      <h3 id="data-ready" className="text-lg">Ready to use</h3>
      <ul className="divide-y divide-line">
        {DATASETS.map(({ name, title, text, source, address, licence, rows }) => (
          <Item key={name} title={title} buttons={<button className="key" aria-label={`Draw it: ${title}`} onClick={() => { if (drawDataset(name)) onDrawn() }}>Draw it</button>}>
            <p>{text} {count(rows, 'row')}.</p>
            <p className="mt-1 text-xs">From <a className="underline underline-offset-2" href={address} target="_blank" rel="noreferrer">{source}</a>. {licence}.</p>
          </Item>
        ))}
      </ul>
    </section>
  )
}

/** Brings tables of data to the board: from a file, from a spreadsheet, or the ones that everybody has. */
export default function Data() {
  const tables = useApp(({ history }) => history.board.data)
  const [taken, setTaken] = useState<Taken | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const { isBusy, problem, run } = useTask()
  if (taken) return <DataPreview taken={taken} onBack={() => setTaken(null)} onClose={close} onAdd={addData} />
  const take = (text: string, name: string) => { if (text.trim() !== '') setTaken({ text, name }) }
  return (
    <Dialog title="Data" onClose={close}>
      <p>A table with names in the first row, as a CSV file or copied from a spreadsheet. Up to {LIMITS.dataBytes / 1024 / 1024} MB and {LIMITS.dataRows.toLocaleString('en')} rows.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <button className="key h-full!" disabled={isBusy} data-first onClick={() => input.current?.click()}><Icon name="open" />Open a file</button>
        <textarea
          aria-label="Paste cells here" placeholder="Paste cells here" rows={2} className="field resize-none"
          // Nothing has to be written into the field, which would be slow with many rows
          onPaste={event => { event.preventDefault(); take(event.clipboardData.getData('text/plain'), 'pasted') }}
          onChange={({ target }) => { if (target.value.includes('\n')) take(target.value, 'pasted') }}
        />
      </div>
      <input
        ref={input} type="file" accept={DATA_FILES} aria-label="Data file" hidden
        onChange={({ target }) => {
          const file = target.files?.[0]
          if (file) void run(async () => setTaken({ text: await readDataFile(file), name: file.name.replace(/\.[a-z]+$/i, '') }))
          // The same file can be chosen again
          target.value = ''
        }}
      />
      {problem && <p role="alert" className="mt-4 message tone-error">{problem}</p>}
      <p className="mt-3 text-sm text-text-secondary">It is saved with your board. Others only see it when you share the board and choose to share its data too.</p>
      {tables && <OnBoard tables={tables} onDraw={table => void run(async () => { if (await drawData(table)) close() })} />}
      <ForEverybody onDrawn={close} />
    </Dialog>
  )
}
