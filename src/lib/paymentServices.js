// カード・後払いサービスの引き落とし設定。
// 口座は以前この端末の localStorage（psBilling）にだけ保存していたので、見つけたらDBへ移す。

function readLocalBilling() {
  try { return JSON.parse(localStorage.getItem('psBilling') || '{}') } catch { return {} }
}

export function clearLocalBilling(id) {
  const map = readLocalBilling()
  delete map[String(id)]
  localStorage.setItem('psBilling', JSON.stringify(map))
}

export async function moveLocalBilling(client, services, assets) {
  const map = readLocalBilling()
  for (const service of services || []) {
    const assetId = map[String(service.id)]
    if (service.billing_asset_id || !assetId || !(assets || []).some(asset => asset.id === assetId)) continue
    const { error } = await client.from('payment_services').update({ billing_asset_id: assetId }).eq('id', service.id)
    if (!error) {
      service.billing_asset_id = assetId
      clearLocalBilling(service.id)
    }
  }
  return services
}

// 並び順はクレカと後払いで別々に持つので、一覧ではクレカ→後払いの順にまとめて表示する
export function orderServices(services) {
  const rank = service => (service.kind === 'credit_card' ? 0 : 1)
  return [...(services || [])].sort((a, b) => rank(a) - rank(b))
}
