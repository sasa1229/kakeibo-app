import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { format } from 'date-fns'
import { getTheme } from '../lib/theme'
import AssetIcon from '../components/AssetIcon'
import { fmtJST } from '../lib/utils'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'
import { getUserErrorMessage } from '../lib/userError'
import { calculateAssetMonthlyFlow, getAssetBalanceDelta } from '../lib/assetCalculations'

const CURRENCIES = [
  { code: 'JPY', symbol: '¥',   label: '円 (JPY)' },
  { code: 'USD', symbol: '$',   label: 'ドル (USD)' },
  { code: 'EUR', symbol: '€',   label: 'ユーロ (EUR)' },
  { code: 'CNY', symbol: '¥',   label: '元 (CNY)' },
  { code: 'KRW', symbol: '₩',   label: 'ウォン (KRW)' },
  { code: 'GBP', symbol: '£',   label: 'ポンド (GBP)' },
  { code: 'AUD', symbol: 'A$',  label: '豪ドル (AUD)' },
  { code: 'HKD', symbol: 'HK$', label: '香港ドル (HKD)' },
]

function buildMonthlyHistory(asset, allTransactions) {
  const tx = allTransactions.filter(t => t.asset_id === asset.id)
  if (tx.length === 0) return [{ label: format(new Date(), 'M') + '月', balance: asset.balance }]
  const monthChanges = {}
  for (const t of tx) {
    const m = t.date?.slice(0, 7)
    if (!m) continue
    if (!monthChanges[m]) monthChanges[m] = 0
    monthChanges[m] += getAssetBalanceDelta(t)
  }
  const currentMonth = format(new Date(), 'yyyy-MM')
  const allMonths = [...new Set([...Object.keys(monthChanges), currentMonth])].sort().reverse()
  let balance = asset.balance
  const data = []
  for (const m of allMonths) {
    data.unshift({ label: m.slice(5) + '月', balance: Math.round(balance) })
    balance -= (monthChanges[m] || 0)
  }
  return data.slice(-8)
}

const ASSET_TYPES = [
  { key: 'cash',    label: '現金' },
  { key: 'bank',    label: '銀行口座' },
  { key: 'ewallet', label: '電子マネー' },
  { key: 'savings', label: '貯蓄口座' },
  { key: 'debit',   label: 'デビット' },
  { key: 'other',   label: 'その他' },
]

const COLORS = ['#2d6a4f', '#3b82f6', '#f97316', '#8b5cf6', '#ef4444', '#eab308', '#06b6d4', '#ec4899']

const isTransfer = (type) => type === 'transfer_out' || type === 'transfer_in'

