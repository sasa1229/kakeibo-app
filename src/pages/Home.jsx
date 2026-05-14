import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { format, addMonths, subMonths, differenceInDays } from 'date-fns'
import { ja } from 'date-fns/locale'

const MONO = { fontFamily: 'monospace' }

export default function Home({ session, darkMode, accentColor = 'rose' }) {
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
  const [showRecurringModal, setShowRecurringModal] = useState(false)
  const [pendingRecurring, setPendingRecurring] = useState([])
  const [recurringSchedules, setRecurringSchedules] = useState([])
  const [hideAmounts, setHideAmounts] = useState(false)
  const [showQuickInput, setShowQuickInput] = useState(false)
  const [collapseCredit, setCollapseCredit] = useState(false)
  const [collapseRecurring, setCollapseRecurring] = useState(false)
  const [quickAmount, setQuickAmount] = useState('')
  const [quickType, setQuickType] = useState('expense')
  const [quickCategory, setQuickCategory] = useState('')
  const [quickMemo, setQuickMemo] = useState('')
  const [quickAssetId, setQuickAssetId] = useState('')
  const [quickLoading, setQuickLoading] = useState(false)
  const [quickDone, setQuickDone] = useState(false)

  const PALETTE = {
    rose:   { a: '#c47880', al: '#fdf0f2', at: '#5a2830' },
    sky:    { a: '#5a7898', al: '#eef4fa', at: '#2a4060' },
    green:  { a: '#5a8a78', al: '#eef6f2', at: '#1e4838' },
    yellow: { a: '#a89a30', al: '#faf8e8', at: '#484010' },
    orchid: { a: '#8878a8', al: '#f4f0f8', at: '#382850' },
    blue:   { a: '#6888a8', al: '#eef4fa', at: '#204060' },
    violet: { a: '#987878', al: '#f8f0f0', at: '#402828' },
  }
  const P = PALETTE[accentColor] || PALETTE.rose
  const dm = darkMode
  const accent = dm ? (P.a + 'cc') : P.a
  const accentLight = dm ? (P.a + '20') : P.al
  const accentText = dm ? '#f8f4f4' : P.at

  const monthKey = format(currentDate, 'yyyy-MM')
  const nextMonthKey = format(addMonths(currentDate, 1), 'yyyy-MM')

  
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
    // 定期支払いチェック
    const today2 = new Date()
    const todayDay = today2.getDate()
    const todayMonthKey = format(today2, 'yyyy-MM')
    const { data: schedules } = await supabase.from('recurring_schedules')
      .select('*').eq('user_id', session.user.id).eq('is_active', true)
    if (schedules) setRecurringSchedules(schedules)
    if (schedules && schedules.length > 0) {
      const due = schedules.filter(s => {
        // 今月の支払日が今日以前（支払日が迎えた）
        if (s.payment_day > todayDay) return false
        if (s.last_paid_month === todayMonthKey) return false
        return true
      })
      const dismissedKey = `recurringDismissed_${todayMonthKey}`
      const alreadyDismissed = sessionStorage.getItem(dismissedKey)
      if (due.length > 0 && !alreadyDismissed) {
        setPendingRecurring(due)
        setShowRecurringModal(true)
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

      {/* 定期支払いモーダル */}
      {showRecurringModal && pendingRecurring.length > 0 && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)' }} />
          <div style={{ position: 'relative', background: '#1a1d2e', borderRadius: '20px', width: '100%', maxWidth: '420px', padding: '28px 24px 32px', zIndex: 1, boxShadow: '0 8px 32px rgba(0,0,0,0.5)' }}>
            <div style={{ textAlign: 'center', marginBottom: '16px' }}>
              <div style={{ fontSize: '32px', marginBottom: '8px' }}>🔄</div>
              <div style={{ fontSize: '18px', fontWeight: 'bold', color: '#e8eaf0', marginBottom: '8px' }}>定期支払いの日です！</div>
              <div style={{ fontSize: '13px', color: '#8892a4' }}>以下の定期支払いがあります</div>
            </div>
            {/* 明細一覧 */}
            <div style={{ marginBottom: '16px', maxHeight: '200px', overflowY: 'auto' }}>
              {pendingRecurring.map(s => {
                const asset = assets.find(a => a.id === s.asset_id)
                return (
                  <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid #252a3a' }}>
                    <div>
                      <div style={{ fontSize: '14px', color: '#e8eaf0', fontWeight: '500' }}>{s.name}</div>
                      <div style={{ fontSize: '11px', color: '#8892a4', marginTop: '2px' }}>
                        {s.category}
                        {asset && <span style={{ marginLeft: '6px', color: asset.color }}>{asset.icon} {asset.name}</span>}
                        {s.credit_card && <span style={{ marginLeft: '6px', color: '#c8553d' }}>💳 {s.credit_card}</span>}
                      </div>
                    </div>
                    <div style={{ fontSize: '16px', fontWeight: 'bold', color: '#ef4444', fontFamily: 'monospace' }}>-¥{s.amount.toLocaleString()}</div>
                  </div>
                )
              })}
            </div>
            {/* 合計 */}
            <div style={{ padding: '12px', background: 'rgba(239,68,68,0.1)', borderRadius: '10px', marginBottom: '16px', textAlign: 'center' }}>
              <div style={{ fontSize: '11px', color: '#8892a4', marginBottom: '4px' }}>支払い合計</div>
              <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#ef4444', fontFamily: 'monospace' }}>-¥{pendingRecurring.reduce((s, r) => s + r.amount, 0).toLocaleString()}</div>
            </div>
            <button onClick={async () => {
              const todayStr = format(new Date(), 'yyyy-MM-dd')
              const todayMonthKey2 = format(new Date(), 'yyyy-MM')
              for (const s of pendingRecurring) {
                // 取引を登録
                const entry = {
                  user_id: session.user.id, type: s.is_credit ? 'credit' : 'expense',
                  amount: s.amount, date: todayStr,
                  category: s.category, memo: s.name,
                  is_recurring: true,
                }
                if (s.asset_id) entry.asset_id = s.asset_id
                if (s.credit_card) {
                  entry.credit_card = s.credit_card
                  entry.is_credit = true
                  entry.billing_month = format(addMonths(new Date(), 1), 'yyyy-MM')
                  entry.is_paid = false
                }
                await supabase.from('transactions').insert(entry)
                // 資産からマイナス（口座払いの場合）
                if (s.asset_id && !s.is_credit) {
                  const { data: asset } = await supabase.from('assets').select('balance').eq('id', s.asset_id).single()
                  if (asset) await supabase.from('assets').update({ balance: asset.balance - s.amount }).eq('id', s.asset_id)
                }
                // last_paid_monthを更新
                await supabase.from('recurring_schedules').update({ last_paid_month: todayMonthKey2 }).eq('id', s.id)
              }
              setShowRecurringModal(false)
              fetchData()
            }} style={{ width: '100%', padding: '16px', background: '#2d6a4f', color: '#fff', border: 'none', borderRadius: '12px', fontSize: '16px', fontWeight: 'bold', cursor: 'pointer', marginBottom: '12px' }}>
              支払った！記録する
            </button>
            <button onClick={() => {
              const todayMonthKey3 = format(new Date(), 'yyyy-MM')
              sessionStorage.setItem(`recurringDismissed_${todayMonthKey3}`, 'true')
              setShowRecurringModal(false)
            }} style={{ width: '100%', padding: '14px', background: 'transparent', color: '#8892a4', border: '1px solid #252a3a', borderRadius: '12px', fontSize: '14px', cursor: 'pointer' }}>
              閉じる（今月は支払わない）
            </button>
          </div>
        </div>
      )}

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

  

      {/* ヘッダー 新デザイン */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '16px 20px 14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
          <div>
            <div style={{ fontSize: '11px', color: muted, marginBottom: '2px' }}>{format(currentDate, 'yyyy年M月', { locale: ja })}</div>
            <div style={{ fontSize: '9px', color: muted }}>
              給料日まであと{daysToPayday}日
              {showCredit && <span style={{ marginLeft: '8px' }}>クレカ支払日まであと{daysToCreditPayday}日</span>}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            <button onClick={() => setCurrentDate(d => subMonths(d, 1))}
              style={{ background: surface, border: `1px solid ${border}`, color: muted, width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>{'‹'}</button>
            <button onClick={() => setCurrentDate(d => addMonths(d, 1))}
              style={{ background: surface, border: `1px solid ${border}`, color: muted, width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>{'›'}</button>
          </div>
        </div>
        {/* 総資産 */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <div>
            <div style={{ fontSize: '10px', color: muted, marginBottom: '2px' }}>総資産</div>
            <div style={{ fontSize: '22px', fontWeight: '600', color: accent, letterSpacing: '-0.02em' }}>
              {hideAmounts ? '¥ ****' : `¥${assets.reduce((s,a) => s+(a.balance||0), 0).toLocaleString()}`}
            </div>
          </div>
          <button onClick={async () => { const v = !hideAmounts; setHideAmounts(v); await supabase.from('profiles').update({ hide_amounts: v }).eq('id', session.user.id) }} style={{
            background: surface, border: `1px solid ${border}`, borderRadius: '20px', padding: '5px 12px',
            color: muted, fontSize: '11px', cursor: 'pointer',
          }}>{hideAmounts ? '👁 表示' : '🙈 隠す'}</button>
        </div>
        {/* 収支サマリー */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '10px' }}>
          {[
            { label: '収入', val: income, color: dm ? '#4ade80' : '#16a34a' },
            { label: '支出', val: expense, color: dm ? '#f87171' : '#dc2626' },
            { label: '貯金', val: saving, color: accent },
          ].map(item => (
            <div key={item.label} style={{ background: surface, borderRadius: '10px', padding: '8px 10px', border: `1px solid ${border}` }}>
              <div style={{ fontSize: '9px', color: muted, marginBottom: '3px' }}>{item.label}</div>
              <div style={{ fontSize: '13px', fontWeight: '600', color: item.color }}>¥{item.val.toLocaleString()}</div>
            </div>
          ))}
        </div>
        {/* 手元残高 */}
        <div style={{ background: surface, borderRadius: '10px', padding: '10px 14px', border: `1px solid ${border}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '6px' }}>
            <span style={{ fontSize: '11px', color: muted }}>
              手元残高{profile.carryover_enabled ? <span style={{ fontSize: '10px', marginLeft: '4px', color: accent }}>(繰越込)</span> : ''}
            </span>
            <span style={{ fontSize: '18px', fontWeight: '600', color: effectiveBalance >= 0 ? (dm?'#4ade80':'#16a34a') : (dm?'#f87171':'#dc2626') }}>
              {hideAmounts ? '¥ ****' : `¥${effectiveBalance.toLocaleString()}`}
            </span>
          </div>
          <div style={{ height: '4px', background: border, borderRadius: '2px', overflow: 'hidden' }}>
            <div style={{
              height: '100%',
              width: `${Math.min(100, Math.round(savingRate / savingRateGoal * 100))}%`,
              background: accent, borderRadius: '2px', transition: 'width 0.6s ease',
            }} />
          </div>
          <div style={{ fontSize: '10px', color: muted, textAlign: 'right', marginTop: '4px' }}>
            貯金率 {savingRate}%（目標{savingRateGoal}%）
          </div>
        </div>
      </div>
              <div style={{
          background: surface,
          padding: '7px 12px',
          borderBottom: `1px solid ${border}`,
          display: 'flex',
          gap: '6px',
          alignItems: 'center'
        }}>
          <input
            type="number"
            value={quickAmount}
            onChange={e => setQuickAmount(e.target.value)}
            placeholder="⚡ 金額を入力..."
            style={{
              flex: 1,
              background: bg,
              border: `1px solid ${border}`,
              borderRadius: '8px',
              padding: '10px 12px',
              fontSize: '13px',
              color: ink,
              outline: 'none'
            }}
          />

          <button
            onClick={handleQuickSubmit}
            style={{
              background: accent,
              color: '#fff',
              border: 'none',
              borderRadius: '8px',
              padding: '10px 16px',
              fontSize: '12px',
              fontWeight: '600',
              cursor: 'pointer'
            }}
          >
            追加
          </button>
        </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>

            {/* 今月のクレカ支払い（先月使った分・支払ったら消える） */}
            {nextMonthCredits.filter(t => !t.is_paid).length > 0 && (
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '10px', overflow: 'hidden' }}>
                <div onClick={() => setCollapseCredit(v => !v)} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px', borderBottom: collapseCredit ? 'none' : `1px solid ${border}`, cursor: 'pointer' }}>
                  <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: dm ? '#f08080' : '#dc2626', flexShrink: 0 }} />
                  <div style={{ fontSize: '12px', fontWeight: '600', color: dm ? '#f08080' : '#c04040' }}>今月のクレカ支払い</div>
                  <span style={{ fontSize: '12px', color: dm ? '#f08080' : '#c04040', marginLeft: 'auto', fontWeight: '600' }}>-¥{nextMonthCredits.filter(t => !t.is_paid).reduce((s, t) => s + t.amount, 0).toLocaleString()}</span>
                  <span style={{ fontSize: '10px', color: muted }}>{collapseCredit ? '\u25bc' : '\u25b2'}</span>
                </div>
                {!collapseCredit && nextMonthCredits.filter(t => !t.is_paid).map(t => (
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

            {/* 定期支払い一覧 */}
            {recurringSchedules.length > 0 && (
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '10px', overflow: 'hidden', marginBottom: '8px' }}>
                <div onClick={() => setCollapseRecurring(v => !v)} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px', borderBottom: collapseRecurring ? 'none' : `1px solid ${border}`, cursor: 'pointer' }}>
                  <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: accent, flexShrink: 0 }} />
                  <div style={{ fontSize: '12px', fontWeight: '600', color: accent }}>定期支払い</div>
                  <span style={{ fontSize: '12px', color: accent, marginLeft: 'auto', fontWeight: '600' }}>-¥{recurringSchedules.filter(s => {
                    const vd = currentDate
                    const cd = new Date(s.created_at)
                    const cmk = `${cd.getFullYear()}-${String(cd.getMonth()+1).padStart(2,'0')}`
                    const vmk = `${vd.getFullYear()}-${String(vd.getMonth()+1).padStart(2,'0')}`
                    if (vmk === cmk) return true
                    const bm = s.last_paid_month ? new Date(s.last_paid_month + '-01') : cd
                    const diff = (vd.getFullYear() - bm.getFullYear()) * 12 + (vd.getMonth() - bm.getMonth())
                    return s.payment_months <= 1 ? true : (diff > 0 && diff % s.payment_months === 0)
                  }).reduce((s, r) => s + r.amount, 0).toLocaleString()}/月</span>
                  <span style={{ fontSize: '10px', color: muted }}>{collapseRecurring ? '\u25bc' : '\u25b2'}</span>
                </div>
                {!collapseRecurring && recurringSchedules.map(s => {
                  const asset = assets.find(a => a.id === s.asset_id)
                  const viewDate = currentDate
                  const createdDate = new Date(s.created_at)
                  const createdMonthKey = `${createdDate.getFullYear()}-${String(createdDate.getMonth()+1).padStart(2,'0')}`
                  const viewMonthKey = `${viewDate.getFullYear()}-${String(viewDate.getMonth()+1).padStart(2,'0')}`
                  let isDueThisMonth
                  if (viewMonthKey === createdMonthKey) {
                    isDueThisMonth = true
                  } else {
                    const baseMonth = s.last_paid_month ? new Date(s.last_paid_month + '-01') : createdDate
                    const monthsSinceBase = (viewDate.getFullYear() - baseMonth.getFullYear()) * 12 + (viewDate.getMonth() - baseMonth.getMonth())
                    isDueThisMonth = s.payment_months <= 1 ? true : (monthsSinceBase > 0 && monthsSinceBase % s.payment_months === 0)
                  }
                  return (
                    <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 16px', borderBottom: `1px solid ${dm ? '#1a3020' : '#d4edda'}`, opacity: isDueThisMonth ? 1 : 0.45 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '13px', color: ink, fontWeight: '500' }}>
                          {s.name}
                          {!isDueThisMonth && <span style={{ fontSize: '10px', color: muted, marginLeft: '6px', background: dm ? '#252a3a' : '#f0ede8', padding: '1px 5px', borderRadius: '4px' }}>今月対象外</span>}
                        </div>
                        <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>
                          {s.payment_months > 1 ? `${s.payment_months}ヶ月ごと${s.payment_day}日` : `毎月${s.payment_day}日`} · {s.category}
                          {asset && <span style={{ color: asset.color, marginLeft: '4px' }}>{asset.icon} {asset.name}</span>}
                          {s.credit_card && <span style={{ color: '#c8553d', marginLeft: '4px' }}>💳 {s.credit_card}</span>}
                        </div>
                      </div>
                      <span style={{ ...MONO, fontSize: '13px', fontWeight: '700', color: isDueThisMonth ? '#2d6a4f' : muted }}>-¥{s.amount.toLocaleString()}</span>
                    </div>
                  )
                })}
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


  )
}
