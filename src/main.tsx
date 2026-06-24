import React from 'react'
import ReactDOM from 'react-dom/client'
import { App } from './App'
import { applySavedTheme } from './os/theme'
import './styles/global.css'

// Apply any persisted theme BEFORE first render so a saved theme survives a
// reload even when Theme Studio is not open (it only re-applies on its own
// mount, which never happens if its window is closed).
applySavedTheme()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
