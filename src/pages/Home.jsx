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
  const [assets, setAssets] = useState([])
  const [nextMonthCredits, setNextMonthCredits] = useState([])
  const [thisMonthCredits, setThisMonthCredits] = useState([])
  const [categories, setCategories] = useState([])
  const [profile, setProfile] = useState({ payday: 25, credit_payday: 25, saving_rate_goal: 30, salary_amount: 0, show_credit_info: true, carryover_enabled: false })
  const [loading, setLoading] = useState(true)

  const [showCreditPaydayModal, setShowCreditPaydayModal] = useState(false)
  const [hideAmounts, setHideAmounts] = useState(false)
  const [showQuickInput, setShowQuickInput] = useState(false)
  const [quickAmount, setQuickAmount] = useState('')
  const [quickType, setQuickType] = useState('expense')
  const [quickCategory, setQuickCategory] = useState('')
  const [quickMemo, setQuickMemo] = useState('')
  const [quickAssetId, setQuickAssetId] = useState('')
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
    const [{ data: txData }, { data: catData }, { data: profileData }, { data: assetData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id).order('date', { ascending: false }),
      supabase.from('categories').select('*').eq('user_id', session.user.id),
      supabase.from('profiles').select('payday, credit_payday, saving_rate_goal, salary_amount, show_credit_info, carryover_enabled').eq('id', session.user.id).single(),
      supabase.from('assets').select('*').eq('user_id', session.user.id),
    ])
    if (txData) {
      setTransactions(txData.filter(t => t.date?.startsWith(monthKey)))
      // 今月支払い予定（先月以前に使ったクレカで今月請求）
      setNextMonthCredits(txData.filter(t =>
        (t.type === 'credit' || t.type === 'deferred' || t.is_credit === true) &&
        t.billing_month?.trim() === monthKey
      ))
      // 来月請求予定（今月使ったクレカ）
      setThisMonthCredits(txData.filter(t =>
        (t.is_credit || t.type === 'deferred' || t.type === 'credit') &&
        t.date?.startsWith(monthKey)
      ))
    }
    if (catData) {
      setCategories(catData)
      const first = catData.find(c => c.type === 'expense')
      if (first) setQuickCategory(first.name)
    }
    if (assetData) setAssets(assetData)
    if (profileData) {
      setProfile(profileData)
      if (profileData.hide_amounts !== undefined) setHideAmounts(!!profileData.hide_amounts)
      // クレカ支払い日チェック
      const today = new Date()
      const creditPayday = profileData.credit_payday || 25
      const currentMonthKey = format(today, 'yyyy-MM')
      const isPayday = today.getDate() === creditPayday
      const hasUnpaid = txData?.some(t =>
        (t.type === 'credit' || t.type === 'deferred' || t.is_credit === true) &&
        t.billing_month?.trim() === currentMonthKey &&
        !t.is_paid
      )
      const modalShownKey = `creditPaydayModalShown_${currentMonthKey}`
      const alreadyShown = sessionStorage.getItem(modalShownKey)
      if (isPayday && hasUnpaid && !alreadyShown) {
        setShowCreditPaydayModal(true)
        sessionStorage.setItem(modalShownKey, 'true')
      }
    }
    setLoading(false)
  }

  function getCatColor(name) {
    return categories.find(c => c.name === name)?.color || '#9a918a'
  }

  const income = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const expense = transactions.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + t.amount, 0)
  const saving = transactions.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
  // 手元残高：現金支出 + 済みクレカのみ、未払いクレカは手元残高から除外
  const cashExpense = transactions.filter(t =>
    t.type === 'expense' && !t.is_credit
  ).reduce((s, t) => s + t.amount, 0)
  const paidCredit = nextMonthCredits.filter(t => t.is_paid).reduce((s, t) => s + t.amount, 0)
  const balance = income - cashExpense - paidCredit - saving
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

  // 前月繰越残高（クレカ・後払いは支払月にカウントするため除外）
  const prevMonthKey = format(addMonths(currentDate, -1), 'yyyy-MM')
  const [prevBalance, setPrevBalance] = useState(0)
  useEffect(() => {
    // loadingがtrueの間は実行しない（profileがまだ取れてない可能性があるため）
    if (loading) return
    if (!profile.carryover_enabled) { setPrevBalance(0); return }
    const userId = session.user.id
    supabase.from('transactions').select('amount,type,is_credit,billing_month,date').eq('user_id', userId)
      .then(({ data }) => {
        if (!data) return
        const prev = data.filter(t => t.date?.startsWith(prevMonthKey))
        // 収入：前月日付のincomeのみ
        const pi = prev.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
        // 現金支出：前月日付のexpenseで、クレカ・後払いでないもの
        const pe = prev.filter(t =>
          t.type === 'expense' && !t.is_credit
        ).reduce((s, t) => s + t.amount, 0)
        // クレカ・後払い支出：billing_monthが前月のもの（全期間から）
        const pc = data.filter(t =>
          (t.is_credit || t.type === 'deferred' || t.type === 'credit') &&
          t.billing_month === prevMonthKey
        ).reduce((s, t) => s + t.amount, 0)
        // 貯金：前月日付のsavingのみ
        const ps = prev.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
        setPrevBalance(pi - pe - pc - ps)
      })
  }, [profile.carryover_enabled, prevMonthKey, loading])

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
    const payload = {
      user_id: session.user.id, type: quickType,
      amount: parseInt(quickAmount),
      date: format(new Date(), 'yyyy-MM-dd'),
      category: quickCategory, memo: quickMemo,
    }
    if (quickAssetId) payload.asset_id = quickAssetId
    await supabase.from('transactions').insert(payload)
    if (quickAssetId) {
      const asset = assets.find(a => a.id === quickAssetId)
      if (asset) {
        const amt = parseInt(quickAmount)
        const newBalance = quickType === 'income' ? asset.balance + amt : asset.balance - amt
        await supabase.from('assets').update({ balance: newBalance }).eq('id', quickAssetId)
      }
    }
    setQuickDone(true)
    setQuickAmount('')
    setQuickMemo('')
    setQuickAssetId('')
    setTimeout(() => { setQuickDone(false); setShowQuickInput(false); fetchData() }, 800)
    setQuickLoading(false)
  }

  return (
    <div style={{ paddingBottom: '70px', maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh' }}>

      {/* クレカ支払い日モーダル */}
      {showCreditPaydayModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)' }} />
          <div style={{ position: 'relative', background: '#1a1d2e', borderRadius: '20px', width: '100%', maxWidth: '420px', padding: '28px 24px 32px', zIndex: 1, boxShadow: '0 8px 32px rgba(0,0,0,0.5)' }}>
            <div style={{ textAlign: 'center', marginBottom: '20px' }}>
              <div style={{ fontSize: '36px', marginBottom: '8px' }}>&#x1F4B3;</div>
              <div style={{ fontSize: '18px', fontWeight: 'bold', color: '#e8eaf0', marginBottom: '8px' }}>
                クレカ支払い日です！
              </div>
              <div style={{ fontSize: '14px', color: '#8892a4', lineHeight: '1.6' }}>
                今月のクレカ未払い分を支出に計算します。<br />
                手元残高からクレカ未払い額が引かれます。
              </div>
              <div style={{ marginTop: '20px', padding: '16px', background: 'rgba(239,68,68,0.1)', borderRadius: '12px', border: '1px solid rgba(239,68,68,0.3)' }}>
                <div style={{ fontSize: '12px', color: '#8892a4', marginBottom: '4px' }}>今月の支払い合計</div>
                <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#ef4444', fontFamily: 'monospace' }}>
                  -¥{nextMonthCredits.filter(t => !t.is_paid).reduce((s, t) => s + t.amount, 0).toLocaleString()}
                </div>
              </div>
            </div>
            <button
              onClick={async () => {
                // nextMonthCreditsの未払いのIDを直接使う（フロントで正しくフィルター済み）
                const unpaid = nextMonthCredits.filter(t => !t.is_paid)
                const unpaidIds = unpaid.map(t => t.id)
                if (unpaidIds.length > 0) {
                  await supabase.from('transactions').update({ is_paid: true }).in('id', unpaidIds)
                  // 各クレカの引き落とし口座からマイナス
                  const { data: cards } = await supabase.from('credit_cards').select('*').eq('user_id', session.user.id)
                  for (const t of unpaid) {
                    const card = (cards || []).find(c => c.name === t.credit_card)
                    if (card?.billing_asset_id) {
                      const { data: asset } = await supabase.from('assets').select('balance').eq('id', card.billing_asset_id).single()
                      if (asset) await supabase.from('assets').update({ balance: asset.balance - t.amount }).eq('id', card.billing_asset_id)
                    }
                  }
                }
                setShowCreditPaydayModal(false)
                fetchData()
              }}
              style={{ width: '100%', padding: '16px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: '12px', fontSize: '16px', fontWeight: 'bold', cursor: 'pointer', marginBottom: '12px' }}
            >
              支払った！支出に計算する
            </button>
            <button
              onClick={() => setShowCreditPaydayModal(false)}
              style={{ width: '100%', padding: '14px', background: 'transparent', color: '#8892a4', border: '1px solid #252a3a', borderRadius: '12px', fontSize: '14px', cursor: 'pointer' }}
            >
              閉じる
            </button>
          </div>
        </div>
      )}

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

            {assets.length > 0 && (
              <div style={{ marginBottom: '12px' }}>
                <div style={{ fontSize: '11px', color: muted, marginBottom: '6px', fontFamily: 'monospace' }}>資産（任意）</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  <button onClick={() => setQuickAssetId('')} style={{
                    padding: '5px 10px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${quickAssetId === '' ? ink : border}`,
                    background: quickAssetId === '' ? ink : surface, color: quickAssetId === '' ? bg : muted,
                  }}>未選択</button>
                  {assets.map(a => (
                    <button key={a.id} onClick={() => setQuickAssetId(a.id)} style={{
                      padding: '5px 10px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                      border: `1px solid ${quickAssetId === a.id ? a.color : border}`,
                      background: quickAssetId === a.id ? a.color : surface,
                      color: quickAssetId === a.id ? '#fff' : muted,
                    }}>{a.icon} {a.name}</button>
                  ))}
                </div>
              </div>
            )}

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

        {/* 総資産 */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
            <span style={{ fontSize: '10px', color: '#888', ...MONO }}>総資産</span>
            <span style={{ fontSize: '20px', fontWeight: '900', color: '#34d399', ...MONO }}>
              {hideAmounts ? '¥ ****' : `¥${assets.reduce((s,a) => s+(a.balance||0), 0).toLocaleString()}`}
            </span>
          </div>
          <button onClick={async () => { const v = !hideAmounts; setHideAmounts(v); await supabase.from('profiles').update({ hide_amounts: v }).eq('id', session.user.id) }} style={{
            background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: '20px', padding: '4px 12px',
            color: '#888', fontSize: '12px', cursor: 'pointer',
          }}>{hideAmounts ? '👁 表示' : '🙈 隠す'}</button>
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
              {hideAmounts ? '¥ ****' : `¥${effectiveBalance.toLocaleString()}`}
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

            {/* 今月のクレカ支払い（先月使った分・支払ったら消える） */}
            {nextMonthCredits.filter(t => !t.is_paid).length > 0 && (
              <div style={{ background: dm ? '#1a1210' : '#fdf5f3', border: `1px solid ${dm ? '#5a2a20' : '#f5c4b3'}`, borderRadius: '8px', overflow: 'hidden' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '11px 16px', borderBottom: `1px solid ${dm ? '#5a2a20' : '#f5c4b3'}` }}>
                  <span style={{ fontSize: '14px' }}>💳</span>
                  <div style={{ fontSize: '13px', fontWeight: '700', color: '#c8553d' }}>今月のクレカ支払い</div>
                  <span style={{ fontSize: '12px', ...MONO, color: '#c8553d', marginLeft: 'auto', fontWeight: '700' }}>
                    -¥{nextMonthCredits.filter(t => !t.is_paid).reduce((s, t) => s + t.amount, 0).toLocaleString()}
                  </span>
                </div>
                {nextMonthCredits.filter(t => !t.is_paid).map(t => (
                  <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 16px', borderBottom: `1px solid ${dm ? '#3a1a10' : '#fde8e0'}` }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '13px', color: dm ? '#e8e2da' : '#4a4540', fontWeight: '500' }}>{t.memo || t.category}</div>
                      <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>
                        {t.type === 'deferred' ? t.credit_card : 'クレカ'} · 先月利用分
                      </div>
                    </div>
                    <span style={{ ...MONO, fontSize: '13px', fontWeight: '700', color: '#c8553d' }}>-¥{t.amount.toLocaleString()}</span>
                    <button onClick={async () => {
                      await supabase.from('transactions').update({ is_paid: true }).eq('id', t.id)
                      // クレカに紐づいた引き落とし口座からマイナス
                      const { data: cards } = await supabase.from('credit_cards').select('*').eq('user_id', session.user.id)
                      const card = (cards || []).find(c => c.name === t.credit_card)
                      if (card?.billing_asset_id) {
                        const { data: asset } = await supabase.from('assets').select('balance').eq('id', card.billing_asset_id).single()
                        if (asset) await supabase.from('assets').update({ balance: asset.balance - t.amount }).eq('id', card.billing_asset_id)
                      }
                      fetchData()
                    }} style={{
                      padding: '6px 14px', borderRadius: '6px', cursor: 'pointer', border: 'none',
                      fontSize: '12px', fontWeight: '700', flexShrink: 0,
                      background: '#c8553d', color: '#fff',
                    }}>支払った</button>
                  </div>
                ))}
              </div>
            )}

            {/* 来月の請求予定（今月使ったクレカ・金額のみ） */}
            {showCredit && thisMonthCreditTotal > 0 && (
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '8px', padding: '11px 16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '13px' }}>📋</span>
                <span style={{ fontSize: '13px', color: muted }}>来月の請求予定</span>
                <span style={{ fontSize: '14px', ...MONO, fontWeight: '700', color: '#c8553d', marginLeft: 'auto' }}>-¥{thisMonthCreditTotal.toLocaleString()}</span>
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
                          {t.asset_id && (() => { const a = assets.find(x => x.id === t.asset_id); return a ? <span style={{ color: a.color }}>{a.icon} {a.name}</span> : null })()}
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
