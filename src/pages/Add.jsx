import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { format, addMonths } from 'date-fns'
import CategoryManager from '../components/CategoryManager'
import { Banknote, CreditCard, RefreshCw, ArrowLeftRight, Camera, PiggyBank, Settings, Home, ClipboardList } from 'lucide-react'

const MONO = { fontFamily: 'monospace' }

const PALETTE = {
  rose:   { a: '#c47880', al: '#fdf0f2' },
  sky:    { a: '#5a7898', al: '#eef4fa' },
  green:  { a: '#5a8a78', al: '#eef6f2' },
  yellow: { a: '#a89a30', al: '#faf8e8' },
  orchid: { a: '#8878a8', al: '#f4f0f8' },
  blue:   { a: '#6888a8', al: '#eef4fa' },
  violet: { a: '#987878', al: '#f8f0f0' },
}

const TAB_ICONS = {
  normal:    { Icon: Banknote, size: 18 },
  deferred:  { Icon: CreditCard, size: 18 },
  recurring: { Icon: RefreshCw, size: 18 },
  transfer:  { Icon: ArrowLeftRight, size: 18 },
}
const TABS = [
  { key: 'normal',    label: '通常' },
  { key: 'deferred',  label: '後払い' },
  { key: 'recurring', label: '定期' },
  { key: 'transfer',  label: '振替' },
]

