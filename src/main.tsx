import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { startSession } from './store/session'
import './styles/index.css'

void startSession()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

