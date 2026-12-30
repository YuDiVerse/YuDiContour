import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import SharePage from './features/share/SharePage'
import { startPreferences, themeName } from './store/preferences'
import { openShared } from './store/viewer'
import ErrorBoundary from './ui/ErrorBoundary'
import './styles/index.css'

/** The page of a shared board. It is apart from the app, so that a visitor loads only what the board needs. */

const root = document.getElementById('root')!

// The page came with a picture of the board. It stays until the board itself is drawn
const picture = document.querySelector<HTMLPictureElement>('.share-first')
if (picture) {
  document.body.append(picture)
  // The browser has chosen it by the theme of the system, and the visitor can have another one here
  const image = picture.querySelector('img')!
  const wanted = image.src.replace(/dark$/, themeName())
  if (image.currentSrc && image.currentSrc !== wanted) {
    picture.querySelector('source')?.remove()
    image.src = wanted
  }
}

startPreferences()
void openShared(root.hasAttribute('data-missing'))
createRoot(root).render(<StrictMode><ErrorBoundary><SharePage /></ErrorBoundary></StrictMode>)
