import { useEffect, useState } from 'react'

/** The address of a picture that has to be drawn first. `make` must stay the same as long as the picture does. */
export function useBlob(make: () => Promise<Blob>): { url?: string; isFailed: boolean } {
  const [made, setMade] = useState<{ make: () => Promise<Blob>; url?: string } | null>(null)
  useEffect(() => {
    let url: string | undefined
    let isOver = false
    make().then(blob => {
      if (isOver) return
      url = URL.createObjectURL(blob)
      setMade({ make, url })
    }).catch((error: unknown) => {
      console.error('[picture]', error)
      if (!isOver) setMade({ make })
    })
    return () => {
      isOver = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [make])
  const isNow = made?.make === make
  return { url: isNow ? made.url : undefined, isFailed: isNow && made.url === undefined }
}
