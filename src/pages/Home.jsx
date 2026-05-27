import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { format, addMonths, subMonths, differenceInDays } from 'date-fns'
import { ja } from 'date-fns/locale'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import { RefreshCw, CreditCard, CheckCircle2, AlertTriangle, Calendar, Eye, EyeOff, X, ChevronUp, ChevronDown, Building2, ClipboardList, Settings2 } from 'lucide-react'

const MONO = { fontFamily: 'monospace' }

// created_at を日本時間の「M/d HH:mm」形式に変換
function fmtJST(created_at) {
  if (!created_at) return ''
  const d = new Date(created_at)
  return d.toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    month: 'numeric', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

export default function Home({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const [currentDate, setCurrentDate] = useState(new Date())
  const [transactions, setTransactions] = useState([])
  const [assets, setAssets] = useState([])
  const [nextMonthCredits, setNextMonthCredits] = useState([])
  const [thisMonthCredits, setThisMonthCredits] = useState([])
  const [categories, setCategories] = useState([])
  const [budgets, setBudgets] = useState({})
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
  const [paymentAlertModal, setPaymentAlertModal] = useState(null) // {memo, date} 未設定アラート用
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const DEFAULT_WIDGET_ORDER = ['credit', 'recurring', 'next_credit', 'categories', 'cta']
  const [widgetOrder, setWidgetOrder] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('homeWidgetOrder') || 'null')
      if (saved && DEFAULT_WIDGET_ORDER.every(w => saved.includes(w))) return saved
    } catch(e) {}
    return DEFAULT_WIDGET_ORDER
  })
  const [editLayout, setEditLayout] = useState(false)

  const PALETTE = {
    rose:   { a: '#c47880', al: '#fdf0f2', at: '#5a2830' },
    sky:    { a: '#5a7898', al: '#eef4fa', at: '#2a4060' },
    green:  { a: '#5a8a78', al: '#eef6f2', at: '#1e4838' },
    yellow: { a: '#a89a30', al: '#faf8e8', at: '#484010' },
    orchid: { a: '#8878a8', al: '#f4f0f8', at: '#382850' },
    blue:   { a: '#6888a8', al: '#eef4fa', at: '#204060' },
    violet: { a: '#987878', al: '#f8f0f0', at: '#402828' },
  }
  const dm = darkMode
  const P = PALETTE[accentColor] || PALETTE.rose
  const accent = dm ? (P.a + 'cc') : P.a
  const accentLight = dm ? (P.a + '20') : P.al
  const bg = dm ? '#0d0f14' : '#faf8f5'
  const surface = dm ? '#141720' : '#ffffff'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const muted = dm ? '#8892a4' : '#9a918a'
  const border = dm ? '#252a3a' : '#e8e2da'

  const monthKey = format(currentDate, 'yyyy-MM')
  const nextMonthKey = format(addMonths(currentDate, 1), 'yyyy-MM')

  useEffect(() => { fetchData() }, [currentDate])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  async function fetchData() {
    setLoading(true)
    const [{ data: txData }, { data: catData }, { data: profileData }, { data: assetData }, { data: budgetData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id).order('date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('categories').select('*').eq('user_id', session.user.id),
      supabase.from('profiles').select('payday, credit_payday, saving_rate_goal, salary_amount, show_credit_info, carryover_enabled').eq('id', session.user.id).single(),
      supabase.from('assets').select('*').eq('user_id', session.user.id),
      supabase.from('budgets').select('*').eq('user_id', session.user.id),
    ])
    if (txData) {
      setTransactions(txData.filter(t => t.date?.startsWith(monthKey)))
      setNextMonthCredits(txData.filter(t =>
        (t.type === 'credit' || t.type === 'deferred' || t.is_credit === true) &&
        t.billing_month?.trim() === monthKey
      ))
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
    if (budgetData) {
      const map = {}
      budgetData.forEach(b => { map[b.category] = b.amount })
      setBudgets(map)
    }
    if (profileData) {
      setProfile(profileData)
      if (profileData.hide_amounts !== undefined) setHideAmounts(!!profileData.hide_amounts)
      const today = new Date()
      const creditPayday = profileData.credit_payday || 25
      const currentMonthKey = format(today, 'yyyy-MM')
      const isPayday = today.getDate() === creditPayday
      const hasUnpaid = txData?.some(t =>
        (t.type === 'credit' || t.type === 'deferred' || t.is_credit === true) &&
        t.billing_month?.trim() === currentMonthKey && !t.is_paid
      )
      const modalShownKey = `creditPaydayModalShown_${currentMonthKey}`
      const alreadyShown = sessionStorage.getItem(modalShownKey)
      if (isPayday && hasUnpaid && !alreadyShown) {
        setShowCreditPaydayModal(true)
        sessionStorage.setItem(modalShownKey, 'true')
      }
    }
    const today2 = new Date()
    const todayDay = today2.getDate()
    const todayMonthKey = format(today2, 'yyyy-MM')
    const { data: schedules } = await supabase.from('recurring_schedules')
      .select('*').eq('user_id', session.user.id).eq('is_active', true)
    if (schedules) setRecurringSchedules(schedules)
    if (schedules && schedules.length > 0) {
      const due = schedules.filter(s => {
        if (s.payment_day > todayDay) return false
        if (s.last_paid_month === todayMonthKey) return false
        return true
      })
      const dismissedKey = `recurringDismissedIds_${todayMonthKey}`
      const dismissedIds = JSON.parse(localStorage.getItem(dismissedKey) || '[]')
      const sessionKey = `recurringModalShown_${todayMonthKey}`
      // 「閉じる」で dismiss したIDを除いた未処理のものだけ表示（セッション内1回のみ）
      const stillDue = due.filter(s => !dismissedIds.map(String).includes(String(s.id)))
      if (stillDue.length > 0 && !sessionStorage.getItem(sessionKey)) {
        setPendingRecurring(stillDue)
        setShowRecurringModal(true)
        sessionStorage.setItem(sessionKey, 'true')
      }
    }
    setLoading(false)
  }

  // クレカ・後払い支払い処理（共通）
  async function processPayment(txList) {
    const todayStr = format(new Date(), 'yyyy-MM-dd')
    const { data: cards } = await supabase.from('credit_cards').select('*').eq('user_id', session.user.id)
    const { data: allAssets } = await supabase.from('assets').select('*').eq('user_id', session.user.id)

    for (const t of txList) {
      const totalAmount = t.amount

      // 引き落とし先を決定：
      // 1. credit_cardsのbilling_asset_id
      // 2. 取引のasset_id（編集画面で直接設定した場合）
      const card = (cards || []).find(c => c.name === t.credit_card)
      const billingAssetId = card?.billing_asset_id || t.asset_id || null
      const billingAsset = billingAssetId ? allAssets?.find(a => a.id === billingAssetId) : null

      // 引き落とし先未設定の場合はカスタムモーダル表示
      if (!billingAsset) {
        setPaymentAlertModal({ memo: t.memo || t.category, date: t.date })
        return
      }

      // 口座残高を減らす
      const assetBalance = billingAsset.balance || 0
      const deduct = Math.min(assetBalance, totalAmount)
      await supabase.from('assets').update({ balance: assetBalance - deduct }).eq('id', billingAsset.id)
      const memo = `${billingAsset.name}から¥${totalAmount.toLocaleString()}引き落とし`

      // 支払い履歴をtransactionsに追加
      await supabase.from('transactions').insert({
        user_id: session.user.id,
        type: 'payment',
        amount: totalAmount,
        date: todayStr,
        category: 'クレカ支払い',
        memo,
        asset_id: billingAsset.id,
        payment_ref_ids: [t.id],
        is_paid: true,
      })

      // 元取引を支払い済みに更新
      await supabase.from('transactions').update({ is_paid: true }).eq('id', t.id)
    }
  }

  function getCatColor(name) {
    return categories.find(c => c.name === name)?.color || '#9a918a'
  }

  function getCatIcon(name) {
    return categories.find(c => c.name === name)?.icon || null
  }

  function moveWidget(id, dir) {
    setWidgetOrder(order => {
      const i = order.indexOf(id)
      const target = dir === 'up' ? i - 1 : i + 1
      if (target < 0 || target >= order.length) return order
      const next = [...order]
      ;[next[i], next[target]] = [next[target], next[i]]
      localStorage.setItem('homeWidgetOrder', JSON.stringify(next))
      return next
    })
  }

  // 振替判定
  const isTransfer = (type) => type === 'transfer_out' || type === 'transfer_in'

  // 表示用の収支（今月取引ベース）
  const income = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  // 支出：使った月ベース（paymentは除外 → 二重計上防止）
  const expense = transactions.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + t.amount, 0)
  const saving = transactions.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)

  // 総資産：全口座残高合計（資産画面と統一）
  const totalAssets = assets.reduce((s, a) => s + (a.balance || 0), 0)
  const unpaidCreditTotal = nextMonthCredits.filter(t => !t.is_paid).reduce((s, t) => s + t.amount, 0)
  // 総資産表示：口座残高合計そのまま（未払いクレカは別表示）
  const netAssets = totalAssets

  // 手元残高：include_in_balance=true の口座残高合計をそのまま使う（収支計算ではなく残高ベース）
  const balanceAssets = assets.filter(a => a.include_in_balance !== false)
  const balance = balanceAssets.reduce((s, a) => s + (a.balance || 0), 0)

  const savingRate = income > 0 ? Math.round(saving / income * 100) : 0
  const thisMonthCreditTotal = thisMonthCredits.reduce((s, t) => s + t.amount, 0)
  const savingRateGoal = profile.saving_rate_goal || 30

  const catMap = {}
  transactions.filter(t => ['expense', 'credit', 'deferred'].includes(t.type))
    .forEach(t => { catMap[t.category] = (catMap[t.category] || 0) + t.amount })
  // 登録済みカテゴリのみ表示（削除済みカテゴリは除外）
  const validCatNames = new Set(categories.filter(c => c.type === 'expense').map(c => c.name))
  const cats = Object.entries(catMap)
    .filter(([cat]) => validCatNames.size === 0 || validCatNames.has(cat))
    .sort((a, b) => b[1] - a[1]).slice(0, 5)
  // カテゴリの予算情報（budgetsテーブルから取得）
  const catBudgetMap = budgets
  // 予算超過チェック
  const overBudgetCats = cats.filter(([cat, amt]) => catBudgetMap[cat] && amt > catBudgetMap[cat])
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

  // 手元残高は口座残高合計ベースなので繰越は不要（口座残高自体が繰越込み）
  const effectiveBalance = balance

  function getAdvice() {
    if (income === 0) return { text: '収入を入力して今月の管理を始めよう！', color: muted, bg: dm ? '#1c2030' : '#f5f2ee', border }
    if (balance < 0) return { text: '⚠️ 支出が収入を超えています。使いすぎに注意！', color: '#c8553d', bg: '#fdf5f3', border: '#f5c4b3' }
    if (savingRate >= savingRateGoal) return { text: `✅ 貯金率${savingRate}%！目標${savingRateGoal}%以上達成！この調子！`, color: '#2d6a4f', bg: '#f2f9f5', border: '#a8d5b5' }
    if (expense > income * 0.6) return { text: `💡 支出が多め。残り¥${balance.toLocaleString()}。使いすぎてない？`, color: '#b8860b', bg: '#fdf9ed', border: '#f0d080' }
    return { text: `貯金率${savingRate}%。目標${savingRateGoal}%まであと¥${Math.max(0, income * savingRateGoal / 100 - saving).toLocaleString()}。`, color: '#1d4e8f', bg: '#f2f6fd', border: '#b0c8f0' }
  }
  const advice = getAdvice()

  function generateMonthlyComment() {
    const today = new Date()
    const day = today.getDate()
    const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()
    const p = day / daysInMonth
    const topCat = cats[0]
    const ratio = income > 0 ? expense / income : 0
    const projected = p > 0 ? Math.round(expense / p) : 0
    const needed = Math.max(0, Math.round(income * savingRateGoal / 100) - saving)
    const dailyBudget = daysToPayday > 0 ? Math.round(balance / daysToPayday) : 0
    if (income === 0) return { text: 'まず今月の収入を記録してみましょう。記録するだけで支出への意識が変わります。', emoji: '📝' }
    if (balance < 0) return { text: `支出が収入を¥${Math.abs(balance).toLocaleString()}超えています。${topCat ? topCat[0] + '（¥' + topCat[1].toLocaleString() + '）が最多支出です。' : '各カテゴリを見直してみてください。'}`, emoji: '⚠️' }
    if (savingRate >= savingRateGoal) {
      const annualProjection = Math.round(saving * (12 / (p || 1)))
      return { text: `貯金率${savingRate}%で目標${savingRateGoal}%をクリア！このペースを維持すると年間約¥${annualProjection.toLocaleString()}の貯蓄になります。`, emoji: '🎉' }
    }
    if (ratio > 0.75 && p < 0.75) return { text: `月の${Math.round(p * 100)}%時点で収入の${Math.round(ratio * 100)}%を使用中。残り${daysToPayday}日は1日¥${dailyBudget.toLocaleString()}以内が目安です。`, emoji: '💸' }
    if (p >= 0.8 && ratio < 0.6) return { text: `月末が近いですが収支は優秀です（支出${Math.round(ratio * 100)}%）。残高¥${balance.toLocaleString()}で月を締めくくれそうです。`, emoji: '✅' }
    if (needed > 0) return { text: `目標貯金率${savingRateGoal}%達成にはあと¥${needed.toLocaleString()}の貯金が必要です。${topCat ? '最多支出は' + topCat[0] + '（¥' + topCat[1].toLocaleString() + '）です。' : ''}`, emoji: '💡' }
    return { text: `収支バランスは良好です。残高¥${balance.toLocaleString()}のうち¥${Math.round(balance * 0.3).toLocaleString()}ほど追加で貯金に回すと、さらに安心の家計になります。`, emoji: '✨' }
  }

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

  const isSideNav = navStyle === 'side'

  return (
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : '70px', paddingLeft: isSideNav ? '62px' : '0', maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>

      {/* 引き落とし先未設定カスタムモーダル */}
      {paymentAlertModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)' }} onClick={() => setPaymentAlertModal(null)} />
          <div style={{ position: 'relative', background: dm ? '#1a1d2e' : '#fff', borderRadius: '16px', width: '100%', maxWidth: '380px', padding: '24px', zIndex: 1, boxShadow: '0 8px 32px rgba(0,0,0,0.3)' }}>
            <div style={{ fontSize: '15px', fontWeight: '600', color: dm ? '#e8eaf0' : '#1c1816', marginBottom: '12px' }}>
              引き落とし先が設定されていません
            </div>
            <div style={{ fontSize: '13px', color: dm ? '#8892a4' : '#9a918a', lineHeight: '1.7', marginBottom: '20px' }}>
              クレカ・後払いを使った月の明細で編集して引き落とし先を設定してください。
              <br /><br />
              口座・財布などが未登録の場合は先に資産管理ページで登録してください。
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button onClick={() => {
                setPaymentAlertModal(null)
                navigate('/assets')
              }} style={{ padding: '11px', background: 'transparent', border: `1px solid ${dm ? '#252a3a' : '#e8e2da'}`, borderRadius: '10px', fontSize: '13px', color: dm ? '#8892a4' : '#9a918a', cursor: 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Building2 size={14} /> 資産管理ページへ →
              </button>
              <button onClick={() => {
                const month = paymentAlertModal.date?.slice(0, 7) || format(currentDate, 'yyyy-MM')
                sessionStorage.setItem('listMonth', month)
                setPaymentAlertModal(null)
                navigate('/list')
              }} style={{ padding: '11px', background: 'transparent', border: `1px solid ${dm ? '#252a3a' : '#e8e2da'}`, borderRadius: '10px', fontSize: '13px', color: dm ? '#8892a4' : '#9a918a', cursor: 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <ClipboardList size={14} /> この取引の明細画面へ（{paymentAlertModal.date?.slice(0, 7).replace('-', '年')}月）→
              </button>
              <button onClick={() => setPaymentAlertModal(null)} style={{ padding: '11px', background: 'transparent', border: 'none', fontSize: '13px', color: dm ? '#8892a4' : '#9a918a', cursor: 'pointer' }}>
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 定期支払いモーダル（全画面） */}
      {showRecurringModal && pendingRecurring.length > 0 && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: bg, display: 'flex', flexDirection: 'column', overflowY: 'auto' }}>
          {/* ヘッダー */}
          <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '14px', flexShrink: 0 }}>
            <div style={{ width: '44px', height: '44px', borderRadius: '50%', background: accent, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: `0 2px 8px ${accent}55` }}>
              <RefreshCw size={22} color="#fff" />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '18px', fontWeight: '700', color: ink }}>今月の定期支払い</div>
              <div style={{ fontSize: '12px', color: muted, marginTop: '2px' }}>
                {pendingRecurring.length}件の支払い期限があります
              </div>
            </div>
            <button onClick={() => {
              const todayMk = format(new Date(), 'yyyy-MM')
              const dismissedKey = `recurringDismissedIds_${todayMk}`
              const existing = JSON.parse(localStorage.getItem(dismissedKey) || '[]')
              const merged = [...new Set([...existing, ...pendingRecurring.map(s => String(s.id))])]
              localStorage.setItem(dismissedKey, JSON.stringify(merged))
              sessionStorage.setItem(`recurringModalShown_${todayMk}`, 'true')
              setShowRecurringModal(false)
            }} style={{ width: '36px', height: '36px', borderRadius: '50%', background: dm ? '#252a3a' : '#f0ede8', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: muted }}>
              <X size={18} />
            </button>
          </div>

          {/* 合計カード */}
          <div style={{ margin: '16px 16px 0', background: accentLight, border: `1px solid ${accent}40`, borderRadius: '16px', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>支払い合計</div>
              <div style={{ fontSize: '26px', fontWeight: '700', color: accent, fontFamily: 'monospace' }}>-¥{pendingRecurring.reduce((s, r) => s + r.amount, 0).toLocaleString()}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>件数</div>
              <div style={{ fontSize: '22px', fontWeight: '700', color: ink }}>{pendingRecurring.length}件</div>
            </div>
          </div>

          {/* 支払いリスト */}
          <div style={{ flex: 1, padding: '16px' }}>
            <div style={{ fontSize: '11px', color: muted, fontFamily: 'monospace', letterSpacing: '0.08em', marginBottom: '10px' }}>未払い・支払い期限</div>
            {pendingRecurring.map(s => {
              const asset = assets.find(a => a.id === s.asset_id)
              return (
                <div key={s.id} style={{ background: dm ? '#1c2030' : '#fff', border: `1px solid ${border}`, borderLeft: `4px solid ${dm ? '#f87171' : '#dc2626'}`, borderRadius: '12px', padding: '14px 16px', marginBottom: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                      <AlertTriangle size={14} color={dm ? '#f87171' : '#dc2626'} />
                      <div style={{ fontSize: '14px', color: ink, fontWeight: '600' }}>{s.name}</div>
                    </div>
                    <div style={{ fontSize: '11px', color: muted }}>
                      毎月{s.payment_day}日 · {s.category}
                      {asset && <span style={{ marginLeft: '6px', color: asset.color }}>{asset.icon} {asset.name}</span>}
                      {s.credit_card && <span style={{ marginLeft: '6px', color: dm ? '#f08080' : '#c04040' }}>クレカ {s.credit_card}</span>}
                    </div>
                  </div>
                  <div style={{ fontSize: '15px', fontWeight: '700', color: dm ? '#f87171' : '#dc2626', fontFamily: 'monospace', flexShrink: 0 }}>-¥{s.amount.toLocaleString()}</div>
                </div>
              )
            })}

            {/* 今月の全スケジュール（支払い済み含む） */}
            {recurringSchedules.filter(s => !pendingRecurring.find(p => p.id === s.id)).length > 0 && (
              <>
                <div style={{ fontSize: '11px', color: muted, fontFamily: 'monospace', letterSpacing: '0.08em', marginTop: '20px', marginBottom: '10px' }}>今月の定期スケジュール</div>
                {recurringSchedules.filter(s => !pendingRecurring.find(p => p.id === s.id)).map(s => {
                  const asset = assets.find(a => a.id === s.asset_id)
                  const thisMonthKey = format(new Date(), 'yyyy-MM')
                  const isPaid = s.last_paid_month === thisMonthKey
                  return (
                    <div key={s.id} style={{ background: dm ? '#1c2030' : '#fff', border: `1px solid ${border}`, borderLeft: `4px solid ${isPaid ? (dm ? '#4ade80' : '#16a34a') : border}`, borderRadius: '12px', padding: '12px 16px', marginBottom: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', opacity: isPaid ? 0.7 : 1 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                          {isPaid
                            ? <CheckCircle2 size={14} color={dm ? '#4ade80' : '#16a34a'} />
                            : <Calendar size={14} color={muted} />
                          }
                          <div style={{ fontSize: '13px', color: ink, fontWeight: '500' }}>{s.name}</div>
                          {isPaid && <span style={{ fontSize: '10px', color: dm ? '#4ade80' : '#16a34a', background: dm ? '#1a3a2a' : '#f0fdf4', padding: '1px 6px', borderRadius: '4px', fontWeight: '600' }}>支払い済み</span>}
                        </div>
                        <div style={{ fontSize: '11px', color: muted }}>
                          毎月{s.payment_day}日 · {s.category}
                          {asset && <span style={{ marginLeft: '6px', color: asset.color }}>{asset.icon} {asset.name}</span>}
                        </div>
                      </div>
                      <div style={{ fontSize: '13px', fontWeight: '600', color: muted, fontFamily: 'monospace', flexShrink: 0 }}>-¥{s.amount.toLocaleString()}</div>
                    </div>
                  )
                })}
              </>
            )}
          </div>

          {/* フッターボタン */}
          <div style={{ padding: '16px 20px', borderTop: `1px solid ${border}`, background: dm ? '#141720' : '#fff', flexShrink: 0, display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <button onClick={async () => {
              const todayStr = format(new Date(), 'yyyy-MM-dd')
              const todayMonthKey2 = format(new Date(), 'yyyy-MM')
              for (const s of pendingRecurring) {
                const entry = { user_id: session.user.id, type: s.is_credit ? 'credit' : 'expense', amount: s.amount, date: todayStr, category: s.category, memo: s.name, is_recurring: true }
                if (s.asset_id) entry.asset_id = s.asset_id
                if (s.credit_card) { entry.credit_card = s.credit_card; entry.is_credit = true; entry.billing_month = format(addMonths(new Date(), 1), 'yyyy-MM'); entry.is_paid = false }
                await supabase.from('transactions').insert(entry)
                if (s.asset_id && !s.is_credit) {
                  const { data: asset } = await supabase.from('assets').select('balance').eq('id', s.asset_id).single()
                  if (asset) await supabase.from('assets').update({ balance: asset.balance - s.amount }).eq('id', s.asset_id)
                }
                await supabase.from('recurring_schedules').update({ last_paid_month: todayMonthKey2 }).eq('id', s.id)
              }
              setShowRecurringModal(false)
              fetchData()
            }} style={{ width: '100%', padding: '16px', background: accent, color: '#fff', border: 'none', borderRadius: '14px', fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}>
              支払った！記録する
            </button>
            <button onClick={() => {
              const todayMk = format(new Date(), 'yyyy-MM')
              const dismissedKey = `recurringDismissedIds_${todayMk}`
              const existing = JSON.parse(localStorage.getItem(dismissedKey) || '[]')
              const merged = [...new Set([...existing, ...pendingRecurring.map(s => String(s.id))])]
              localStorage.setItem(dismissedKey, JSON.stringify(merged))
              sessionStorage.setItem(`recurringModalShown_${todayMk}`, 'true')
              setShowRecurringModal(false)
            }} style={{ width: '100%', padding: '13px', background: 'transparent', color: muted, border: `1px solid ${border}`, borderRadius: '14px', fontSize: '13px', cursor: 'pointer' }}>
              今月は支払わない（閉じる）
            </button>
          </div>
        </div>
      )}

      {/* クレカ支払い日モーダル */}
      {showCreditPaydayModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)' }} />
          <div style={{ position: 'relative', background: dm ? '#1a1d2e' : '#fff', borderRadius: '20px', width: '100%', maxWidth: '420px', padding: '28px 24px 32px', zIndex: 1 }}>
            <div style={{ textAlign: 'center', marginBottom: '20px' }}>
              <div style={{ fontSize: '32px', marginBottom: '8px' }}>💳</div>
              <div style={{ fontSize: '17px', fontWeight: '600', color: ink, marginBottom: '8px' }}>クレカ支払い日です！</div>
              <div style={{ fontSize: '13px', color: muted, lineHeight: '1.6' }}>今月のクレカ未払い分を支出に計算します。</div>
              <div style={{ marginTop: '16px', padding: '14px', background: accentLight, borderRadius: '10px' }}>
                <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>今月の支払い合計</div>
                <div style={{ fontSize: '24px', fontWeight: '600', color: accent, fontFamily: 'monospace' }}>
                  -¥{nextMonthCredits.filter(t => !t.is_paid).reduce((s, t) => s + t.amount, 0).toLocaleString()}
                </div>
              </div>
            </div>
            <button onClick={async () => {
              const unpaid = nextMonthCredits.filter(t => !t.is_paid)
              if (unpaid.length > 0) {
                await processPayment(unpaid)
              }
              setShowCreditPaydayModal(false)
              fetchData()
            }} style={{ width: '100%', padding: '14px', background: accent, color: '#fff', border: 'none', borderRadius: '10px', fontSize: '14px', fontWeight: '600', cursor: 'pointer', marginBottom: '10px' }}>
              支払った！支出に計算する
            </button>
            <button onClick={() => setShowCreditPaydayModal(false)}
              style={{ width: '100%', padding: '12px', background: 'transparent', color: muted, border: `1px solid ${border}`, borderRadius: '10px', fontSize: '13px', cursor: 'pointer' }}>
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
              <div style={{ fontSize: '15px', fontWeight: '600', color: ink }}>クイック入力</div>
              <button onClick={() => setShowQuickInput(false)} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: muted }}>×</button>
            </div>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '14px' }}>
              {[{ key: 'income', label: '＋ 収入', color: dm ? '#4ade80' : '#16a34a' }, { key: 'expense', label: '－ 支出', color: dm ? '#f87171' : '#dc2626' }, { key: 'saving', label: '貯金', color: accent }].map(t => (
                <button key={t.key} onClick={() => { setQuickType(t.key); const first = categories.find(c => c.type === t.key); if (first) setQuickCategory(first.name) }} style={{
                  flex: 1, padding: '10px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer',
                  border: `1.5px solid ${quickType === t.key ? t.color : border}`,
                  background: quickType === t.key ? (dm ? t.color + '20' : t.color + '15') : surface,
                  color: quickType === t.key ? t.color : muted, fontWeight: quickType === t.key ? '600' : '400',
                }}>{t.label}</button>
              ))}
            </div>
            <div style={{ marginBottom: '12px' }}>
              <input type="number" value={quickAmount} onChange={e => setQuickAmount(e.target.value)} placeholder="金額を入力..." autoFocus
                style={{ width: '100%', padding: '12px 16px', border: `1.5px solid ${border}`, borderRadius: '10px', fontSize: '20px', fontWeight: '600', background: surface, outline: 'none', color: ink, textAlign: 'center' }} />
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
              {categories.filter(c => c.type === quickType).map(c => (
                <button key={c.id} onClick={() => setQuickCategory(c.name)} style={{
                  padding: '5px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                  border: `1px solid ${quickCategory === c.name ? c.color : border}`,
                  background: quickCategory === c.name ? c.color : surface,
                  color: quickCategory === c.name ? '#fff' : muted,
                }}>{c.name}</button>
              ))}
            </div>
            <div style={{ marginBottom: '12px' }}>
              <input type="text" value={quickMemo} onChange={e => setQuickMemo(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleQuickSubmit()} placeholder="メモ（任意）"
                style={{ width: '100%', padding: '10px 12px', border: `1px solid ${border}`, borderRadius: '8px', fontSize: '14px', background: surface, outline: 'none', color: ink }} />
            </div>
            {assets.length > 0 && (
              <div style={{ marginBottom: '12px' }}>
                <div style={{ fontSize: '11px', color: muted, marginBottom: '6px' }}>資産（任意）</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  <button onClick={() => setQuickAssetId('')} style={{ padding: '5px 10px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer', border: `1px solid ${quickAssetId === '' ? ink : border}`, background: quickAssetId === '' ? ink : surface, color: quickAssetId === '' ? bg : muted }}>未選択</button>
                  {assets.map(a => (
                    <button key={a.id} onClick={() => setQuickAssetId(a.id)} style={{ padding: '5px 10px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer', border: `1px solid ${quickAssetId === a.id ? a.color : border}`, background: quickAssetId === a.id ? a.color : surface, color: quickAssetId === a.id ? '#fff' : muted }}>{a.icon} {a.name}</button>
                  ))}
                </div>
              </div>
            )}
            <button onClick={handleQuickSubmit} disabled={quickLoading || !quickAmount} style={{ width: '100%', padding: '13px', background: accent, color: '#fff', border: 'none', borderRadius: '10px', fontSize: '14px', cursor: 'pointer', fontWeight: '600', opacity: !quickAmount ? 0.5 : 1 }}>
              {quickDone ? '✅ 追加しました！' : quickLoading ? '追加中...' : '追加する'}
            </button>
          </div>
        </div>
      )}

      {/* ヘッダー */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '16px 20px 14px' }}>

        {/* 年月 + 月ナビ */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
          <div style={{ fontSize: '20px', fontWeight: '700', color: ink }}>{format(currentDate, 'yyyy年M月', { locale: ja })}</div>
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            <button onClick={() => setCurrentDate(d => subMonths(d, 1))} style={{ background: surface, border: `1px solid ${border}`, color: muted, width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>‹</button>
            <button onClick={() => setCurrentDate(d => addMonths(d, 1))} style={{ background: surface, border: `1px solid ${border}`, color: muted, width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>›</button>
          </div>
        </div>
        {/* 残り日数バー */}
        {(() => {
          const td = new Date()
          const pd = profile.payday || 25
          const prevPay = td.getDate() >= pd
            ? new Date(td.getFullYear(), td.getMonth(), pd)
            : new Date(td.getFullYear(), td.getMonth() - 1, pd)
          const nextPay = td.getDate() >= pd
            ? new Date(td.getFullYear(), td.getMonth() + 1, pd)
            : new Date(td.getFullYear(), td.getMonth(), pd)
          const total = Math.max(1, differenceInDays(nextPay, prevPay))
          const elapsed = differenceInDays(td, prevPay)
          const pct = Math.min(100, Math.round(elapsed / total * 100))
          const urgent = daysToPayday <= 3
          return (
            <div style={{ marginBottom: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                <span style={{ fontSize: '10px', color: muted }}>給料日まで</span>
                <span style={{ fontSize: '11px', color: urgent ? (dm ? '#f87171' : '#dc2626') : accent, fontWeight: '700' }}>
                  {daysToPayday === 0 ? '🎉 今日！' : `あと${daysToPayday}日`}
                </span>
              </div>
              <div style={{ height: '7px', background: border, borderRadius: '4px', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${pct}%`, background: urgent ? (dm ? '#f87171' : '#dc2626') : accent, borderRadius: '4px', transition: 'width 0.6s ease' }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '3px' }}>
                <span style={{ fontSize: '9px', color: muted }}>前回から{elapsed}日経過 / {total}日周期</span>
                {showCredit && <span style={{ fontSize: '9px', color: muted }}>クレカ支払まで{daysToCreditPayday}日</span>}
              </div>
            </div>
          )
        })()}

        {/* 総資産 + 隠すボタン */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <div>
            <div style={{ fontSize: '10px', color: muted, marginBottom: '2px' }}>総資産</div>
            <div style={{ fontSize: '24px', fontWeight: '600', color: accent, letterSpacing: '-0.02em' }}>
              {hideAmounts ? '¥ ****' : `¥${netAssets.toLocaleString()}`}
            </div>
          </div>
          <button onClick={async () => { const v = !hideAmounts; setHideAmounts(v); await supabase.from('profiles').update({ hide_amounts: v }).eq('id', session.user.id) }}
            style={{ background: surface, border: `1px solid ${border}`, borderRadius: '20px', padding: '5px 12px', color: muted, fontSize: '11px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
            {hideAmounts ? <><Eye size={13} />表示</> : <><EyeOff size={13} />隠す</>}
          </button>
        </div>

        {/* 収入・支出・貯金 */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '10px' }}>
          {[
            { label: '収入', val: income, color: dm ? '#4ade80' : '#16a34a' },
            { label: '支出', val: expense, color: dm ? '#f87171' : '#dc2626' },
            { label: '貯金', val: saving, color: accent },
          ].map(item => (
            <div key={item.label} className={dm ? 'sc-dark-sm' : 'sc-sm'} style={{ background: surface, padding: '10px 10px' }}>
              <div style={{ fontSize: '9px', color: muted, marginBottom: '3px' }}>{item.label}</div>
              <div style={{ fontSize: '13px', fontWeight: '700', color: item.color }}>
                {hideAmounts ? '****' : `¥${item.val.toLocaleString()}`}
              </div>
            </div>
          ))}
        </div>

        {/* 資産管理へのリンク */}
        <button onClick={() => navigate('/assets')} className={dm ? 'sc-dark-sm' : 'sc-sm'} style={{
          width: '100%', padding: '10px', marginBottom: '8px',
          background: surface,
          color: accent, fontSize: '12px',
          fontWeight: '600', cursor: 'pointer', display: 'flex',
          alignItems: 'center', justifyContent: 'center', gap: '6px',
        }}>
          <Building2 size={14} /> 資産管理を確認する →
        </button>

        {/* 手元残高＋貯金率バー */}
        <div className={dm ? 'sc-dark-sm' : 'sc-sm'} style={{ background: surface, padding: '10px 14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '6px' }}>
            <span style={{ fontSize: '11px', color: muted }}>
              手元残高
              <span style={{ fontSize: '9px', color: muted, marginLeft: '4px' }}>（日常口座のみ）</span>
            </span>
            <span style={{ fontSize: '18px', fontWeight: '600', color: effectiveBalance >= 0 ? (dm ? '#4ade80' : '#16a34a') : (dm ? '#f87171' : '#dc2626') }}>
              ¥{effectiveBalance.toLocaleString()}
            </span>
          </div>
          <div style={{ height: '4px', background: border, borderRadius: '2px', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${Math.min(100, Math.round(savingRate / savingRateGoal * 100))}%`, background: accent, borderRadius: '2px', transition: 'width 0.6s ease' }} />
          </div>
          <div style={{ fontSize: '10px', color: muted, textAlign: 'right', marginTop: '4px' }}>
            貯金率 {savingRate}%（目標{savingRateGoal}%）
          </div>
        </div>
      </div>

      {/* クイック入力バー（ヘッダー直下） */}
      <div style={{ background: surface, padding: '8px 16px', borderBottom: `1px solid ${border}` }}>
        {/* 1行目：種別ボタン */}
        <div style={{ display: 'flex', gap: '6px', marginBottom: '6px' }}>
          {[{ key: 'expense', label: '支出', color: dm ? '#f87171' : '#dc2626' }, { key: 'income', label: '収入', color: dm ? '#4ade80' : '#16a34a' }, { key: 'saving', label: '貯金', color: accent }].map(t => (
            <button key={t.key} onClick={() => { setQuickType(t.key); const first = categories.find(c => c.type === t.key); if (first) setQuickCategory(first.name) }} style={{
              padding: '5px 14px', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', border: `1px solid ${quickType === t.key ? t.color : border}`,
              background: quickType === t.key ? (dm ? t.color + '20' : t.color + '15') : 'transparent',
              color: quickType === t.key ? t.color : muted, fontWeight: quickType === t.key ? '600' : '400',
            }}>{t.label}</button>
          ))}
        </div>
        {/* 2行目：金額入力＋追加＋詳細 */}
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'nowrap', minWidth: 0 }}>
          <input type="number" value={quickAmount} onChange={e => setQuickAmount(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleQuickSubmit()} placeholder="金額..."
            style={{ flex: 1, minWidth: 0, padding: '7px 10px', border: `1px solid ${border}`, borderRadius: '8px', fontSize: '13px', background: bg, color: ink, outline: 'none' }} />
          <button onClick={handleQuickSubmit} disabled={!quickAmount} style={{ background: accent, color: '#fff', border: 'none', borderRadius: '8px', padding: '7px 14px', fontSize: '13px', fontWeight: '600', cursor: 'pointer', opacity: !quickAmount ? 0.5 : 1, whiteSpace: 'nowrap', flexShrink: 0 }}>
            {quickDone ? '✅' : '追加'}
          </button>
          <button onClick={() => setShowQuickInput(true)} style={{ background: 'transparent', border: `1px solid ${border}`, borderRadius: '8px', padding: '7px 10px', fontSize: '12px', color: muted, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 }}>詳細</button>
        </div>
      </div>

      {/* 通知バナー（給料日・クレカ支払い近い） */}
      {!loading && (() => {
        const banners = []
        if (daysToPayday <= 3 && daysToPayday >= 0)
          banners.push({ key: 'pay', color: dm ? '#4ade80' : '#16a34a', bg: dm ? '#0a2a18' : '#f0fdf4', text: daysToPayday === 0 ? '🎉 今日は給料日！収入を記録しよう' : `給料日まであと${daysToPayday}日` })
        if (showCredit && daysToCreditPayday <= 3 && daysToCreditPayday >= 0)
          banners.push({ key: 'credit', color: dm ? '#f87171' : '#dc2626', bg: dm ? '#2a0a0a' : '#fff5f5', text: daysToCreditPayday === 0 ? '💳 今日はクレカ支払い日！' : `クレカ支払いまであと${daysToCreditPayday}日` })
        if (banners.length === 0) return null
        return (
          <div style={{ padding: '8px 12px 0', display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {banners.map(b => (
              <div key={b.key} className="notify-banner" style={{ background: b.bg, color: b.color }}>
                <span style={{ flex: 1 }}>{b.text}</span>
              </div>
            ))}
          </div>
        )
      })()}

      {/* Claude月次コメント */}
      {!loading && (() => {
        const c = generateMonthlyComment()
        return (
          <div style={{ padding: '10px 16px', background: surface, borderBottom: `1px solid ${border}` }}>
            <div className={dm ? 'sc-dark-sm' : 'sc-sm'} style={{ background: dm ? '#1a1730' : '#f8f5ff', padding: '11px 14px', display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
              <span style={{ fontSize: '20px', flexShrink: 0 }}>{c.emoji}</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '9px', fontFamily: 'monospace', color: dm ? '#a070e0' : '#6b46c1', fontWeight: '700', letterSpacing: '0.08em', marginBottom: '4px' }}>CLAUDE AI · 月次レポート</div>
                <div style={{ fontSize: '12px', color: ink, lineHeight: '1.65' }}>{c.text}</div>
              </div>
            </div>
          </div>
        )
      })()}

      {/* メインコンテンツ */}
      <div style={{ padding: '12px 16px' }}>
        <style>{`
          @media (min-width: 768px) {
            .home-grid { display: grid !important; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
          }
        `}</style>

        {/* レイアウト編集トグル */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '8px' }}>
          <button onClick={() => setEditLayout(v => !v)} style={{
            fontSize: '11px', color: editLayout ? accent : muted,
            background: editLayout ? accentLight : 'transparent',
            border: `1px solid ${editLayout ? accent : border}`,
            borderRadius: '20px', padding: '4px 12px', cursor: 'pointer',
          }}>
            {editLayout ? '✅ 完了' : '⠿ 並び替え'}
          </button>
        </div>

        <div className="home-grid" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>

          {/* 左カラム（並び替え可能ウィジェット） */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {widgetOrder.map((wid, idx) => {
              const reorderBtns = editLayout ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginLeft: '6px', flexShrink: 0 }}>
                  <button onClick={() => moveWidget(wid, 'up')} disabled={idx === 0}
                    style={{ background: 'none', border: `1px solid ${border}`, borderRadius: '4px', width: '22px', height: '22px', cursor: 'pointer', color: idx === 0 ? border : muted, fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>▲</button>
                  <button onClick={() => moveWidget(wid, 'down')} disabled={idx === widgetOrder.length - 1}
                    style={{ background: 'none', border: `1px solid ${border}`, borderRadius: '4px', width: '22px', height: '22px', cursor: 'pointer', color: idx === widgetOrder.length - 1 ? border : muted, fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>▼</button>
                </div>
              ) : null

              if (wid === 'credit') {
                const unpaidCredits = nextMonthCredits.filter(t => !t.is_paid)
                if (unpaidCredits.length === 0) return null
                return (
                  <div key="credit" style={{ display: 'flex', alignItems: 'stretch', gap: 0 }}>
                    <div className={dm ? 'sc-dark' : 'sc'} style={{ flex: 1, background: surface, overflow: 'hidden' }}>
                      <div onClick={() => setCollapseCredit(v => !v)} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px', borderBottom: collapseCredit ? 'none' : `1px solid ${border}`, cursor: 'pointer' }}>
                        <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: dm ? '#f08080' : '#dc2626', flexShrink: 0 }} />
                        <div style={{ fontSize: '12px', fontWeight: '600', color: dm ? '#f08080' : '#c04040' }}>今月のクレカ支払い</div>
                        <span style={{ fontSize: '12px', color: dm ? '#f08080' : '#c04040', marginLeft: 'auto', fontWeight: '600' }}>-¥{unpaidCredits.reduce((s, t) => s + t.amount, 0).toLocaleString()}</span>
                        <span style={{ fontSize: '10px', color: muted }}>{collapseCredit ? '▼' : '▲'}</span>
                      </div>
                      {!collapseCredit && unpaidCredits.map(t => (
                        <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', borderBottom: `1px solid ${border}` }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: '12px', color: ink, fontWeight: '500' }}>{t.memo || t.category}</div>
                            <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>{t.type === 'deferred' ? t.credit_card : 'クレカ'} · 先月利用分</div>
                          </div>
                          <span style={{ fontSize: '12px', fontWeight: '600', color: dm ? '#f08080' : '#c04040' }}>-¥{t.amount.toLocaleString()}</span>
                          <button onClick={async () => { await processPayment([t]); fetchData() }}
                            style={{ padding: '5px 12px', borderRadius: '6px', cursor: 'pointer', border: 'none', fontSize: '11px', fontWeight: '600', flexShrink: 0, background: dm ? '#f08080' : '#dc2626', color: '#fff' }}>支払った</button>
                        </div>
                      ))}
                    </div>
                    {reorderBtns}
                  </div>
                )
              }

              if (wid === 'recurring') {
                if (recurringSchedules.length === 0) return null
                return (
                  <div key="recurring" style={{ display: 'flex', alignItems: 'stretch', gap: 0 }}>
                    <div className={dm ? 'sc-dark' : 'sc'} style={{ flex: 1, background: surface, overflow: 'hidden' }}>
                      <div onClick={() => setCollapseRecurring(v => !v)} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px', borderBottom: collapseRecurring ? 'none' : `1px solid ${border}`, cursor: 'pointer' }}>
                        <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: accent, flexShrink: 0 }} />
                        <div style={{ fontSize: '12px', fontWeight: '600', color: accent }}>定期支払い</div>
                        <span style={{ fontSize: '12px', color: accent, marginLeft: 'auto', fontWeight: '600' }}>-¥{recurringSchedules.filter(s => {
                          const vd = currentDate; const cd = new Date(s.created_at)
                          const cmk = `${cd.getFullYear()}-${String(cd.getMonth()+1).padStart(2,'0')}`
                          const vmk = `${vd.getFullYear()}-${String(vd.getMonth()+1).padStart(2,'0')}`
                          if (vmk === cmk) return true
                          const bm = s.last_paid_month ? new Date(s.last_paid_month + '-01') : cd
                          const diff = (vd.getFullYear() - bm.getFullYear()) * 12 + (vd.getMonth() - bm.getMonth())
                          return s.payment_months <= 1 ? true : (diff > 0 && diff % s.payment_months === 0)
                        }).reduce((s, r) => s + r.amount, 0).toLocaleString()}/月</span>
                        <span style={{ fontSize: '10px', color: muted }}>{collapseRecurring ? '▼' : '▲'}</span>
                      </div>
                      {!collapseRecurring && recurringSchedules.map(s => {
                        const asset = assets.find(a => a.id === s.asset_id)
                        const vd = currentDate; const cd = new Date(s.created_at)
                        const cmk = `${cd.getFullYear()}-${String(cd.getMonth()+1).padStart(2,'0')}`
                        const vmk = `${vd.getFullYear()}-${String(vd.getMonth()+1).padStart(2,'0')}`
                        let isDue
                        if (vmk === cmk) { isDue = true }
                        else {
                          const bm = s.last_paid_month ? new Date(s.last_paid_month + '-01') : cd
                          const diff = (vd.getFullYear() - bm.getFullYear()) * 12 + (vd.getMonth() - bm.getMonth())
                          isDue = s.payment_months <= 1 ? true : (diff > 0 && diff % s.payment_months === 0)
                        }
                        return (
                          <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', borderBottom: `1px solid ${border}`, opacity: isDue ? 1 : 0.45 }}>
                            <div style={{ flex: 1 }}>
                              <div style={{ fontSize: '12px', color: ink, fontWeight: '500' }}>
                                {s.name}
                                {!isDue && <span style={{ fontSize: '10px', color: muted, marginLeft: '6px', background: dm ? '#252a3a' : '#f0ede8', padding: '1px 5px', borderRadius: '4px' }}>今月対象外</span>}
                              </div>
                              <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>
                                {s.payment_months > 1 ? `${s.payment_months}ヶ月ごと${s.payment_day}日` : `毎月${s.payment_day}日`} · {s.category}
                                {asset && <span style={{ color: asset.color, marginLeft: '4px' }}>{asset.icon} {asset.name}</span>}
                                {s.credit_card && <span style={{ color: dm ? '#f08080' : '#c04040', marginLeft: '4px' }}>💳 {s.credit_card}</span>}
                              </div>
                            </div>
                            <span style={{ fontSize: '12px', fontWeight: '600', color: isDue ? accent : muted }}>-¥{s.amount.toLocaleString()}</span>
                          </div>
                        )
                      })}
                    </div>
                    {reorderBtns}
                  </div>
                )
              }

              if (wid === 'next_credit') {
                if (!showCredit || thisMonthCreditTotal === 0) return null
                return (
                  <div key="next_credit" style={{ display: 'flex', alignItems: 'stretch', gap: 0 }}>
                    <div style={{ flex: 1 }} onClick={() => { const nextMk = format(addMonths(currentDate, 1), 'yyyy-MM'); sessionStorage.setItem('listMonth', nextMk); navigate('/list') }}>
                      <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '10px', padding: '10px 14px', display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                        <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: muted, flexShrink: 0 }} />
                        <span style={{ fontSize: '12px', color: muted, flex: 1 }}>来月の請求予定</span>
                        <span style={{ fontSize: '12px', color: accent }}>明細へ →</span>
                        <span style={{ fontSize: '13px', fontWeight: '600', color: dm ? '#f08080' : '#c04040' }}>-¥{thisMonthCreditTotal.toLocaleString()}</span>
                      </div>
                    </div>
                    {reorderBtns}
                  </div>
                )
              }

              if (wid === 'categories') {
                if (cats.length === 0) return null
                const donutData = cats.map(([cat, amt]) => ({ name: cat, value: amt, color: getCatColor(cat) }))
                return (
                  <div key="categories" style={{ display: 'flex', alignItems: 'stretch', gap: 0 }}>
                    <div className={dm ? 'sc-dark' : 'sc'} style={{ flex: 1, background: surface, overflow: 'hidden' }}>
                      <div style={{ padding: '10px 14px', borderBottom: `1px solid ${border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '11px', color: muted }}>カテゴリ別支出</span>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                          <button onClick={() => navigate('/goals')}
                            style={{ fontSize: '10px', color: accent, background: accentLight, border: `1px solid ${accent}40`, borderRadius: '6px', padding: '3px 8px', cursor: 'pointer', fontWeight: '600' }}>⚙️ 予算設定 →</button>
                          <span style={{ fontSize: '12px', fontWeight: '600', color: dm ? '#f87171' : '#dc2626' }}>¥{expense.toLocaleString()}</span>
                        </div>
                      </div>
                      {/* ドーナツチャート */}
                      <div style={{ padding: '12px 14px 4px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div style={{ width: 100, height: 100, flexShrink: 0 }}>
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie data={donutData} cx="50%" cy="50%" innerRadius={28} outerRadius={46} dataKey="value" startAngle={90} endAngle={-270} strokeWidth={0}>
                                {donutData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                              </Pie>
                              <Tooltip formatter={(v) => `¥${v.toLocaleString()}`} contentStyle={{ fontSize: '11px', background: surface, border: `1px solid ${border}`, borderRadius: '6px', color: ink }} />
                            </PieChart>
                          </ResponsiveContainer>
                        </div>
                        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          {donutData.map(d => (
                            <div key={d.name} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: d.color, flexShrink: 0 }} />
                              <span style={{ fontSize: '11px', color: ink, flex: 1 }}>
                                {getCatIcon(d.name) && <span style={{ marginRight: '3px' }}>{getCatIcon(d.name)}</span>}
                                {d.name}
                              </span>
                              <span style={{ fontSize: '10px', color: muted }}>{expense > 0 ? Math.round(d.value / expense * 100) : 0}%</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div style={{ padding: '4px 14px 10px' }}>
                        {/* 予算超過アラート */}
                        {overBudgetCats.length > 0 && (
                          <div style={{ background: dm ? 'rgba(239,68,68,0.12)' : '#fff5f5', border: `1px solid ${dm ? '#7f1d1d' : '#fca5a5'}`, borderRadius: '8px', padding: '8px 12px', marginBottom: '10px', fontSize: '12px', color: dm ? '#f87171' : '#dc2626' }}>
                            ⚠️ {overBudgetCats.map(([cat]) => cat).join('・')} が予算を超えています！
                          </div>
                        )}
                        {cats.map(([cat, amt]) => {
                          const budget = catBudgetMap[cat]
                          const isOver = budget && amt > budget
                          const barWidth = budget
                            ? Math.min(100, Math.round(amt / budget * 100))
                            : Math.round(amt / maxCat * 100)
                          const barColor = isOver ? (dm ? '#f87171' : '#dc2626') : getCatColor(cat)
                          const icon = getCatIcon(cat)
                          return (
                            <div key={cat} style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                              <div style={{ fontSize: '14px', width: '20px', textAlign: 'center', flexShrink: 0 }}>
                                {icon
                                  ? <span>{icon}</span>
                                  : <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: barColor, margin: '0 auto' }} />
                                }
                              </div>
                              <div style={{ fontSize: '12px', width: '72px', flexShrink: 0, color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cat}</div>
                              <div style={{ flex: 1 }}>
                                <div style={{ position: 'relative', height: '6px', background: border, borderRadius: '3px', overflow: 'hidden' }}>
                                  <div style={{ height: '100%', width: `${barWidth}%`, background: barColor, borderRadius: '3px', transition: 'width 0.5s ease' }} />
                                </div>
                                {budget && (
                                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '2px' }}>
                                    <span style={{ fontSize: '9px', color: isOver ? barColor : muted }}>
                                      {isOver ? `¥${(amt - budget).toLocaleString()} 超過` : `残¥${(budget - amt).toLocaleString()}`}
                                    </span>
                                    <span style={{ fontSize: '9px', color: muted }}>予算¥{budget.toLocaleString()}</span>
                                  </div>
                                )}
                              </div>
                              <div style={{ fontSize: '12px', fontWeight: '600', color: barColor, minWidth: '70px', textAlign: 'right' }}>¥{amt.toLocaleString()}</div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                    {reorderBtns}
                  </div>
                )
              }

              if (wid === 'cta') {
                return (
                  <div key="cta" style={{ display: 'flex', alignItems: 'center', gap: 0 }}>
                    <button onClick={() => navigate('/add')} style={{ flex: 1, padding: '13px', background: accent, color: '#fff', border: 'none', borderRadius: '10px', fontSize: '13px', cursor: 'pointer', fontWeight: '600' }}>
                      ＋ 詳細入力
                    </button>
                    {reorderBtns}
                  </div>
                )
              }

              return null
            })}
          </div>

          {/* 右カラム（最近の取引） */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', overflow: 'hidden' }}>
              <div style={{ padding: '10px 14px', borderBottom: `1px solid ${border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '12px', color: muted }}>最近の取引</span>
                <button onClick={() => navigate('/list')} style={{ fontSize: '12px', color: accent, background: 'none', border: 'none', cursor: 'pointer', fontWeight: '600' }}>すべて見る →</button>
              </div>
              {loading ? (
                <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {[...Array(4)].map((_, i) => (
                    <div key={i} style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                      <div className={dm ? 'sk-dark' : 'sk'} style={{ width: '8px', height: '8px', borderRadius: '50%', flexShrink: 0 }} />
                      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <div className={dm ? 'sk-dark' : 'sk'} style={{ height: '13px', width: '60%' }} />
                        <div className={dm ? 'sk-dark' : 'sk'} style={{ height: '10px', width: '40%' }} />
                      </div>
                      <div className={dm ? 'sk-dark' : 'sk'} style={{ height: '14px', width: '60px', flexShrink: 0 }} />
                    </div>
                  ))}
                </div>
              ) : transactions.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: muted, fontSize: '13px' }}>まだ記録がありません</div>
              ) : (
                <>
                  {transactions.filter(t => t.type !== 'transfer_in').slice(0, 5).map(t => {
                    const isIncome = t.type === 'income'
                    const isSaving = t.type === 'saving'
                    const isTransferTx = isTransfer(t.type)
                    const color = isTransferTx ? (dm ? '#8892a4' : '#9a918a') : isIncome ? (dm ? '#4ade80' : '#16a34a') : isSaving ? accent : (dm ? '#f87171' : '#dc2626')
                    const sign = isTransferTx ? '⇄ ' : isIncome ? '+' : '-'
                    const catIcon = getCatIcon(t.category)
                    return (
                      <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', borderBottom: `1px solid ${border}` }}>
                        <div style={{ width: '20px', textAlign: 'center', flexShrink: 0 }}>
                          {catIcon
                            ? <span style={{ fontSize: '14px' }}>{catIcon}</span>
                            : <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: getCatColor(t.category), margin: '0 auto' }} />
                          }
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: '13px', color: ink, fontWeight: '500', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.memo || t.category}</div>
                          <div style={{ fontSize: '11px', color: muted, marginTop: '2px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            <span style={{ fontFamily: 'monospace' }}>{fmtJST(t.created_at)}</span>
                            <span>{t.category}</span>
                            {t.asset_id && (() => { const a = assets.find(x => x.id === t.asset_id); return a ? <span style={{ color: a.color }}>{a.icon} {a.name}</span> : null })()}
                            {t.is_credit && <span style={{ color: dm ? '#f08080' : '#c04040' }}>クレカ</span>}
                            {t.type === 'deferred' && <span style={{ color: dm ? '#f08080' : '#c04040' }}>後払い</span>}
                            {t.is_recurring && <span style={{ color: accent }}>定期</span>}
                            {t.type === 'payment' && <span style={{ color: dm ? '#4ade80' : '#16a34a' }}>💳 引き落とし</span>}
                          </div>
                        </div>
                        <div style={{ fontSize: '14px', fontWeight: '600', color, flexShrink: 0 }}>{sign}¥{t.amount.toLocaleString()}</div>
                      </div>
                    )
                  })}
                </>
              )}
            </div>
          </div>

        </div>
      </div>
    </div>
  )
}
