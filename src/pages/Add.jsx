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
]

export default function Add({ session }) {
  const navigate = useNavigate()
  const [tab, setTab] = useState('normal')
  const [type, setType] = useState('income')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [category, setCategory] = useState('')
  const [memo, setMemo] = useState('')
  const [cardName, setCardName] = useState('楽天カード')
  const [deferredService, setDeferredService] = useState('ペイディ')
  const [billingMonth, setBillingMonth] = useState(format(addMonths(new Date(), 1), 'yyyy-MM'))
  const [recurringName, setRecurringName] = useState('')
  const [recurringAmount, setRecurringAmount] = useState('')
  const [recurringCategory, setRecurringCategory] = useState('')
  const [recurringMonths, setRecurringMonths] = useState(1)
  const [recurringDay, setRecurringDay] = useState(1)
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [categories, setCategories] = useState([])
  const [showCatManager, setShowCatManager] = useState(false)

  useEffect(() => { fetchCategories() }, [])

  async function fetchCategories() {
    const { data } = await supabase
      .from('categories')
      .select('*')
      .eq('user_id', session.user.id)
      .order('sort_order')

    if (!data || data.length === 0) {
      await supabase.rpc('insert_default_categories', { uid: session.user.id })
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

  function getCats(t) {
    const typeMap = {
      income: 'income',
      expense: 'expense',
      saving: 'saving',
      credit: 'expense',
      deferred: 'expense',
    }
    return categories.filter(c => c.type === typeMap[t])
  }

  function getColor(name) {
    return categories.find(c => c.name === name)?.color || '#9a918a'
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

    let payload = {
      user_id: session.user.id,
      amount: parseInt(amount),
      date,
      category,
      memo,
    }

    if (tab === 'normal') {
      payload.type = type
    } else if (tab === 'credit') {
      payload.type = 'credit'
      payload.is_credit = true
      payload.credit_card = cardName
      payload.billing_month = billingMonth
      payload.is_paid = false
    } else if (tab === 'deferred') {
      payload.type = 'deferred'
      payload.credit_card = deferredService
      payload.billing_month = billingMonth
      payload.is_paid = false
    }

    const { error } = await supabase.from('transactions').insert(payload)
    if (error) { alert('エラーが発生しました'); setLoading(false); return }

    setDone(true)
    setTimeout(() => {
      setDone(false)
      setAmount('')
      setMemo('')
      navigate('/')
    }, 800)
    setLoading(false)
  }

  async function handleRecurring() {
    if (!recurringName || !recurringAmount) return alert('名前と金額を入力してください')
    setLoading(true)

    const today = new Date()
    const entries = []
    for (let i = 0; i < 12; i++) {
      if (i % recurringMonths !== 0) continue
      const d = new Date(today.getFullYear(), today.getMonth() + i, recurringDay)
      entries.push({
        user_id: session.user.id,
        type: 'expense',
        amount: parseInt(recurringAmount),
        date: format(d, 'yyyy-MM-dd'),
        category: recurringCategory,
        memo: recurringName,
        is_recurring: true,
        recurring_months: recurringMonths,
      })
    }

    const { error } = await supabase.from('transactions').insert(entries)
    if (error) { alert('エラーが発生しました'); setLoading(false); return }

    setDone(true)
    setTimeout(() => { setDone(false); navigate('/') }, 800)
    setLoading(false)
  }

  const inputStyle = {
    width: '100%', padding: '10px 12px',
    border: '1px solid #e8e2da', borderRadius: '4px',
    fontSize: '14px', background: '#faf8f5', outline: 'none',
  }
  const labelStyle = {
    fontSize: '11px', color: '#9a918a', marginBottom: '5px',
    display: 'block', ...MONO, letterSpacing: '0.08em',
  }
  const sectionStyle = { marginBottom: '14px' }

  return (
    <div style={{ paddingBottom: '80px', maxWidth: '480px', margin: '0 auto' }}>

      {/* カテゴリ管理モーダル */}
      {showCatManager && (
        <CategoryManager
          session={session}
          onClose={() => { setShowCatManager(false); fetchCategories() }}
        />
      )}

      {/* ヘッダー */}
      <div style={{ background: '#1c1816', color: '#faf8f5', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: '11px', ...MONO, letterSpacing: '0.1em', color: '#888', marginBottom: '4px' }}>ADD ENTRY</div>
          <div style={{ fontSize: '18px', fontWeight: '700' }}>収支を追加</div>
        </div>
        <button onClick={() => setShowCatManager(true)} style={{
          background: '#2a2725', border: 'none', color: '#faf8f5',
          padding: '6px 12px', borderRadius: '4px', fontSize: '11px',
          cursor: 'pointer', ...MONO, letterSpacing: '0.05em',
        }}>
          カテゴリ管理
        </button>
      </div>

      {/* タブ */}
      <div style={{ display: 'flex', background: '#fff', borderBottom: '1px solid #e8e2da' }}>
        {TABS.map(t => (
          <button key={t.key} onClick={() => handleTabChange(t.key)} style={{
            flex: 1, padding: '10px 4px', background: 'none', border: 'none',
            borderBottom: tab === t.key ? '2px solid #1c1816' : '2px solid transparent',
            fontSize: '12px', cursor: 'pointer',
            color: tab === t.key ? '#1c1816' : '#9a918a',
            fontWeight: tab === t.key ? '700' : '400',
            ...MONO, letterSpacing: '0.05em',
          }}>
            {t.label}
          </button>
        ))}
      </div>

      <div style={{ padding: '16px' }}>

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
                  flex: 1, padding: '10px 4px', borderRadius: '4px', fontSize: '12px', cursor: 'pointer',
                  border: `1px solid ${type === t.key ? t.color : '#e8e2da'}`,
                  background: type === t.key ? t.color : '#faf8f5',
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
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {getCats(type).map(c => (
                  <button key={c.id} onClick={() => setCategory(c.name)} style={{
                    padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${category === c.name ? c.color : '#e8e2da'}`,
                    background: category === c.name ? c.color : '#faf8f5',
                    color: category === c.name ? '#fff' : '#4a4540',
                    display: 'flex', alignItems: 'center', gap: '5px',
                  }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: category === c.name ? '#fff' : c.color, display: 'inline-block' }} />
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            <div style={sectionStyle}>
              <label style={labelStyle}>メモ（任意）</label>
              <input type="text" value={memo} onChange={e => setMemo(e.target.value)} placeholder="例：ランチ、ユニクロ..." style={inputStyle} />
            </div>
          </>
        )}

        {/* クレカタブ */}
        {tab === 'credit' && (
          <>
            <div style={{ background: '#fdf5f3', border: '1px solid #f5c4b3', borderRadius: '4px', padding: '10px 12px', marginBottom: '14px', fontSize: '12px', color: '#c8553d' }}>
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
                  setBillingMonth(format(addMonths(new Date(e.target.value), 1), 'yyyy-MM'))
                }} style={inputStyle} />
              </div>
            </div>

            <div style={sectionStyle}>
              <label style={labelStyle}>カード名</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {CARDS.map(c => (
                  <button key={c} onClick={() => setCardName(c)} style={{
                    padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${cardName === c ? '#c8553d' : '#e8e2da'}`,
                    background: cardName === c ? '#c8553d' : '#faf8f5',
                    color: cardName === c ? '#fff' : '#4a4540',
                  }}>
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div style={sectionStyle}>
              <label style={labelStyle}>カテゴリ</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {getCats('expense').map(c => (
                  <button key={c.id} onClick={() => setCategory(c.name)} style={{
                    padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${category === c.name ? c.color : '#e8e2da'}`,
                    background: category === c.name ? c.color : '#faf8f5',
                    color: category === c.name ? '#fff' : '#4a4540',
                    display: 'flex', alignItems: 'center', gap: '5px',
                  }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: category === c.name ? '#fff' : c.color, display: 'inline-block' }} />
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ ...sectionStyle, background: '#f2f9f5', border: '1px solid #a8d5b5', borderRadius: '4px', padding: '10px 12px' }}>
              <div style={{ fontSize: '11px', color: '#2d6a4f', ...MONO }}>請求月（自動計算）</div>
              <div style={{ fontSize: '14px', fontWeight: '700', color: '#2d6a4f', marginTop: '4px' }}>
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
            <div style={{ background: '#fdf5f3', border: '1px solid #f5c4b3', borderRadius: '4px', padding: '10px 12px', marginBottom: '14px', fontSize: '12px', color: '#c8553d' }}>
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
                    padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${deferredService === c ? '#c8553d' : '#e8e2da'}`,
                    background: deferredService === c ? '#c8553d' : '#faf8f5',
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
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {getCats('expense').map(c => (
                  <button key={c.id} onClick={() => setCategory(c.name)} style={{
                    padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${category === c.name ? c.color : '#e8e2da'}`,
                    background: category === c.name ? c.color : '#faf8f5',
                    color: category === c.name ? '#fff' : '#4a4540',
                    display: 'flex', alignItems: 'center', gap: '5px',
                  }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: category === c.name ? '#fff' : c.color, display: 'inline-block' }} />
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            <div style={sectionStyle}>
              <label style={labelStyle}>メモ（任意）</label>
              <input type="text" value={memo} onChange={e => setMemo(e.target.value)} placeholder="例：SHEIN注文" style={inputStyle} />
            </div>
          </>
        )}

        {/* 定期タブ */}
        {tab === 'recurring' && (
          <>
            <div style={{ background: '#fdf9ed', border: '1px solid #f0d080', borderRadius: '4px', padding: '10px 12px', marginBottom: '14px', fontSize: '12px', color: '#b8860b' }}>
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
                    padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${recurringCategory === c.name ? c.color : '#e8e2da'}`,
                    background: recurringCategory === c.name ? c.color : '#faf8f5',
                    color: recurringCategory === c.name ? '#fff' : '#4a4540',
                    display: 'flex', alignItems: 'center', gap: '5px',
                  }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: recurringCategory === c.name ? '#fff' : c.color, display: 'inline-block' }} />
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            <div style={sectionStyle}>
  <label style={labelStyle}>繰り返し間隔</label>
  <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
    {[
      { val: 1, label: '毎月' },
      { val: 2, label: '2ヶ月' },
      { val: 3, label: '3ヶ月' },
      { val: 6, label: '半年' },
    ].map(opt => (
      <button key={opt.val} onClick={() => setRecurringMonths(opt.val)} style={{
        flex: 1, padding: '8px 4px', borderRadius: '4px', fontSize: '12px', cursor: 'pointer',
        border: `1px solid ${recurringMonths === opt.val ? '#b8860b' : '#e8e2da'}`,
        background: recurringMonths === opt.val ? '#b8860b' : '#faf8f5',
        color: recurringMonths === opt.val ? '#fff' : '#9a918a',
      }}>
        {opt.label}
      </button>
    ))}
  </div>
  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
    <span style={{ fontSize: '11px', color: '#9a918a', ...MONO }}>または直接入力：</span>
    <input
  type="text"
  inputMode="numeric"
  value={recurringMonths}
  onChange={e => {
    const val = e.target.value.replace(/[^0-9]/g, '')
    if (val === '') { setRecurringMonths(''); return }
    const num = parseInt(val)
    if (num >= 1 && num <= 12) setRecurringMonths(num)
  }}
  onBlur={e => {
    if (!e.target.value || parseInt(e.target.value) < 1) setRecurringMonths(1)
  }}
  style={{ width: '60px', padding: '6px 8px', border: '1px solid #e8e2da', borderRadius: '4px', fontSize: '13px', background: '#faf8f5', outline: 'none', textAlign: 'center' }}
/>
    <span style={{ fontSize: '11px', color: '#9a918a' }}>ヶ月ごと</span>
  </div>
</div>

            <div style={{ background: '#f2f6fd', border: '1px solid #b0c8f0', borderRadius: '4px', padding: '10px 12px', marginBottom: '14px', fontSize: '12px', color: '#1d4e8f' }}>
              📅 今月から12ヶ月分を自動登録（{recurringMonths === 1 ? '毎月' : `${recurringMonths}ヶ月ごと`}・毎月{recurringDay}日）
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

        {tab !== 'recurring' && (
          <button onClick={handleSubmit} disabled={loading} style={{
            width: '100%', padding: '14px', background: '#1c1816', color: '#faf8f5',
            border: 'none', borderRadius: '6px', fontSize: '14px', cursor: 'pointer',
            opacity: loading ? 0.7 : 1, letterSpacing: '0.05em', marginTop: '4px',
          }}>
            {done ? '✅ 追加しました！' : loading ? '処理中...' : '追加する'}
          </button>
        )}

      </div>
    </div>
  )
}