import { useId, useMemo, useState } from 'react'
import { LIMITS } from '../../core/board/limits'
import { DELIMITERS, readTable, type DecimalSign, type Delimiter, type Kind, type Problem, type ReadOptions, type ReadTable, type Table } from '../../core/data/table'
import { cellText } from '../../core/data/writeTable'
import { problemOfName } from '../../store/adding'
import { useApp } from '../../store/state'
import Dialog from '../../ui/Dialog'
import { Checkbox } from '../../ui/fields'
import { useTask } from '../../ui/useTask'

/** What somebody opened or pasted, before it is on the board. */
export interface Taken { text: string; name: string }

const SHOWN_ROWS = 8
const SHOWN_NOTES = 4

const placeOf = ({ row, column }: Problem) => `Row ${row.toLocaleString('en')}, column ${column}`

function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void }) {
  return (
    <label className="block text-xs text-text-secondary">
      {label}
      <select className="field mt-1" value={value} onChange={({ target }) => onChange(target.value as T)}>
        {options.map(([one, text]) => <option key={one} value={one}>{text}</option>)}
      </select>
    </label>
  )
}

const KINDS: readonly (readonly [Kind, string])[] = [['number', 'Numbers'], ['text', 'Text']]
const SIGNS: readonly (readonly [DecimalSign, string])[] = [['point', 'Point, as in 1.5'], ['comma', 'Comma, as in 1,5']]

/** What the user should know before the data is on the board. Nothing is changed in silence. */
function notesOf({ table, reports, cut, shortened, isDecimalsUnsure }: ReadTable): string[] {
  const notes = table.columns.flatMap(({ name, kind }, index) => {
    const { wrong, first, hasCodes } = reports[index]
    if (hasCodes) return [`${name}: some of its numbers begin with 0 or are very long. The column is text, so that they keep all their digits.`]
    if (!first) return []
    const cells = wrong === 1 ? '1 cell is not a number' : `${wrong.toLocaleString('en')} cells are not numbers`
    return [`${name}: ${cells}. ${placeOf(first)}: ${first.text}. ${kind === 'text' ? 'So the column is text. As numbers, these cells would be missing.' : 'These cells are missing now.'}`]
  })
  return [
    ...cut > 0 ? [`Only the first ${LIMITS.dataRows.toLocaleString('en')} rows are taken. ${cut.toLocaleString('en')} more do not fit.`] : [],
    ...shortened > 0 ? [`${shortened === 1 ? 'One text is' : `${shortened.toLocaleString('en')} texts are`} longer than ${LIMITS.dataCell} characters. Only the beginning is taken.`] : [],
    ...isDecimalsUnsure ? ['A number such as 1,234 can be a bit more than one or more than a thousand. Check the decimal sign.'] : [],
    ...notes.slice(0, SHOWN_NOTES), ...notes.length > SHOWN_NOTES ? [`${notes.length - SHOWN_NOTES} more columns have such cells.`] : [],
  ]
}

