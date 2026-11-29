// アプリの版の確かめと、最新への切り替え

// 今動いている版を組み立てた日時（公開した日時）。日本時間で「2026年11月28日 14:32」の形にする
export function formatBuildTime(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

// サイトに出ている最新の版の、メインのファイル名（例：assets/index-AbC123.js）
export function mainScriptName(html) {
  return html.match(/assets\/index-[\w-]+\.js/)?.[0] || ''
}

// 最新か確かめて、古ければ切り替える（読み込み直しは呼び出し側にお願いする）。戻り値：'offline' | 'latest' | 'updated'
export async function updateToLatest() {
  if (!navigator.onLine) return 'offline'
  const response = await fetch(`/?check=${Date.now()}`, { cache: 'no-store' })
  const latest = mainScriptName(await response.text())
  const current = [...document.scripts].map(script => script.src).find(src => /assets\/index-/.test(src)) || ''
  if (latest && current.includes(latest)) return 'latest'

  // 新しい版がある：スマホに保存している画面の仕組みに更新をお願いする。
  // 切り替わると main.jsx の仕組みで自動で読み込み直される。通知の登録は消さない
  const registration = await navigator.serviceWorker?.getRegistration?.()
  if (registration) {
    await registration.update().catch(() => {})
    await new Promise(resolve => setTimeout(resolve, 3000))
  }
  // まだ切り替わっていなければ、保存している画面を消しておく（読み込み直しは呼び出し側で行う）
  if (window.caches) for (const key of await caches.keys()) await caches.delete(key)
  return 'updated'
}
