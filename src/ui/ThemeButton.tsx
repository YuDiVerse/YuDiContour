import { prefer, themeName, usePreferences } from '../store/preferences'
import Icon from './Icon'

/** Changes between light and dark. The settings can also follow the system again. */
export default function ThemeButton() {
  const other = usePreferences(() => (themeName() === 'dark' ? 'light' : 'dark'))
  const text = other === 'light' ? 'Light theme' : 'Dark theme'
  return <button className="key key-flat key-icon" onClick={() => prefer({ theme: other })} aria-label={text} title={text}><Icon name={other === 'light' ? 'sun' : 'moon'} /></button>
}