export default function Assets({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState('assets')
  const [assets, setAssets] = useState([])
  const [transactions, setTransactions] = useState([])
  const [creditCards, setCreditCards] = useState([])
  const [showAddCard, setShowAddCard] = useState(false)
  const [showEditCard, setShowEditCard] = useState(null)
  const [cardForm, setCardForm] = useState({ name: '', color: '#c8553d', billing_day: 26, billing_asset_id: '' })
  const [selectedAssetId, setSelectedAssetId] = useState(null)
  const [showAllHistory, setShowAllHistory] = useState(false)
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState(false)
  const [showAdd, setShowAdd] = useState(false)
  const [showEdit, setShowEdit] = useState(null)
  const [form, setForm] = useState({ name: '', type: 'cash', balance: '', color: '#2d6a4f', include_in_balance: true, currency: 'JPY' })
  const [expandedChartId, setExpandedChartId] = useState(null)
  const [assetCurrencies, setAssetCurrencies] = useState(() => {
    try { return JSON.parse(localStorage.getItem('assetCurrencies') || '{}') } catch { return {} }
  })
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [notice, setNotice] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [actionSaving, setActionSaving] = useState(false)

  function notify(message) {
    setNotice({ type: 'error', title: '入力を確認してください', message })
  }

  const { dm, accent, accentLight, bg, surface, ink, muted, border } = getTheme(darkMode, accentColor)
  const card = dm ? '#1a1f2e' : '#ffffff'

  useEffect(() => { fetchAssets() }, [])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  async function fetchAssets() {
    setLoading(true)
    setFetchError(false)
    const [{ data: aData, error: aErr }, { data: txData, error: txErr }, { data: ccData, error: ccErr }] = await Promise.all([
      supabase.from('assets').select('*').eq('user_id', session.user.id).order('sort_order'),
      supabase.from('transactions').select('*').eq('user_id', session.user.id).order('date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('credit_cards').select('*').eq('user_id', session.user.id).order('sort_order'),
    ])
    if (aErr || txErr || ccErr) {
      setFetchError(true)
      setNotice({
        type: 'error', title: '資産情報を読み込めませんでした',
        message: getUserErrorMessage(aErr || txErr || ccErr, '資産情報の取得に失敗しました'),
        onRetry: fetchAssets,
      })
      setLoading(false)
      return
    }
    if (aData) setAssets(aData)
    if (txData) setTransactions(txData)
    if (ccData) setCreditCards(ccData)
    setLoading(false)
  }

  async function handleAdd() {
    if (actionSaving) return
    if (!form.name) return notify('名前を入力してください')
    setActionSaving(true)
    const { data: inserted, error } = await supabase.from('assets').insert({
      user_id: session.user.id, name: form.name, type: form.type,
      balance: parseFloat(form.balance) || 0, color: form.color,
      icon: form.type,
      include_in_balance: form.include_in_balance !== false,
    }).select().single()
    if (error) {
      setActionSaving(false)
      setNotice({ type: 'error', title: '資産を追加できませんでした', message: getUserErrorMessage(error, '資産の追加に失敗しました'), onRetry: handleAdd })
      return
    }
    if (inserted && form.currency !== 'JPY') {
      const nc = { ...assetCurrencies, [inserted.id]: form.currency }
      setAssetCurrencies(nc)
      localStorage.setItem('assetCurrencies', JSON.stringify(nc))
    }
    setShowAdd(false)
    setActionSaving(false)
    setForm({ name: '', type: 'cash', balance: '', color: '#2d6a4f', include_in_balance: true, currency: 'JPY' })
    fetchAssets()
  }

  async function handleEdit() {
    if (actionSaving) return
    if (!form.name) return notify('名前を入力してください')
    setActionSaving(true)
    const { error } = await supabase.from('assets').update({
      name: form.name, type: form.type,
      balance: parseFloat(form.balance) || 0, color: form.color,
      icon: form.type,
      include_in_balance: form.include_in_balance !== false,
    }).eq('id', showEdit.id)
    if (error) {
      setActionSaving(false)
      setNotice({ type: 'error', title: '資産を変更できませんでした', message: getUserErrorMessage(error, '資産の更新に失敗しました'), onRetry: handleEdit })
      return
    }
    const nc = { ...assetCurrencies }
    if (form.currency && form.currency !== 'JPY') nc[showEdit.id] = form.currency
    else delete nc[showEdit.id]
    setAssetCurrencies(nc)
    localStorage.setItem('assetCurrencies', JSON.stringify(nc))
    setShowEdit(null)
    setActionSaving(false)
    fetchAssets()
  }

  async function handleDelete(id) {
    const asset = assets.find(a => a.id === id)
    const { count, error: countError } = await supabase.from('transactions')
      .select('id', { count: 'exact', head: true }).eq('user_id', session.user.id).eq('asset_id', id)
    if (countError) {
      setNotice({ type: 'error', title: '削除前の確認ができませんでした', message: getUserErrorMessage(countError, '関連明細の確認に失敗しました'), onRetry: () => handleDelete(id) })
      return
    }
    const detail = count > 0 ? `この資産に紐づく明細が${count}件あります。削除すると明細は残りますが、資産名との紐づきが外れます。` : ''
    setDialog({
      title: `「${asset?.name || 'この資産'}」を削除しますか？`,
      message: detail || 'この操作は取り消せません。',
      confirmLabel: '削除する', danger: true,
      onConfirm: () => doDeleteAsset(id),
    })
  }

  async function doDeleteAsset(id) {
    const { error } = await supabase.from('assets').delete().eq('id', id)
    if (error) {
      setNotice({ type: 'error', title: '資産を削除できませんでした', message: getUserErrorMessage(error, '資産の削除に失敗しました'), onRetry: () => doDeleteAsset(id) })
      return
    }
    fetchAssets()
  }

  async function handleAddCard() {
    if (actionSaving) return
    if (!cardForm.name) return notify('カード名を入力してください')
    const billingDay = Number(cardForm.billing_day)
    if (billingDay < 1 || billingDay > 31) return notify('引き落とし日は1〜31で入力してください')
    setActionSaving(true)
    const { error } = await supabase.from('credit_cards').insert({
      user_id: session.user.id, name: cardForm.name, color: cardForm.color,
      billing_day: parseInt(cardForm.billing_day) || 26,
      billing_asset_id: cardForm.billing_asset_id || null,
    })
    if (error) {
      setActionSaving(false)
      setNotice({ type: 'error', title: 'カードを追加できませんでした', message: getUserErrorMessage(error, 'カードの追加に失敗しました'), onRetry: handleAddCard })
      return
    }
    setShowAddCard(false)
    setActionSaving(false)
    setCardForm({ name: '', color: '#c8553d', billing_day: 26, billing_asset_id: '' })
    fetchAssets()
  }

  async function handleEditCard() {
    if (actionSaving) return
    if (!cardForm.name) return notify('カード名を入力してください')
    const billingDay = Number(cardForm.billing_day)
    if (billingDay < 1 || billingDay > 31) return notify('引き落とし日は1〜31で入力してください')
    setActionSaving(true)
    const { error } = await supabase.from('credit_cards').update({
      name: cardForm.name, color: cardForm.color,
      billing_day: parseInt(cardForm.billing_day) || 26,
      billing_asset_id: cardForm.billing_asset_id || null,
    }).eq('id', showEditCard.id)
    if (error) {
      setActionSaving(false)
      setNotice({ type: 'error', title: 'カードを変更できませんでした', message: getUserErrorMessage(error, 'カードの更新に失敗しました'), onRetry: handleEditCard })
      return
    }
    setShowEditCard(null)
    setActionSaving(false)
    fetchAssets()
  }

  function handleDeleteCard(id) {
    setDialog({
      title: 'このクレカを削除しますか？',
      message: 'この操作は取り消せません。',
      confirmLabel: '削除する', danger: true,
      onConfirm: () => doDeleteCard(id),
    })
  }

  async function doDeleteCard(id) {
    const { error } = await supabase.from('credit_cards').delete().eq('id', id)
    if (error) {
      setNotice({ type: 'error', title: 'カードを削除できませんでした', message: getUserErrorMessage(error, 'カードの削除に失敗しました'), onRetry: () => doDeleteCard(id) })
      return
    }
    fetchAssets()
  }

  const totalBalance = assets
    .filter(a => (assetCurrencies[a.id] || 'JPY') === 'JPY')
    .reduce((s, a) => s + (a.balance || 0), 0)
  const foreignAssetCount = assets.filter(a => (assetCurrencies[a.id] || 'JPY') !== 'JPY').length
  const livingBalance = assets
    .filter(a => (assetCurrencies[a.id] || 'JPY') === 'JPY' && a.include_in_balance !== false)
    .reduce((sum, asset) => sum + (Number(asset.balance) || 0), 0)

  const inputStyle = {
    width: '100%', padding: '10px 12px', border: `1px solid ${border}`,
    borderRadius: '8px', fontSize: '14px', background: surface, color: ink, outline: 'none',
    boxSizing: 'border-box',
  }

  function isDiscountTx(t) {
    return (t.type === 'credit' || t.type === 'deferred') && t.amount < 0
  }

  function txColor(t) {
    if (isTransfer(t.type)) return muted
    return (t.type === 'income' || isDiscountTx(t)) ? (dm ? '#4ade80' : '#16a34a') : (dm ? '#f87171' : '#dc2626')
  }

  function txPrefix(t) {
    if (t.type === 'transfer_in') return '⇄ +'
    if (t.type === 'transfer_out') return '⇄ -'
    return (t.type === 'income' || isDiscountTx(t)) ? '+' : '-'
  }

  const recentTx = transactions.filter(t => t.asset_id && t.type !== 'transfer_in')

  const isSideNav = navStyle === 'side'

  return (
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : '80px', paddingLeft: 0, maxWidth: '1100px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>

      {/* 資産追加/編集モーダル */}
      {(showAdd || showEdit) && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '20px 16px', overflowY: 'auto' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} onClick={() => { setShowAdd(false); setShowEdit(null) }} />
          <div style={{ position: 'relative', background: surface, borderRadius: '20px', width: '100%', maxWidth: '420px', padding: '24px', zIndex: 1, maxHeight: 'calc(100vh - 44px)', overflowY: 'auto' }}>
            <div style={{ fontSize: '16px', fontWeight: 'bold', color: ink, marginBottom: '20px' }}>
              {showAdd ? '資産を追加' : '資産を編集'}
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '12px', color: muted, marginBottom: '5px', display: 'block' }}>資産名</label>
              <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="例：財布、PayPay、北國銀行" style={inputStyle} />
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '12px', color: muted, marginBottom: '5px', display: 'block' }}>種類</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {ASSET_TYPES.map(t => (
                  <button key={t.key} onClick={() => setForm(f => ({ ...f, type: t.key }))} style={{
                    padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${form.type === t.key ? form.color : border}`,
                    background: form.type === t.key ? form.color : surface,
                    color: form.type === t.key ? '#fff' : ink,
                    display: 'flex', alignItems: 'center', gap: '4px',
                  }}><AssetIcon type={t.key} size={13} color={form.type === t.key ? '#fff' : ink} />{t.label}</button>
                ))}
              </div>
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '12px', color: muted, marginBottom: '5px', display: 'block' }}>
                {showEdit ? '現在残高（直接修正）' : '開始残高'}
              </label>
              <input type="number" value={form.balance} onChange={e => setForm(f => ({ ...f, balance: e.target.value }))}
                placeholder="0" style={inputStyle} />
              {showEdit && <div style={{ fontSize: '11px', color: muted, marginTop: '5px' }}>実際の残高とずれた場合の修正用です。通常の増減は収支追加・振替から記録してください。</div>}
            </div>
            <div style={{ marginBottom: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '13px', color: ink, fontWeight: '500' }}>手元残高に含める</div>
                <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>ONにすると手元残高の計算に含まれます</div>
              </div>
              <button onClick={() => setForm(f => ({ ...f, include_in_balance: !f.include_in_balance }))} style={{
                width: '48px', height: '26px', borderRadius: '13px',
                background: form.include_in_balance ? accent : border,
                border: 'none', cursor: 'pointer', position: 'relative', transition: 'background 0.3s', flexShrink: 0,
              }}>
                <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', left: form.include_in_balance ? '25px' : '3px', transition: 'left 0.3s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
              </button>
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '12px', color: muted, marginBottom: '6px', display: 'block' }}>通貨</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {CURRENCIES.map(c => (
                  <button key={c.code} onClick={() => setForm(f => ({ ...f, currency: c.code }))} style={{
                    padding: '5px 10px', borderRadius: '16px', fontSize: '11px', cursor: 'pointer',
                    border: `1px solid ${form.currency === c.code ? form.color : border}`,
                    background: form.currency === c.code ? form.color : surface,
                    color: form.currency === c.code ? '#fff' : ink,
                  }}>{c.symbol} {c.code}</button>
                ))}
              </div>
            </div>
            <div style={{ marginBottom: '20px' }}>
              <label style={{ fontSize: '12px', color: muted, marginBottom: '8px', display: 'block' }}>カラー</label>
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
              <button onClick={showAdd ? handleAdd : handleEdit} disabled={actionSaving} style={{
                flex: 2, padding: '12px', background: form.color, border: 'none',
                borderRadius: '10px', color: '#fff', cursor: actionSaving ? 'not-allowed' : 'pointer',
                fontSize: '14px', fontWeight: 'bold', opacity: actionSaving ? 0.65 : 1,
              }}>{actionSaving ? '保存中...' : '保存'}</button>
            </div>
          </div>
        </div>
      )}

      {/* クレカ追加/編集モーダル */}
      {(showAddCard || showEditCard) && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '20px 16px', overflowY: 'auto' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} onClick={() => { setShowAddCard(false); setShowEditCard(null) }} />
          <div style={{ position: 'relative', background: surface, borderRadius: '20px', width: '100%', maxWidth: '420px', padding: '24px', zIndex: 1, maxHeight: 'calc(100vh - 44px)', overflowY: 'auto' }}>
            <div style={{ fontSize: '16px', fontWeight: 'bold', color: ink, marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AssetIcon type="credit" size={16} color={ink} />
              {showAddCard ? 'クレカを追加' : 'クレカを編集'}
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '12px', color: muted, marginBottom: '5px', display: 'block' }}>カード名</label>
              <input value={cardForm.name} onChange={e => setCardForm(f => ({ ...f, name: e.target.value }))}
                placeholder="例：楽天カード、三井住友" style={inputStyle} />
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '12px', color: muted, marginBottom: '5px', display: 'block' }}>引き落とし日</label>
              <input type="number" min="1" max="31" value={cardForm.billing_day}
                onChange={e => setCardForm(f => ({ ...f, billing_day: e.target.value }))}
                style={{ ...inputStyle, width: '80px' }} />
              <span style={{ fontSize: '13px', color: muted, marginLeft: '8px' }}>日</span>
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '12px', color: muted, marginBottom: '5px', display: 'block' }}>引き落とし口座（任意）</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <button onClick={() => setCardForm(f => ({ ...f, billing_asset_id: '' }))} style={{
                  padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                  border: `1px solid ${cardForm.billing_asset_id === '' ? ink : border}`,
                  background: cardForm.billing_asset_id === '' ? ink : surface,
                  color: cardForm.billing_asset_id === '' ? bg : ink,
                }}>未設定</button>
                {assets.filter(a => a.type === 'bank' || a.type === 'savings' || a.type === 'debit').map(a => (
                  <button key={a.id} onClick={() => setCardForm(f => ({ ...f, billing_asset_id: a.id }))} style={{
                    padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${cardForm.billing_asset_id === a.id ? a.color : border}`,
                    background: cardForm.billing_asset_id === a.id ? a.color : surface,
                    color: cardForm.billing_asset_id === a.id ? '#fff' : ink,
                  }}><AssetIcon type={a.type} size={13} /> {a.name}</button>
                ))}
              </div>
            </div>
            <div style={{ marginBottom: '20px' }}>
              <label style={{ fontSize: '12px', color: muted, marginBottom: '8px', display: 'block' }}>カラー</label>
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
              <button onClick={showAddCard ? handleAddCard : handleEditCard} disabled={actionSaving} style={{
                flex: 2, padding: '12px', background: cardForm.color, border: 'none',
                borderRadius: '10px', color: '#fff', cursor: actionSaving ? 'not-allowed' : 'pointer',
                fontSize: '14px', fontWeight: 'bold', opacity: actionSaving ? 0.65 : 1,
              }}>{actionSaving ? '保存中...' : '保存'}</button>
            </div>
          </div>
        </div>
      )}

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
              {recentTx.map(t => {
                const a = assets.find(x => x.id === t.asset_id)
                return (
                  <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${border}` }}>
                    <div>
                      <div style={{ fontSize: '13px', color: ink }}>{t.memo || t.category}</div>
                      <div style={{ fontSize: '11px', marginTop: '2px', display: 'flex', gap: '6px' }}>
                        <span style={{ color: muted }}>{fmtJST(t.created_at)}</span>
                        {a && <span style={{ color: a.color }}><AssetIcon type={a.type} size={13} /> {a.name}</span>}
                        {isTransfer(t.type) && <span style={{ color: accent, background: accentLight, borderRadius: '4px', padding: '1px 5px', fontSize: '10px' }}>振替</span>}
                      </div>
                    </div>
                    <div style={{ fontSize: '15px', fontWeight: 'bold', color: txColor(t) }}>
                      {txPrefix(t)}¥{Math.abs(t.amount).toLocaleString()}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* ヘッダー */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '10px 16px 10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '18px', fontWeight: '700', color: ink }}>資産管理</div>
          </div>
          <button onClick={() => {
            if (activeTab === 'cards') {
              setCardForm({ name: '', color: '#c8553d', billing_day: 26, billing_asset_id: '' })
              setShowAddCard(true)
            } else {
              setForm({ name: '', type: 'cash', balance: '', color: '#2d6a4f', include_in_balance: true, currency: 'JPY' })
              setShowAdd(true)
            }
          }} style={{
            background: accent, border: 'none', color: '#fff', cursor: 'pointer',
            fontSize: '12px', fontWeight: '700', padding: '8px 16px', borderRadius: '20px',
          }}>＋ {activeTab === 'cards' ? 'カード追加' : '口座追加'}</button>
        </div>
      </div>

      <div style={{ padding: '12px 16px 0', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', maxWidth: '560px', margin: '0 auto' }}>
        {[
          { key: 'assets', label: '口座・資産', count: assets.length },
          { key: 'cards', label: 'クレカ', count: creditCards.length },
        ].map(tab => (
          <button key={tab.key} onClick={() => setActiveTab(tab.key)} style={{
            padding: '9px 12px', borderRadius: '10px', cursor: 'pointer', fontSize: '13px', fontWeight: '700',
            border: `1px solid ${activeTab === tab.key ? accent : border}`,
            background: activeTab === tab.key ? accent : surface,
            color: activeTab === tab.key ? '#fff' : muted,
          }}>{tab.label} <span style={{ opacity: 0.75 }}>({tab.count})</span></button>
        ))}
      </div>

      {activeTab === 'cards' && (
        <div style={{ padding: '16px', maxWidth: '620px', margin: '0 auto' }}>
          <div style={{ background: card, border: `1px solid ${border}`, borderRadius: '14px', overflow: 'hidden' }}>
            <div style={{ padding: '13px 16px', borderBottom: `1px solid ${border}` }}>
              <div style={{ fontSize: '14px', fontWeight: '700', color: ink }}>クレジットカード</div>
              <div style={{ fontSize: '11px', color: muted, marginTop: '3px' }}>引き落とし口座と支払日を管理します</div>
            </div>
            {creditCards.length === 0 ? (
              <div style={{ padding: '34px 16px', textAlign: 'center', color: muted, fontSize: '13px' }}>
                クレジットカードはまだありません
              </div>
            ) : creditCards.map(cardItem => {
              const billingAsset = assets.find(asset => asset.id === cardItem.billing_asset_id)
              return (
                <div key={cardItem.id} style={{ padding: '13px 16px', borderBottom: `1px solid ${border}`, display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: cardItem.color + '22', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <AssetIcon type="credit" size={20} color={cardItem.color} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '14px', fontWeight: '700', color: ink }}>{cardItem.name}</div>
                    <div style={{ fontSize: '11px', color: muted, marginTop: '3px' }}>
                      毎月{cardItem.billing_day || 26}日
                      <span> · {billingAsset ? `${billingAsset.name}から引き落とし` : '引き落とし口座未設定'}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                    <button onClick={() => { setCardForm({ name: cardItem.name, color: cardItem.color || '#c8553d', billing_day: cardItem.billing_day || 26, billing_asset_id: cardItem.billing_asset_id || '' }); setShowEditCard(cardItem) }} style={{ border: 'none', background: 'none', color: accent, fontSize: '12px', cursor: 'pointer', padding: '5px' }}>編集</button>
                    <button onClick={() => handleDeleteCard(cardItem.id)} style={{ border: 'none', background: 'none', color: '#ef4444', fontSize: '12px', cursor: 'pointer', padding: '5px' }}>削除</button>
                  </div>
                </div>
              )
            })}
          </div>
          <button onClick={() => { setCardForm({ name: '', color: '#c8553d', billing_day: 26, billing_asset_id: '' }); setShowAddCard(true) }} style={{ width: '100%', padding: '13px', marginTop: '10px', background: 'none', color: accent, border: `1px dashed ${accent}`, borderRadius: '12px', fontSize: '14px', fontWeight: '700', cursor: 'pointer' }}>＋ クレカを追加する</button>
        </div>
      )}

      {/* PC: 2カラム / スマホ: 1カラム */}
      <style>{`
        .assets-layout { display: block; padding: 16px; }
        .assets-right { display: none; }
        .assets-recent-name { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .assets-recent-amount { font-size: 13px; font-weight: bold; font-family: monospace; white-space: nowrap; flex-shrink: 0; }
        @media (min-width: 768px) {
          .assets-layout { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; align-items: start; }
          .assets-right { display: block; }
        }
      `}</style>

      <div className="assets-layout" style={{ display: activeTab === 'assets' ? undefined : 'none' }}>

        {/* 左カラム：総資産・収支・資産一覧 */}
        <div>
          {/* 総資産カード */}
          <div style={{ background: card, borderRadius: '16px', border: `1px solid ${border}`, padding: '18px', marginBottom: '12px' }}>
            <div style={{ fontSize: '12px', color: muted, marginBottom: '6px' }}>円資産合計</div>
            <div style={{ fontSize: '30px', fontWeight: 'bold', color: accent, marginBottom: '4px' }}>
              ¥{totalBalance.toLocaleString()}
            </div>
            <div style={{ fontSize: '12px', color: muted, marginBottom: '16px' }}>
              {assets.length}件の資産
              {foreignAssetCount > 0 && <span> · 外貨{foreignAssetCount}件は合計から除外</span>}
            </div>
            <div style={{ background: accentLight, borderRadius: '10px', padding: '10px 12px', marginBottom: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', color: muted }}>生活に使う口座の合計</span>
              <span style={{ fontSize: '15px', fontWeight: '700', color: accent }}>¥{livingBalance.toLocaleString()}</span>
            </div>
            <div style={{ borderTop: `1px solid ${border}`, paddingTop: '14px' }}>
              <div style={{ fontSize: '12px', color: muted, marginBottom: '8px' }}>今月の収支</div>
              {(() => {
                const now = new Date()
                const mk = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`
                const { income: inc, expense: exp } = calculateAssetMonthlyFlow(transactions, mk)
                return (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                      <span style={{ fontSize: '13px', color: muted }}>収入</span>
                      <span style={{ fontSize: '14px', fontWeight: 'bold', color: dm ? '#4ade80' : '#16a34a' }}>+¥{inc.toLocaleString()}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '13px', color: muted }}>支出</span>
                      <span style={{ fontSize: '14px', fontWeight: 'bold', color: dm ? '#f87171' : '#dc2626' }}>-¥{exp.toLocaleString()}</span>
                    </div>
                  </>
                )
              })()}
            </div>
          </div>

          {/* 資産一覧 */}
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '4px 0' }}>
              {[...Array(3)].map((_, i) => <div key={i} className={dm ? 'sk-dark' : 'sk'} style={{ height: '88px', borderRadius: '16px' }} />)}
            </div>
          ) : fetchError ? (
            <div style={{ textAlign: 'center', color: dm ? '#f87171' : '#dc2626', padding: '32px', background: card, borderRadius: '16px', border: `1px solid ${border}` }}>
              <div style={{ fontSize: '14px', marginBottom: '8px' }}>データの取得に失敗しました</div>
              <button onClick={fetchAssets} style={{ padding: '8px 16px', background: accent, color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}>再試行</button>
            </div>
          ) : assets.length === 0 ? (
            <div style={{ textAlign: 'center', color: muted, padding: '40px', background: card, borderRadius: '16px', border: `1px solid ${border}` }}>
              <div style={{ marginBottom: '8px', display: 'flex', justifyContent: 'center' }}><AssetIcon type="savings" size={36} color={muted} /></div>
              <div style={{ fontSize: '14px', color: ink }}>資産がまだありません</div>
            </div>
          ) : assets.map(asset => {
            const currency = assetCurrencies[asset.id] || 'JPY'
            const currencyInfo = CURRENCIES.find(c => c.code === currency) || CURRENCIES[0]
            const isChartOpen = expandedChartId === asset.id
            const chartData = isChartOpen ? buildMonthlyHistory(asset, transactions) : []
            return (
              <div key={asset.id}>
                <div style={{
                  background: card, borderRadius: isChartOpen ? '14px 14px 0 0' : '14px', padding: '14px 16px', marginBottom: isChartOpen ? '0' : '8px',
                  border: `1px solid ${border}`, borderBottom: isChartOpen ? 'none' : `1px solid ${border}`,
                  display: 'flex', alignItems: 'center', gap: '12px',
                }}>
                  <div style={{
                    width: '42px', height: '42px', borderRadius: '12px',
                    background: asset.color + '22', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '22px', flexShrink: 0,
                  }}><AssetIcon type={asset.type} size={22} color={asset.color} /></div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '14px', fontWeight: 'bold', color: ink }}>{asset.name}</div>
                    <div style={{ fontSize: '11px', color: muted, marginTop: '2px', display: 'flex', gap: '6px', alignItems: 'center' }}>
                      {ASSET_TYPES.find(t => t.key === asset.type)?.label || (asset.type === 'credit' ? 'クレカ（旧形式）' : 'その他')}
                      <span style={{ background: asset.include_in_balance !== false ? accentLight : (dm ? '#252a3a' : '#f0ede8'), color: asset.include_in_balance !== false ? accent : muted, padding: '1px 6px', borderRadius: '4px', fontSize: '10px', whiteSpace: 'nowrap' }}>
                        {asset.include_in_balance !== false ? '生活費に含む' : '生活費から除外'}
                      </span>
                      {currency !== 'JPY' && (
                        <span style={{ background: asset.color + '22', color: asset.color, padding: '1px 6px', borderRadius: '4px', fontSize: '10px', fontWeight: '600' }}>
                          {currencyInfo.symbol} {currency}
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '17px', fontWeight: 'bold', color: asset.color }}>
                      {currencyInfo.symbol}{(asset.balance || 0).toLocaleString()}
                    </div>
                    <div style={{ display: 'flex', gap: '6px', marginTop: '4px', justifyContent: 'flex-end', alignItems: 'center' }}>
                      <button onClick={() => setExpandedChartId(isChartOpen ? null : asset.id)}
                        style={{ fontSize: '11px', color: isChartOpen ? accent : muted, background: isChartOpen ? accentLight : 'none', border: 'none', cursor: 'pointer', padding: '2px 6px', borderRadius: '4px' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                          {isChartOpen
                            ? <><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="18 15 12 9 6 15"/></svg>グラフ</>
                            : <><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 17 9 7 6 12 2 12"/></svg>グラフ</>}
                        </span>
                      </button>
                      <button onClick={() => { setForm({ name: asset.name, type: asset.type, balance: asset.balance, color: asset.color, include_in_balance: asset.include_in_balance !== false, currency: assetCurrencies[asset.id] || 'JPY' }); setShowEdit(asset) }}
                        style={{ fontSize: '12px', color: muted, background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px' }}>編集</button>
                      <button onClick={() => handleDelete(asset.id)}
                        style={{ fontSize: '12px', color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px' }}>削除</button>
                    </div>
                  </div>
                </div>
                {isChartOpen && (
                  <div style={{ background: card, border: `1px solid ${border}`, borderTop: 'none', borderRadius: '0 0 14px 14px', padding: '12px 16px', marginBottom: '8px' }}>
                    <div style={{ fontSize: '11px', color: muted, marginBottom: '8px' }}>残高推移</div>
                    {chartData.length < 2 ? (
                      <div style={{ fontSize: '12px', color: muted, textAlign: 'center', padding: '16px' }}>取引データが少ないため表示できません</div>
                    ) : (
                      <ResponsiveContainer width="100%" height={120}>
                        <LineChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                          <XAxis dataKey="label" tick={{ fontSize: 9, fill: muted }} axisLine={false} tickLine={false} />
                          <YAxis hide />
                          <Tooltip
                            formatter={(v) => [`${currencyInfo.symbol}${v.toLocaleString()}`, '残高']}
                            contentStyle={{ background: card, border: `1px solid ${border}`, borderRadius: '8px', fontSize: '11px' }}
                          />
                          <Line type="monotone" dataKey="balance" stroke={asset.color} strokeWidth={2} dot={{ r: 3, fill: asset.color }} activeDot={{ r: 5 }} />
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                )}
              </div>
            )
          })}

          <button onClick={() => { setForm({ name: '', type: 'cash', balance: '', color: '#2d6a4f', include_in_balance: true, currency: 'JPY' }); setShowAdd(true) }} style={{
            width: '100%', padding: '13px', background: 'none', color: accent,
            border: `1px dashed ${accent}`, borderRadius: '12px', fontSize: '14px', fontWeight: 'bold', cursor: 'pointer', marginTop: '4px',
          }}>
            ＋ 資産を追加する
          </button>

          {/* スマホ用：最近の取引（PCでは右カラムに表示） */}
          <div className="assets-right" style={{ display: 'none' }}>
          </div>
          <div style={{ marginTop: '12px' }} className="sp-recent">
            <style>{`.sp-recent { display: block; } @media (min-width: 768px) { .sp-recent { display: none; } }`}</style>
            <div style={{ background: card, borderRadius: '16px', border: `1px solid ${border}`, padding: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <div style={{ fontSize: '13px', fontWeight: '600', color: ink }}>最近の取引</div>
                {recentTx.length > 5 && (
                  <button onClick={() => setShowAllHistory(true)} style={{ fontSize: '12px', color: accent, background: 'none', border: 'none', cursor: 'pointer' }}>すべて →</button>
                )}
              </div>
              {recentTx.length === 0 ? (
                <div style={{ color: muted, fontSize: '13px', textAlign: 'center', padding: '16px' }}>まだ記録なし</div>
              ) : recentTx.slice(0, 5).map(t => {
                const a = assets.find(x => x.id === t.asset_id)
                return (
                  <div key={t.id} onClick={() => { const m = t.date?.slice(0, 7); if (m) sessionStorage.setItem('listMonth', m); navigate('/list', { state: { highlightId: t.id } }) }} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '9px 0', borderBottom: `1px solid ${border}`, gap: '8px', cursor: 'pointer' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="assets-recent-name" style={{ color: ink }}>{t.memo || t.category}</div>
                      <div style={{ fontSize: '10px', color: muted, display: 'flex', gap: '5px', marginTop: '2px' }}>
                        <span>{fmtJST(t.created_at)}</span>
                        {a && <span style={{ color: a.color }}><AssetIcon type={a.type} size={13} /> {a.name}</span>}
                        {isTransfer(t.type) && <span style={{ color: accent, background: accentLight, padding: '1px 5px', borderRadius: '4px' }}>振替</span>}
                      </div>
                    </div>
                    <div className="assets-recent-amount" style={{ color: txColor(t) }}>
                      {txPrefix(t)}¥{Math.abs(t.amount).toLocaleString()}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* 右カラム：最近の取引（PCのみ） */}
        <div className="assets-right">
          <div style={{ background: card, borderRadius: '16px', border: `1px solid ${border}`, padding: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div style={{ fontSize: '14px', fontWeight: '600', color: ink }}>最近の取引</div>
              {recentTx.length > 5 && (
                <button onClick={() => setShowAllHistory(true)} style={{ fontSize: '12px', color: accent, background: 'none', border: 'none', cursor: 'pointer' }}>すべて →</button>
              )}
            </div>
            {recentTx.length === 0 ? (
              <div style={{ color: muted, fontSize: '13px', textAlign: 'center', padding: '24px' }}>まだ記録なし</div>
            ) : recentTx.slice(0, 5).map(t => {
              const a = assets.find(x => x.id === t.asset_id)
              return (
                <div key={t.id} onClick={() => { const m = t.date?.slice(0, 7); if (m) sessionStorage.setItem('listMonth', m); navigate('/list', { state: { highlightId: t.id } }) }} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${border}`, gap: '8px', cursor: 'pointer' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="assets-recent-name" style={{ color: ink }}>{t.memo || t.category}</div>
                    <div style={{ fontSize: '10px', color: muted, display: 'flex', gap: '5px', flexWrap: 'wrap', marginTop: '2px' }}>
                      <span>{fmtJST(t.created_at)}</span>
                      {a && <span style={{ color: a.color }}><AssetIcon type={a.type} size={13} /> {a.name}</span>}
                      {isTransfer(t.type) && <span style={{ color: accent, background: accentLight, padding: '1px 5px', borderRadius: '4px' }}>振替</span>}
                    </div>
                  </div>
                  <div className="assets-recent-amount" style={{ color: txColor(t) }}>
                    {txPrefix(t)}¥{Math.abs(t.amount).toLocaleString()}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

      </div>
      <ActionNotice notice={notice} darkMode={darkMode} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
    </div>
  )
}
