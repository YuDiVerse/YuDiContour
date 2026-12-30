import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { startPreferences } from '../store/preferences'
import ErrorBoundary from '../ui/ErrorBoundary'
import '../styles/index.css'
import './trial.css'
import TrialPage from './TrialPage'

/** The trial of phase 23. It is apart from the app, and only the development server and the preview have it. */
startPreferences()
createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><TrialPage /></ErrorBoundary></StrictMode>)
