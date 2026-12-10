// 初期カテゴリなどDBにiconが未設定のカテゴリにも、名前に合ったアイコンを自動で当てる
const DEFAULT_CATEGORY_ICONS = [
  [/食費|外食|食事|ランチ|ディナー|自炊|スーパー/, 'utensils'],
  [/カフェ|コーヒー|喫茶/, 'coffee'],
  [/酒|飲み会|ビール|バー/, 'beer'],
  [/美容|コスメ|ネイル|ヘア|理容/, 'flower'],
  [/ファッション|服|衣類|アパレル|靴/, 'shirt'],
  [/娯楽|趣味|ゲーム|推し/, 'gamepad'],
  [/映画|動画/, 'film'],
  [/音楽|ライブ/, 'music'],
  [/本|書籍|勉強|教育|学費/, 'book'],
  [/交通|電車|定期|バス|タクシー|Suica|PASMO|ICOCA/, 'train'],
  [/車|ガソリン|駐車/, 'car'],
  [/旅行|ホテル|宿/, 'plane'],
  [/通信|スマホ|携帯|ネット|Wi-?Fi/, 'phone'],
  [/光熱|電気|ガス|水道/, 'bolt'],
  [/家賃|住居|住宅/, 'home'],
  [/日用品|雑貨|ドラッグ|生活/, 'shopping-bag'],
  [/医療|薬|病院|歯科|健康/, 'pill'],
  [/交際|プレゼント|ギフト|祝い/, 'gift'],
  [/ペット|犬|猫/, 'paw'],
  [/バイト|給料|給与|収入|ボーナス|賞与|副業/, 'briefcase'],
  [/ポイント|還元|割引/, 'star'],
  [/クレカ|カード|後払い|引き落とし/, 'credit-card'],
  [/NISA|投資|株|積立/, 'trending-up'],
  [/防衛|貯金|貯蓄|口座/, 'landmark'],
  [/移住|イベント|目標/, 'heart'],
  [/その他/, 'wallet'],
]

export function resolveCategoryIcon(name, savedIcon) {
  if (savedIcon && !String(savedIcon).startsWith('ti-')) return savedIcon
  if (!name) return null
  const text = String(name)
  for (const [pattern, iconId] of DEFAULT_CATEGORY_ICONS) {
    if (pattern.test(text)) return iconId
  }
  return null
}