export default function Add({ session, darkMode, accentColor = 'rose', initialDate }) {
  const navigate = useNavigate()
  const baseDate = (() => {
    if (!initialDate) return new Date()
    if (initialDate.length === 10) return new Date(initialDate)
    return new Date()
  })()

  const [tab, setTab] = useState('normal')
  const [type, setType] = useState('income')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(format(baseDate, 'yyyy-MM-dd'))
  const [category, setCategory] = useState('')
  const [memo, setMemo] = useState('')
  const [cardName, setCardName] = useState('')
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [deferredBillingAssetId, setDeferredBillingAssetId] = useState('')
  const [billingMonth, setBillingMonth] = useState(format(addMonths(baseDate, 1), 'yyyy-MM'))
  const [recurringName, setRecurringName] = useState('')
  const [recurringAmount, setRecurringAmount] = useState('')
  const [recurringCategory, setRecurringCategory] = useState('')
  const [recurringMonths, setRecurringMonths] = useState('custom')
  const [recurringMonthsCustom, setRecurringMonthsCustom] = useState('1')
  const [recurringDay, setRecurringDay] = useState(1)
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [afterSave, setAfterSave] = useState('home') // 'home' or 'list'
  const [showNumpad, setShowNumpad] = useState(false)
  const [receiptLoading, setReceiptLoading] = useState(false)
  const [categories, setCategories] = useState([])
  const [showCatManager, setShowCatManager] = useState(false)
  const [catManagerKey, setCatManagerKey] = useState(0)
  const [transferFrom, setTransferFrom] = useState('')
  const [transferTo, setTransferTo] = useState('')
  const [transferAmount, setTransferAmount] = useState('')
  const [transferMemo, setTransferMemo] = useState('')
  const [recurringPaymentType, setRecurringPaymentType] = useState('')
  const [recurringAssetId, setRecurringAssetId] = useState('')
  const [recurringCardName, setRecurringCardName] = useState('')
  const [assets, setAssets] = useState([])
  const [creditCards, setCreditCards] = useState([])
  const [paymentServices, setPaymentServices] = useState([])
  const [selectedAssetId, setSelectedAssetId] = useState('')
  const [budgets, setBudgets] = useState({})
  const [monthExpenses, setMonthExpenses] = useState({})

  const dm = darkMode
  const P = PALETTE[accentColor] || PALETTE.rose
  const accent = P.a
  const accentLight = dm ? P.a + '20' : P.al
  const bg = dm ? '#0d0f14' : '#faf8f5'
  const surface = dm ? '#141720' : '#ffffff'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const muted = dm ? '#8892a4' : '#9a918a'
  const border = dm ? '#252a3a' : '#e8e2da'
  const inputBg = dm ? '#1c2030' : '#faf8f5'

  useEffect(() => { fetchCategories(); fetchAssets(); fetchBudgetData() }, [])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  async function fetchCategories() {
    const { data } = await supabase.from('categories').select('*').eq('user_id', session.user.id).order('sort_order')
    if (!data || data.length === 0) {
      const { data: prof } = await supabase.from('profiles').select('categories_initialized').eq('id', session.user.id).single()
      if (!prof?.categories_initialized) {
        await supabase.rpc('insert_default_categories', { uid: session.user.id })
        await supabase.from('profiles').update({ categories_initialized: true }).eq('id', session.user.id)
      }
      const { data: data2 } = await supabase.from('categories').select('*').eq('user_id', session.user.id).order('sort_order')
      if (data2) {
        setCategories(data2)
        const first = data2.find(c => c.type === 'income')
        if (first) setCategory(first.name)
        const expFirst = data2.find(c => c.type === 'expense')
        if (expFirst) setRecurringCategory(expFirst.name)
      }
      return
    }
    setCategories(data)
    const first = data.find(c => c.type === 'income')
    if (first) setCategory(first.name)
    const expFirst = data.find(c => c.type === 'expense')
    if (expFirst) setRecurringCategory(expFirst.name)
  }

  async function fetchAssets() {
    const [{ data: aData }, { data: ccData }, { data: psData }] = await Promise.all([
      supabase.from('assets').select('*').eq('user_id', session.user.id).order('sort_order'),
      supabase.from('credit_cards').select('*').eq('user_id', session.user.id).order('sort_order'),
      supabase.from('payment_services').select('*').eq('user_id', session.user.id).order('sort_order'),
    ])
    if (aData) setAssets(aData)
    if (ccData) setCreditCards(ccData)
    // payment_servicesからcredit_cardのみ抽出してcreditCardsとしても使う
    if (psData) {
      setPaymentServices(psData)
      // credit_cardsテーブルが空の場合はpayment_servicesのcredit_cardを使う
      if (!ccData || ccData.length === 0) {
        setCreditCards(psData.filter(p => p.kind === 'credit_card'))
      }
    }
  }

  async function fetchBudgetData() {
    const ym = format(new Date(), 'yyyy-MM')
    const [{ data: budgetData }, { data: txData }] = await Promise.all([
      supabase.from('budgets').select('*').eq('user_id', session.user.id),
      supabase.from('transactions').select('amount,category,type')
        .eq('user_id', session.user.id)
        .gte('date', `${ym}-01`)
        .lte('date', `${ym}-31`)
        .in('type', ['expense', 'credit', 'deferred']),
    ])
    if (budgetData) {
      const m = {}
      budgetData.forEach(b => { m[b.category] = b.amount })
      setBudgets(m)
    }
    if (txData) {
      const m = {}
      txData.forEach(t => { m[t.category] = (m[t.category] || 0) + t.amount })
      setMonthExpenses(m)
    }
  }

  function getCats(t) {
    const typeMap = { income: 'income', expense: 'expense', saving: 'saving' }
    return categories.filter(c => c.type === (typeMap[t] || 'expense'))
  }

  function handleTypeChange(t) {
    setType(t)
    const first = getCats(t)[0]
    if (first) setCategory(first.name)
  }

  function handleTabChange(t) {
    setTab(t)
    if (t === 'normal') {
      setType('income')
      const first = getCats('income')[0]
      if (first) setCategory(first.name)
    } else if (t === 'deferred') {
      setCardName(''); setDeferredBillingAssetId('')
      const first = getCats('expense')[0]
      if (first) setCategory(first.name)
    }
  }

  // 実際の繰り返し月数（プリセット or カスタム入力）
  const actualRecurringMonths = recurringMonths === 'custom'
    ? (parseInt(recurringMonthsCustom) || 1)
    : recurringMonths

  async function handleReceiptScan(file) {
    if (!file) return
    setReceiptLoading(true)
    try {
      const reader = new FileReader()
      reader.onload = async (e) => {
        const base64 = e.target.result.split(',')[1]
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'claude-sonnet-4-20250514',
            max_tokens: 1000,
            messages: [{
              role: 'user',
              content: [
                { type: 'image', source: { type: 'base64', media_type: file.type, data: base64 } },
                { type: 'text', text: 'このレシートから情報を読み取ってください。JSONのみで返してください。{"amount": 金額(数値), "memo": "店名やメモ", "category": "食費/交通費/日用品/娯楽・趣味/美容・コスメ/医療・薬/交際費/その他支出 のどれか", "date": "YYYY-MM-DD"}' }
              ]
            }]
          })
        })
        const data = await res.json()
        const text = data.content?.[0]?.text || ''
        const clean = text.replace(/```json|```/g, '').trim()
        const parsed = JSON.parse(clean)
        if (parsed.amount) setAmount(String(parsed.amount))
        if (parsed.memo) setMemo(parsed.memo)
        if (parsed.category) setCategory(parsed.category)
        if (parsed.date) setDate(parsed.date)
        setReceiptLoading(false)
      }
      reader.readAsDataURL(file)
    } catch (e) {
      console.error(e)
      alert('読み取りに失敗しました')
      setReceiptLoading(false)
    }
  }

  async function handleSubmit() {
    if (!amount || parseInt(amount) <= 0) return alert('金額を入力してください')
    setLoading(true)
    let payload = { user_id: session.user.id, amount: parseInt(amount), date, category, memo }
    if (tab === 'normal') {
      payload.type = type
      if (selectedAssetId) payload.asset_id = selectedAssetId
    } else if (tab === 'deferred') {
      if (!cardName) return alert('カード / 後払いサービスを選択してください')
      if (!deferredBillingAssetId) {
        const go = window.confirm('引き落とし先が設定されていません。\n\n資産管理画面で口座・財布などを登録してから設定してください。\n\n→ 資産管理画面へ移動しますか？')
        if (go) { navigate('/assets'); return }
        setLoading(false); return
      }
      const selectedService = paymentServices.find(p => p.name === cardName)
      if (selectedService?.kind === 'credit_card') {
        payload.type = 'credit'; payload.is_credit = true; payload.credit_card = cardName
      } else {
        payload.type = 'deferred'; payload.credit_card = cardName
      }
      payload.billing_month = billingMonth.trim()
      payload.is_paid = false
      payload.asset_id = deferredBillingAssetId
    }
    const { error } = await supabase.from('transactions').insert(payload)
    if (error) { alert('エラーが発生しました'); setLoading(false); return }
    if (selectedAssetId) {
      const { data: latestAsset } = await supabase.from('assets').select('balance').eq('id', selectedAssetId).single()
      if (latestAsset) {
        const amt = parseInt(amount)
        let newBalance = latestAsset.balance
        if (payload.type === 'income') newBalance += amt
        else if (payload.type === 'expense') newBalance -= amt
        else if (payload.type === 'saving') newBalance -= amt
        await supabase.from('assets').update({ balance: newBalance }).eq('id', selectedAssetId)
      }
    }
    setDone(true)
    setTimeout(() => { setDone(false); setAmount(''); setMemo(''); navigate(afterSave === 'list' ? '/list' : '/home') }, 900)
    setLoading(false)
  }

  async function handleRecurring() {
    if (!recurringName || !recurringAmount) return alert('名前と金額を入力してください')
    setLoading(true)
    await supabase.from('recurring_schedules').insert({
      user_id: session.user.id, name: recurringName, amount: parseInt(recurringAmount),
      category: recurringCategory, payment_day: parseInt(recurringDay),
      payment_months: actualRecurringMonths,
      asset_id: recurringAssetId || null, credit_card: recurringCardName || null,
      is_credit: !!recurringCardName, is_active: true,
    })
    setDone(true)
    setTimeout(() => { setDone(false); navigate('/home') }, 900)
    setLoading(false)
  }

  async function handleTransfer() {
    if (!transferAmount || parseInt(transferAmount) <= 0) return alert('金額を入力してください')
    if (!transferFrom) return alert('振替元を選んでください')
    if (!transferTo) return alert('振替先を選んでください')
    if (transferFrom === transferTo) return alert('振替元と振替先は別の資産を選んでください')
    setLoading(true)
    const amt = parseInt(transferAmount)
    const fromAsset = assets.find(a => a.id === transferFrom)
    const toAsset = assets.find(a => a.id === transferTo)
    await supabase.from('assets').update({ balance: (fromAsset.balance || 0) - amt }).eq('id', transferFrom)
    await supabase.from('assets').update({ balance: (toAsset.balance || 0) + amt }).eq('id', transferTo)
    await supabase.from('transactions').insert([
      { user_id: session.user.id, type: 'transfer_out', amount: amt, date: format(new Date(), 'yyyy-MM-dd'), category: '振替', memo: transferMemo || `${fromAsset.name}→${toAsset.name}`, asset_id: transferFrom },
      { user_id: session.user.id, type: 'transfer_in', amount: amt, date: format(new Date(), 'yyyy-MM-dd'), category: '振替', memo: transferMemo || `${fromAsset.name}→${toAsset.name}`, asset_id: transferTo },
    ])
    setDone(true)
    setTimeout(() => { setDone(false); setTransferAmount(''); setTransferMemo(''); setTransferFrom(''); setTransferTo(''); navigate('/home') }, 900)
    setLoading(false)
  }

  // 共通スタイル
  const inputStyle = {
    width: '100%', padding: '13px 14px', border: `1px solid ${border}`,
    borderRadius: '12px', fontSize: '15px', background: inputBg,
    outline: 'none', color: ink, boxSizing: 'border-box',
  }
  const labelStyle = { fontSize: '12px', color: muted, marginBottom: '7px', display: 'block', fontWeight: '500' }
  const sectionGap = { marginBottom: '18px' }

  // カテゴリボタン
  const CatButtons = ({ catType }) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
      {getCats(catType).map(c => {
        const budget = catType === 'expense' ? budgets[c.name] : null
        const spent = monthExpenses[c.name] || 0
        const remaining = budget != null ? budget - spent : null
        const isOver = remaining !== null && remaining < 0
        const pct = budget ? Math.min(100, Math.round(spent / budget * 100)) : null
        return (
          <div key={c.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }}>
            <button onClick={() => setCategory(c.name)} style={{
              padding: '8px 16px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
              border: `2px solid ${category === c.name ? c.color : (isOver ? (dm ? '#f87171' : '#fca5a5') : border)}`,
              background: category === c.name ? c.color : surface,
              color: category === c.name ? '#fff' : ink,
              fontWeight: category === c.name ? '600' : '400',
              display: 'flex', alignItems: 'center', gap: '6px',
            }}>
              {c.icon ? (
                <span style={{ fontSize: '14px', lineHeight: 1 }}>{c.icon}</span>
              ) : (
                <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: category === c.name ? 'rgba(255,255,255,0.8)' : c.color, display: 'inline-block', flexShrink: 0 }} />
              )}
              {c.name}
            </button>
            {remaining !== null && (
              <span style={{
                fontSize: '10px', fontWeight: '600', letterSpacing: '-0.02em',
                color: isOver
                  ? (dm ? '#f87171' : '#dc2626')
                  : pct >= 80
                    ? (dm ? '#fbbf24' : '#d97706')
                    : (dm ? '#6ee7b7' : '#15803d'),
              }}>
                {isOver
                  ? `超¥${Math.abs(remaining).toLocaleString()}`
                  : `残¥${remaining.toLocaleString()}`}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )

  // 資産ボタン
  const AssetButtons = ({ value, onChange, excludeCredit = false }) => {
    const list = excludeCredit ? assets.filter(a => a.type !== 'credit') : assets
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        <button onClick={() => onChange('')} style={{
          padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
          border: `2px solid ${value === '' ? ink : border}`,
          background: value === '' ? ink : surface, color: value === '' ? bg : ink,
        }}>未選択</button>
        {list.map(a => (
          <button key={a.id} onClick={() => onChange(a.id)} style={{
            padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
            border: `2px solid ${value === a.id ? a.color : border}`,
            background: value === a.id ? a.color : surface,
            color: value === a.id ? '#fff' : ink,
            display: 'flex', alignItems: 'center', gap: '5px',
          }}>
            <span>{a.icon}</span>
            <span>{a.name}</span>
            <span style={{ fontSize: '11px', opacity: 0.7 }}>¥{(a.balance||0).toLocaleString()}</span>
          </button>
        ))}
      </div>
    )
  }

  // 定期払いのクレカ一覧（payment_servicesのcredit_card種別 + credit_cardsテーブル両方対応）
  const recurringCreditCardList = (() => {
    const fromPs = paymentServices.filter(p => p.kind === 'credit_card')
    if (fromPs.length > 0) return fromPs
    return creditCards
  })()

  const isSideNav = navStyle === 'side'

  return (
    <div style={{
      paddingLeft: isSideNav ? '62px' : '0',
      background: bg, minHeight: '100vh',
      boxSizing: 'border-box',
    }}>
    <div style={{
      paddingBottom: isSideNav ? '20px' : '80px',
      maxWidth: '700px', margin: '0 auto',
      color: ink, minHeight: '100vh',
      boxSizing: 'border-box', overflowX: 'hidden',
    }}>

      {showCatManager && (
        <CategoryManager session={session} darkMode={darkMode} accentColor={accentColor}
          onClose={() => { setShowCatManager(false); setCatManagerKey(k => k + 1); fetchCategories(); fetchAssets() }} />
      )}

      {/* ヘッダー */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '16px 16px 14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '10px', color: muted, ...MONO, letterSpacing: '0.1em' }}>ADD ENTRY</div>
            <div style={{ fontSize: '20px', fontWeight: '700', color: ink }}>収支を追加</div>
          </div>
          <button onClick={() => setShowCatManager(true)} style={{
            background: surface, border: `1px solid ${accent}`, color: accent,
            padding: '8px 14px', borderRadius: '20px', fontSize: '12px',
            cursor: 'pointer', fontWeight: '600', flexShrink: 0,
            display: 'flex', alignItems: 'center', gap: '5px',
          }}>
            <Settings size={13} /> カテゴリ管理
          </button>
        </div>
      </div>

      {/* タブ */}
      <div style={{ display: 'flex', background: surface, borderBottom: `1px solid ${border}` }}>
        {TABS.map(t => {
          const { Icon, size } = TAB_ICONS[t.key]
          return (
            <button key={t.key} onClick={() => handleTabChange(t.key)} style={{
              flex: 1, padding: '12px 4px', background: 'none', border: 'none',
              borderBottom: tab === t.key ? `2px solid ${accent}` : '2px solid transparent',
              fontSize: '12px', cursor: 'pointer',
              color: tab === t.key ? accent : muted,
              fontWeight: tab === t.key ? '700' : '400',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
            }}>
              <Icon size={size} />
              <span>{t.label}</span>
            </button>
          )
        })}
      </div>

      <div style={{ padding: '20px 16px', boxSizing: 'border-box' }}>

        {/* ── 通常タブ ── */}
        {tab === 'normal' && (
          <>
            {/* 種別ボタン：小さめに */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '20px' }}>
              {[
                { key: 'income',  label: '収入', Icon: Banknote, color: dm ? '#4ade80' : '#16a34a' },
                { key: 'expense', label: '支出', Icon: CreditCard, color: dm ? '#f87171' : '#dc2626' },
                { key: 'saving',  label: '貯金', Icon: PiggyBank, color: accent },
              ].map(t => (
                <button key={t.key} onClick={() => handleTypeChange(t.key)} style={{
                  padding: '10px 4px', borderRadius: '12px', fontSize: '13px', cursor: 'pointer',
                  border: `2px solid ${type === t.key ? t.color : border}`,
                  background: type === t.key ? (dm ? t.color + '22' : t.color + '12') : surface,
                  color: type === t.key ? t.color : muted,
                  fontWeight: type === t.key ? '700' : '400',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
                  boxSizing: 'border-box',
                }}>
                  <t.Icon size={18} />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            {/* 金額・日付 */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: showNumpad ? '8px' : sectionGap.marginBottom }}>
              <div>
                <label style={{ ...labelStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '7px' }}>
                  <span>金額</span>
                  <button onClick={() => setShowNumpad(v => !v)} style={{ fontSize: '10px', color: accent, background: 'none', border: `1px solid ${accent}`, borderRadius: '6px', padding: '2px 8px', cursor: 'pointer' }}>
                    {showNumpad ? 'キーボード' : '🔢 テンキー'}
                  </button>
                </label>
                <input type="number" value={amount} onChange={e => setAmount(e.target.value)}
                  readOnly={showNumpad}
                  placeholder="0" style={{ ...inputStyle, fontSize: '20px', fontWeight: '700', textAlign: 'right', paddingRight: '14px' }} />
              </div>
              <div>
                <label style={labelStyle}>日付</label>
                <input type="date" value={date} onChange={e => setDate(e.target.value)} style={inputStyle} />
              </div>
            </div>
            {showNumpad && (
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '10px', marginBottom: sectionGap.marginBottom, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                {['7','8','9','4','5','6','1','2','3','000','0','⌫'].map(k => (
                  <button key={k} onClick={() => {
                    if (k === '⌫') setAmount(v => v.slice(0, -1))
                    else setAmount(v => (v === '0' ? k : v + k).replace(/^0+(\d)/, '$1'))
                  }} style={{
                    padding: '18px 8px', borderRadius: '10px', fontSize: '20px', fontWeight: '600',
                    border: `1px solid ${border}`, background: k === '⌫' ? (dm ? '#2a1010' : '#fdf5f3') : surface,
                    color: k === '⌫' ? '#c8553d' : ink, cursor: 'pointer',
                  }}>{k}</button>
                ))}
              </div>
            )}

            {/* カテゴリ */}
            <div style={sectionGap}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <label style={{ ...labelStyle, marginBottom: 0 }}>カテゴリ</label>
                <button onClick={() => setShowCatManager(true)} style={{ fontSize: '11px', color: accent, background: 'none', border: `1px solid ${border}`, borderRadius: '8px', padding: '3px 10px', cursor: 'pointer' }}>＋ 追加</button>
              </div>
              <CatButtons catType={type} />
            </div>

            {/* メモ */}
            <div style={sectionGap}>
              <label style={labelStyle}>メモ（任意）</label>
              <input type="text" value={memo} onChange={e => setMemo(e.target.value)}
                placeholder="例：ランチ、ユニクロ..." style={inputStyle} />
            </div>

            {/* 資産 */}
            <div style={sectionGap}>
              <label style={labelStyle}>口座・資産（任意）</label>
              <AssetButtons value={selectedAssetId} onChange={setSelectedAssetId} />
            </div>

            {/* 遷移先選択 */}
            <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
              <span style={{ fontSize: '11px', color: muted, alignSelf: 'center' }}>追加後：</span>
              {[{ key: 'home', label: 'ホーム', Icon: Home }, { key: 'list', label: '明細', Icon: ClipboardList }].map(opt => (
                <button key={opt.key} onClick={() => setAfterSave(opt.key)} style={{
                  padding: '6px 14px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                  border: `1px solid ${afterSave === opt.key ? accent : border}`,
                  background: afterSave === opt.key ? accent : surface,
                  color: afterSave === opt.key ? '#fff' : muted,
                  display: 'flex', alignItems: 'center', gap: '4px',
                }}><opt.Icon size={12} />{opt.label}</button>
              ))}
            </div>

            {/* レシート撮影ボタン */}
            <label style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px',
              width: '100%', padding: '12px', marginBottom: '10px',
              background: surface, border: `1.5px dashed ${border}`,
              borderRadius: '12px', fontSize: '13px', color: muted,
              cursor: receiptLoading ? 'wait' : 'pointer', boxSizing: 'border-box',
            }}>
              <Camera size={16} />
              {receiptLoading ? '読み取り中...' : 'レシートを撮影・選択して自動入力'}
              <input type="file" accept="image/*" capture="environment" onChange={e => e.target.files[0] && handleReceiptScan(e.target.files[0])} style={{ display: 'none' }} />
            </label>

            {/* 追加ボタン */}
            <button onClick={handleSubmit} disabled={loading} style={{
              width: '100%', padding: '16px', background: done ? (dm ? '#4ade80' : '#16a34a') : accent,
              color: '#fff', border: 'none', borderRadius: '14px',
              fontSize: '16px', fontWeight: '700', cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.7 : 1, transition: 'background 0.3s',
            }}>
              {done ? '✅ 追加しました！' : loading ? '処理中...' : '追加する'}
            </button>
          </>
        )}

        {/* ── 後払い・クレカタブ ── */}
        {tab === 'deferred' && (
          <>
            <div style={{ background: accentLight, border: `1px solid ${accent}40`, borderRadius: '12px', padding: '12px 14px', marginBottom: '18px', fontSize: '13px', color: accent, lineHeight: '1.6' }}>
              💳 クレカ・後払いを記録します。使った日を入力すると請求月を自動計算します
            </div>

            {/* 金額・日付 */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', ...sectionGap }}>
              <div>
                <label style={labelStyle}>使った金額</label>
                <input type="number" value={amount} onChange={e => setAmount(e.target.value)}
                  placeholder="0" style={{ ...inputStyle, fontSize: '18px', fontWeight: '600' }} />
              </div>
              <div>
                <label style={labelStyle}>使った日付</label>
                <input type="date" value={date} onChange={e => {
                  setDate(e.target.value)
                  const [y, m, d] = e.target.value.split('-').map(Number)
                  setBillingMonth(format(addMonths(new Date(y, m - 1, d), 1), 'yyyy-MM'))
                }} style={inputStyle} />
              </div>
            </div>

            {/* 請求月バッジ */}
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '12px 16px', marginBottom: '18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '12px', color: muted }}>請求月（自動計算）</span>
              <span style={{ fontSize: '16px', fontWeight: '700', color: accent }}>
                {billingMonth.replace('-', '年')}月
              </span>
            </div>

            {/* カード選択 */}
            <div style={sectionGap}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <label style={{ ...labelStyle, marginBottom: 0 }}>カード / 後払いサービス <span style={{ color: dm ? '#f87171' : '#dc2626', fontSize: '11px' }}>必須</span></label>
                <button onClick={() => setShowCatManager(true)} style={{ fontSize: '11px', color: accent, background: 'none', border: `1px solid ${border}`, borderRadius: '8px', padding: '3px 10px', cursor: 'pointer' }}>＋ 追加</button>
              </div>
              {paymentServices.length === 0 ? (
                <div style={{ fontSize: '13px', color: muted, padding: '12px', background: surface, borderRadius: '12px', border: `1px solid ${border}`, textAlign: 'center' }}>
                  カテゴリ管理からクレカ・後払いサービスを登録してください
                </div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {paymentServices.map(p => (
                    <button key={p.id} onClick={() => setCardName(p.name)} style={{
                      padding: '8px 16px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                      border: `2px solid ${cardName === p.name ? p.color : border}`,
                      background: cardName === p.name ? p.color : surface,
                      color: cardName === p.name ? '#fff' : ink,
                      fontWeight: cardName === p.name ? '600' : '400',
                    }}>
                      {p.kind === 'credit_card' ? '💳' : '📦'} {p.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* カテゴリ */}
            <div style={sectionGap}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <label style={{ ...labelStyle, marginBottom: 0 }}>カテゴリ</label>
                <button onClick={() => setShowCatManager(true)} style={{ fontSize: '11px', color: accent, background: 'none', border: `1px solid ${border}`, borderRadius: '8px', padding: '3px 10px', cursor: 'pointer' }}>＋ 追加</button>
              </div>
              <CatButtons catType="expense" />
            </div>

            {/* メモ */}
            <div style={sectionGap}>
              <label style={labelStyle}>メモ（任意）</label>
              <input type="text" value={memo} onChange={e => setMemo(e.target.value)}
                placeholder="例：ユニクロ、SHEIN注文..." style={inputStyle} />
            </div>

            {/* 引き落とし先 */}
            <div style={sectionGap}>
              <label style={labelStyle}>引き落とし先 <span style={{ color: dm ? '#f87171' : '#dc2626', fontSize: '11px' }}>必須</span></label>
              <AssetButtons value={deferredBillingAssetId} onChange={setDeferredBillingAssetId} excludeCredit={true} />
            </div>

            <button onClick={handleSubmit} disabled={loading} style={{
              width: '100%', padding: '16px', background: done ? (dm ? '#4ade80' : '#16a34a') : accent,
              color: '#fff', border: 'none', borderRadius: '14px',
              fontSize: '16px', fontWeight: '700', cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.7 : 1, transition: 'background 0.3s',
            }}>
              {done ? '✅ 追加しました！' : loading ? '処理中...' : '追加する'}
            </button>
          </>
        )}

        {/* ── 定期タブ ── */}
        {tab === 'recurring' && (
          <>
            <div style={{ background: dm ? '#1a1800' : '#fdf9ed', border: `1px solid ${dm ? '#3a3000' : '#f0d080'}`, borderRadius: '12px', padding: '12px 14px', marginBottom: '18px', fontSize: '13px', color: dm ? '#d4a800' : '#b8860b', lineHeight: '1.6' }}>
              🔁 一度登録すると毎月（または数ヶ月ごと）自動で記録されます
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>支出名</label>
              <input type="text" value={recurringName} onChange={e => setRecurringName(e.target.value)}
                placeholder="例：Netflix、家賃..." style={inputStyle} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', ...sectionGap }}>
              <div>
                <label style={labelStyle}>金額</label>
                <input type="number" value={recurringAmount} onChange={e => setRecurringAmount(e.target.value)}
                  placeholder="0" style={{ ...inputStyle, fontSize: '18px', fontWeight: '600' }} />
              </div>
              <div>
                <label style={labelStyle}>毎月何日</label>
                <input type="number" value={recurringDay} onChange={e => setRecurringDay(parseInt(e.target.value))}
                  min={1} max={28} style={inputStyle} />
              </div>
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>カテゴリ</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {getCats('expense').map(c => (
                  <button key={c.id} onClick={() => setRecurringCategory(c.name)} style={{
                    padding: '8px 16px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                    border: `2px solid ${recurringCategory === c.name ? c.color : border}`,
                    background: recurringCategory === c.name ? c.color : surface,
                    color: recurringCategory === c.name ? '#fff' : ink,
                    fontWeight: recurringCategory === c.name ? '600' : '400',
                    display: 'flex', alignItems: 'center', gap: '6px',
                  }}>
                    {c.icon ? (
                      <span style={{ fontSize: '14px', lineHeight: 1 }}>{c.icon}</span>
                    ) : (
                      <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: recurringCategory === c.name ? 'rgba(255,255,255,0.8)' : c.color, display: 'inline-block', flexShrink: 0 }} />
                    )}
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            {/* ── 繰り返し間隔（プリセット＋直接入力） ── */}
            <div style={sectionGap}>
              <label style={labelStyle}>繰り返し間隔</label>
              {/* 直接入力欄（常時表示） */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                <input
                  type="number"
                  value={actualRecurringMonths}
                  onChange={e => {
                    const v = Math.max(1, Math.min(24, parseInt(e.target.value) || 1))
                    setRecurringMonths('custom')
                    setRecurringMonthsCustom(String(v))
                  }}
                  min={1}
                  max={24}
                  style={{ ...inputStyle, maxWidth: '80px', textAlign: 'center', fontSize: '18px', fontWeight: '700', fontFamily: 'monospace' }}
                />
                <span style={{ fontSize: '14px', color: muted }}>ヶ月ごと</span>
              </div>
              {/* プリセットショートカット */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '6px' }}>
                {[
                  { val: 1, label: '毎月' },
                  { val: 2, label: '2ヶ月' },
                  { val: 3, label: '3ヶ月' },
                  { val: 6, label: '半年' },
                ].map(opt => (
                  <button key={opt.val} onClick={() => { setRecurringMonths('custom'); setRecurringMonthsCustom(String(opt.val)) }} style={{
                    padding: '8px 2px', borderRadius: '10px', fontSize: '12px', cursor: 'pointer',
                    border: `2px solid ${actualRecurringMonths === opt.val ? dm ? '#d4a800' : '#b8860b' : border}`,
                    background: actualRecurringMonths === opt.val ? (dm ? '#d4a800' : '#b8860b') : surface,
                    color: actualRecurringMonths === opt.val ? '#fff' : muted,
                    fontWeight: actualRecurringMonths === opt.val ? '700' : '400',
                  }}>{opt.label}</button>
                ))}
              </div>
            </div>

            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '12px 16px', marginBottom: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', color: muted }}>📅 毎月{recurringDay}日 · {actualRecurringMonths === 1 ? '毎月' : `${actualRecurringMonths}ヶ月ごと`}</span>
              <span style={{ fontSize: '14px', fontWeight: '700', color: dm ? '#d4a800' : '#b8860b' }}>今月から自動登録</span>
            </div>

            {/* 支払い元 */}
            <div style={sectionGap}>
              <label style={labelStyle}>支払い元（任意）</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                {[
                  { key: '', label: '未設定' },
                  { key: 'asset', label: '🏦 口座' },
                  { key: 'credit', label: '💳 クレカ' },
                ].map(opt => (
                  <button key={opt.key} onClick={() => { setRecurringPaymentType(opt.key); setRecurringAssetId(''); setRecurringCardName('') }} style={{
                    padding: '8px 16px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                    border: `2px solid ${recurringPaymentType === opt.key ? accent : border}`,
                    background: recurringPaymentType === opt.key ? accent : surface,
                    color: recurringPaymentType === opt.key ? '#fff' : muted,
                    fontWeight: recurringPaymentType === opt.key ? '600' : '400',
                  }}>{opt.label}</button>
                ))}
              </div>
              {recurringPaymentType === 'asset' && (
                <AssetButtons value={recurringAssetId} onChange={setRecurringAssetId} />
              )}
              {recurringPaymentType === 'credit' && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {recurringCreditCardList.length === 0 ? (
                    <div style={{ fontSize: '13px', color: muted, padding: '10px 12px', background: surface, borderRadius: '10px', border: `1px solid ${border}` }}>
                      カテゴリ管理からクレカを登録してください
                    </div>
                  ) : (
                    recurringCreditCardList.map(c => (
                      <button key={c.id} onClick={() => setRecurringCardName(c.name)} style={{
                        padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                        border: `2px solid ${recurringCardName === c.name ? c.color : border}`,
                        background: recurringCardName === c.name ? c.color : surface,
                        color: recurringCardName === c.name ? '#fff' : ink,
                      }}>💳 {c.name}</button>
                    ))
                  )}
                </div>
              )}
            </div>

            <button onClick={handleRecurring} disabled={loading} style={{
              width: '100%', padding: '16px', background: done ? (dm ? '#4ade80' : '#16a34a') : (dm ? '#d4a800' : '#b8860b'),
              color: '#fff', border: 'none', borderRadius: '14px',
              fontSize: '16px', fontWeight: '700', cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.7 : 1,
            }}>
              {done ? '✅ 登録しました！' : loading ? '登録中...' : '🔁 定期支出を登録する'}
            </button>
          </>
        )}

        {/* ── 振替タブ ── */}
        {tab === 'transfer' && (
          <>
            <div style={{ background: dm ? '#0d1628' : '#eff6ff', border: `1px solid ${dm ? '#1e3a6e' : '#bfdbfe'}`, borderRadius: '12px', padding: '12px 14px', marginBottom: '18px', fontSize: '13px', color: dm ? '#60a5fa' : '#1d4ed8', lineHeight: '1.6' }}>
              🔄 資産間の移動です。総資産は変わりません。
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>金額</label>
              <input type="number" value={transferAmount} onChange={e => setTransferAmount(e.target.value)}
                placeholder="0" style={{ ...inputStyle, fontSize: '18px', fontWeight: '600' }} />
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>振替元（どこから）</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {assets.map(a => (
                  <button key={a.id} onClick={() => setTransferFrom(a.id)} style={{
                    padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                    border: `2px solid ${transferFrom === a.id ? a.color : border}`,
                    background: transferFrom === a.id ? a.color : surface,
                    color: transferFrom === a.id ? '#fff' : ink,
                    display: 'flex', alignItems: 'center', gap: '5px',
                  }}>
                    <span>{a.icon}</span><span>{a.name}</span>
                    <span style={{ fontSize: '11px', opacity: 0.7 }}>¥{(a.balance||0).toLocaleString()}</span>
                  </button>
                ))}
              </div>
            </div>

            <div style={{ textAlign: 'center', fontSize: '24px', marginBottom: '18px', color: dm ? '#60a5fa' : '#3b82f6' }}>↓</div>

            <div style={sectionGap}>
              <label style={labelStyle}>振替先（どこへ）</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {assets.filter(a => a.id !== transferFrom).map(a => (
                  <button key={a.id} onClick={() => setTransferTo(a.id)} style={{
                    padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                    border: `2px solid ${transferTo === a.id ? a.color : border}`,
                    background: transferTo === a.id ? a.color : surface,
                    color: transferTo === a.id ? '#fff' : ink,
                    display: 'flex', alignItems: 'center', gap: '5px',
                  }}>
                    <span>{a.icon}</span><span>{a.name}</span>
                    <span style={{ fontSize: '11px', opacity: 0.7 }}>¥{(a.balance||0).toLocaleString()}</span>
                  </button>
                ))}
              </div>
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>メモ（任意）</label>
              <input type="text" value={transferMemo} onChange={e => setTransferMemo(e.target.value)}
                placeholder="例：貯蓄用に移動" style={inputStyle} />
            </div>

            <button onClick={handleTransfer} disabled={loading} style={{
              width: '100%', padding: '16px', background: done ? (dm ? '#4ade80' : '#16a34a') : (dm ? '#60a5fa' : '#3b82f6'),
              color: '#fff', border: 'none', borderRadius: '14px',
              fontSize: '16px', fontWeight: '700', cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.7 : 1,
            }}>
              {done ? '✅ 振替しました！' : loading ? '処理中...' : '🔄 振替する'}
            </button>
          </>
        )}

      </div>
    </div>
    </div>
  )
}
