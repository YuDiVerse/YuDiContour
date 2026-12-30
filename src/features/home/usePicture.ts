import { useEffect, useState } from 'react'
import { loadPicture, type StoredPicture } from '../../storage/boards'
import { loadSync } from '../../store/cloud'
import { usePictures } from '../../store/pictures'
import { themeName, usePreferences } from '../../store/preferences'

interface Wanted {
  id: string
  /** `account`: the newest one, also from the account. `theirs`: only that of the account */
  from: 'browser' | 'account' | 'theirs'
  /** When the account got its picture */
  picturedAt?: number | null
  /** Not before somebody can see it */
  isWanted?: boolean
}

async function load(id: string, from: Wanted['from']): Promise<Partial<StoredPicture> | null | undefined> {
  if (from === 'browser') return loadPicture(id)
  try {
    return await (await loadSync()).pictureOf(id, from === 'theirs')
  } catch {
    // Without the server, an old picture is better than none
    return from === 'theirs' ? null : loadPicture(id)
  }
}

/** The address of the picture of a board, null when there is none, and undefined until that is known. */
export function usePicture({ id, from, picturedAt = null, isWanted = true }: Wanted): string | null | undefined {
  const theme = usePreferences(() => themeName())
  const taken = usePictures(all => all[id])
  const [url, setUrl] = useState<string | null>()
  useEffect(() => {
    if (!isWanted) return
    let made: string | undefined
    let isOver = false
    load(id, from).then(picture => {
      if (isOver) return
      const blob = picture?.[theme]
      made = blob instanceof Blob ? URL.createObjectURL(blob) : undefined
      setUrl(made ?? null)
    }, () => { if (!isOver) setUrl(null) })
    return () => {
      isOver = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [id, from, picturedAt, isWanted, theme, taken])
  return url
}
