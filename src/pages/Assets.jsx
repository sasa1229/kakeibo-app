import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { readCache, supabase } from '../lib/supabaseOffline'
import { byManualOrder } from '../lib/cachedOrder'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { format } from 'date-fns'
import { getReadableColors, getTheme } from '../lib/theme'
import { sortOrderChanges } from '../lib/sortOrder'
import SortableList from '../components/SortableList'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { SubPage } from '../components/FormPicker'
import AssetIcon from '../components/AssetIcon'
import ListIcn from '../components/ListIcn'
import AssetBadge, { hasAssetImage } from '../components/AssetBadge'
import { goalAmount } from '../lib/goalSavings'
import ImageCropper, { loadImageForCrop } from '../components/ImageCropper'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'
import { getUserErrorMessage } from '../lib/userError'
import AmountDialog from '../components/AmountDialog'
import { getAssetBalanceDelta } from '../lib/assetCalculations'
import { useCountUp } from '../hooks/useCountUp'
import ColorSwatches from '../components/ColorSwatches'

// 横に並ぶチップの行：右にまだ続きがあるときだけ、右はしをうすく消して「続きがある」と見せる
function markChipScrollEnd(element) {
  if (!element) return
  element.dataset.more = element.scrollLeft + element.clientWidth < element.scrollWidth - 4 ? 'true' : 'false'
}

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

// 生活に使う口座（円で、生活費に含めるもの）の合計
function livingBalanceForHero(assets, assetCurrencies) {
  return assets
    .filter(asset => (assetCurrencies[asset.id] || 'JPY') === 'JPY' && asset.include_in_balance !== false)
    .reduce((sum, asset) => sum + (Number(asset.balance) || 0), 0)
}

