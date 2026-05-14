import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const ASSET_TYPES = [
  { key: 'cash', label: '現金', icon: '💴' },
  { key: 'bank', label: '銀行口座', icon: '🏦' },
  { key: 'ewallet', label: '電子マネー', icon: '📱' },
  { key: 'savings', label: '貯蓄口座', icon: '🏧' },
  { key: 'credit', label: 'クレカ', icon: '💳' },
  { key: 'debit', label: 'デビット', icon: '💳' },
  { key: 'other', label: 'その他', icon: '💰' },
]

const COLORS = ['#2d6a4f', '#3b82f6', '#f97316', '#8b5cf6', '#ef4444', '#eab308', '#06b6d4', '#ec4899']
const MONO = { fontFamily: 'monospace' }

export default function Assets({ session, darkMode }) {
  const [assets, setAssets] = useState([])
  const [transactions, setTransactions] = useState([])
  const [creditCards, setCreditCards] = useState([])
  const [showAddCard, setShowAddCard] = useState(false)
  const [showEditCard, setShowEditCard] = useState(null)
  const [cardForm, setCardForm] = useState({ name: '', color: '#c8553d', billing_day: 26, billing_asset_id: '' })
  const [selectedAssetId, setSelectedAssetId] = useState(null)
  const [showAllHistory, setShowAllHistory] = useState(false)
  const [loading, setLoading] = useState(true)
  const [showAdd, setShowAdd] = useState(false)
  const [showEdit, setShowEdit] = useState(null)
  const [form, setForm] = useState({ name: '', type: 'cash', balance: '', color: '#2d6a4f' })

  const dm = darkMode
  const bg = dm ? '#0d0f14' : '#faf8f5'
  const surface = dm ? '#141720' : '#ffffff'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const muted = dm ? '#8892a4' : '#9a918a'
  const border = dm ? '#252a3a' : '#e8e2da'
  const card = dm ? '#1a1f2e' : '#ffffff'

  useEffect(() => { fetchAssets() }, [])

  async function fetchAssets() {
    setLoading(true)
    const [{ data: aData }, { data: txData }, { data: ccData }] = await Promise.all([
      supabase.from('assets').select('*').eq('user_id', session.user.id).order('sort_order'),
      supabase.from('transactions').select('*').eq('user_id', session.user.id).order('date', { ascending: false }).limit(200),
      supabase.from('credit_cards').select('*').eq('user_id', session.user.id).order('sort_order'),
    ])
    if (aData) setAssets(aData)
    if (txData) setTransactions(txData)
    if (ccData) setCreditCards(ccData)
    setLoading(false)
  }

  async function handleAdd() {
    if (!form.name) return alert('名前を入力してください')
    await supabase.from('assets').insert({
      user_id: session.user.id,
      name: form.name,
      type: form.type,
      balance: parseFloat(form.balance) || 0,
      color: form.color,
      icon: ASSET_TYPES.find(t => t.key === form.type)?.icon || '💰',
    })
    setShowAdd(false)
    setForm({ name: '', type: 'cash', balance: '', color: '#2d6a4f' })
    fetchAssets()
  }

  async function handleEdit() {
    if (!form.name) return alert('名前を入力してください')
    await supabase.from('assets').update({
      name: form.name,
      type: form.type,
      balance: parseFloat(form.balance) || 0,
      color: form.color,
      icon: ASSET_TYPES.find(t => t.key === form.type)?.icon || '💰',
    }).eq('id', showEdit.id)
    setShowEdit(null)
    fetchAssets()
  }

  async function handleDelete(id) {
    if (!confirm('この資産を削除しますか？')) return
    await supabase.from('assets').delete().eq('id', id)
    fetchAssets()
  }

  async function handleAddCard() {
    if (!cardForm.name) return alert('カード名を入力してください')
    await supabase.from('credit_cards').insert({
      user_id: session.user.id, name: cardForm.name, color: cardForm.color,
      billing_day: parseInt(cardForm.billing_day) || 26,
      billing_asset_id: cardForm.billing_asset_id || null,
    })
    setShowAddCard(false)
    setCardForm({ name: '', color: '#c8553d', billing_day: 26, billing_asset_id: '' })
    fetchAssets()
  }
  async function handleEditCard() {
    if (!cardForm.name) return alert('カード名を入力してください')
    await supabase.from('credit_cards').update({
      name: cardForm.name, color: cardForm.color,
      billing_day: parseInt(cardForm.billing_day) || 26,
      billing_asset_id: cardForm.billing_asset_id || null,
    }).eq('id', showEditCard.id)
    setShowEditCard(null)
    fetchAssets()
  }
  async function handleDeleteCard(id) {
    if (!confirm('このクレカを削除しますか？')) return
    await supabase.from('credit_cards').delete().eq('id', id)
    fetchAssets()
  }

  const totalBalance = assets.reduce((s, a) => s + (a.balance || 0), 0)

  const inputStyle = {
    width: '100%', padding: '10px 12px', border: `1px solid ${border}`,
    borderRadius: '8px', fontSize: '14px', background: surface, color: ink, outline: 'none',
    boxSizing: 'border-box',
  }

  return (
    <div style={{ paddingBottom: '80px', maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh' }}>

      {/* モーダル */}
      {(showAdd || showEdit) && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} onClick={() => { setShowAdd(false); setShowEdit(null) }} />
          <div style={{ position: 'relative', background: surface, borderRadius: '20px', width: '100%', maxWidth: '420px', padding: '24px', zIndex: 1 }}>
            <div style={{ fontSize: '16px', fontWeight: 'bold', color: ink, marginBottom: '20px' }}>
              {showAdd ? '資産を追加' : '資産を編集'}
            </div>

            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '11px', color: muted, marginBottom: '5px', display: 'block', ...MONO }}>資産名</label>
              <input
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="例：財布、PayPay、北國銀行"
                style={inputStyle}
              />
            </div>

            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '11px', color: muted, marginBottom: '5px', display: 'block', ...MONO }}>種類</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {ASSET_TYPES.map(t => (
                  <button key={t.key} onClick={() => setForm(f => ({ ...f, type: t.key }))} style={{
                    padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${form.type === t.key ? form.color : border}`,
                    background: form.type === t.key ? form.color : surface,
                    color: form.type === t.key ? '#fff' : ink,
                  }}>{t.icon} {t.label}</button>
                ))}
              </div>
            </div>

            {showAdd && (
              <div style={{ marginBottom: '14px' }}>
                <label style={{ fontSize: '11px', color: muted, marginBottom: '5px', display: 'block', ...MONO }}>現在の残高</label>
                <input
                  type="number"
                  value={form.balance}
                  onChange={e => setForm(f => ({ ...f, balance: e.target.value }))}
                  placeholder="0"
                  style={inputStyle}
                />
              </div>
            )}

            <div style={{ marginBottom: '20px' }}>
              <label style={{ fontSize: '11px', color: muted, marginBottom: '8px', display: 'block', ...MONO }}>カラー</label>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {COLORS.map(c => (
                  <button key={c} onClick={() => setForm(f => ({ ...f, color: c }))} style={{
                    width: '28px', height: '28px', borderRadius: '50%', background: c,
                    border: form.color === c ? `3px solid ${ink}` : '3px solid transparent', cursor: 'pointer',
                  }} />
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => { setShowAdd(false); setShowEdit(null) }} style={{
                flex: 1, padding: '12px', background: surface, border: `1px solid ${border}`,
                borderRadius: '10px', color: muted, cursor: 'pointer', fontSize: '14px',
              }}>キャンセル</button>
              <button onClick={showAdd ? handleAdd : handleEdit} style={{
                flex: 2, padding: '12px', background: form.color, border: 'none',
                borderRadius: '10px', color: '#fff', cursor: 'pointer', fontSize: '14px', fontWeight: 'bold',
              }}>保存</button>
            </div>
          </div>
        </div>
      )}

      {/* ヘッダー */}
      <div style={{ background: dm ? '#141720' : '#1c1816', color: '#faf8f5', padding: '16px 20px' }}>
        <div style={{ fontSize: '11px', ...MONO, letterSpacing: '0.1em', color: '#888', marginBottom: '4px' }}>ASSETS</div>
        <div style={{ fontSize: '18px', fontWeight: '700' }}>資産管理</div>
      </div>

      {/* 総資産 + 最近の取引 横並び */}
      <div style={{ margin: '16px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', alignItems: 'stretch' }}>
        {/* 総資産 */}
        <div style={{ padding: '20px', background: card, borderRadius: '16px', border: `1px solid ${border}`, display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <div style={{ fontSize: '11px', color: muted, ...MONO, marginBottom: '4px' }}>総資産</div>
            <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#2d6a4f', ...MONO }}>¥{totalBalance.toLocaleString()}</div>
            <div style={{ fontSize: '12px', color: muted, marginTop: '4px' }}>{assets.length}件の資産</div>
          </div>
          <div style={{ borderTop: `1px solid ${border}`, paddingTop: '12px' }}>
            <div style={{ fontSize: '11px', color: muted, ...MONO, marginBottom: '8px' }}>今月の収支</div>
            {(() => {
              const now = new Date()
              const monthKey = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`
              const monthTx = transactions.filter(t => t.asset_id && t.date?.startsWith(monthKey))
              const inc = monthTx.filter(t => t.type === 'income').reduce((s,t) => s+t.amount, 0)
              const exp = monthTx.filter(t => t.type !== 'income').reduce((s,t) => s+t.amount, 0)
              return (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span style={{ fontSize: '12px', color: muted }}>収入</span>
                    <span style={{ fontSize: '13px', fontWeight: 'bold', color: '#2d6a4f', fontFamily: 'monospace' }}>+¥{inc.toLocaleString()}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '12px', color: muted }}>支出</span>
                    <span style={{ fontSize: '13px', fontWeight: 'bold', color: '#c8553d', fontFamily: 'monospace' }}>-¥{exp.toLocaleString()}</span>
                  </div>
                </>
              )
            })()}
          </div>
        </div>
        {/* 最近の取引 */}
        <div style={{ padding: '16px', background: card, borderRadius: '16px', border: `1px solid ${border}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <div style={{ fontSize: '11px', color: muted, ...MONO }}>最近の取引</div>
            {transactions.filter(t => t.asset_id).length > 5 && (
              <button onClick={() => setShowAllHistory(true)} style={{ fontSize: '11px', color: '#3b82f6', background: 'none', border: 'none', cursor: 'pointer' }}>すべて見る →</button>
            )}
          </div>
          {transactions.filter(t => t.asset_id).length === 0 ? (
            <div style={{ color: muted, fontSize: '12px', textAlign: 'center', padding: '8px' }}>まだ記録なし</div>
          ) : transactions.filter(t => t.asset_id).slice(0, 5).map(t => {
            const a = assets.find(x => x.id === t.asset_id)
            return (
              <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0', borderBottom: `1px solid ${border}` }}>
                <div>
                  <div style={{ fontSize: '12px', color: ink }}>{t.memo || t.category}</div>
                  <div style={{ fontSize: '10px', color: a?.color || muted }}>{a?.icon} {a?.name}</div>
                </div>
                <div style={{ fontSize: '13px', fontWeight: 'bold', fontFamily: 'monospace', color: t.type === 'income' ? '#2d6a4f' : '#c8553d' }}>
                  {t.type === 'income' ? '+' : '-'}¥{t.amount.toLocaleString()}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* 全履歴モーダル */}
      {showAllHistory && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} onClick={() => setShowAllHistory(false)} />
          <div style={{ position: 'relative', background: surface, borderRadius: '20px', width: '100%', maxWidth: '480px', maxHeight: '80vh', overflow: 'hidden', zIndex: 1, display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '16px 20px', borderBottom: `1px solid ${border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '15px', fontWeight: 'bold', color: ink }}>全取引履歴</div>
              <button onClick={() => setShowAllHistory(false)} style={{ background: 'none', border: 'none', color: muted, cursor: 'pointer', fontSize: '20px' }}>×</button>
            </div>
            <div style={{ overflowY: 'auto', padding: '8px 20px' }}>
              {transactions.filter(t => t.asset_id).map(t => {
                const a = assets.find(x => x.id === t.asset_id)
                return (
                  <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${border}` }}>
                    <div>
                      <div style={{ fontSize: '13px', color: ink }}>{t.memo || t.category}</div>
                      <div style={{ fontSize: '11px', marginTop: '2px', display: 'flex', gap: '6px' }}>
                        <span style={{ color: muted }}>{t.date}</span>
                        {a && <span style={{ color: a.color }}>{a.icon} {a.name}</span>}
                      </div>
                    </div>
                    <div style={{ fontSize: '15px', fontWeight: 'bold', fontFamily: 'monospace', color: t.type === 'income' ? '#2d6a4f' : '#c8553d' }}>
                      {t.type === 'income' ? '+' : '-'}¥{t.amount.toLocaleString()}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}


      {/* 資産一覧 */}
      <div style={{ margin: '0 16px' }}>
        {loading ? (
          <div style={{ textAlign: 'center', color: muted, padding: '40px', ...MONO }}>読み込み中...</div>
        ) : assets.length === 0 ? (
          <div style={{ textAlign: 'center', color: muted, padding: '40px' }}>
            <div style={{ fontSize: '32px', marginBottom: '8px' }}>💰</div>
            <div style={{ fontSize: '14px' }}>資産がまだありません</div>
            <div style={{ fontSize: '12px', marginTop: '4px' }}>下のボタンから追加してね！</div>
          </div>
        ) : (
          assets.map(asset => (
            <div key={asset.id} style={{
              background: card, borderRadius: '14px', padding: '16px', marginBottom: '10px',
              border: `1px solid ${border}`, display: 'flex', alignItems: 'center', gap: '14px',
            }}>
              <div style={{
                width: '44px', height: '44px', borderRadius: '12px',
                background: asset.color + '22', display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '22px', flexShrink: 0,
              }}>{asset.icon}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '15px', fontWeight: 'bold', color: ink }}>{asset.name}</div>
                <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>
                  {ASSET_TYPES.find(t => t.key === asset.type)?.label}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '18px', fontWeight: 'bold', color: asset.color, ...MONO }}>
                  ¥{(asset.balance || 0).toLocaleString()}
                </div>
                <div style={{ display: 'flex', gap: '8px', marginTop: '4px', justifyContent: 'flex-end' }}>
                  <button onClick={() => { setForm({ name: asset.name, type: asset.type, balance: asset.balance, color: asset.color }); setShowEdit(asset) }}
                    style={{ fontSize: '12px', color: muted, background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px' }}>編集</button>
                  <button onClick={() => handleDelete(asset.id)}
                    style={{ fontSize: '12px', color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px' }}>削除</button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* 追加ボタン */}
      <div style={{ margin: '16px' }}>
        <button onClick={() => { setForm({ name: '', type: 'cash', balance: '', color: '#2d6a4f' }); setShowAdd(true) }} style={{
          width: '100%', padding: '14px', background: '#2d6a4f', color: '#fff',
          border: 'none', borderRadius: '12px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer',
        }}>
          ＋ 資産を追加する
        </button>
      </div>

      {/* クレカ管理セクション */}
      <div style={{ margin: '0 16px 8px' }}>
        <div style={{ fontSize: '11px', color: muted, ...MONO, letterSpacing: '0.1em', marginBottom: '10px' }}>CREDIT CARDS</div>
        {creditCards.length === 0 ? (
          <div style={{ textAlign: 'center', color: muted, padding: '24px', background: card, borderRadius: '14px', border: `1px solid ${border}` }}>
            <div style={{ fontSize: '24px', marginBottom: '8px' }}>💳</div>
            <div style={{ fontSize: '13px' }}>クレカがまだありません</div>
          </div>
        ) : creditCards.map(cc => {
          const billingAsset = assets.find(a => a.id === cc.billing_asset_id)
          return (
            <div key={cc.id} style={{
              background: card, borderRadius: '14px', padding: '14px 16px', marginBottom: '10px',
              border: `1px solid ${border}`, display: 'flex', alignItems: 'center', gap: '12px',
            }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: cc.color + '22', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px', flexShrink: 0 }}>💳</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '15px', fontWeight: 'bold', color: ink }}>{cc.name}</div>
                <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>
                  毎月{cc.billing_day}日引き落とし
                  {billingAsset && <span style={{ marginLeft: '6px', color: billingAsset.color }}>　{billingAsset.icon} {billingAsset.name}から</span>}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={() => { setCardForm({ name: cc.name, color: cc.color, billing_day: cc.billing_day, billing_asset_id: cc.billing_asset_id || '' }); setShowEditCard(cc) }}
                  style={{ fontSize: '12px', color: muted, background: 'none', border: 'none', cursor: 'pointer' }}>編集</button>
                <button onClick={() => handleDeleteCard(cc.id)}
                  style={{ fontSize: '12px', color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer' }}>削除</button>
              </div>
            </div>
          )
        })}
      </div>
      <div style={{ margin: '0 16px 80px' }}>
        <button onClick={() => { setCardForm({ name: '', color: '#c8553d', billing_day: 26, billing_asset_id: '' }); setShowAddCard(true) }} style={{
          width: '100%', padding: '14px', background: '#c8553d', color: '#fff',
          border: 'none', borderRadius: '12px', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer',
        }}>💳 クレカを追加する</button>
      </div>

      {/* クレカ追加/編集モーダル */}
      {(showAddCard || showEditCard) && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} onClick={() => { setShowAddCard(false); setShowEditCard(null) }} />
          <div style={{ position: 'relative', background: surface, borderRadius: '20px', width: '100%', maxWidth: '420px', padding: '24px', zIndex: 1 }}>
            <div style={{ fontSize: '16px', fontWeight: 'bold', color: ink, marginBottom: '20px' }}>
              {showAddCard ? '💳 クレカを追加' : '💳 クレカを編集'}
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '11px', color: muted, marginBottom: '5px', display: 'block', ...MONO }}>カード名</label>
              <input value={cardForm.name} onChange={e => setCardForm(f => ({ ...f, name: e.target.value }))}
                placeholder="例：楽天カード、三井住友" style={inputStyle} />
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '11px', color: muted, marginBottom: '5px', display: 'block', ...MONO }}>引き落とし日</label>
              <input type="number" min="1" max="31" value={cardForm.billing_day}
                onChange={e => setCardForm(f => ({ ...f, billing_day: e.target.value }))}
                style={{ ...inputStyle, width: '80px' }} />
              <span style={{ fontSize: '13px', color: muted, marginLeft: '8px' }}>日</span>
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '11px', color: muted, marginBottom: '5px', display: 'block', ...MONO }}>引き落とし口座（任意）</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <button onClick={() => setCardForm(f => ({ ...f, billing_asset_id: '' }))} style={{
                  padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                  border: `1px solid ${cardForm.billing_asset_id === '' ? ink : border}`,
                  background: cardForm.billing_asset_id === '' ? ink : surface, color: cardForm.billing_asset_id === '' ? bg : ink,
                }}>未設定</button>
                {assets.filter(a => a.type === 'bank' || a.type === 'savings' || a.type === 'debit').map(a => (
                  <button key={a.id} onClick={() => setCardForm(f => ({ ...f, billing_asset_id: a.id }))} style={{
                    padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${cardForm.billing_asset_id === a.id ? a.color : border}`,
                    background: cardForm.billing_asset_id === a.id ? a.color : surface,
                    color: cardForm.billing_asset_id === a.id ? '#fff' : ink,
                  }}>{a.icon} {a.name}</button>
                ))}
              </div>
            </div>
            <div style={{ marginBottom: '20px' }}>
              <label style={{ fontSize: '11px', color: muted, marginBottom: '8px', display: 'block', ...MONO }}>カラー</label>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {['#c8553d','#3b82f6','#8b5cf6','#2d6a4f','#f97316','#eab308','#ec4899'].map(c => (
                  <button key={c} onClick={() => setCardForm(f => ({ ...f, color: c }))} style={{
                    width: '28px', height: '28px', borderRadius: '50%', background: c,
                    border: cardForm.color === c ? `3px solid ${ink}` : '3px solid transparent', cursor: 'pointer',
                  }} />
                ))}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => { setShowAddCard(false); setShowEditCard(null) }} style={{
                flex: 1, padding: '12px', background: surface, border: `1px solid ${border}`,
                borderRadius: '10px', color: muted, cursor: 'pointer', fontSize: '14px',
              }}>キャンセル</button>
              <button onClick={showAddCard ? handleAddCard : handleEditCard} style={{
                flex: 2, padding: '12px', background: cardForm.color, border: 'none',
                borderRadius: '10px', color: '#fff', cursor: 'pointer', fontSize: '14px', fontWeight: 'bold',
              }}>保存</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
