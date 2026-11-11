import AssetIcon from './AssetIcon'

// 口座のアイコン。画像を入れた口座は画像を、そうでなければ口座の色のアイコンを、薄い同じ色の角丸の四角に入れて出す
export function hasAssetImage(asset) {
  return typeof asset?.icon === 'string' && asset.icon.startsWith('data:image')
}

export default function AssetBadge({ asset, size = 42 }) {
  const color = asset?.color || '#888888'
  const box = { width: `${size}px`, height: `${size}px`, borderRadius: `${Math.round(size * 0.28)}px`, flexShrink: 0, overflow: 'hidden' }
  if (hasAssetImage(asset)) {
    return <img src={asset.icon} alt="" style={{ ...box, objectFit: 'cover', display: 'block' }} />
  }
  return (
    <span style={{ ...box, background: color + '22', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <AssetIcon type={asset?.type} size={Math.round(size * 0.52)} color={color} />
    </span>
  )
}
