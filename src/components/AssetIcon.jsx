const ICON_BY_TYPE = {
  cash: 'cash',
  bank: 'bank-transfer',
  ewallet: 'ic-card',
  savings: 'bank-transfer',
  credit: 'credit-card',
  debit: 'debit-card',
}

// 見た目は固定の色つきイラストなので、colorは使わない
export default function AssetIcon({ type, size = 14 }) {
  const name = ICON_BY_TYPE[type] || 'other'
  return (
    <img src={`/icons/payment/${name}.png`} alt="" width={size} height={size}
      onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = '/icons/payment/other.png' }}
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, objectFit: 'contain' }} />
  )
}
