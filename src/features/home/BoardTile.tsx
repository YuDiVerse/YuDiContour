import { useCallback, useState } from 'react'
import { markOfBoard, type ListedBoard } from '../../store/boardList'
import { useCloud } from '../../store/cloud'
import { seenBy } from '../../store/saveStatus'
import Icon from '../../ui/Icon'
import Link from '../../ui/Link'
import Logo from '../../ui/Logo'
import { timeText } from './timeText'
import { usePicture } from './usePicture'

interface TileProps { board: ListedBoard; now: number; as: 'grid' | 'list'; isLarge?: boolean; onMore: () => void }

/** True from the moment that the element comes near the screen. Pictures can come from the server, so nobody loads those far below. */
function useSeen(): [(element: Element | null) => (() => void) | undefined, boolean] {
  const [isSeen, setIsSeen] = useState(false)
  const watch = useCallback((element: Element | null) => {
    if (!element) return
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(({ isIntersecting }) => isIntersecting)) return
      setIsSeen(true)
      observer.disconnect()
    }, { rootMargin: '300px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [watch, isSeen]
}

export function BoardPicture({ board: { id, isInAccount, picturedAt }, className = '' }: { board: ListedBoard; className?: string }) {
  const [watch, isSeen] = useSeen()
  const url = usePicture({ id, from: isInAccount ? 'account' : 'browser', picturedAt, isWanted: isSeen })
  return (
    <span ref={watch} className={`relative overflow-hidden ${className}`}>
      {url && <img src={url} alt="" className="tile-picture absolute inset-0 w-full h-full object-cover" />}
      {url === null && <span className="absolute inset-0 flex items-center justify-center text-line"><Logo className="w-1/3 h-1/3 max-w-16 max-h-16" /></span>}
    </span>
  )
}

/** A board in the list. As a tile it is mostly its picture, and as a row mostly its name. */
export default function BoardTile({ board, now, as, isLarge, onMore }: TileProps) {
  const { id, name, folder, updatedAt, share } = board
  const mark = markOfBoard(board, useCloud(cloud => cloud.state))
  const more = <button className="tile-more key key-icon" onClick={onMore} aria-label={`More about ${name}`} title="Rename, move, delete and more"><Icon name="more" className="w-5 h-5" /></button>
  const marked = mark && <span className={`tile-mark ${mark.isProblem ? 'text-error' : ''}`}>{mark.text}</span>
  const seen = seenBy(share)
  const shared = share && <span className="inline-flex items-center gap-1 align-bottom" title="Who else can open it">{' \u00b7\u00a0'}<Icon name={seen.icon} className="w-3.5 h-3.5" />{seen.text}</span>
  if (as === 'list') return (
    <li className="board-row">
      <Link to={{ page: 'board', id }} className="flex-1 min-w-0 flex items-center gap-4 rounded-xl">
        <BoardPicture board={board} className="shrink-0 w-18 h-12 rounded-lg bg-board" />
        <strong className="min-w-0 truncate font-medium">{name}</strong>
        {marked}
        <span className="ml-auto shrink-0 text-sm text-text-secondary max-sm:hidden">{folder && `${folder} · `}{timeText(updatedAt, now)}{shared}</span>
      </Link>
      {more}
    </li>
  )
  return (
    <li className={`tile group ${isLarge ? 'tile-large' : ''}`}>
      <Link to={{ page: 'board', id }} className="flex flex-col h-full">
        <BoardPicture board={board} className="flex-1 min-h-0" />
        {marked}
        <span className="tile-foot">
          <span className="min-w-0">
            <strong className="tile-name">{name}</strong>
            <span className="tile-time">{timeText(updatedAt, now)}{shared}</span>
          </span>
          {isLarge && <span className="key key-main shrink-0" aria-hidden="true">Continue</span>}
        </span>
      </Link>
      {more}
    </li>
  )
}
