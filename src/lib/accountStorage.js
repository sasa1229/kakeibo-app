import { isDemoUser } from './demo.js'

// この端末に保存している入力の補助（よく使う相手の名前、前回の口座など）は、アカウントごとのもの。
// 別のアカウント（デモを含む）でログインしたら消して、前の人の名前などが見えないようにする
const OWNER_KEY = 'kakeiboAccountOwner'
const KEYS = ['assetCurrencies', 'psBilling']
const PREFIXES = ['addLast', 'advance', 'mspent:']

export function clearOtherAccountStorage(user) {
  if (!user?.id) return
  try {
    const owner = localStorage.getItem(OWNER_KEY)
    if (owner === user.id) return
    // はじめての確認のときは、いつものアカウントならそのまま引き継ぎ、デモなら消す
    if (owner || isDemoUser(user)) {
      const keys = []
      for (let index = 0; index < localStorage.length; index++) keys.push(localStorage.key(index))
      for (const key of keys) {
        if (KEYS.includes(key) || PREFIXES.some(prefix => key.startsWith(prefix))) localStorage.removeItem(key)
      }
    }
    localStorage.setItem(OWNER_KEY, user.id)
  } catch {
    // 保存できない環境では何もしない
  }
}