function buildSixMonthHistory(asset, allTransactions) {
  const changes = {}
  for (const t of allTransactions) {
    if (t.asset_id !== asset.id || !t.date) continue
    const month = t.date.slice(0, 7)
    changes[month] = (changes[month] || 0) + getAssetBalanceDelta(t)
  }
  let balance = Number(asset.balance) || 0
  const data = []
  for (let i = 0; i < 6; i++) {
    const date = new Date(new Date().getFullYear(), new Date().getMonth() - i, 1)
    const key = format(date, 'yyyy-MM')
    data.unshift({ label: `${date.getMonth() + 1}月`, balance: Math.round(balance) })
    balance -= changes[key] || 0
  }
  return data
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
  const [iconCrop, setIconCrop] = useState(null)
  const iconFileRef = useRef(null)
  const [assets, setAssets] = useState([])
  const [transactions, setTransactions] = useState([])
  const [goals, setGoals] = useState([])
  const [selectedAssetId, setSelectedAssetId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState(false)
  // 「生活に使えるお金」カードを隠すか。閉じた/また表示するの状態はこの端末に保存する
  const [livingCardHidden, setLivingCardHidden] = useState(() => {
    try { return localStorage.getItem('livingCardHidden') === '1' } catch { return false }
  })
  function setLivingCardHiddenPersist(hidden) {
    setLivingCardHidden(hidden)
    try { localStorage.setItem('livingCardHidden', hidden ? '1' : '0') } catch { /* 保存できなくても動く */ }
  }
  const [showAdd, setShowAdd] = useState(false)
  const [showEdit, setShowEdit] = useState(null)
  const [form, setForm] = useState({ name: '', type: 'cash', balance: '', color: '#2d6a4f', include_in_balance: true, currency: 'JPY' })
  const [assetCurrencies, setAssetCurrencies] = useState(() => {
    try { return JSON.parse(localStorage.getItem('assetCurrencies') || '{}') } catch { return {} }
  })
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [notice, setNotice] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [adjustAsset, setAdjustAsset] = useState(null)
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
  useEffect(() => {
    if (!showAdd && !showEdit) return
    document.querySelectorAll('.chip-scroll [data-selected="true"]').forEach(el => el.scrollIntoView({ inline: 'nearest', block: 'nearest' }))
    document.querySelectorAll('.chip-scroll').forEach(markChipScrollEnd)
  })

  function openDetail(kind, id) {
    navigate('/assets', { state: { assetDetail: kind, assetDetailId: id } })
  }
  function closeDetail() { navigate(-1) }

  async function saveOrder(table, rows, field) {
    if (!isOnline) {
      setNotice({ type: 'error', title: '並び順を保存できませんでした', message: '通信できる状態でお試しください。' })
      fetchAssets()
      return
    }
    const changes = rows
      .map((row, index) => ({ id: row.id, value: index + 1, previous: row[field] }))
      .filter(change => change.value !== change.previous)
    const results = await Promise.all(changes.map(change =>
      supabase.from(table).update({ [field]: change.value }).eq('id', change.id).eq('user_id', session.user.id)))
    const failed = results.find(result => result.error)
    if (failed) {
      setNotice({ type: 'error', title: '並び順を保存できませんでした', message: getUserErrorMessage(failed.error, '並び順の保存に失敗しました') })
      fetchAssets()
    }
  }

  function reorderAssets(next) {
    setAssets(next.map((asset, index) => ({ ...asset, sort_order: index + 1 })))
    saveOrder('assets', next, 'sort_order')
  }

  function reorderGoals(next) {
    setGoals(next.map((goal, index) => ({ ...goal, priority: index + 1 })))
    saveOrder('goals', next, 'priority')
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

  // 実際の残高を入れると、差額を「残高調整」の明細にして残高を合わせる（収入・支出の集計には入らない）
  async function adjustBalance(asset, actual) {
    if (!isOnline) { setNotice({ type: 'error', title: '残高を合わせられません', message: '通信できる状態になってから、もう一度お試しください。' }); return false }
    const { data, error } = await supabase.rpc('adjust_asset_balance', { p_asset_id: asset.id, p_actual_balance: actual, p_date: format(new Date(), 'yyyy-MM-dd') })
    if (error) {
      setNotice({ type: 'error', title: '残高を合わせられませんでした', message: getUserErrorMessage(error, '残高の調整に失敗しました') })
      return false
    }
    const diff = Number(data) || 0
    setNotice({ type: 'success', title: diff === 0 ? 'すでに一致しています' : '残高を合わせました', message: diff === 0 ? '' : `差額 ${diff > 0 ? '＋' : '−'}¥${Math.abs(diff).toLocaleString()} を「残高調整」として記録しました。` })
    fetchAssets()
    return true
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
  const shownLiving = useCountUp(livingBalanceForHero(assets, assetCurrencies))
  const livingAssets = assets.filter(asset => (assetCurrencies[asset.id] || 'JPY') === 'JPY' && asset.include_in_balance !== false)
  const otherAssets = assets.filter(asset => !livingAssets.includes(asset))
  const foreignAssetCount = assets.filter(a => (assetCurrencies[a.id] || 'JPY') !== 'JPY').length
  const livingBalance = assets
    .filter(a => (assetCurrencies[a.id] || 'JPY') === 'JPY' && a.include_in_balance !== false)
    .reduce((sum, asset) => sum + (Number(asset.balance) || 0), 0)

  const inputStyle = {
    width: '100%', padding: '10px 12px', border: `1px solid ${border}`,
    borderRadius: '8px', fontSize: '15px', background: surface, color: ink, outline: 'none',
    boxSizing: 'border-box',
  }

  const chipStyle = (active, color = accent) => ({
    flexShrink: 0, padding: '6px 12px', borderRadius: '999px', fontSize: '15px', cursor: 'pointer', whiteSpace: 'nowrap',
    display: 'inline-flex', alignItems: 'center', gap: '5px',
    border: `1px solid ${active ? color : border}`, background: active ? color : surface,
    color: active ? '#fff' : ink, fontWeight: active ? '700' : '400',
  })
  // 横1列・左右スワイプで選べるチップの行
  const chipRow = chips => (
    <div className="chip-scroll" ref={markChipScrollEnd} onScroll={event => markChipScrollEnd(event.currentTarget)} style={{
      display: 'flex', gap: '6px', overflowX: 'auto', padding: '1px 0 2px', scrollbarWidth: 'none',
    }}>{chips}</div>
  )

  const isSideNav = navStyle === 'side'
  const pageColors = { accent, accentLight, surface, border, ink, muted, danger }
  const rowCard = { width: '100%', display: 'flex', alignItems: 'center', gap: '12px', minHeight: '64px', padding: '10px 14px', marginBottom: '8px', boxSizing: 'border-box', background: card, border: `1px solid ${border}`, borderRadius: '16px', textAlign: 'left' }
  const detailAction = { flex: 1, padding: '12px', borderRadius: '12px', fontSize: '15px', cursor: 'pointer', background: card, border: `1px solid ${border}`, color: ink }
  const detailFields = fields => (
    <div style={{ background: card, border: `1px solid ${border}`, borderRadius: '16px', padding: '4px 14px', marginBottom: '12px' }}>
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
      const chartData = buildSixMonthHistory(asset, transactions)
      const monthDiff = chartData.length >= 2 ? chartData[chartData.length - 1].balance - chartData[chartData.length - 2].balance : 0
      const movements = transactions.filter(t => t.asset_id === asset.id && getAssetBalanceDelta(t) !== 0).slice(0, 5)
      const plusColor = dm ? '#4ade80' : '#15803d'
      const balance = Number(asset.balance) || 0
      return (
        <SubPage title={asset.name} onBack={closeDetail} colors={pageColors}>
          <div style={{ background: card, border: `1px solid ${border}`, borderRadius: '16px', padding: '16px', marginBottom: '12px', textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '6px' }}><AssetBadge asset={asset} size={48} /></div>
            <div style={{ fontSize: '13px', color: muted }}>
              {ASSET_TYPES.find(t => t.key === asset.type)?.label || (asset.type === 'credit' ? 'クレカ（旧形式）' : 'その他')} · {asset.include_in_balance !== false ? '生活に使う' : '生活費に含めない'}{currency !== 'JPY' ? ` · ${currencyInfo.label}` : ''}
            </div>
            <div style={{ fontSize: '32px', fontWeight: '800', color: balance < 0 ? danger : ink, lineHeight: 1.3 }}>{balance < 0 ? '−' : ''}{currencyInfo.symbol}{Math.abs(balance).toLocaleString()}</div>
            {monthDiff !== 0 && (
              <span style={{ display: 'inline-block', marginTop: '4px', fontSize: '13px', fontWeight: '700', padding: '2px 10px', borderRadius: '999px', color: monthDiff > 0 ? plusColor : danger, background: monthDiff > 0 ? (dm ? '#13301f' : '#e7f6ec') : (dm ? '#3a1a1a' : '#fdecea') }}>
                先月より {monthDiff > 0 ? '+' : '−'}{currencyInfo.symbol}{Math.abs(monthDiff).toLocaleString()}
              </span>
            )}
          </div>

          <div style={{ background: card, border: `1px solid ${border}`, borderRadius: '16px', padding: '12px 14px', marginBottom: '12px' }}>
            <div style={{ fontSize: '15px', fontWeight: '700', marginBottom: '8px' }}>残高の推移</div>
            <ResponsiveContainer width="100%" height={150}>
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id={`fill-${asset.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={asset.color || accent} stopOpacity={0.35} />
                    <stop offset="100%" stopColor={asset.color || accent} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: muted }} axisLine={false} tickLine={false} interval={0} padding={{ left: 14, right: 14 }} />
                <YAxis hide domain={['dataMin', 'dataMax']} />
                <Tooltip formatter={value => [`${currencyInfo.symbol}${Number(value).toLocaleString()}`, '残高']} contentStyle={{ background: card, border: `1px solid ${border}`, borderRadius: '8px', fontSize: '13px' }} />
                <Area type="monotone" dataKey="balance" stroke={asset.color || accent} strokeWidth={2.5} fill={`url(#fill-${asset.id})`} dot={{ r: 3, fill: asset.color || accent }} animationDuration={900} />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div style={{ background: card, border: `1px solid ${border}`, borderRadius: '16px', padding: '4px 14px', marginBottom: '12px' }}>
            <div style={{ fontSize: '15px', fontWeight: '700', padding: '10px 0 4px' }}>最近の動き</div>
            {movements.length === 0 ? (
              <div style={{ fontSize: '13px', color: muted, padding: '10px 0 14px' }}>まだありません</div>
            ) : movements.map(t => {
              const delta = getAssetBalanceDelta(t)
              const label = t.type === 'transfer_in' || t.type === 'transfer_out' ? '振替' : t.type === 'payment' ? `${t.memo || 'クレカ'}の支払い` : t.type === 'adjustment' ? '残高調整' : (t.memo || t.category)
              return (
                <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 0', borderTop: `1px solid ${border}` }}>
                  <span style={{ fontSize: '13px', color: muted, width: '3em', flexShrink: 0 }}>{t.date.slice(5).replace('-', '/')}</span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: '15px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
                  <b style={{ fontSize: '15px', color: delta > 0 ? plusColor : danger, flexShrink: 0 }}>{delta > 0 ? '+' : '−'}{currencyInfo.symbol}{Math.abs(delta).toLocaleString()}</b>
                </div>
              )
            })}
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={() => navigate(`/add?transferTo=${asset.id}`)} style={{ ...detailAction, background: accent, color: '#fff', border: 'none', fontWeight: '700' }}>振替する</button>
            <button onClick={() => setAdjustAsset(asset)} style={detailAction}>残高を合わせる</button>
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
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'calc(env(safe-area-inset-top, 0px) + 12px) 16px calc(env(safe-area-inset-bottom, 0px) + 12px)' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} onClick={() => { setShowAdd(false); setShowEdit(null) }} />
          <div className="modal-in" style={{ position: 'relative', background: surface, borderRadius: '16px', width: '100%', maxWidth: '420px', padding: '20px 20px 0', zIndex: 1, maxHeight: 'calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 24px)', overflowY: 'auto', overscrollBehavior: 'contain' }}>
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
              {chipRow(ASSET_TYPES.map(t => (
                <button key={t.key} className="compact" data-selected={form.type === t.key} onClick={() => setForm(f => ({ ...f, type: t.key }))}
                  style={chipStyle(form.type === t.key, form.color)}>
                  <AssetIcon type={t.key} size={13} color={form.type === t.key ? '#fff' : ink} />{t.label}
                </button>
              )))}
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '15px', color: muted, marginBottom: '5px', display: 'block' }}>
                {showEdit ? '現在残高（直接修正）' : '開始残高'}
              </label>
              <input type="number" value={form.balance} onChange={e => setForm(f => ({ ...f, balance: e.target.value }))}
                placeholder="0" style={inputStyle} />
              {showEdit && <div style={{ fontSize: '13px', color: muted, marginTop: '5px' }}>ずれたときの修正用</div>}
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
              {chipRow(CURRENCIES.map(c => (
                <button key={c.code} className="compact" data-selected={form.currency === c.code} onClick={() => setForm(f => ({ ...f, currency: c.code }))}
                  style={chipStyle(form.currency === c.code, form.color)}>{c.symbol} {c.code}</button>
              )))}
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
              <ColorSwatches colors={COLORS} value={form.color} onChange={c => setForm(f => ({ ...f, color: c }))} />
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
      <div className="page-header" style={{ background: accentLight, borderBottom: `1px solid ${border}`, '--header-border': border, padding: '10px 16px 10px' }}>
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
          {/* 生活に使えるお金と、口座ごとの内わけのバー */}
          {!loading && assets.length > 0 && (livingCardHidden ? (
            <button className="card-in" onClick={() => setLivingCardHiddenPersist(false)} style={{
              display: 'flex', alignItems: 'center', gap: '6px', width: '100%',
              background: 'none', border: `1px dashed ${border}`, borderRadius: '12px',
              padding: '8px 12px', marginBottom: '14px', color: muted, fontSize: '13px', cursor: 'pointer',
            }}>
              <ListIcn type="eye" size={14} color={muted} />「生活に使えるお金」を表示する
            </button>
          ) : (() => {
            const parts = assets.filter(asset => (assetCurrencies[asset.id] || 'JPY') === 'JPY' && (Number(asset.balance) || 0) > 0)
            const sum = parts.reduce((total, asset) => total + Number(asset.balance), 0)
            return (
              <div className="card-in" style={{ position: 'relative', background: card, borderRadius: '16px', border: `1px solid ${border}`, padding: '14px 16px', marginBottom: '14px' }}>
                <button onClick={() => setLivingCardHiddenPersist(true)} aria-label="このカードを非表示にする" style={{
                  position: 'absolute', top: '10px', right: '10px', background: 'none', border: 'none',
                  padding: '4px', cursor: 'pointer', color: muted, display: 'flex',
                }}>
                  <ListIcn type="x" size={16} color={muted} />
                </button>
                <div style={{ fontSize: '13px', color: muted }}>生活に使えるお金</div>
                <div style={{ fontSize: '30px', fontWeight: '800', color: livingBalance < 0 ? danger : accent, lineHeight: 1.3 }}>{shownLiving < 0 ? '−' : ''}¥{Math.abs(shownLiving).toLocaleString()}</div>
                <div style={{ fontSize: '13px', color: muted }}>全部の合計 <b style={{ color: ink }}>¥{shownTotal.toLocaleString()}</b>{foreignAssetCount > 0 ? `（外貨${foreignAssetCount}件は除く）` : ''}</div>
                {sum > 0 && (
                  <>
                    <div style={{ display: 'flex', height: '12px', borderRadius: '6px', overflow: 'hidden', margin: '12px 0 8px', gap: '2px' }}>
                      {parts.map(asset => <div key={asset.id} className="bar-grow" style={{ width: `${Number(asset.balance) / sum * 100}%`, background: asset.color || accent }} />)}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', fontSize: '13px', color: muted }}>
                      {parts.map(asset => (
                        <span key={asset.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <span style={{ width: '8px', height: '8px', borderRadius: '2px', background: asset.color || accent }} />{asset.name} {Math.round(Number(asset.balance) / sum * 100)}%
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )
          })())}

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
              {[['生活に使う口座', livingAssets], ['貯金・その他', otherAssets]].map(([title, list]) => list.length > 0 && (
                <div key={title} style={{ marginBottom: '6px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '4px 2px 8px' }}>
                <span style={{ fontSize: '15px', fontWeight: '700', color: ink }}>{title}</span>
                <span style={{ fontSize: '13px', color: muted }}>¥{list.filter(asset => (assetCurrencies[asset.id] || 'JPY') === 'JPY').reduce((sum, asset) => sum + (Number(asset.balance) || 0), 0).toLocaleString()}</span>
              </div>
              <div style={{ background: card, border: `1px solid ${border}`, borderRadius: '16px', overflow: 'hidden', marginBottom: '12px' }}>
              <SortableList items={list} onReorder={next => reorderAssets(list === livingAssets ? [...next, ...otherAssets] : [...livingAssets, ...next])} hintKey="sortHintAssets" renderItem={(asset, index) => {
                const currency = assetCurrencies[asset.id] || 'JPY'
                const currencyInfo = CURRENCIES.find(c => c.code === currency) || CURRENCIES[0]
                const icon = (
                  <AssetBadge asset={asset} size={42} />
                )
                return (
                  <button onClick={() => openDetail('asset', asset.id)} style={{ ...rowCard, border: 'none', borderTop: index > 0 ? `1px solid ${border}` : 'none', borderRadius: 0, marginBottom: 0, cursor: 'pointer' }}>
                    {icon}
                    <span style={{ flex: 1, minWidth: 0, fontSize: '15px', fontWeight: '700', color: ink, overflowWrap: 'anywhere' }}>
                      {asset.name}
                      <span style={{ display: 'block', fontSize: '13px', fontWeight: '400', color: muted, marginTop: '2px' }}>
                        {currency !== 'JPY' ? `${currency}（合計に含みません）` : (ASSET_TYPES.find(type => type.key === asset.type)?.label || 'その他')}
                      </span>
                    </span>
                    <span style={{ fontSize: '15px', fontWeight: '700', color: (asset.balance || 0) < 0 ? danger : ink, flexShrink: 0 }}>{(asset.balance || 0) < 0 ? '−' : ''}{currencyInfo.symbol}{Math.abs(asset.balance || 0).toLocaleString()}</span>
                    <span aria-hidden="true" style={{ fontSize: '18px', color: muted, flexShrink: 0 }}>›</span>
                  </button>
                )
              }} />
              </div>
                </div>
              ))}
            </>
          )}

          {/* 貯金目標（押すと詳しい画面・編集） */}
          {!loading && (
            <div style={{ marginTop: '18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '0 2px 8px' }}>
                <span style={{ fontSize: '15px', fontWeight: '700', color: ink }}>
                  貯金目標
                </span>
                <button className="compact" onClick={() => navigate('/goals', { state: { goalNew: true } })} style={{ padding: '4px 10px', borderRadius: '999px', fontSize: '15px', cursor: 'pointer', background: 'none', border: 'none', color: accent, fontWeight: '700' }}>＋ 目標を追加</button>
              </div>
              {goals.length === 0 ? (
                <div style={{ fontSize: '15px', color: muted, padding: '12px 4px' }}>まだ目標がありません</div>
              ) : <div style={{ background: card, border: `1px solid ${border}`, borderRadius: '16px', overflow: 'hidden', marginBottom: '12px' }}><SortableList items={goals} onReorder={reorderGoals} hintKey="sortHintGoals" renderItem={(goal, index) => {
                const current = goalAmount(goal, assets)
                const goalAsset = assets.find(asset => asset.id === goal.asset_id)
                const pct = goal.target_amount > 0 ? Math.min(100, Math.max(0, Math.round(current / goal.target_amount * 100))) : 0
                return (
                  <button onClick={() => navigate('/goals', { state: { goalDetailId: goal.id } })} style={{ width: '100%', display: 'block', textAlign: 'left', background: card, border: 'none', borderTop: index > 0 ? `1px solid ${border}` : 'none', borderRadius: 0, padding: '12px 14px', cursor: 'pointer' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ flex: 1, minWidth: 0, fontSize: '15px', color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{goal.label}</span>
                      <span style={{ fontSize: '15px', color: ink, flexShrink: 0 }}><b>¥{current.toLocaleString()}</b><span style={{ color: muted }}> / ¥{(goal.target_amount || 0).toLocaleString()}</span></span>
                      <span aria-hidden="true" style={{ fontSize: '15px', color: muted, flexShrink: 0 }}>›</span>
                    </div>
                    <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>{[goalAsset ? goalAsset.name : '金額は手入力', goal.is_event ? `イベント${goal.due_date ? `・${goal.due_date}` : ''}` : ''].filter(Boolean).join(' · ')}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
                      <div style={{ flex: 1, height: '6px', background: border, borderRadius: '3px', overflow: 'hidden' }}>
                        <div className="bar-grow" style={{ height: '100%', width: `${pct}%`, background: goal.color || accent, borderRadius: '3px' }} />
                      </div>
                      <span style={{ fontSize: '13px', fontWeight: '700', color: goal.color || accent, flexShrink: 0 }}>{pct}%</span>
                    </div>
                  </button>
                )
              }} /></div>}
            </div>
          )}

        </div>

      </div>
      </>}
      <ActionNotice notice={notice} darkMode={darkMode} accent={accent} onClose={() => setNotice(null)} />
      {adjustAsset && (
        <AmountDialog title={`${adjustAsset.name}の実際の残高`} note="いまの残高" initial={Math.max(0, Math.round(Number(adjustAsset.balance) || 0))}
          onSave={actual => adjustBalance(adjustAsset, actual)} onClose={() => setAdjustAsset(null)}
          colors={{ surface: card, surface2: dm ? '#1c2030' : '#f5f2ee', border, ink, muted, accent, inputBg: dm ? '#1c2030' : '#fff', danger }} />
      )}
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
    </div>
  )
}
