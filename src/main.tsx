import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './index.css'
import { listenForUnlock } from './ui/sound.ts'
import { rememberOwner } from './ui/AddMoney.tsx'

listenForUnlock()
rememberOwner()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
