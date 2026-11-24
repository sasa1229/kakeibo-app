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

// 新しい版を公開したら、すぐ新しい画面に切り替える。
// 前に開いた画面がスマホに保存されていて、Safari などでは古い画面のまま表示されることがあるため
if ('serviceWorker' in navigator) {
  // 最初から画面を管理していたときだけ（はじめて開いたときは読み直さない）
  const hadController = !!navigator.serviceWorker.controller
  let reloading = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return
    reloading = true
    window.location.reload()
  })
  // アプリに戻ってきたとき・開いている間も時々、新しい版がないか確かめる
  const checkForUpdate = () => {
    navigator.serviceWorker.getRegistration().then(registration => registration?.update()).catch(() => {})
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkForUpdate()
  })
  setInterval(checkForUpdate, 30 * 60 * 1000)
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)