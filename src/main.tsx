import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './app/App'
import { prepare } from './app/pages'
import { startPreferences } from './store/preferences'
import { routeNow, startRoutes } from './store/route'
import { startSession } from './store/session'
import './styles/index.css'

prepare(routeNow())
startPreferences()
startRoutes()
void startSession()

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
