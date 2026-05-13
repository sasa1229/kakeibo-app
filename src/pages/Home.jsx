import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { format, addMonths, subMonths, differenceInDays } from 'date-fns'
import { ja } from 'date-fns/locale'

const MONO = { fontFamily: 'monospace' }

export default function Home({ session, darkMode }) {
  const navigate = useNavigate()
  const [currentDate, setCurrentDate] = useState(new Date())
  const [transactions, setTransactions] = useState([])
  const [nextMonthCredits, setNextMonthCredits] = useState([])
  const [thisMonthCredits, setThisMonthCredits] = useState([])
  const [categories, setCategories] = useState([])
  const [profile, setProfile] = useState({ payday: 25, credit_payday: 25, saving_rate_goal: 30, salary_amount: 0, show_credit_info: true, carryover_enabled: false })
  const [loading, setLoading] = useState(true)

  const [showQuickInput, setShowQuickInput] = useState(false)
  const [quickAmount, setQuickAmount] = useState('')
  const [quickType, setQuickType] = useState('expense')
  const [quickCategory, setQuickCategory] = useState('')
  const [quickMemo, setQuickMemo] = useState('')
  const [quickLoading, setQuickLoading] = useState(false)
  const [quickDone, setQuickDone] = useState(false)

  const monthKey = format(currentDate, 'yyyy-MM')
  const nextMonthKey = format(addMonths(currentDate, 1), 'yyyy-MM')

  const dm = darkMode
  const bg = dm ? '#0d0f14' : '#faf8f5'
  const surface = dm ? '#141720' : '#ffffff'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const muted = dm ? '#8892a4' : '#9a918a'
  const border = dm ? '#252a3a' : '#e8e2da'

  useEffect(() => { fetchData() }, [currentDate])

  async function fetchData() {
    setLoading(true)
    const [{ data: txData }, { data: catData }, { data: profileData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id).order('date', { ascending: false }),
      supabase.from('categories').select('*').eq('user_id', session.user.id),
      supabase.from('profiles').select('payday, credit_payday, saving_rate_goal, salary_amount, show_credit_info, carryover_enabled').eq('id', session.user.id).single(),
    ])
    if (txData) {
      setTransactions(txData.filter(t => t.date?.startsWith(monthKey)))
      // 来月支払い予定（先月以前に使ったクレカで来月請求）
      setNextMonthCredits(txData.filter(t =>
        (t.is_credit || t.type === 'deferred') &&
        t.billing_month === nextMonthKey
      ))
      // 今月使ったクレカ（今月の取引でクレカ利用）
      setThisMonthCredits(txData.filter(t =>
        (t.is_credit || t.type === 'deferred') &&
        t.date?.startsWith(monthKey)
      ))
    }
    if (catData) {
      setCategories(catData)
      const first = catData.find(c => c.type === 'expense')
      if (first) setQuickCategory(first.name)
    }
    if (profileData) setProfile(profileData)
    setLoading(false)
  }

  function getCatColor(name) {
    return categories.find(c => c.name === name)?.color || '#9a918a'
  }

  const income = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const expense = transactions.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + t.amount, 0)
  const saving = transactions.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
  const balance = income - expense - saving
  const savingRate = income > 0 ? Math.round(saving / income * 100) : 0
  const nextTotal = nextMonthCredits.reduce((s, t) => s + t.amount, 0)
  const nextUnpaidTotal = nextMonthCredits.filter(t => !t.is_paid).reduce((s, t) => s + t.amount, 0)
  const thisMonthCreditTotal = thisMonthCredits.reduce((s, t) => s + t.amount, 0)
  const savingRateGoal = profile.saving_rate_goal || 30

  const catMap = {}
  transactions.filter(t => ['expense', 'credit', 'deferred'].includes(t.type))
    .forEach(t => { catMap[t.category] = (catMap[t.category] || 0) + t.amount })
  const cats = Object.entries(catMap).sort((a, b) => b[1] - a[1]).slice(0, 5)
  const maxCat = cats[0]?.[1] || 1

  function getDaysTo(day) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const thisMonth = new Date(today.getFullYear(), today.getMonth(), day)
    thisMonth.setHours(0, 0, 0, 0)
    const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, day)
    nextMonth.setHours(0, 0, 0, 0)
    const target = today < thisMonth ? thisMonth : nextMonth
    return differenceInDays(target, today)
  }

  const daysToPayday = getDaysTo(profile.payday || 25)
  const daysToCreditPayday = getDaysTo(profile.credit_payday || 25)
  const showCredit = profile.show_credit_info !== false

  // 前月繰越残高
  const prevMonthKey = format(addMonths(currentDate, -1), 'yyyy-MM')
  const [prevBalance, setPrevBalance] = useState(0)
  useEffect(() => {
    if (!profile.carryover_enabled) return
    const userId = session.user.id
    supabase.from('transactions').select('amount,type').eq('user_id', userId)
      .then(({ data }) => {
        if (!data) return
        const prev = data.filter(t => t.date?.startsWith(prevMonthKey))
        const pi = prev.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
        const pe = prev.filter(t => ['expense','credit','deferred'].includes(t.type)).reduce((s, t) => s + t.amount, 0)
        const ps = prev.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
        setPrevBalance(pi - pe - ps)
      })
  }, [profile.carryover_enabled, prevMonthKey])

  const effectiveBalance = profile.carryover_enabled ? balance + prevBalance : balance

  function getAdvice() {
    if (income === 0) return { text: '収入を入力して今月の管理を始めよう！', color: muted, bg: dm ? '#1c2030' : '#f5f2ee', border }
    if (balance < 0) return { text: '⚠️ 支出が収入を超えています。使いすぎに注意！', color: '#c8553d', bg: '#fdf5f3', border: '#f5c4b3' }
    if (savingRate >= savingRateGoal) return { text: `✅ 貯金率${savingRate}%！目標${savingRateGoal}%以上達成！この調子！`, color: '#2d6a4f', bg: '#f2f9f5', border: '#a8d5b5' }
    if (expense > income * 0.6) return { text: `💡 支出が多め。残り¥${balance.toLocaleString()}。使いすぎてない？`, color: '#b8860b', bg: '#fdf9ed', border: '#f0d080' }
    return { text: `貯金率${savingRate}%。目標${savingRateGoal}%まであと¥${Math.max(0, income * savingRateGoal / 100 - saving).toLocaleString()}。`, color: '#1d4e8f', bg: '#f2f6fd', border: '#b0c8f0' }
  }

  const advice = getAdvice()

  async function handleQuickSubmit() {
    if (!quickAmount || parseInt(quickAmount) <= 0) return
    setQuickLoading(true)
    await supabase.from('transactions').insert({
      user_id: session.user.id, type: quickType,
      amount: parseInt(quickAmount),
      date: format(new Date(), 'yyyy-MM-dd'),
      category: quickCategory, memo: quickMemo,
    })
    setQuickDone(true)
    setQuickAmount('')
    setQuickMemo('')
    setTimeout(() => { setQuickDone(false); setShowQuickInput(false); fetchData() }, 800)
    setQuickLoading(false)
  }

  return (
    <div style={{ paddingBottom: '80px', maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh' }}>

      {/* クイック入力モーダル */}
      {showQuickInput && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: bg, borderRadius: '16px', width: '100%', maxWidth: '480px', margin: '0 20px', padding: '20px 16px 32px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ fontSize: '15px', fontWeight: '700', color: ink }}>⚡ クイック入力</div>
              <button onClick={() => setShowQuickInput(false)} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: muted }}>×</button>
            </div>

            <div style={{ display: 'flex', gap: '8px', marginBottom: '14px' }}>
              {[
                { key: 'income', label: '＋ 収入', color: '#2d6a4f' },
                { key: 'expense', label: '－ 支出', color: '#c8553d' },
                { key: 'saving', label: '貯金', color: '#1d4e8f' },
              ].map(t => (
                <button key={t.key} onClick={() => {
                  setQuickType(t.key)
                  const first = categories.find(c => c.type === t.key)
                  if (first) setQuickCategory(first.name)
                }} style={{
                  flex: 1, padding: '10px', borderRadius: '6px', fontSize: '13px', cursor: 'pointer',
                  border: `1px solid ${quickType === t.key ? t.color : border}`,
                  background: quickType === t.key ? t.color : surface,
                  color: quickType === t.key ? '#fff' : muted,
                  fontWeight: quickType === t.key ? '700' : '400',
                }}>
                  {t.label}
                </button>
              ))}
            </div>

            <div style={{ marginBottom: '12px' }}>
              <input type="number" value={quickAmount} onChange={e => setQuickAmount(e.target.value)}
                placeholder="金額を入力..." autoFocus
                style={{
                  width: '100%', padding: '14px 16px',
                  border: `2px solid ${quickType === 'income' ? '#2d6a4f' : quickType === 'saving' ? '#1d4e8f' : '#c8553d'}`,
                  borderRadius: '8px', fontSize: '22px', fontWeight: '700',
                  background: surface, outline: 'none', color: ink, textAlign: 'center', ...MONO,
                }}
              />
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
              {categories.filter(c => c.type === quickType).map(c => (
                <button key={c.id} onClick={() => setQuickCategory(c.name)} style={{
                  padding: '5px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                  border: `1px solid ${quickCategory === c.name ? c.color : border}`,
                  background: quickCategory === c.name ? c.color : surface,
                  color: quickCategory === c.name ? '#fff' : muted,
                }}>
                  {c.name}
                </button>
              ))}
            </div>

            <div style={{ marginBottom: '14px' }}>
              <input type="text" value={quickMemo} onChange={e => setQuickMemo(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleQuickSubmit()}
                placeholder="メモ（任意）"
                style={{ width: '100%', padding: '10px 12px', border: `1px solid ${border}`, borderRadius: '6px', fontSize: '14px', background: surface, outline: 'none', color: ink }}
              />
            </div>

            <button onClick={handleQuickSubmit} disabled={quickLoading || !quickAmount} style={{
              width: '100%', padding: '14px', background: '#1c1816', color: '#faf8f5',
              border: 'none', borderRadius: '8px', fontSize: '15px', cursor: 'pointer',
              fontWeight: '700', opacity: !quickAmount ? 0.5 : 1,
            }}>
              {quickDone ? '✅ 追加しました！' : quickLoading ? '追加中...' : '追加する'}
            </button>
          </div>
        </div>
      )}

      {/* ヘッダー */}
      <div style={{ background: '#1c1816', color: '#faf8f5', padding: '20px 20px 20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <div>
            <div style={{ fontSize: '11px', ...MONO, letterSpacing: '0.1em', color: '#888', marginBottom: '4px' }}>MY KAKEIBO</div>
            <div style={{ fontSize: '22px', fontWeight: '700' }}>{format(currentDate, 'yyyy年M月', { locale: ja })}</div>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={() => setCurrentDate(d => subMonths(d, 1))}
              style={{ background: '#333', border: 'none', color: '#faf8f5', width: '34px', height: '34px', borderRadius: '50%', cursor: 'pointer', fontSize: '18px' }}>‹</button>
            <button onClick={() => setCurrentDate(d => addMonths(d, 1))}
              style={{ background: '#333', border: 'none', color: '#faf8f5', width: '34px', height: '34px', borderRadius: '50%', cursor: 'pointer', fontSize: '18px' }}>›</button>
          </div>
        </div>

        {/* 給料日・クレカ支払日 */}
        <div style={{ display: 'grid', gridTemplateColumns: showCredit ? '1fr 1fr' : '1fr', gap: '8px', marginBottom: '16px' }}>
          <div style={{ background: '#2a2725', borderRadius: '8px', padding: '10px 12px' }}>
            <div style={{ fontSize: '9px', ...MONO, color: '#888', marginBottom: '3px' }}>給料日まで</div>
            <div style={{ fontSize: '20px', fontWeight: '900', color: '#fbbf24', ...MONO }}>あと{daysToPayday}日</div>
            <div style={{ fontSize: '10px', color: '#666', marginTop: '2px' }}>毎月{profile.payday}日</div>
          </div>
          {showCredit && (
            <div style={{ background: '#2a2725', borderRadius: '8px', padding: '10px 12px' }}>
              <div style={{ fontSize: '9px', ...MONO, color: '#888', marginBottom: '3px' }}>クレカ支払日まで</div>
              <div style={{ fontSize: '20px', fontWeight: '900', color: '#f87171', ...MONO }}>あと{daysToCreditPayday}日</div>
              <div style={{ fontSize: '10px', color: '#666', marginTop: '2px' }}>毎月{profile.credit_payday}日</div>
            </div>
          )}
        </div>

        {/* 収支サマリー */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '14px' }}>
          {[
            { label: '収入', val: income, color: '#34d399' },
            { label: '支出', val: expense, color: '#f87171' },
            { label: '貯金', val: saving, color: '#60a5fa' },
          ].map(item => (
            <div key={item.label} style={{ background: '#2a2725', borderRadius: '8px', padding: '10px 12px' }}>
              <div style={{ fontSize: '10px', ...MONO, color: '#888', marginBottom: '4px' }}>{item.label}</div>
              <div style={{ fontSize: '17px', fontWeight: '700', color: item.color, ...MONO }}>¥{item.val.toLocaleString()}</div>
            </div>
          ))}
        </div>

        {/* 残高・貯金バー */}
        <div style={{ background: '#2a2725', borderRadius: '8px', padding: '12px 14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: '#888' }}>
              手元残高{profile.carryover_enabled ? <span style={{ fontSize: '10px', marginLeft: '4px', color: '#60a5fa' }}>（繰越込）</span> : ''}
            </span>
            <span style={{ fontSize: '24px', fontWeight: '900', ...MONO, color: effectiveBalance >= 0 ? '#34d399' : '#f87171' }}>
              ¥{effectiveBalance.toLocaleString()}
            </span>
          </div>
          <div style={{ height: '5px', background: '#333', borderRadius: '3px', overflow: 'hidden', marginBottom: '5px' }}>
            <div style={{
              height: '100%',
              width: `${Math.min(100, Math.round(savingRate / savingRateGoal * 100))}%`,
              background: savingRate >= savingRateGoal ? '#34d399' : '#60a5fa',
              borderRadius: '3px', transition: 'width 0.6s ease',
            }} />
          </div>
          <div style={{ fontSize: '11px', color: '#888', textAlign: 'right', ...MONO }}>
            貯金率 {savingRate}%（目標{savingRateGoal}%）
          </div>
        </div>
      </div>

      {/* PC: 2カラム / スマホ: 1カラム */}
      <div style={{ padding: '14px 16px' }}>
        <style>{`
          @media (min-width: 768px) {
            .home-grid { display: grid !important; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
          }
        `}</style>
        <div className="home-grid" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>

          {/* 左カラム */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>

            {/* 来月の請求（先月以前のクレカ） */}
            {nextTotal > 0 && (
              <div style={{ background: dm ? '#1a1210' : '#fdf5f3', border: `1px solid ${dm ? '#5a2a20' : '#f5c4b3'}`, borderRadius: '8px', padding: '14px 16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                  <span style={{ fontSize: '15px' }}>⚠️</span>
                  <div style={{ fontSize: '13px', fontWeight: '700', color: '#c8553d' }}>来月の請求予定</div>
                  <span style={{ fontSize: '12px', ...MONO, color: nextUnpaidTotal > 0 ? '#c8553d' : '#2d6a4f', marginLeft: 'auto', fontWeight: '700' }}>
                    {nextUnpaidTotal > 0 ? `-¥${nextUnpaidTotal.toLocaleString()} 未払い` : '✅ 全て支払済'}
                  </span>
                </div>
                {nextMonthCredits.map(t => (
                  <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '8px', alignItems: 'center' }}>
                    <div style={{ flex: 1 }}>
                      <span style={{ color: dm ? '#e8e2da' : '#4a4540' }}>{t.memo || t.category}</span>
                      <span style={{ fontSize: '11px', color: '#c8553d', marginLeft: '6px', padding: '1px 6px', borderRadius: '3px', background: dm ? 'rgba(200,85,61,0.15)' : '#fdf5f3', border: '1px solid #f5c4b3' }}>
                        {t.type === 'deferred' ? t.credit_card : 'クレカ'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button onClick={async () => {
                        await supabase.from('transactions').update({ is_paid: !t.is_paid }).eq('id', t.id)
                        fetchData()
                      }} style={{
                        fontSize: '11px', padding: '2px 8px', borderRadius: '4px', cursor: 'pointer', border: 'none',
                        background: t.is_paid ? (dm ? 'rgba(45,106,79,0.2)' : '#f2f9f5') : (dm ? 'rgba(200,85,61,0.15)' : '#fdf5f3'),
                        color: t.is_paid ? '#2d6a4f' : '#c8553d',
                      }}>
                        {t.is_paid ? '✅ 支払済' : '未払い'}
                      </button>
                      <span style={{ ...MONO, color: t.is_paid ? muted : '#c8553d', fontWeight: '700', textDecoration: t.is_paid ? 'line-through' : 'none' }}>-¥{t.amount.toLocaleString()}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* 今月使ったクレカ（小さめ表示） */}
            {showCredit && thisMonthCreditTotal > 0 && (
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '6px', padding: '10px 14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <span style={{ fontSize: '11px', ...MONO, color: muted, letterSpacing: '0.08em' }}>今月のクレカ利用</span>
                  <span style={{ fontSize: '12px', ...MONO, color: muted, fontWeight: '700' }}>-¥{thisMonthCreditTotal.toLocaleString()}</span>
                </div>
                {thisMonthCredits.map(t => (
                  <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: muted, marginBottom: '3px' }}>
                    <span>{t.memo || t.category}</span>
                    <span style={{ ...MONO }}>-¥{t.amount.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}

            {/* アドバイス */}
            <div style={{ background: advice.bg, border: `1px solid ${advice.border}`, borderLeft: `4px solid ${advice.color}`, borderRadius: '6px', padding: '12px 14px', fontSize: '13px', color: advice.color, lineHeight: '1.7' }}>
              {advice.text}
            </div>

            {/* カテゴリ別支出 */}
            {cats.length > 0 && (
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '8px', overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', borderBottom: `1px solid ${border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '12px', ...MONO, color: muted, letterSpacing: '0.1em' }}>カテゴリ別支出</span>
                  <span style={{ fontSize: '13px', fontWeight: '700', ...MONO, color: '#c8553d' }}>¥{expense.toLocaleString()}</span>
                </div>
                <div style={{ padding: '12px 16px' }}>
                  {cats.map(([cat, amt]) => (
                    <div key={cat} style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                      <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: getCatColor(cat), flexShrink: 0 }} />
                      <div style={{ fontSize: '13px', width: '90px', flexShrink: 0, color: ink }}>{cat}</div>
                      <div style={{ flex: 1, height: '6px', background: dm ? '#252a3a' : '#f5f2ee', borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${Math.round(amt / maxCat * 100)}%`, background: getCatColor(cat), borderRadius: '3px' }} />
                      </div>
                      <div style={{ fontSize: '13px', fontWeight: '700', ...MONO, color: getCatColor(cat), minWidth: '75px', textAlign: 'right' }}>¥{amt.toLocaleString()}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ボタン2つ */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <button onClick={() => setShowQuickInput(true)} style={{ padding: '14px', background: surface, color: ink, border: `1px solid ${border}`, borderRadius: '8px', fontSize: '14px', cursor: 'pointer', fontWeight: '700' }}>
                ⚡ クイック入力
              </button>
              <button onClick={() => navigate('/add')} style={{ padding: '14px', background: '#1c1816', color: '#faf8f5', border: 'none', borderRadius: '8px', fontSize: '14px', cursor: 'pointer', fontWeight: '700' }}>
                ＋ 詳細入力
              </button>
            </div>
          </div>

          {/* 右カラム（最近の取引） */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '8px', overflow: 'hidden' }}>
              <div style={{ padding: '12px 16px', borderBottom: `1px solid ${border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '12px', ...MONO, color: muted, letterSpacing: '0.1em' }}>最近の取引</span>
                <button onClick={() => navigate('/list')} style={{ fontSize: '12px', color: '#2d6a4f', background: 'none', border: 'none', cursor: 'pointer', fontWeight: '700' }}>すべて見る →</button>
              </div>
              {loading ? (
                <div style={{ padding: '20px', textAlign: 'center', color: muted, fontSize: '13px' }}>読み込み中...</div>
              ) : transactions.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: muted, fontSize: '13px' }}>まだ記録がありません</div>
              ) : (
                transactions.slice(0, 10).map(t => {
                  const isIncome = t.type === 'income'
                  const isSaving = t.type === 'saving'
                  const color = isIncome ? '#2d6a4f' : isSaving ? '#1d4e8f' : '#c8553d'
                  const sign = isIncome ? '+' : '-'
                  return (
                    <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 16px', borderBottom: `1px solid ${dm ? '#1c2030' : '#f5f2ee'}` }}>
                      <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: getCatColor(t.category), flexShrink: 0 }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '14px', color: ink, fontWeight: '500' }}>{t.memo || t.category}</div>
                        <div style={{ fontSize: '11px', color: muted, marginTop: '2px', ...MONO, display: 'flex', gap: '6px' }}>
                          <span>{t.category}</span>
                          {t.is_credit && <span style={{ color: '#c8553d' }}>クレカ</span>}
                          {t.type === 'deferred' && <span style={{ color: '#c8553d' }}>後払い</span>}
                          {t.is_recurring && <span style={{ color: '#b8860b' }}>定期</span>}
                        </div>
                      </div>
                      <div style={{ fontSize: '16px', fontWeight: '700', ...MONO, color }}>{sign}¥{t.amount.toLocaleString()}</div>
                    </div>
                  )
                })
              )}
            </div>
          </div>

        </div>
      </div>
    </div>
  )
}
