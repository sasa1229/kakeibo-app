export function fmtJST(created_at, updated_at) {
  const src = updated_at || created_at
  if (!src) return ''
  const d = new Date(src)
  const label = updated_at ? '編集 ' : ''
  return label + d.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    month: 'numeric', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}
