import { lazy } from 'react'

// 新しい版を公開したあと、古い画面のまま別の画面へ移ると、もう無いファイルを読もうとして
// 白い画面で止まることがある。そのときは少し待って読み直し、それでもだめなら1回だけページを読み直す。
const RELOAD_KEY = 'chunkReloadAt'

export function reloadOnceForNewVersion() {
  let last = 0
  try { last = Number(sessionStorage.getItem(RELOAD_KEY)) || 0 } catch { /* 保存できない端末でも動く */ }
  if (Date.now() - last < 15000) return false
  try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())) } catch { /* 保存できない端末でも動く */ }
  window.location.reload()
  return true
}

export function lazyPage(loader) {
  return lazy(async () => {
    try {
      return await loader()
    } catch (firstError) {
      await new Promise(resolve => setTimeout(resolve, 600))
      try {
        return await loader()
      } catch {
        if (reloadOnceForNewVersion()) return new Promise(() => {})
        throw firstError
      }
    }
  })
}
