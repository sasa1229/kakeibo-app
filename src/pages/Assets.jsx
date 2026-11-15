import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { readCache, supabase } from '../lib/supabaseOffline'
import { byManualOrder } from '../lib/cachedOrder'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { format } from 'date-fns'
import { getReadableColors, getTheme } from '../lib/theme'
import { moveItem, sortOrderChanges } from '../lib/sortOrder'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { SubPage } from '../components/FormPicker'
import AssetIcon from '../components/AssetIcon'
import AssetBadge, { hasAssetImage } from '../components/AssetBadge'
import { goalAmount } from '../lib/goalSavings'
import ImageCropper, { loadImageForCrop } from '../components/ImageCropper'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'
import { getUserErrorMessage } from '../lib/userError'
import { getAssetBalanceDelta } from '../lib/assetCalculations'
import { useCountUp } from '../hooks/useCountUp'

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


export default function Assets({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const location = useLocation()
  const isOnline = useOnlineStatus()
  // 口座・カードの詳細は別の画面で開く（履歴に積むので「戻る」で一覧へ戻れる）
  const detailKind = location.state?.assetDetail || null
  const detailId = location.state?.assetDetailId || null
  const [reordering, setReordering] = useState(false)
  const [iconCrop, setIconCrop] = useState(null)
  const iconFileRef = useRef(null)
  const [reorderSaving, setReorderSaving] = useState(false)
  const [assets, setAssets] = useState([])
  const [transactions, setTransactions] = useState([])
  const [goals, setGoals] = useState([])
  const [selectedAssetId, setSelectedAssetId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState(false)
  const [showAdd, setShowAdd] = useState(false)
  const [showEdit, setShowEdit] = useState(null)
  const [form, setForm] = useState({ name: '', type: 'cash', balance: '', color: '#2d6a4f', include_in_balance: true, currency: 'JPY' })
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

  const { dm, accentLight, bg, surface, ink, border } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)
  const card = dm ? '#1a1f2e' : '#ffffff'

  useEffect(() => { fetchAssets() }, [])
  useEffect(() => {
    supabase.from('goals').select('*').eq('user_id', session.user.id).order('priority')
      .then(({ data }) => { if (data) setGoals(data) })
  }, [session.user.id])
  // 下に引っ張って更新
  useEffect(() => {
    const handler = () => fetchAssets({ quiet: true })
    window.addEventListener('app-refresh', handler)
    return () => window.removeEventListener('app-refresh', handler)
  }, [])
  useEffect(() => { window.scrollTo(0, 0) }, [detailKind, detailId])

  function openDetail(kind, id) {
    navigate('/assets', { state: { assetDetail: kind, assetDetailId: id } })
  }
  function closeDetail() { navigate(-1) }

  async function saveOrder() {
    if (!isOnline) {
      setNotice({ type: 'error', title: '並び順を保存できませんでした', message: '通信できる状態でお試しください。' })
      return
    }
    setReorderSaving(true)
    const results = await Promise.all(sortOrderChanges(assets).map(change =>
      supabase.from('assets').update({ sort_order: change.sort_order }).eq('id', change.id).eq('user_id', session.user.id)))
    setReorderSaving(false)
    const failed = results.find(result => result.error)
    if (failed) {
      setNotice({ type: 'error', title: '並び順を保存できませんでした', message: getUserErrorMessage(failed.error, '並び順の保存に失敗しました'), onRetry: saveOrder })
      return
    }
    setReordering(false)
    fetchAssets()
  }

  function cancelReorder() {
    setReordering(false)
    fetchAssets()
  }
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  async function fetchAssets({ quiet = false } = {}) {
    let shown = false
    // 開いた直後は前回の内容をすぐ出し、最新の内容はこのあと読み込んで入れ替える
    if (!quiet && assets.length === 0) {
      const [cAssets, cTx] = await Promise.all(['assets', 'transactions'].map(table => readCache(table, session.user.id)))
      if (cAssets) {
        setAssets(byManualOrder(cAssets))
        if (cTx) setTransactions(cTx)
        setLoading(false)
        shown = true
      }
    }
    if (!quiet && !shown) setLoading(true)
    setFetchError(false)
    const [{ data: aData, error: aErr }, { data: txData, error: txErr }] = await Promise.all([
      supabase.from('assets').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at'),
      supabase.from('transactions').select('*').eq('user_id', session.user.id).order('date', { ascending: false }).order('created_at', { ascending: false }),
    ])
    if (aErr || txErr) {
      setFetchError(true)
      setNotice({
        type: 'error', title: '資産情報を読み込めませんでした',
        message: getUserErrorMessage(aErr || txErr, '資産情報の取得に失敗しました'),
        onRetry: fetchAssets,
      })
      setLoading(false)
      return
    }
    if (aData) setAssets(aData)
    if (txData) setTransactions(txData)
    setLoading(false)
  }

  async function handleAdd() {
    if (actionSaving) return
    if (!form.name) return notify('名前を入力してください')
    setActionSaving(true)
    const { data: inserted, error } = await supabase.from('assets').insert({
      user_id: session.user.id, name: form.name, type: form.type,
      balance: parseFloat(form.balance) || 0, color: form.color,
      icon: form.image || form.type,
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
      icon: form.image || form.type,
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
    if (detailKind === 'asset' && detailId === id) closeDetail()
    fetchAssets()
  }

  const totalBalance = assets
    .filter(a => (assetCurrencies[a.id] || 'JPY') === 'JPY')
    .reduce((s, a) => s + (a.balance || 0), 0)
  const shownTotal = useCountUp(totalBalance)
  const foreignAssetCount = assets.filter(a => (assetCurrencies[a.id] || 'JPY') !== 'JPY').length
  const livingBalance = assets
    .filter(a => (assetCurrencies[a.id] || 'JPY') === 'JPY' && a.include_in_balance !== false)
    .reduce((sum, asset) => sum + (Number(asset.balance) || 0), 0)

  const inputStyle = {
    width: '100%', padding: '10px 12px', border: `1px solid ${border}`,
    borderRadius: '8px', fontSize: '15px', background: surface, color: ink, outline: 'none',
    boxSizing: 'border-box',
  }

  const isSideNav = navStyle === 'side'
  const pageColors = { accent, accentLight, surface, border, ink, muted, danger }
  const rowCard = { width: '100%', display: 'flex', alignItems: 'center', gap: '12px', minHeight: '64px', padding: '10px 14px', marginBottom: '8px', boxSizing: 'border-box', background: card, border: `1px solid ${border}`, borderRadius: '12px', textAlign: 'left' }
  const detailAction = { flex: 1, padding: '12px', borderRadius: '12px', fontSize: '15px', cursor: 'pointer', background: card, border: `1px solid ${border}`, color: ink }
  const detailFields = fields => (
    <div style={{ background: card, border: `1px solid ${border}`, borderRadius: '12px', padding: '4px 14px', marginBottom: '12px' }}>
      {fields.map(([label, value], index) => (
        <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '10px 0', borderTop: index ? `1px solid ${border}` : 'none' }}>
          <span style={{ fontSize: '15px', color: muted, flexShrink: 0 }}>{label}</span>
          <span style={{ fontSize: '15px', color: ink, textAlign: 'right', overflowWrap: 'anywhere' }}>{value}</span>
        </div>
      ))}
    </div>
  )
  const detailContent = (() => {
    if (detailKind === 'asset') {
      const asset = assets.find(item => item.id === detailId)
      if (!asset) return null
      const currency = assetCurrencies[asset.id] || 'JPY'
      const currencyInfo = CURRENCIES.find(c => c.code === currency) || CURRENCIES[0]
      const chartData = buildMonthlyHistory(asset, transactions)
      return (
        <SubPage title={asset.name} onBack={closeDetail} colors={pageColors}>
          <div style={{ background: card, border: `1px solid ${border}`, borderRadius: '16px', padding: '14px', marginBottom: '12px', textAlign: 'center' }}>
            <div style={{ fontSize: '15px', color: muted }}>残高</div>
            <div style={{ fontSize: '28px', fontWeight: '700', color: (asset.balance || 0) < 0 ? danger : ink, marginTop: '2px' }}>{(asset.balance || 0) < 0 ? '−' : ''}{currencyInfo.symbol}{Math.abs(asset.balance || 0).toLocaleString()}</div>
          </div>
          {detailFields([
            ['種類', ASSET_TYPES.find(t => t.key === asset.type)?.label || (asset.type === 'credit' ? 'クレカ（旧形式）' : 'その他')],
            ['生活費', asset.include_in_balance !== false ? '含む' : '含まない'],
            ...(currency !== 'JPY' ? [['通貨', currencyInfo.label]] : []),
          ])}
          <div style={{ background: card, border: `1px solid ${border}`, borderRadius: '16px', padding: '12px 14px', marginBottom: '12px' }}>
            <div style={{ fontSize: '15px', color: muted, marginBottom: '8px' }}>残高の推移</div>
            {chartData.length < 2 ? (
              <div style={{ fontSize: '15px', color: muted, textAlign: 'center', padding: '16px' }}>取引データが少ないため表示できません</div>
            ) : (
              <ResponsiveContainer width="100%" height={140}>
                <LineChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: muted }} axisLine={false} tickLine={false} />
                  <YAxis hide />
                  <Tooltip
                    formatter={(v) => [`${currencyInfo.symbol}${v.toLocaleString()}`, '残高']}
                    contentStyle={{ background: card, border: `1px solid ${border}`, borderRadius: '8px', fontSize: '13px' }}
                  />
                  <Line type="monotone" dataKey="balance" stroke={asset.color} strokeWidth={2} dot={{ r: 3, fill: asset.color }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={() => { setForm({ name: asset.name, type: asset.type, balance: asset.balance, color: asset.color, include_in_balance: asset.include_in_balance !== false, currency, image: hasAssetImage(asset) ? asset.icon : '' }); setShowEdit(asset) }} style={detailAction}>編集</button>
            <button onClick={() => handleDelete(asset.id)} style={{ ...detailAction, color: danger }}>削除</button>
          </div>
        </SubPage>
      )
    }
    return null
  })()

  return (
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : 'calc(110px + env(safe-area-inset-bottom, 0px))', paddingLeft: 0, maxWidth: '1100px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>

      {iconCrop && (
        <ImageCropper src={iconCrop.src} initialScale={iconCrop.initialScale} shape="square" outSize={96} title="口座のアイコンを編集" accent={accent}
          onCancel={() => setIconCrop(null)} onSave={dataUrl => { setForm(f => ({ ...f, image: dataUrl })); setIconCrop(null) }} />
      )}

      {/* 資産追加/編集モーダル */}
      {(showAdd || showEdit) && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 'calc(env(safe-area-inset-top, 0px) + 12px) 16px calc(env(safe-area-inset-bottom, 0px) + 12px)' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} onClick={() => { setShowAdd(false); setShowEdit(null) }} />
          <div style={{ position: 'relative', background: surface, borderRadius: '16px', width: '100%', maxWidth: '420px', padding: '20px 20px 0', zIndex: 1, maxHeight: 'calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 24px)', overflowY: 'auto' }}>
            <div style={{ fontSize: '15px', fontWeight: '700', color: ink, marginBottom: '20px' }}>
              {showAdd ? '資産を追加' : '資産を編集'}
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '15px', color: muted, marginBottom: '5px', display: 'block' }}>資産名</label>
              <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="例：財布、PayPay、北國銀行" style={inputStyle} />
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '15px', color: muted, marginBottom: '5px', display: 'block' }}>種類</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {ASSET_TYPES.map(t => (
                  <button key={t.key} onClick={() => setForm(f => ({ ...f, type: t.key }))} style={{
                    padding: '6px 12px', borderRadius: '16px', fontSize: '15px', cursor: 'pointer',
                    border: `1px solid ${form.type === t.key ? form.color : border}`,
                    background: form.type === t.key ? form.color : surface,
                    color: form.type === t.key ? '#fff' : ink,
                    display: 'flex', alignItems: 'center', gap: '4px',
                  }}><AssetIcon type={t.key} size={13} color={form.type === t.key ? '#fff' : ink} />{t.label}</button>
                ))}
              </div>
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '15px', color: muted, marginBottom: '5px', display: 'block' }}>
                {showEdit ? '現在残高（直接修正）' : '開始残高'}
              </label>
              <input type="number" value={form.balance} onChange={e => setForm(f => ({ ...f, balance: e.target.value }))}
                placeholder="0" style={inputStyle} />
              {showEdit && <div style={{ fontSize: '13px', color: muted, marginTop: '5px' }}>実際の残高とずれた場合の修正用です。通常の増減は収支追加・振替から記録してください。</div>}
            </div>
            <div style={{ marginBottom: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '15px', color: ink, fontWeight: '500' }}>手元残高に含める</div>
                <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>ONにすると手元残高の計算に含まれます</div>
              </div>
              <button className="switch" onClick={() => setForm(f => ({ ...f, include_in_balance: !f.include_in_balance }))} style={{
                width: '48px', height: '26px', borderRadius: '12px',
                background: form.include_in_balance ? accent : border,
                border: 'none', cursor: 'pointer', position: 'relative', transition: 'background 0.3s', flexShrink: 0,
              }}>
                <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', left: form.include_in_balance ? '25px' : '3px', transition: 'left 0.3s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
              </button>
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '15px', color: muted, marginBottom: '6px', display: 'block' }}>通貨</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {CURRENCIES.map(c => (
                  <button key={c.code} onClick={() => setForm(f => ({ ...f, currency: c.code }))} style={{
                    padding: '5px 10px', borderRadius: '16px', fontSize: '13px', cursor: 'pointer',
                    border: `1px solid ${form.currency === c.code ? form.color : border}`,
                    background: form.currency === c.code ? form.color : surface,
                    color: form.currency === c.code ? '#fff' : ink,
                  }}>{c.symbol} {c.code}</button>
                ))}
              </div>
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '15px', color: muted, marginBottom: '6px', display: 'block' }}>アイコン画像</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <AssetBadge asset={{ type: form.type, color: form.color, icon: form.image }} size={44} />
                <button onClick={() => iconFileRef.current?.click()} style={{ padding: '6px 12px', borderRadius: '12px', border: `1px solid ${border}`, background: surface, color: ink, fontSize: '15px', cursor: 'pointer' }}>
                  {form.image ? '画像を変える' : '画像を選ぶ'}
                </button>
                {form.image && (
                  <button onClick={() => setForm(f => ({ ...f, image: '' }))} style={{ padding: '6px 12px', borderRadius: '12px', border: 'none', background: 'none', color: danger, fontSize: '15px', cursor: 'pointer' }}>画像を外す</button>
                )}
              </div>
              <input ref={iconFileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={async event => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) setIconCrop(await loadImageForCrop(file))
              }} />
            </div>
            <div style={{ marginBottom: '12px' }}>
              <label style={{ fontSize: '15px', color: muted, marginBottom: '8px', display: 'block' }}>カラー</label>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {COLORS.map(c => (
                  <button key={c} className="swatch" onClick={() => setForm(f => ({ ...f, color: c }))} style={{
                    width: '28px', height: '28px', borderRadius: '50%', background: c,
                    border: form.color === c ? `3px solid ${ink}` : '3px solid transparent', cursor: 'pointer',
                  }} />
                ))}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', position: 'sticky', bottom: 0, background: surface, padding: '12px 0 20px', marginTop: '4px', borderTop: `1px solid ${border}` }}>
              <button onClick={() => { setShowAdd(false); setShowEdit(null) }} style={{
                flex: 1, padding: '12px', background: surface, border: `1px solid ${border}`,
                borderRadius: '12px', color: muted, cursor: 'pointer', fontSize: '15px',
              }}>キャンセル</button>
              <button onClick={showAdd ? handleAdd : handleEdit} disabled={actionSaving} style={{
                flex: 2, padding: '12px', background: form.color, border: 'none',
                borderRadius: '12px', color: '#fff', cursor: actionSaving ? 'not-allowed' : 'pointer',
                fontSize: '15px', fontWeight: '700', opacity: actionSaving ? 0.65 : 1,
              }}>{actionSaving ? '保存中...' : '保存'}</button>
            </div>
          </div>
        </div>
      )}

      {detailContent}

      {!detailContent && <>
      {/* ヘッダー */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '10px 16px 10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '18px', fontWeight: '700', color: ink }}>資産</div>
          </div>
          <button onClick={() => {
            setForm({ name: '', type: 'cash', balance: '', color: '#2d6a4f', include_in_balance: true, currency: 'JPY' })
            setShowAdd(true)
          }} style={{
            background: accent, border: 'none', color: '#fff', cursor: 'pointer',
            fontSize: '15px', fontWeight: '700', padding: '8px 16px', borderRadius: '16px',
          }}>＋ 口座追加</button>
        </div>
      </div>

      {/* 1カラム（PCでは中央に寄せる） */}
      <style>{`
        .assets-layout { display: block; padding: 16px; max-width: 640px; margin: 0 auto; }
      `}</style>

      <div className="assets-layout">

        {/* 左カラム：総資産・収支・資産一覧 */}
        <div>
          {/* 総資産（あまり見ないので小さく） */}
          <div style={{ background: card, borderRadius: '12px', border: `1px solid ${border}`, padding: '10px 14px', marginBottom: '12px', fontSize: '15px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
              <span style={{ color: muted }}>円資産合計（{assets.length}件{foreignAssetCount > 0 ? ` · 外貨${foreignAssetCount}件は除外` : ''}）</span>
              <span style={{ color: ink, fontWeight: '700' }}>¥{shownTotal.toLocaleString()}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', marginTop: '4px' }}>
              <span style={{ color: muted }}>生活に使う口座</span>
              <span style={{ color: accent, fontWeight: '700' }}>¥{livingBalance.toLocaleString()}</span>
            </div>
          </div>

          {/* 資産一覧 */}
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '4px 0' }}>
              {[...Array(3)].map((_, i) => <div key={i} className={dm ? 'sk-dark' : 'sk'} style={{ height: '88px', borderRadius: '16px' }} />)}
            </div>
          ) : fetchError ? (
            <div style={{ textAlign: 'center', color: dm ? '#f87171' : '#b42318', padding: '32px', background: card, borderRadius: '16px', border: `1px solid ${border}` }}>
              <div style={{ fontSize: '15px', marginBottom: '8px' }}>データの取得に失敗しました</div>
              <button onClick={fetchAssets} style={{ padding: '8px 16px', background: accent, color: '#fff', border: 'none', borderRadius: '8px', fontSize: '15px', cursor: 'pointer' }}>再試行</button>
            </div>
          ) : assets.length === 0 ? (
            <div style={{ textAlign: 'center', color: muted, padding: '40px', background: card, borderRadius: '16px', border: `1px solid ${border}` }}>
              <div style={{ marginBottom: '8px', display: 'flex', justifyContent: 'center' }}><AssetIcon type="savings" size={36} color={muted} /></div>
              <div style={{ fontSize: '15px', color: ink }}>資産がまだありません</div>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '4px 2px 8px' }}>
                <span style={{ fontSize: '15px', fontWeight: '700', color: ink }}>{reordering ? '↑↓で順番を変更' : '口座・資産'}</span>
                {!reordering && assets.length > 1 && (
                  <button onClick={() => setReordering(true)} style={{ padding: '6px 14px', borderRadius: '16px', fontSize: '15px', cursor: 'pointer', background: surface, border: `1px solid ${border}`, color: ink }}>並び替え</button>
                )}
              </div>
              {assets.map((asset, index) => {
                const currency = assetCurrencies[asset.id] || 'JPY'
                const currencyInfo = CURRENCIES.find(c => c.code === currency) || CURRENCIES[0]
                const icon = (
                  <AssetBadge asset={asset} size={42} />
                )
                if (reordering) {
                  const arrow = disabled => ({ width: '42px', height: '42px', borderRadius: '12px', fontSize: '18px', background: surface, border: `1px solid ${border}`, color: ink, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.35 : 1, flexShrink: 0 })
                  return (
                    <div key={asset.id} style={rowCard}>
                      {icon}
                      <span style={{ flex: 1, minWidth: 0, fontSize: '15px', fontWeight: '700', color: ink, overflowWrap: 'anywhere' }}>{asset.name}</span>
                      <button aria-label={`${asset.name}を上へ`} disabled={index === 0} onClick={() => setAssets(moveItem(assets, asset.id, -1))} style={arrow(index === 0)}>↑</button>
                      <button aria-label={`${asset.name}を下へ`} disabled={index === assets.length - 1} onClick={() => setAssets(moveItem(assets, asset.id, 1))} style={arrow(index === assets.length - 1)}>↓</button>
                    </div>
                  )
                }
                return (
                  <button key={asset.id} onClick={() => openDetail('asset', asset.id)} style={{ ...rowCard, cursor: 'pointer' }}>
                    {icon}
                    <span style={{ flex: 1, minWidth: 0, fontSize: '15px', fontWeight: '700', color: ink, overflowWrap: 'anywhere' }}>
                      {asset.name}
                      {currency !== 'JPY' && <span style={{ display: 'block', fontSize: '13px', fontWeight: '400', color: muted, marginTop: '2px' }}>{currency}（合計に含みません）</span>}
                    </span>
                    <span style={{ fontSize: '15px', fontWeight: '700', color: (asset.balance || 0) < 0 ? danger : ink, flexShrink: 0 }}>{(asset.balance || 0) < 0 ? '−' : ''}{currencyInfo.symbol}{Math.abs(asset.balance || 0).toLocaleString()}</span>
                    <span aria-hidden="true" style={{ fontSize: '18px', color: muted, flexShrink: 0 }}>›</span>
                  </button>
                )
              })}
              {reordering && (
                <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                  <button onClick={saveOrder} disabled={reorderSaving} style={{ flex: 2, padding: '13px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '15px', fontWeight: '700', cursor: reorderSaving ? 'default' : 'pointer', opacity: reorderSaving ? 0.6 : 1 }}>{reorderSaving ? '保存中...' : '完了'}</button>
                  <button onClick={cancelReorder} disabled={reorderSaving} style={{ flex: 1, padding: '13px', border: `1px solid ${border}`, borderRadius: '12px', background: surface, color: muted, fontSize: '15px', cursor: 'pointer' }}>やめる</button>
                </div>
              )}
            </>
          )}

          {/* 貯金目標（押すと詳しい画面・編集） */}
          {!loading && !reordering && (
            <div style={{ marginTop: '18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '0 2px 8px' }}>
                <span style={{ fontSize: '15px', fontWeight: '700', color: ink }}>
                  貯金目標
                </span>
                <button className="compact" onClick={() => navigate('/goals', { state: { goalNew: true } })} style={{ padding: '4px 10px', borderRadius: '999px', fontSize: '15px', cursor: 'pointer', background: 'none', border: 'none', color: accent, fontWeight: '700' }}>＋ 目標を追加</button>
              </div>
              {goals.length === 0 ? (
                <div style={{ fontSize: '15px', color: muted, padding: '12px 4px' }}>まだ目標がありません</div>
              ) : goals.map(goal => {
                const current = goalAmount(goal, assets)
                const goalAsset = assets.find(asset => asset.id === goal.asset_id)
                const pct = goal.target_amount > 0 ? Math.min(100, Math.max(0, Math.round(current / goal.target_amount * 100))) : 0
                return (
                  <button key={goal.id} onClick={() => navigate('/goals', { state: { goalDetailId: goal.id } })} style={{ width: '100%', display: 'block', textAlign: 'left', background: card, border: `1px solid ${border}`, borderRadius: '12px', padding: '10px 14px', marginBottom: '8px', cursor: 'pointer' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ flex: 1, minWidth: 0, fontSize: '15px', color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{goal.label}</span>
                      <span style={{ fontSize: '15px', color: ink, flexShrink: 0 }}><b>¥{current.toLocaleString()}</b><span style={{ color: muted }}> / ¥{(goal.target_amount || 0).toLocaleString()}</span></span>
                      <span aria-hidden="true" style={{ fontSize: '15px', color: muted, flexShrink: 0 }}>›</span>
                    </div>
                    <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>{[goalAsset ? goalAsset.name : '金額は手入力', goal.is_event ? `イベント${goal.due_date ? `・${goal.due_date}` : ''}` : ''].filter(Boolean).join(' · ')}</div>
                    <div style={{ height: '5px', background: border, borderRadius: '3px', overflow: 'hidden', marginTop: '6px' }}>
                      <div className="bar-grow" style={{ height: '100%', width: `${pct}%`, background: goal.color || accent, borderRadius: '3px' }} />
                    </div>
                  </button>
                )
              })}
            </div>
          )}

        </div>

      </div>
      </>}
      <ActionNotice notice={notice} darkMode={darkMode} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
    </div>
  )
}
