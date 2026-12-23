import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { startSession } from './store/session'
import { startTheme } from './store/theme'
import './styles/index.css'

startTheme()
void startSession()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

