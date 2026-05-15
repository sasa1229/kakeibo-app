import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { format, addMonths } from 'date-fns'
import CategoryManager from '../components/CategoryManager'

const MONO = { fontFamily: 'monospace' }
const CARDS = ['楽天カード', 'PayPayカード', 'epos', 'その他クレカ']
const DEFERRED = ['ペイディ', 'バンドルカード', 'その他後払い']
const TABS = [
  { key: 'normal', label: '通常' },
  { key: 'credit', label: 'クレカ' },
  { key: 'deferred', label: '後払い' },
  { key: 'recurring', label: '定期' },
  { key: 'transfer', label: '振替' },
]

export default function Add({ session, darkMode, initialDate }) {
  const navigate = useNavigate()
  // initialDate (例: '2025-03') が渡されていればその月の日付を基準にする、なければ今日
  const baseDate = initialDate ? new Date(initialDate + '-02') : new Date()
  const [tab, setTab] = useState('normal')
  const [type, setType] = useState('income')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(format(baseDate, 'yyyy-MM-dd'))
  const [category, setCategory] = useState('')
  const [memo, setMemo] = useState('')
  const [cardName, setCardName] = useState('楽天カード')
  const [deferredService, setDeferredService] = useState('ペイディ')
  const [billingMonth, setBillingMonth] = useState(format(addMonths(baseDate, 1), 'yyyy-MM'))
  const [recurringName, setRecurringName] = useState('')
  const [recurringAmount, setRecurringAmount] = useState('')
  const [recurringCategory, setRecurringCategory] = useState('')
  const [recurringMonths, setRecurringMonths] = useState(1)
  const [recurringDay, setRecurringDay] = useState(1)
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [categories, setCategories] = useState([])
  const [showCatManager, setShowCatManager] = useState(false)
  const [transferFrom, setTransferFrom] = useState('')
  const [transferTo, setTransferTo] = useState('')
  const [transferAmount, setTransferAmount] = useState('')
  const [transferMemo, setTransferMemo] = useState('')
  const [recurringPaymentType, setRecurringPaymentType] = useState('') // 'asset' or 'credit'
  const [recurringAssetId, setRecurringAssetId] = useState('')
  const [recurringCardName, setRecurringCardName] = useState('')
  const [assets, setAssets] = useState([])
  const [creditCards, setCreditCards] = useState([])
  const [selectedAssetId, setSelectedAssetId] = useState('')

  useEffect(() => { fetchCategories(); fetchAssets() }, [])

  async function fetchCategories() {
    const { data } = await supabase
      .from('categories')
      .select('*')
      .eq('user_id', session.user.id)
      .order('sort_order')

    // 初回のみデフォルトカテゴリを挿入
    if (!data || data.length === 0) {
      const { data: prof } = await supabase.from('profiles').select('categories_initialized').eq('id', session.user.id).single()
      if (!prof?.categories_initialized) {
        await supabase.rpc('insert_default_categories', { uid: session.user.id })
        await supabase.from('profiles').update({ categories_initialized: true }).eq('id', session.user.id)
      }
      const { data: data2 } = await supabase
        .from('categories')
        .select('*')
        .eq('user_id', session.user.id)
        .order('sort_order')
      if (data2) {
        setCategories(data2)
        const incomeFirst = data2.find(c => c.type === 'income')
        if (incomeFirst) setCategory(incomeFirst.name)
        const expFirst = data2.find(c => c.type === 'expense')
        if (expFirst) setRecurringCategory(expFirst.name)
      }
      return
    }

    setCategories(data)
    const incomeFirst = data.find(c => c.type === 'income')
    if (incomeFirst) setCategory(incomeFirst.name)
    const expFirst = data.find(c => c.type === 'expense')
    if (expFirst) setRecurringCategory(expFirst.name)
  }

  async function fetchAssets() {
    const [{ data: aData }, { data: ccData }] = await Promise.all([
      supabase.from('assets').select('*').eq('user_id', session.user.id).order('sort_order'),
      supabase.from('credit_cards').select('*').eq('user_id', session.user.id).order('sort_order'),
    ])
    if (aData) setAssets(aData)
    if (ccData) {
      setCreditCards(ccData)
      if (ccData.length > 0 && !cardName) setCardName(ccData[0].name)
    }
  }

  function getCats(t) {
    const typeMap = { income: 'income', expense: 'expense', saving: 'saving', credit: 'expense', deferred: 'expense' }
    return categories.filter(c => c.type === typeMap[t])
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
    } else if (t === 'credit' || t === 'deferred') {
      const first = getCats('expense')[0]
      if (first) setCategory(first.name)
    }
  }

  async function handleSubmit() {
    if (!amount || parseInt(amount) <= 0) return alert('金額を入力してください')
    setLoading(true)

    let payload = { user_id: session.user.id, amount: parseInt(amount), date, category, memo }

    if (tab === 'normal') {
      payload.type = type
    } else if (tab === 'credit') {
      payload.type = 'credit'
      payload.is_credit = true
      payload.credit_card = cardName
      payload.billing_month = billingMonth.trim()
      payload.is_paid = false
    } else if (tab === 'deferred') {
      payload.type = 'deferred'
      payload.credit_card = deferredService
      payload.billing_month = billingMonth.trim()
      payload.is_paid = false
    }

    if (selectedAssetId) payload.asset_id = selectedAssetId

    const { error } = await supabase.from('transactions').insert(payload)
    if (error) { alert('エラーが発生しました'); setLoading(false); return }

    // 資産残高を更新
    if (selectedAssetId) {
      const asset = assets.find(a => a.id === selectedAssetId)
      if (asset) {
        const amt = parseInt(amount)
        let newBalance = asset.balance
        if (payload.type === 'income') newBalance += amt
        else if (['expense', 'credit', 'deferred'].includes(payload.type)) newBalance -= amt
        else if (payload.type === 'saving') newBalance -= amt
        await supabase.from('assets').update({ balance: newBalance }).eq('id', selectedAssetId)
      }
    }

    setDone(true)
    setTimeout(() => { setDone(false); setAmount(''); setMemo(''); navigate('/') }, 800)
    setLoading(false)
  }

  async function handleRecurring() {
    if (!recurringName || !recurringAmount) return alert('名前と金額を入力してください')
    setLoading(true)
    const { error } = await supabase.from('recurring_schedules').insert({
      user_id: session.user.id,
      name: recurringName,
      amount: parseInt(recurringAmount),
      category: recurringCategory,
      payment_day: parseInt(recurringDay),
      payment_months: parseInt(recurringMonths) || 1,
      asset_id: recurringAssetId || null,
      credit_card: recurringCardName || null,
      is_credit: !!recurringCardName,
      is_active: true,
    })
    if (error) { alert('エラーが発生しました'); setLoading(false); return }
    setDone(true)
    setTimeout(() => { setDone(false); navigate('/') }, 800)
    setLoading(false)
  }

  async function handleTransfer() {
    if (!transferAmount || parseInt(transferAmount) <= 0) return alert('金額を入力してく� さい')
    if (!transferFrom) return alert('振替元を選んでく� さい')
    if (!transferTo) return alert('振替先を選んでく� さい')
    if (transferFrom === transferTo) return alert('振替元と振替先は別の資産を選んでく� さい')
    setLoading(true)
    const amt = parseInt(transferAmount)
    const fromAsset = assets.find(a => a.id === transferFrom)
    const toAsset = assets.find(a => a.id === transferTo)
    // 振替元から引く
    await supabase.from('assets').update({ balance: (fromAsset.balance || 0) - amt }).eq('id', transferFrom)
    // 振替先に足す
    await supabase.from('assets').update({ balance: (toAsset.balance || 0) + amt }).eq('id', transferTo)
    // 履歴用に2件のtransactionを追加
    await supabase.from('transactions').insert([
      { user_id: session.user.id, type: 'transfer_out', amount: amt, date: format(new Date(), 'yyyy-MM-dd'), category: '振替', memo: transferMemo || `${fromAsset.name}→${toAsset.name}`, asset_id: transferFrom },
      { user_id: session.user.id, type: 'transfer_in', amount: amt, date: format(new Date(), 'yyyy-MM-dd'), category: '振替', memo: transferMemo || `${fromAsset.name}→${toAsset.name}`, asset_id: transferTo },
    ])
    setDone(true)
    setTimeout(() => { setDone(false); setTransferAmount(''); setTransferMemo(''); setTransferFrom(''); setTransferTo(''); navigate('/') }, 800)
    setLoading(false)
  }

  const dm = darkMode
  const bg = dm ? '#0d0f14' : '#faf8f5'
  const surface = dm ? '#141720' : '#ffffff'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const muted = dm ? '#8892a4' : '#9a918a'
  const border = dm ? '#252a3a' : '#e8e2da'
  const inputStyle = {
    width: '100%', padding: '10px 12px', border: `1px solid ${border}`,
    borderRadius: '4px', fontSize: '14px', background: surface, outline: 'none', color: ink,
  }
  const labelStyle = { fontSize: '11px', color: muted, marginBottom: '5px', display: 'block', ...MONO }
  const sectionStyle = { marginBottom: '14px' }

  const CatButtons = ({ catType }) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
      {getCats(catType).map(c => (
        <button key={c.id} onClick={() => setCategory(c.name)} style={{
          padding: '7px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
          border: `1px solid ${category === c.name ? c.color : '#e8e2da'}`,
          background: category === c.name ? c.color : surface,
          color: category === c.name ? '#fff' : ink,
          display: 'flex', alignItems: 'center', gap: '5px',
        }}>
          <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: category === c.name ? '#fff' : c.color, display: 'inline-block', flexShrink: 0 }} />
          {c.name}
        </button>
      ))}
    </div>
  )

  return (
    <div style={{ paddingBottom: '70px', maxWidth: '960px', margin: '0 auto', background: bg, color: ink, minHeight: '100vh' }}>

      {showCatManager && (
        <CategoryManager session={session} darkMode={darkMode} onClose={() => { setShowCatManager(false); fetchCategories() }} />
      )}

      {/* ヘッダー */}
      <div style={{ background: '#1c1816', color: '#faf8f5', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: '11px', ...MONO, letterSpacing: '0.1em', color: '#888', marginBottom: '4px' }}>ADD ENTRY</div>
          <div style={{ fontSize: '18px', fontWeight: '700' }}>収支を追加</div>
        </div>
        <button onClick={() => setShowCatManager(true)} style={{
          background: '#2a2725', border: 'none', color: '#faf8f5',
          padding: '6px 12px', borderRadius: '4px', fontSize: '11px', cursor: 'pointer',
        }}>
          カテゴリ管理
        </button>
      </div>

      {/* タブ */}
      <div style={{ display: 'flex', background: surface, borderBottom: `1px solid ${border}` }}>
        {TABS.map(t => (
          <button key={t.key} onClick={() => handleTabChange(t.key)} style={{
            flex: 1, padding: '10px 4px', background: 'none', border: 'none',
            borderBottom: tab === t.key ? `2px solid ${ink}` : '2px solid transparent',
            fontSize: '13px', cursor: 'pointer',
            color: tab === t.key ? '#1c1816' : '#9a918a',
            fontWeight: tab === t.key ? '700' : '400',
          }}>
            {t.label}
          </button>
        ))}
      </div>

      <div style={{ padding: '16px', maxWidth: '600px', margin: '0 auto' }}>

        {/* 通常タブ */}
        {tab === 'normal' && (
          <>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
              {[
                { key: 'income', label: '＋ 収入', color: '#2d6a4f' },
                { key: 'expense', label: '－ 支出', color: '#c8553d' },
                { key: 'saving', label: '貯金', color: '#1d4e8f' },
              ].map(t => (
                <button key={t.key} onClick={() => handleTypeChange(t.key)} style={{
                  flex: 1, padding: '10px 4px', borderRadius: '4px', fontSize: '13px', cursor: 'pointer',
                  border: `1px solid ${type === t.key ? t.color : '#e8e2da'}`,
                  background: type === t.key ? t.color : surface,
                  color: type === t.key ? '#fff' : '#9a918a',
                  fontWeight: type === t.key ? '700' : '400',
                }}>
                  {t.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', ...sectionStyle }}>
              <div>
                <label style={labelStyle}>金額</label>
                <input type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>日付</label>
                <input type="date" value={date} onChange={e => setDate(e.target.value)} style={inputStyle} />
              </div>
            </div>

            <div style={sectionStyle}>
              <label style={labelStyle}>カテゴリ</label>
              <CatButtons catType={type} />
            </div>

            <div style={sectionStyle}>
              <label style={labelStyle}>メモ（任意）</label>
              <input type="text" value={memo} onChange={e => setMemo(e.target.value)} placeholder="例：ランチ、ユニクロ..." style={inputStyle} />
            </div>
            <div style={sectionStyle}>
              <label style={labelStyle}>資産（任意）</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <button onClick={() => setSelectedAssetId('')} style={{
                  padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                  border: `1px solid ${selectedAssetId === '' ? ink : border}`,
                  background: selectedAssetId === '' ? ink : surface, color: selectedAssetId === '' ? bg : ink,
                }}>未選択</button>
                {assets.map(a => (
                  <button key={a.id} onClick={() => setSelectedAssetId(a.id)} style={{
                    padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${selectedAssetId === a.id ? a.color : border}`,
                    background: selectedAssetId === a.id ? a.color : surface,
                    color: selectedAssetId === a.id ? '#fff' : ink,
                  }}>{a.icon} {a.name}</button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* クレカタブ */}
        {tab === 'credit' && (
          <>
            <div style={{ background: '#fdf5f3', border: '1px solid #f5c4b3', borderRadius: '4px', padding: '10px 12px', marginBottom: '14px', fontSize: '13px', color: '#c8553d' }}>
              💳 使った日を入力すると請求月を自動計算します
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', ...sectionStyle }}>
              <div>
                <label style={labelStyle}>使った金額</label>
                <input type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" style={inputStyle} />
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

            <div style={sectionStyle}>
              <label style={labelStyle}>カード名</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {(creditCards.length > 0 ? creditCards : CARDS.map(c => ({ id: c, name: c, color: '#c8553d' }))).map(c => (
                  <button key={c.id || c} onClick={() => setCardName(c.name || c)} style={{
                    padding: '7px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                    border: `1px solid ${cardName === (c.name || c) ? (c.color || '#c8553d') : border}`,
                    background: cardName === (c.name || c) ? (c.color || '#c8553d') : surface,
                    color: cardName === (c.name || c) ? '#fff' : ink,
                  }}>
                    💳 {c.name || c}
                  </button>
                ))}
              </div>
              {creditCards.length === 0 && (
                <div style={{ fontSize: '11px', color: muted, marginTop: '6px' }}>
                  ✨ 資産管理でクレカを登録するとここで選択できるよ！
                </div>
              )}
            </div>

            <div style={sectionStyle}>
              <label style={labelStyle}>カテゴリ</label>
              <CatButtons catType="expense" />
            </div>

            <div style={{ background: '#f2f9f5', border: '1px solid #a8d5b5', borderRadius: '4px', padding: '10px 12px', marginBottom: '14px' }}>
              <div style={{ fontSize: '11px', color: '#2d6a4f', ...MONO }}>請求月（自動計算）</div>
              <div style={{ fontSize: '15px', fontWeight: '700', color: '#2d6a4f', marginTop: '4px' }}>
                → {billingMonth.replace('-', '年')}月請求予定
              </div>
            </div>

            <div style={sectionStyle}>
              <label style={labelStyle}>メモ（任意）</label>
              <input type="text" value={memo} onChange={e => setMemo(e.target.value)} placeholder="例：ユニクロ、美容院..." style={inputStyle} />
            </div>
          </>
        )}

        {/* 後払いタブ */}
        {tab === 'deferred' && (
          <>
            <div style={{ background: '#fdf5f3', border: '1px solid #f5c4b3', borderRadius: '4px', padding: '10px 12px', marginBottom: '14px', fontSize: '13px', color: '#c8553d' }}>
              📦 ペイディ・バンドルカードなどの後払いを記録します
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', ...sectionStyle }}>
              <div>
                <label style={labelStyle}>使った金額</label>
                <input type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>使った日付</label>
                <input type="date" value={date} onChange={e => setDate(e.target.value)} style={inputStyle} />
              </div>
            </div>

            <div style={sectionStyle}>
              <label style={labelStyle}>サービス名</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {DEFERRED.map(c => (
                  <button key={c} onClick={() => setDeferredService(c)} style={{
                    padding: '7px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                    border: `1px solid ${deferredService === c ? '#c8553d' : '#e8e2da'}`,
                    background: deferredService === c ? '#c8553d' : surface,
                    color: deferredService === c ? '#fff' : '#4a4540',
                  }}>
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div style={sectionStyle}>
              <label style={labelStyle}>請求月</label>
              <input type="month" value={billingMonth} onChange={e => setBillingMonth(e.target.value)} style={inputStyle} />
            </div>

            <div style={sectionStyle}>
              <label style={labelStyle}>カテゴリ</label>
              <CatButtons catType="expense" />
            </div>

            <div style={sectionStyle}>
              <label style={labelStyle}>メモ（任意）</label>
              <input type="text" value={memo} onChange={e => setMemo(e.target.value)} placeholder="例：SHEIN注文" style={inputStyle} />
            </div>
            <div style={sectionStyle}>
              <label style={labelStyle}>資産（任意）</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <button onClick={() => setSelectedAssetId('')} style={{
                  padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                  border: `1px solid ${selectedAssetId === '' ? ink : border}`,
                  background: selectedAssetId === '' ? ink : surface, color: selectedAssetId === '' ? bg : ink,
                }}>未選択</button>
                {assets.map(a => (
                  <button key={a.id} onClick={() => setSelectedAssetId(a.id)} style={{
                    padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${selectedAssetId === a.id ? a.color : border}`,
                    background: selectedAssetId === a.id ? a.color : surface,
                    color: selectedAssetId === a.id ? '#fff' : ink,
                  }}>{a.icon} {a.name}</button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* 定期タブ */}
        {tab === 'recurring' && (
          <>
            <div style={{ background: '#fdf9ed', border: '1px solid #f0d080', borderRadius: '4px', padding: '10px 12px', marginBottom: '14px', fontSize: '13px', color: '#b8860b' }}>
              🔁 一度登録すると毎月（または数ヶ月ごと）自動で記録されます
            </div>

            <div style={sectionStyle}>
              <label style={labelStyle}>支出名</label>
              <input type="text" value={recurringName} onChange={e => setRecurringName(e.target.value)} placeholder="例：まつぱな、薬の購入..." style={inputStyle} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', ...sectionStyle }}>
              <div>
                <label style={labelStyle}>金額</label>
                <input type="number" value={recurringAmount} onChange={e => setRecurringAmount(e.target.value)} placeholder="0" style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>毎月何日</label>
                <input type="number" value={recurringDay} onChange={e => setRecurringDay(parseInt(e.target.value))} min={1} max={28} style={inputStyle} />
              </div>
            </div>

            <div style={sectionStyle}>
              <label style={labelStyle}>カテゴリ</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {getCats('expense').map(c => (
                  <button key={c.id} onClick={() => setRecurringCategory(c.name)} style={{
                    padding: '7px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                    border: `1px solid ${recurringCategory === c.name ? c.color : '#e8e2da'}`,
                    background: recurringCategory === c.name ? c.color : surface,
                    color: recurringCategory === c.name ? '#fff' : '#4a4540',
                    display: 'flex', alignItems: 'center', gap: '5px',
                  }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: recurringCategory === c.name ? '#fff' : c.color, display: 'inline-block', flexShrink: 0 }} />
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            <div style={sectionStyle}>
              <label style={labelStyle}>繰り返し間隔</label>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                {[{ val: 1, label: '毎月' }, { val: 2, label: '2ヶ月' }, { val: 3, label: '3ヶ月' }, { val: 6, label: '半年' }].map(opt => (
                  <button key={opt.val} onClick={() => setRecurringMonths(opt.val)} style={{
                    flex: 1, padding: '8px 4px', borderRadius: '4px', fontSize: '13px', cursor: 'pointer',
                    border: `1px solid ${recurringMonths === opt.val ? '#b8860b' : '#e8e2da'}`,
                    background: recurringMonths === opt.val ? '#b8860b' : surface,
                    color: recurringMonths === opt.val ? '#fff' : '#9a918a',
                  }}>
                    {opt.label}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '12px', color: '#9a918a', ...MONO }}>または直接入力：</span>
                <input
                  type="text" inputMode="numeric" value={recurringMonths}
                  onChange={e => {
                    const val = e.target.value.replace(/[^0-9]/g, '')
                    if (val === '') { setRecurringMonths(''); return }
                    const num = parseInt(val)
                    if (num >= 1 && num <= 12) setRecurringMonths(num)
                  }}
                  onBlur={e => { if (!e.target.value || parseInt(e.target.value) < 1) setRecurringMonths(1) }}
                  style={{ width: '60px', padding: '6px 8px', border: `1px solid ${border}`, borderRadius: '4px', fontSize: '13px', background: surface, outline: 'none', textAlign: 'center', color: ink }}
                />
                <span style={{ fontSize: '12px', color: '#9a918a' }}>ヶ月ごと</span>
              </div>
            </div>

            <div style={{ background: '#f2f6fd', border: '1px solid #b0c8f0', borderRadius: '4px', padding: '10px 12px', marginBottom: '14px', fontSize: '13px', color: '#1d4e8f' }}>
              📅 今月から12ヶ月分を自動登録（{recurringMonths === 1 ? '毎月' : `${recurringMonths}ヶ月ごと`}・毎月{recurringDay}日）
            </div>

            <div style={{ marginBottom: '14px' }}>
              <label style={labelStyle}>支払い元（任意）</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                <button onClick={() => { setRecurringPaymentType(''); setRecurringAssetId(''); setRecurringCardName('') }} style={{
                  padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                  border: `1px solid ${recurringPaymentType === '' ? ink : border}`,
                  background: recurringPaymentType === '' ? ink : surface, color: recurringPaymentType === '' ? bg : ink,
                }}>未設定</button>
                <button onClick={() => { setRecurringPaymentType('asset'); setRecurringCardName('') }} style={{
                  padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                  border: `1px solid ${recurringPaymentType === 'asset' ? '#3b82f6' : border}`,
                  background: recurringPaymentType === 'asset' ? '#3b82f6' : surface, color: recurringPaymentType === 'asset' ? '#fff' : ink,
                }}>🏦 口座・電子マネー</button>
                <button onClick={() => { setRecurringPaymentType('credit'); setRecurringAssetId('') }} style={{
                  padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                  border: `1px solid ${recurringPaymentType === 'credit' ? '#c8553d' : border}`,
                  background: recurringPaymentType === 'credit' ? '#c8553d' : surface, color: recurringPaymentType === 'credit' ? '#fff' : ink,
                }}>💳 クレカ</button>
              </div>
              {recurringPaymentType === 'asset' && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {assets.map(a => (
                    <button key={a.id} onClick={() => setRecurringAssetId(a.id)} style={{
                      padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                      border: `1px solid ${recurringAssetId === a.id ? a.color : border}`,
                      background: recurringAssetId === a.id ? a.color : surface,
                      color: recurringAssetId === a.id ? '#fff' : ink,
                    }}>{a.icon} {a.name}</button>
                  ))}
                </div>
              )}
              {recurringPaymentType === 'credit' && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {(creditCards.length > 0 ? creditCards : CARDS.map(c => ({ id: c, name: c, color: '#c8553d' }))).map(c => (
                    <button key={c.id || c} onClick={() => setRecurringCardName(c.name || c)} style={{
                      padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                      border: `1px solid ${recurringCardName === (c.name || c) ? (c.color || '#c8553d') : border}`,
                      background: recurringCardName === (c.name || c) ? (c.color || '#c8553d') : surface,
                      color: recurringCardName === (c.name || c) ? '#fff' : ink,
                    }}>💳 {c.name || c}</button>
                  ))}
                </div>
              )}
            </div>

            <button onClick={handleRecurring} disabled={loading} style={{
              width: '100%', padding: '14px', background: '#b8860b', color: '#fff',
              border: 'none', borderRadius: '6px', fontSize: '14px', cursor: 'pointer',
              opacity: loading ? 0.7 : 1,
            }}>
              {done ? '✅ 登録しました！' : loading ? '登録中...' : '🔁 定期支出を登録する'}
            </button>
          </>
        )}

        {/* 振替タブ */}
        {tab === 'transfer' && (
          <>
            <div style={{ background: dm ? '#1a2030' : '#f0f7ff', border: '1px solid #3b82f6', borderRadius: '8px', padding: '10px 14px', marginBottom: '16px', fontSize: '13px', color: '#3b82f6' }}>
              🔄 資産間の移動です。總資産は変わりません。
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={labelStyle}>金額</label>
              <input type="number" value={transferAmount} onChange={e => setTransferAmount(e.target.value)}
                placeholder="0" style={inputStyle} />
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={labelStyle}>振替元</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {assets.map(a => (
                  <button key={a.id} onClick={() => setTransferFrom(a.id)} style={{
                    padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                    border: `1px solid ${transferFrom === a.id ? a.color : border}`,
                    background: transferFrom === a.id ? a.color : surface,
                    color: transferFrom === a.id ? '#fff' : ink,
                  }}>{a.icon} {a.name} <span style={{ fontSize: '11px', opacity: 0.7 }}>¥{(a.balance||0).toLocaleString()}</span></button>
                ))}
              </div>
            </div>
            <div style={{ textAlign: 'center', fontSize: '20px', marginBottom: '14px', color: '#3b82f6' }}>↓</div>
            <div style={{ marginBottom: '14px' }}>
              <label style={labelStyle}>振替先</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {assets.filter(a => a.id !== transferFrom).map(a => (
                  <button key={a.id} onClick={() => setTransferTo(a.id)} style={{
                    padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                    border: `1px solid ${transferTo === a.id ? a.color : border}`,
                    background: transferTo === a.id ? a.color : surface,
                    color: transferTo === a.id ? '#fff' : ink,
                  }}>{a.icon} {a.name} <span style={{ fontSize: '11px', opacity: 0.7 }}>¥{(a.balance||0).toLocaleString()}</span></button>
                ))}
              </div>
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={labelStyle}>メモ（任意）</label>
              <input type="text" value={transferMemo} onChange={e => setTransferMemo(e.target.value)}
                placeholder="例：貯蓄用に移動" style={inputStyle} />
            </div>
            <button onClick={handleTransfer} disabled={loading} style={{
              width: '100%', padding: '14px', background: '#3b82f6', color: '#fff',
              border: 'none', borderRadius: '8px', fontSize: '14px', cursor: 'pointer',
              fontWeight: '700', opacity: loading ? 0.7 : 1,
            }}>
              {done ? '✅ 振替しました！' : loading ? '処理中...' : '🔄 振替する'}
            </button>
          </>
        )}

        {tab !== 'recurring' && tab !== 'transfer' && (
          <button onClick={handleSubmit} disabled={loading} style={{
            width: '100%', padding: '14px', background: '#1c1816', color: '#faf8f5',
            border: 'none', borderRadius: '6px', fontSize: '14px', cursor: 'pointer',
            opacity: loading ? 0.7 : 1, marginTop: '4px',
          }}>
            {done ? '✅ 追加しました！' : loading ? '処理中...' : '追加する'}
          </button>
        )}

      </div>
    </div>
  )
}
