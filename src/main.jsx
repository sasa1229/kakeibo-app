import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { setupSyncOnReconnect } from './lib/syncService'
import { reloadOnceForNewVersion } from './lib/lazyPage'

// 新しい版の公開後に古いファイルを読めなかったら、白い画面で止まらないよう読み直す
window.addEventListener('vite:preloadError', event => {
  if (reloadOnceForNewVersion()) event.preventDefault()
})

setupSyncOnReconnect()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)