/** The first rows. A cell can come from a stranger, so it is only ever a text. */
function Cells({ read: { table: { columns, rows }, reports }, onKind }: { read: ReadTable; onKind: (column: number, kind: Kind) => void }) {
  const shown = Math.min(rows, SHOWN_ROWS)
  return (
    <div role="region" aria-label="The first rows" tabIndex={0} className="mt-4 overflow-x-auto rounded-xl shadow-[0_0_0_1px_var(--ring)]">
      <table className="data-cells">
        <thead>
          <tr>
            {columns.map(({ name, kind }, index) => (
              <th key={name} scope="col">
                <span className="block truncate" title={name}>{name}</span>
                <select aria-label={`Kind of ${name}`} className="field mt-1" value={kind} onChange={({ target }) => onKind(index, target.value as Kind)}>
                  {KINDS.map(([one, text]) => <option key={one} value={one}>{text}</option>)}
                </select>
                <span className="block mt-1 text-xs font-normal text-text-secondary">{reports[index].missing + (kind === 'number' ? reports[index].wrong : 0) || 'none'} missing</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: shown }, (_, row) => (
            <tr key={row}>
              {columns.map(column => {
                const text = cellText(column, row)
                return <td key={column.name} data-kind={column.kind}>{text === '' ? <i className="text-text-secondary">missing</i> : text}</td>
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

interface DataPreviewProps {
  taken: Taken
  onBack: () => void
  onClose: () => void
  /** False when the board did not take it. */
  onAdd: (name: string, table: Table, isDrawn: boolean) => Promise<boolean>
}

/** Shows how the app understands a table, and lets the user correct it. */
export default function DataPreview({ taken: { text, name: given }, onBack, onClose, onAdd }: DataPreviewProps) {
  const [name, setName] = useState(() => given.replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, LIMITS.tableName))
  const [options, setOptions] = useState<ReadOptions>({})
  const [isDrawn, setIsDrawn] = useState(true)
  const read = useMemo(() => readTable(text, options), [text, options])
  const { isBusy, problem, run } = useTask()
  const isTaken = useApp(({ history }) => history.board.data?.some(one => one.name === name.trim()) ?? false)
  const nameProblem = problemOfName(name)
  const [nameId, helpId] = [useId(), useId()]
  const isGood = !('problem' in read)
  // Another way to read the file has other columns
  const change = (next: ReadOptions) => setOptions({ ...options, kinds: undefined, ...next })
  return (
    <Dialog
      title="Is this right?" onClose={onClose}
      actions={(
        <>
          <button className="key" onClick={onBack}>Back</button>
          <button className="key key-main" disabled={!isGood || nameProblem !== null || isBusy} onClick={() => void run(async () => { if (isGood && await onAdd(name, read.table, isDrawn)) (isDrawn ? onClose : onBack)() })}>Add to the board</button>
        </>
      )}
    >
      <div className={isGood && read.table.columns.length > 5 ? 'wide' : ''}>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-xs text-text-secondary">
            Name in the code
            <input id={nameId} data-first className="field mt-1" value={name} maxLength={LIMITS.tableName} aria-invalid={nameProblem !== null} aria-describedby={nameProblem || isTaken ? helpId : undefined} onChange={({ target }) => setName(target.value)} />
          </label>
          <Select<Delimiter>
            label="Between the cells" value={isGood ? read.delimiter : options.delimiter ?? ','} onChange={delimiter => change({ delimiter })}
            options={Object.entries(DELIMITERS).map(([sign, title]) => [sign as Delimiter, title] as const)}
          />
          <Select<DecimalSign> label="Decimal sign" value={isGood ? read.decimals : options.decimals ?? 'point'} onChange={decimals => change({ decimals })} options={SIGNS} />
        </div>
        {(nameProblem || isTaken) && <p id={helpId} className={`mt-1 text-xs ${nameProblem ? 'text-error' : 'text-text-secondary'}`}>{nameProblem ?? 'It takes the place of the data with this name.'}</p>}
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1">
          <Checkbox label="The first row has the names" isOn={isGood ? read.hasNames : options.hasNames ?? true} onChange={hasNames => change({ hasNames })} />
          <Checkbox label="Draw it in a new frame" isOn={isDrawn} onChange={setIsDrawn} />
        </div>
        {!isGood && (
          <div role="alert" className="mt-4 message tone-error">
            <p><b>{placeOf(read.problem)}</b>: {read.problem.text}.</p>
            <p className="mt-1">Correct it there and open it again, or choose what is between the cells.</p>
          </div>
        )}
        {isGood && (
          <>
            <Cells read={read} onKind={(column, kind) => setOptions({ ...options, kinds: { ...options.kinds, [column]: kind } })} />
            <p role="status" className="mt-2 text-sm text-text-secondary">
              {read.table.rows.toLocaleString('en')} {read.table.rows === 1 ? 'row' : 'rows'}{read.table.rows > SHOWN_ROWS && `, of which you see the first ${SHOWN_ROWS}`}
            </p>
            {notesOf(read).map(note => <p key={note} className="mt-2 message tone-warning break-words">{note}</p>)}
          </>
        )}
        {problem && <p role="alert" className="mt-4 message tone-error">{problem}</p>}
      </div>
    </Dialog>
  )
}
