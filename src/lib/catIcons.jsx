export const CAT_ICON_LIST = [
  'food', 'cafe', 'shopping', 'housing', 'transit', 'car', 'gasoline', 'travel',
  'business-trip', 'gift', 'entertainment', 'hobby', 'beauty', 'clothes', 'health',
  'medical', 'dental', 'pet', 'leisure', 'books', 'education', 'pc', 'phone',
  'internet', 'electricity', 'water', 'gas-utility', 'daily-goods', 'cleaning',
  'plant', 'camera', 'music', 'movie', 'tv', 'subscription', 'dry-cleaning',
  'mail', 'misc', 'other', 'other-plus',
]

// 見た目は固定の色つきイラストなので、color（枠線などに使っていた指定）は使わない
export function CatIcon({ id, size = 20 }) {
  if (!id) return null
  return (
    <img src={`/icons/category/${id}.png`} alt="" width={size} height={size}
      onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = '/icons/category/other.png' }}
      style={{ display: 'block', flexShrink: 0, objectFit: 'contain' }} />
  )
}
