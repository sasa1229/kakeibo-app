import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { format, addDays, addMonths, subMonths, differenceInDays, endOfMonth } from 'date-fns'
import { ja } from 'date-fns/locale'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import { CatIcon } from '../lib/catIcons'
import { getTheme } from '../lib/theme'
import AssetIcon from '../components/AssetIcon'
import { fmtJST } from '../lib/utils'
import { calculateCashBudgetSpending, calculateSafeToSpend, calculateSimpleBudgetPlan, resolveBudgetPeriod } from '../lib/budgetPeriods'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'
import { getUserErrorMessage } from '../lib/userError'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { offlineWriteError } from '../lib/offlinePolicy'
import { isDiscountTx } from '../lib/transactionDisplay'
import HmIcn from '../components/HmIcn'


export default function Home({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const isOnline = useOnlineStatus()
  const [currentDate, setCurrentDate] = useState(new Date())
  const [transactions, setTransactions] = useState([])
  const [allTransactions, setAllTransactions] = useState([])
  const [assets, setAssets] = useState([])
  const [nextMonthCredits, setNextMonthCredits] = useState([])
  const [thisMonthCredits, setThisMonthCredits] = useState([])
  const [categories, setCategories] = useState([])
  const [allBudgets, setAllBudgets] = useState({})
  const [profile, setProfile] = useState({ payday: 25, credit_payday: 25, saving_rate_goal: 30, salary_amount: 0, show_credit_info: true, carryover_enabled: false })
  const [loading, setLoading] = useState(true)
  const [showCreditPaydayModal, setShowCreditPaydayModal] = useState(false)
  const [showRecurringModal, setShowRecurringModal] = useState(false)
  const [pendingRecurring, setPendingRecurring] = useState([])
  const [recurringProcessing, setRecurringProcessing] = useState(false)
  const [recurringSchedules, setRecurringSchedules] = useState([])
  const [hideAmounts, setHideAmounts] = useState(false)
  const [collapseCredit, setCollapseCredit] = useState(() => localStorage.getItem('homeCollapseCredit') === 'true')
  const [collapseRecurring, setCollapseRecurring] = useState(() => localStorage.getItem('homeCollapseRecurring') === 'true')
  const [paymentAlertModal, setPaymentAlertModal] = useState(null)
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [homeBudgetMode, setHomeBudgetMode] = useState(() => localStorage.getItem('homeBudgetMode') || 'calendar')
  const widgetOrder = ['categories', 'next_credit', 'credit', 'recurring']
  const [notice, setNotice] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [homeView, setHomeView] = useState(() => localStorage.getItem('homeViewMode') || 'default')

  function changeHomeView(next) {
    setHomeView(next)
    localStorage.setItem('homeViewMode', next)
  }

  const { dm, accent: _a, accentLight, bg, surface, ink, muted, border } = getTheme(darkMode, accentColor)
  const accent = dm ? _a + 'cc' : _a

  const monthKey = format(currentDate, 'yyyy-MM')
  const nextMonthKey = format(addMonths(currentDate, 1), 'yyyy-MM')
  const currentPayday = Math.min(28, Math.max(1, Number(profile.payday) || 25))
  const cycleAnchor = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentPayday)
  const cycleStart = currentDate < cycleAnchor ? subMonths(cycleAnchor, 1) : cycleAnchor
  const budgetMode = homeBudgetMode === 'cycle' ? 'cycle' : 'calendar'
  const budgetPeriodId = budgetMode === 'cycle' ? format(cycleStart, 'yyyy-MM-dd') : monthKey
  const budgets = useMemo(
    () => resolveBudgetPeriod(allBudgets, budgetMode, budgetPeriodId),
    [allBudgets, budgetMode, budgetPeriodId],
  )

  useEffect(() => { fetchData() }, [currentDate])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  useEffect(() => { localStorage.setItem('homeCollapseCredit', collapseCredit) }, [collapseCredit])
  useEffect(() => { localStorage.setItem('homeCollapseRecurring', collapseRecurring) }, [collapseRecurring])

  useEffect(() => {
    const handler = () => setHomeBudgetMode(localStorage.getItem('homeBudgetMode') || 'calendar')
    window.addEventListener('homeBudgetModeChange', handler)
    return () => window.removeEventListener('homeBudgetModeChange', handler)
  }, [])

  async function fetchData() {
    setLoading(true)
    const [{ data: txData }, { data: catData }, { data: profileData }, { data: assetData }, { data: budgetData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id).order('date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('categories').select('*').eq('user_id', session.user.id),
      supabase.from('profiles').select('payday, credit_payday, saving_rate_goal, salary_amount, show_credit_info, carryover_enabled, avatar_emoji').eq('id', session.user.id).single(),
      supabase.from('assets').select('*').eq('user_id', session.user.id),
      supabase.from('budgets').select('*').eq('user_id', session.user.id),
    ])
    if (txData) {
      setAllTransactions(txData)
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
    if (catData) setCategories(catData)
    if (assetData) setAssets(assetData)
    if (budgetData) {
      const map = {}
      budgetData.forEach(b => { map[b.category] = b.amount })
      setAllBudgets(map)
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
    if (!isOnline) {
      const { message } = offlineWriteError('transactions')
      setNotice({ type: 'error', title: '支払い処理できませんでした', message })
      return
    }
    const todayStr = format(new Date(), 'yyyy-MM-dd')
    const { data: cards } = await supabase.from('credit_cards').select('*').eq('user_id', session.user.id)

    for (const t of txList) {
      // ポイント利用の明細は単独で精算できないため、一括支払いに任せる
      if (t.amount < 0) {
        setNotice({ type: 'error', title: '単独では支払えません', message: 'ポイント利用の明細は、同じカードの他の未払い明細とまとめて（一括支払いで）精算してください。' })
        continue
      }
      // 引き落とし先を決定：取引に直接設定されたasset_idを優先
      const card = (cards || []).find(c => c.name === t.credit_card)
      const billingAssetId = t.asset_id || card?.billing_asset_id || null

      // 毎回DBから最新残高を取得（複数件処理時の残高ズレを防ぐ）
      const { data: freshAsset } = billingAssetId
        ? await supabase.from('assets').select('*').eq('id', billingAssetId).single()
        : { data: null }
      const billingAsset = freshAsset

      // 引き落とし先未設定の場合はカスタムモーダル表示
      if (!billingAsset) {
        setPaymentAlertModal({ memo: t.memo || t.category, date: t.date })
        return
      }

      const { error } = await supabase.rpc('process_card_payment', {
        p_asset_id: billingAsset.id,
        p_transaction_ids: [t.id],
        p_date: todayStr,
      })
      if (error) throw error
    }
  }

  function handleUndoPayment(t) {
    if (!isOnline) {
      const { message } = offlineWriteError('transactions')
      setNotice({ type: 'error', title: '支払いを取り消せませんでした', message })
      return
    }
    setDialog({
      title: '支払い済みを取り消しますか？',
      message: '取り消すと、この明細は未払いに戻ります。',
      confirmLabel: '取り消す', danger: true,
      onConfirm: () => doUndoPayment(t),
    })
  }

  async function doUndoPayment(t) {
    const { error } = await supabase.rpc('undo_card_payment', { p_transaction_id: t.id })
    if (error) {
      console.error(error)
      setNotice({
        type: 'error', title: '支払いを取り消せませんでした',
        message: getUserErrorMessage(error, '支払い取消に失敗しました'),
        onRetry: () => doUndoPayment(t),
      })
      return
    }
    fetchData()
  }

  function handleBulkPay(payType) {
    if (!isOnline) {
      const { message } = offlineWriteError('transactions')
      setNotice({ type: 'error', title: '一括支払いできませんでした', message })
      return
    }
    const unpaid = nextMonthCredits.filter(t =>
      (payType === 'credit' ? t.type !== 'deferred' : t.type === 'deferred') && !t.is_paid
    )
    if (unpaid.length === 0) return
    const total = unpaid.reduce((s, t) => s + t.amount, 0)
    const label = payType === 'credit' ? 'クレカ' : '後払い'
    setDialog({
      title: `${label}を一括で支払済にしますか？`,
      message: `未払い ${unpaid.length}件・合計¥${total.toLocaleString()}`,
      confirmLabel: '支払う',
      onConfirm: () => doBulkPay(unpaid, payType),
    })
  }

  async function doBulkPay(unpaid, payType) {
    const { data: cards } = await supabase.from('credit_cards').select('*').eq('user_id', session.user.id)
    const { data: allAssets } = await supabase.from('assets').select('*').eq('user_id', session.user.id)
    const todayStr = format(new Date(), 'yyyy-MM-dd')

    const groups = {}
    const skipped = []
    for (const t of unpaid) {
      const card = (cards || []).find(c => c.name === t.credit_card)
      const billingAssetId = t.asset_id || card?.billing_asset_id || null
      const billingAsset = billingAssetId ? (allAssets || []).find(a => a.id === billingAssetId) : null
      if (!billingAsset) { skipped.push(t); continue }
      if (!groups[billingAsset.id]) groups[billingAsset.id] = { asset: billingAsset, txs: [], total: 0 }
      groups[billingAsset.id].txs.push(t)
      groups[billingAsset.id].total += t.amount
    }

    if (skipped.length > 0 && Object.keys(groups).length === 0) {
      setPaymentAlertModal({ memo: skipped[0].memo || skipped[0].category, date: skipped[0].date })
      return
    }

    const groupList = Object.values(groups)
    for (let i = 0; i < groupList.length; i++) {
      const { asset, txs } = groupList[i]
      const { error } = await supabase.rpc('process_card_payment', {
        p_asset_id: asset.id,
        p_transaction_ids: txs.map(t => t.id),
        p_date: todayStr,
      })
      if (error) {
        console.error(error)
        const remaining = groupList.slice(i).flatMap(g => g.txs)
        fetchData()
        setNotice({
          type: 'error', title: `${asset.name}から引き落とせませんでした`,
          message: getUserErrorMessage(error, 'カードの引き落としに失敗しました'),
          onRetry: () => doBulkPay(remaining, payType),
        })
        return
      }
    }

    if (skipped.length > 0) {
      setNotice({ type: 'error', title: '一部スキップされました', message: `${skipped.length}件は引き落とし先が未設定のためスキップされました` })
    }
    fetchData()
  }

  function getCatColor(name) {
    return categories.find(c => c.name === name)?.color || '#9a918a'
  }

  function getCatIcon(name) {
    return categories.find(c => c.name === name)?.icon || null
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

  const savingRate = income > 0 ? Math.round(saving / income * 100) : 0
  const thisMonthCreditTotal = thisMonthCredits.reduce((s, t) => s + t.amount, 0)
  const savingRateGoal = profile.saving_rate_goal || 30

  const budgetPeriodStart = budgetMode === 'cycle'
    ? cycleStart
    : new Date(currentDate.getFullYear(), currentDate.getMonth(), 1)
  const budgetPeriodEnd = budgetMode === 'cycle'
    ? addDays(addMonths(cycleStart, 1), -1)
    : endOfMonth(currentDate)
  const budgetPeriodStartKey = format(budgetPeriodStart, 'yyyy-MM-dd')
  const budgetPeriodEndKey = format(budgetPeriodEnd, 'yyyy-MM-dd')
  const budgetTransactions = allTransactions.filter(t =>
    t.date && t.date >= budgetPeriodStartKey && t.date <= budgetPeriodEndKey
  )
  const incomeKey = budgetMode === 'cycle' ? '__cyc_income' : '__income'
  const savingKey = budgetMode === 'cycle' ? '__cyc_saving_target' : '__saving_target'
  const cardPaymentKey = budgetMode === 'cycle' ? '__cyc_card_payment_due' : '__card_payment_due'
  const plannedIncome = budgets[incomeKey] || 0
  const savingTarget = budgets[savingKey] || 0
  const cardPaymentDue = budgets[cardPaymentKey] || 0
  const cashSpent = budgetTransactions
    .filter(t => t.type === 'expense')
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0)
  const creditSpent = budgetTransactions
    .filter(t => ['credit', 'deferred'].includes(t.type))
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0)
  const { remainingMoney: budgetRemaining } = calculateSimpleBudgetPlan({
    income: plannedIncome,
    savingTarget,
    cashSpent,
    creditSpent,
    cardPaymentDue,
  })
  const livingAssetsConfigured = allBudgets.__living_assets_configured === 1
  const livingAccountBalance = assets
    .filter(asset => livingAssetsConfigured
      ? allBudgets[`__living_asset:${asset.id}`] === 1
      : asset.include_in_balance !== false)
    .reduce((sum, asset) => sum + (Number(asset.balance) || 0), 0)
  const safeToSpend = calculateSafeToSpend(livingAccountBalance, budgetRemaining)
  const budgetIsConfigured = plannedIncome > 0
  const manualSpents = Object.fromEntries(
    categories.flatMap(c => {
      const saved = localStorage.getItem(`mspent:${budgetPeriodStartKey}:${c.name}`)
      return saved === null ? [] : [[c.name, Number(saved) || 0]]
    })
  )
  // 予算画面(BudgetSimple.jsx)・分析画面(Analysis.jsx)と同様、カテゴリ別支出には常にクレカ・後払いを含める
  const { categorySpending: catMap, totalSpent: budgetSpent } = calculateCashBudgetSpending(
    budgetTransactions,
    categories,
    manualSpents,
    true,
  )
  // 登録済みカテゴリのみ表示（削除済みカテゴリは除外）
  const validCatNames = new Set(categories.filter(c => c.type === 'expense').map(c => c.name))
  // カテゴリの予算情報（選択中のモードに対応したキーで解決）
  const catBudgetMap = Object.fromEntries(
    Object.entries(budgets).flatMap(([k, v]) => {
      if (homeBudgetMode === 'cycle') {
        return k.startsWith('__cyc:') && !k.startsWith('__cyc_') ? [[k.slice(6), v]] : []
      }
      return !k.startsWith('__') ? [[k, v]] : []
    })
  )
  const displayedCatNames = new Set([...Object.keys(catMap), ...Object.keys(catBudgetMap)])
  const cats = [...displayedCatNames]
    .filter(cat => validCatNames.size === 0 || validCatNames.has(cat))
    .map(cat => [cat, catMap[cat] || 0])
    .sort((a, b) => b[1] - a[1] || (catBudgetMap[b[0]] || 0) - (catBudgetMap[a[0]] || 0))
    .slice(0, 5)
  // 予算超過チェック
  const overBudgetCats = cats.filter(([cat, amt]) => catBudgetMap[cat] && amt > catBudgetMap[cat])
  const maxCat = cats[0]?.[1] || 1

  // 予算ひと目画面用：予算 or 支出があるカテゴリを全件（トップ5に絞らない）
  const budgetCats = [...displayedCatNames]
    .filter(cat => validCatNames.size === 0 || validCatNames.has(cat))
    .map(cat => [cat, catMap[cat] || 0])
    .filter(([cat, amt]) => amt > 0 || catBudgetMap[cat] > 0)
    .sort((a, b) => b[1] - a[1] || (catBudgetMap[b[0]] || 0) - (catBudgetMap[a[0]] || 0))
  const categoryBudgetTotal = categories
    .filter(c => c.type === 'expense')
    .reduce((s, c) => s + (catBudgetMap[c.name] || 0), 0)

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

  const balance = livingAccountBalance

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

  const isSideNav = navStyle === 'side'

  return (
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : '70px', paddingLeft: 0, maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>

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
              }} style={{ padding: '11px', background: 'transparent', border: `1px solid ${dm ? '#252a3a' : '#e8e2da'}`, borderRadius: '10px', fontSize: '13px', color: dm ? '#8892a4' : '#9a918a', cursor: 'pointer', textAlign: 'left' }}>
                <AssetIcon type="bank" size={13} color={dm ? '#8892a4' : '#9a918a'} /> 資産管理ページへ →
              </button>
              <button onClick={() => {
                const month = paymentAlertModal.date?.slice(0, 7) || format(currentDate, 'yyyy-MM')
                sessionStorage.setItem('listMonth', month)
                setPaymentAlertModal(null)
                navigate('/list')
              }} style={{ padding: '11px', background: 'transparent', border: `1px solid ${dm ? '#252a3a' : '#e8e2da'}`, borderRadius: '10px', fontSize: '13px', color: dm ? '#8892a4' : '#9a918a', cursor: 'pointer', textAlign: 'left' }}>
                この取引の明細画面へ（{paymentAlertModal.date?.slice(0, 7).replace('-', '年')}月）→
              </button>
              <button onClick={() => setPaymentAlertModal(null)} style={{ padding: '11px', background: 'transparent', border: 'none', fontSize: '13px', color: dm ? '#8892a4' : '#9a918a', cursor: 'pointer' }}>
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 定期支払いモーダル */}
      {showRecurringModal && pendingRecurring.length > 0 && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', overflowY: 'auto', padding: '16px' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)' }} />
          <div style={{ position: 'relative', background: dm ? '#1a1d2e' : '#fff', borderRadius: '20px', width: '100%', maxWidth: '420px', padding: '28px 24px 32px', zIndex: 1, boxShadow: '0 8px 32px rgba(0,0,0,0.4)', marginTop: '40px', marginBottom: '40px' }}>
            <div style={{ textAlign: 'center', marginBottom: '16px' }}>
              <div style={{ marginBottom: '8px', display: 'flex', justifyContent: 'center' }}><HmIcn type="repeat" size={36} color={accent} /></div>
              <div style={{ fontSize: '17px', fontWeight: '600', color: ink, marginBottom: '6px' }}>定期支払いの日です！</div>
              <div style={{ fontSize: '12px', color: muted }}>以下の定期支払いがあります</div>
            </div>
            <div style={{ marginBottom: '14px', maxHeight: '200px', overflowY: 'auto' }}>
              {pendingRecurring.map(s => {
                const asset = assets.find(a => a.id === s.asset_id)
                return (
                  <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: `1px solid ${border}` }}>
                    <div>
                      <div style={{ fontSize: '13px', color: ink, fontWeight: '500' }}>{s.name}</div>
                      <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>
                        {s.category}
                        {asset && <span style={{ marginLeft: '6px', color: asset.color, display: 'inline-flex', alignItems: 'center', gap: '3px' }}><AssetIcon type={asset.type} size={11} color={asset.color} />{asset.name}</span>}
                        {s.credit_card && <span style={{ marginLeft: '6px', color: '#c8553d', display: 'inline-flex', alignItems: 'center', gap: '3px' }}><HmIcn type="card" size={11} color="#c8553d" />{s.credit_card}</span>}
                      </div>
                    </div>
                    <div style={{ fontSize: '14px', fontWeight: '600', color: dm ? '#f87171' : '#dc2626' }}>-¥{s.amount.toLocaleString()}</div>
                  </div>
                )
              })}
            </div>
            <div style={{ background: accentLight, borderRadius: '10px', padding: '12px', marginBottom: '14px', textAlign: 'center' }}>
              <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>支払い合計</div>
              <div style={{ fontSize: '22px', fontWeight: '600', color: accent }}>-¥{pendingRecurring.reduce((s, r) => s + r.amount, 0).toLocaleString()}</div>
            </div>
            <button disabled={recurringProcessing} onClick={async () => {
              if (recurringProcessing) return
              setRecurringProcessing(true)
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
              setRecurringProcessing(false)
              setShowRecurringModal(false)
              fetchData()
            }} style={{ width: '100%', padding: '14px', background: accent, color: '#fff', border: 'none', borderRadius: '10px', fontSize: '14px', fontWeight: '600', cursor: recurringProcessing ? 'not-allowed' : 'pointer', marginBottom: '10px', opacity: recurringProcessing ? 0.7 : 1 }}>
              {recurringProcessing ? '処理中...' : '支払った！記録する'}
            </button>
            <button onClick={() => {
              const todayMk = format(new Date(), 'yyyy-MM')
              const dismissedKey = `recurringDismissedIds_${todayMk}`
              const existing = JSON.parse(localStorage.getItem(dismissedKey) || '[]')
              const merged = [...new Set([...existing, ...pendingRecurring.map(s => String(s.id))])]
              localStorage.setItem(dismissedKey, JSON.stringify(merged))
              sessionStorage.setItem(`recurringModalShown_${todayMk}`, 'true')
              setShowRecurringModal(false)
            }}
              style={{ width: '100%', padding: '12px', background: 'transparent', color: muted, border: `1px solid ${border}`, borderRadius: '10px', fontSize: '13px', cursor: 'pointer' }}>
              閉じる（今月は支払わない）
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
              <div style={{ marginBottom: '8px', display: 'flex', justifyContent: 'center' }}><HmIcn type="card" size={36} color={accent} /></div>
              <div style={{ fontSize: '17px', fontWeight: '600', color: ink, marginBottom: '8px' }}>クレカ支払い日です！</div>
              <div style={{ fontSize: '13px', color: muted, lineHeight: '1.6' }}>今月のクレカ未払い分を支出に計算します。</div>
              <div style={{ marginTop: '16px', padding: '14px', background: accentLight, borderRadius: '10px' }}>
                <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>今月の支払い合計</div>
                <div style={{ fontSize: '24px', fontWeight: '600', color: accent }}>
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

      {/* ヘッダー */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '12px 16px 16px' }}>

        {/* 年月ナビ + 隠すボタン */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button onClick={() => setCurrentDate(d => subMonths(d, 1))} style={{ background: surface, border: `1px solid ${border}`, color: muted, width: '28px', height: '28px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>‹</button>
            <div style={{ fontSize: '16px', fontWeight: '700', color: ink }}>{format(currentDate, 'yyyy年M月', { locale: ja })}</div>
            <button onClick={() => setCurrentDate(d => addMonths(d, 1))} style={{ background: surface, border: `1px solid ${border}`, color: muted, width: '28px', height: '28px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>›</button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button onClick={async () => { const v = !hideAmounts; setHideAmounts(v); await supabase.from('profiles').update({ hide_amounts: v }).eq('id', session.user.id) }}
              style={{ background: surface, border: `1px solid ${border}`, borderRadius: '20px', padding: '5px 12px', color: muted, fontSize: '11px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <HmIcn type={hideAmounts ? 'eye' : 'eye-off'} size={12} color={muted} /> {hideAmounts ? '表示' : '隠す'}
            </button>
            {(() => {
              const av = profile.avatar_emoji
              const isImg = av?.startsWith('data:')
              const isEmoji = av && !isImg
              return (
                <button onClick={() => navigate('/profile')} style={{
                  background: isImg ? 'transparent' : accentLight,
                  border: `1.5px solid ${accent}55`,
                  borderRadius: '50%', width: '34px', height: '34px',
                  cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                  flexShrink: 0, overflow: 'hidden', padding: 0,
                }}>
                  {isImg
                    ? <img src={av} alt="avatar" style={{ width: '34px', height: '34px', objectFit: 'cover', borderRadius: '50%' }} />
                    : isEmoji
                      ? <span style={{ fontSize: '18px', lineHeight: 1 }}>{av}</span>
                      : <HmIcn type="person" size={16} color={accent} />
                  }
                </button>
              )
            })()}
          </div>
        </div>

        {/* PC: 2列 / スマホ: 1列 */}
        <div className="home-header-body" style={{ display: 'flex', flexDirection: 'column' }}>

          {/* 左：今使えるお金 + 総資産 */}
          <div className="home-hdr-left">
            <div style={{ textAlign: 'center', marginBottom: '10px' }}>
              <div style={{ fontSize: '12px', color: muted, marginBottom: '4px' }}>今使えるお金</div>
              <div style={{ fontSize: '34px', fontWeight: '700', color: accent, letterSpacing: '-0.03em', lineHeight: 1 }}>
                {hideAmounts ? '¥ ****' : budgetIsConfigured ? `¥${safeToSpend.toLocaleString()}` : '未設定'}
              </div>
              {!budgetIsConfigured && (
                <button onClick={() => navigate('/budget')} style={{ marginTop: '8px', background: 'none', border: 'none', color: accent, fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}>予算を設定する →</button>
              )}
            </div>
            <div style={{ textAlign: 'center', marginBottom: '8px' }}>
              {budgetIsConfigured && <div style={{ fontSize: '11px', color: muted, lineHeight: 1.7 }}>
                予算の残り ¥{budgetRemaining.toLocaleString()} ／ 選んだ口座 ¥{livingAccountBalance.toLocaleString()}<br />
                <span>少ないほうを表示しています</span>
              </div>}
              <div style={{ fontSize: '11px', color: muted, marginTop: '5px' }}>
                総資産 {hideAmounts ? '¥ ****' : `¥${netAssets.toLocaleString()}`}
              </div>
            </div>
          </div>

          {/* 右：収入/支出/貯金 + 給料日バー */}
          <div className="home-hdr-right">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '10px' }}>
              {[
                { label: '収入', val: income, color: dm ? '#4ade80' : '#16a34a' },
                { label: '支出', val: expense, color: dm ? '#f87171' : '#dc2626' },
                { label: '貯金', val: saving, color: accent },
              ].map(item => (
                <div key={item.label} style={{ background: surface, borderRadius: '10px', padding: '8px 10px', border: dm ? `1px solid ${border}` : 'none', boxShadow: dm ? 'none' : '0 1px 6px rgba(0,0,0,0.07)' }}>
                  <div style={{ fontSize: '11px', color: muted, marginBottom: '3px' }}>{item.label}</div>
                  <div style={{ fontSize: '15px', fontWeight: '600', color: item.color }}>
                    {hideAmounts ? '****' : `¥${item.val.toLocaleString()}`}
                  </div>
                </div>
              ))}
            </div>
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
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                    <span style={{ fontSize: '12px', color: muted }}>給料日まで{showCredit ? ` · クレカ支払まで${daysToCreditPayday}日` : ''}</span>
                    <span style={{ fontSize: '13px', color: urgent ? (dm ? '#f87171' : '#dc2626') : accent, fontWeight: '700' }}>
                      {daysToPayday === 0 ? '今日！' : `あと${daysToPayday}日`}
                    </span>
                  </div>
                  <div style={{ height: '5px', background: border, borderRadius: '3px', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${pct}%`, background: urgent ? (dm ? '#f87171' : '#dc2626') : accent, borderRadius: '3px', transition: 'width 0.6s ease' }} />
                  </div>
                </div>
              )
            })()}
          </div>

        </div>
      </div>

      {/* メインコンテンツ */}
      <div style={{ padding: '12px 16px' }}>
        <style>{`
          @media (min-width: 768px) {
            .home-grid { display: grid !important; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
            .home-header-body { flex-direction: row !important; gap: 32px; align-items: center; }
            .home-hdr-left { flex: 1; }
            .home-hdr-right { flex: 1; }
            .recurring-left { display: none !important; }
          }
          @media (max-width: 767px) {
            .recurring-right { display: none !important; }
          }
        `}</style>

        {/* よく使う操作 */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '10px' }}>
          {[
            { label: '支出を追加', color: dm ? '#f87171' : '#dc2626', type: 'expense', icon: '－' },
            { label: '収入を追加', color: dm ? '#4ade80' : '#16a34a', type: 'income', icon: '＋' },
          ].map(action => (
            <button key={action.type} onClick={() => {
              sessionStorage.setItem('quickAddType', action.type)
              navigate('/add')
            }} style={{
              padding: '10px 6px', borderRadius: '10px', cursor: 'pointer',
              background: surface, border: `1px solid ${border}`, color: action.color,
              fontSize: '12px', fontWeight: '600', display: 'flex',
              alignItems: 'center', justifyContent: 'center', gap: '5px',
            }}>
              <span style={{ fontSize: '17px', lineHeight: 1 }}>{action.icon}</span>{action.label}
            </button>
          ))}
          <button onClick={() => navigate('/list')} style={{
            padding: '10px 6px', borderRadius: '10px', cursor: 'pointer',
            background: surface, border: `1px solid ${border}`, color: accent,
            fontSize: '12px', fontWeight: '600', display: 'flex',
            alignItems: 'center', justifyContent: 'center', gap: '5px',
          }}>
            <HmIcn type="list" size={14} color={accent} />明細を見る
          </button>
        </div>

        {/* ホーム画面切り替え：いつもの画面 / 予算ひと目 */}
        <div style={{ display: 'flex', background: surface, border: `1px solid ${border}`, borderRadius: '10px', padding: '3px', marginBottom: '12px' }}>
          {[
            { key: 'default', label: 'いつもの画面' },
            { key: 'budget', label: '予算ひと目' },
          ].map(opt => (
            <button key={opt.key} onClick={() => changeHomeView(opt.key)} style={{
              flex: 1, padding: '8px', border: 'none', borderRadius: '7px', cursor: 'pointer',
              background: homeView === opt.key ? accent : 'transparent',
              color: homeView === opt.key ? '#fff' : muted,
              fontSize: '12px', fontWeight: homeView === opt.key ? '700' : '500',
            }}>{opt.label}</button>
          ))}
        </div>

        {homeView === 'budget' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {/* 合計予算 */}
            <div style={{ background: surface, border: dm ? `1px solid ${border}` : 'none', boxShadow: dm ? 'none' : '0 1px 6px rgba(0,0,0,0.07)', borderRadius: '12px', padding: '14px 16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '12px', color: muted }}>合計予算（{homeBudgetMode === 'cycle' ? '給料日サイクル' : '今月'}）</span>
                <button onClick={() => navigate('/budget')} style={{ fontSize: '10px', color: accent, background: accentLight, border: `1px solid ${accent}40`, borderRadius: '6px', padding: '3px 8px', cursor: 'pointer', fontWeight: '600' }}>予算を編集 →</button>
              </div>
              {categoryBudgetTotal > 0 ? (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '6px' }}>
                    <span style={{ fontSize: '22px', fontWeight: '700', color: budgetSpent > categoryBudgetTotal ? (dm ? '#f87171' : '#dc2626') : ink }}>
                      {hideAmounts ? '¥ ****' : `¥${budgetSpent.toLocaleString()}`}
                    </span>
                    <span style={{ fontSize: '12px', color: muted }}>
                      / ¥{categoryBudgetTotal.toLocaleString()}
                    </span>
                  </div>
                  <div style={{ height: '8px', background: border, borderRadius: '4px', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${Math.min(100, Math.round(budgetSpent / categoryBudgetTotal * 100))}%`, background: budgetSpent > categoryBudgetTotal ? (dm ? '#f87171' : '#dc2626') : accent, borderRadius: '4px', transition: 'width 0.5s ease' }} />
                  </div>
                  <div style={{ fontSize: '11px', color: budgetSpent > categoryBudgetTotal ? (dm ? '#f87171' : '#dc2626') : muted, marginTop: '5px' }}>
                    {budgetSpent > categoryBudgetTotal
                      ? `¥${(budgetSpent - categoryBudgetTotal).toLocaleString()} 予算オーバー`
                      : `残り ¥${(categoryBudgetTotal - budgetSpent).toLocaleString()}`}
                  </div>
                </>
              ) : (
                <div style={{ fontSize: '12px', color: muted, textAlign: 'center', padding: '8px 0' }}>
                  カテゴリ予算が未設定です。
                  <button onClick={() => navigate('/budget')} style={{ marginLeft: '4px', background: 'none', border: 'none', color: accent, fontWeight: '600', cursor: 'pointer', fontSize: '12px' }}>設定する →</button>
                </div>
              )}
            </div>

            {/* カテゴリ別予算 */}
            <div style={{ background: surface, border: dm ? `1px solid ${border}` : 'none', boxShadow: dm ? 'none' : '0 1px 6px rgba(0,0,0,0.07)', borderRadius: '12px', overflow: 'hidden' }}>
              <div style={{ padding: '10px 14px', borderBottom: `1px solid ${border}` }}>
                <span style={{ fontSize: '12px', color: muted }}>カテゴリ別予算</span>
              </div>
              <div style={{ padding: '12px 14px' }}>
                {budgetCats.length === 0 ? (
                  <div style={{ fontSize: '12px', color: muted, textAlign: 'center', padding: '12px 0' }}>まだデータがありません</div>
                ) : budgetCats.map(([cat, amt]) => {
                  const budget = catBudgetMap[cat]
                  const isOver = budget && amt > budget
                  const barWidth = budget ? Math.min(100, Math.round(amt / budget * 100)) : 0
                  const barColor = isOver ? (dm ? '#f87171' : '#dc2626') : getCatColor(cat)
                  const icon = getCatIcon(cat)
                  return (
                    <div key={cat} style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                      <div style={{ width: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        {icon
                          ? <CatIcon id={icon} size={14} color={barColor} />
                          : <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: barColor }} />}
                      </div>
                      <div style={{ fontSize: '12px', width: '72px', flexShrink: 0, color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cat}</div>
                      <div style={{ flex: 1 }}>
                        <div style={{ position: 'relative', height: '6px', background: border, borderRadius: '3px', overflow: 'hidden' }}>
                          {budget ? <div style={{ height: '100%', width: `${barWidth}%`, background: barColor, borderRadius: '3px', transition: 'width 0.5s ease' }} /> : null}
                        </div>
                        {budget ? (
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '2px' }}>
                            <span style={{ fontSize: '10px', color: isOver ? barColor : muted }}>
                              {isOver ? `¥${(amt - budget).toLocaleString()} 超過` : `残¥${(budget - amt).toLocaleString()}`}
                            </span>
                            <span style={{ fontSize: '10px', color: muted }}>予算¥{budget.toLocaleString()}</span>
                          </div>
                        ) : (
                          <div style={{ fontSize: '10px', color: muted, marginTop: '2px' }}>予算未設定</div>
                        )}
                      </div>
                      <div style={{ fontSize: '12px', fontWeight: '600', color: barColor, minWidth: '70px', textAlign: 'right' }}>¥{amt.toLocaleString()}</div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        ) : (
        <div className="home-grid" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>

          {/* 左カラム（並び替え可能ウィジェット） */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {widgetOrder.map(wid => {
              const reorderBtns = null

              if (wid === 'credit') {
                if (nextMonthCredits.length === 0) return null
                const unpaidCredits = nextMonthCredits.filter(t => !t.is_paid)
                const creditItems = unpaidCredits.filter(t => t.type !== 'deferred')
                const deferredItems = unpaidCredits.filter(t => t.type === 'deferred')
                const creditTotal = creditItems.reduce((s, t) => s + t.amount, 0)
                const deferredTotal = deferredItems.reduce((s, t) => s + t.amount, 0)
                const totalUnpaid = unpaidCredits.reduce((s, t) => s + t.amount, 0)
                const redC = dm ? '#f08080' : '#c04040'
                const greenC = dm ? '#4ade80' : '#16a34a'
                const redBg = dm ? 'rgba(220,38,38,0.18)' : '#fee2e2'
                const yelC = dm ? '#fbbf24' : '#b45309'
                const yelBg = dm ? 'rgba(234,179,8,0.15)' : '#fef3c7'
                return (
                  <div key="credit" style={{ display: 'flex', alignItems: 'stretch', gap: 0 }}>
                    <div style={{ flex: 1, background: surface, border: dm ? `1px solid ${border}` : 'none', boxShadow: dm ? 'none' : '0 1px 6px rgba(0,0,0,0.07)', borderRadius: '12px', overflow: 'hidden' }}>

                      {/* ヘッダー */}
                      <div onClick={() => setCollapseCredit(v => !v)} style={{ padding: '10px 14px', borderBottom: `1px solid ${border}`, cursor: 'pointer' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: collapseCredit ? 0 : '7px' }}>
                          <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: redC, flexShrink: 0 }} />
                          <div style={{ fontSize: '13px', fontWeight: '600', color: redC }}>今月の請求</div>
                          <span style={{ fontSize: '14px', color: redC, marginLeft: 'auto', fontWeight: '700' }}>-¥{totalUnpaid.toLocaleString()}</span>
                          <span style={{ fontSize: '10px', color: muted }}>{collapseCredit ? '▼' : '▲'}</span>
                        </div>
                        {!collapseCredit && (
                          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                            {creditItems.length > 0 && (
                              <span style={{ fontSize: '11px', background: redBg, color: redC, padding: '2px 10px', borderRadius: '20px', fontWeight: '600', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                <HmIcn type="card" size={11} color={redC} /> クレカ ¥{creditTotal.toLocaleString()}
                              </span>
                            )}
                            {deferredItems.length > 0 && (
                              <span style={{ fontSize: '11px', background: yelBg, color: yelC, padding: '2px 10px', borderRadius: '20px', fontWeight: '600', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                <HmIcn type="clock" size={11} color={yelC} /> 後払い ¥{deferredTotal.toLocaleString()}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* 一括支払いボタン（折りたたみ時も常に表示） */}
                      {(creditItems.length > 0 || deferredItems.length > 0) && (
                        <div style={{ padding: '8px 14px', borderBottom: collapseCredit ? 'none' : `1px solid ${border}`, display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          {creditItems.length > 0 && (
                            <button onClick={() => handleBulkPay('credit')} style={{
                              padding: '6px 13px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                              background: redC, border: 'none', color: '#fff', fontWeight: '600',
                              display: 'inline-flex', alignItems: 'center', gap: '5px',
                            }}>
                              <HmIcn type="card" size={12} color="#fff" />
                              クレカ ¥{creditTotal.toLocaleString()} 一括
                            </button>
                          )}
                          {deferredItems.length > 0 && (
                            <button onClick={() => handleBulkPay('deferred')} style={{
                              padding: '6px 13px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                              background: yelC, border: 'none', color: '#fff', fontWeight: '600',
                              display: 'inline-flex', alignItems: 'center', gap: '5px',
                            }}>
                              <HmIcn type="clock" size={12} color="#fff" />
                              後払い ¥{deferredTotal.toLocaleString()} 一括
                            </button>
                          )}
                        </div>
                      )}

                      {/* 明細行（未払い＋支払済） */}
                      {!collapseCredit && nextMonthCredits.map(t => {
                        const isDeferred = t.type === 'deferred'
                        const isPaid = t.is_paid
                        const badgeC = isDeferred ? yelC : redC
                        const badgeBg = isDeferred ? yelBg : redBg
                        return (
                          <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', borderBottom: `1px solid ${border}`, opacity: isPaid ? 0.5 : 1 }}>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px', flexWrap: 'wrap' }}>
                                <span style={{ fontSize: '10px', background: badgeBg, color: badgeC, padding: '2px 8px', borderRadius: '10px', fontWeight: '700', flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                  <HmIcn type={isDeferred ? 'clock' : 'card'} size={10} color={badgeC} />
                                  {isDeferred ? '後払い' : 'クレカ'}
                                </span>
                                {isPaid && (
                                  <span style={{ fontSize: '10px', background: dm ? 'rgba(74,222,128,0.15)' : '#f0fdf4', color: dm ? '#4ade80' : '#16a34a', padding: '2px 7px', borderRadius: '10px', fontWeight: '600', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                    <HmIcn type="check" size={10} color={dm ? '#4ade80' : '#16a34a'} /> 支払済
                                  </span>
                                )}
                                {t.credit_card && (
                                  <span style={{ fontSize: '11px', color: muted, fontWeight: '500' }}>{t.credit_card}</span>
                                )}
                              </div>
                              <div style={{ fontSize: '13px', color: ink, fontWeight: '500', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: isPaid ? 'line-through' : 'none' }}>{t.memo || t.category}</div>
                              <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>{t.category} · {t.date}</div>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '5px', flexShrink: 0 }}>
                              <span style={{ fontSize: '13px', fontWeight: '700', color: isPaid ? muted : (t.amount < 0 ? greenC : redC) }}>{t.amount < 0 ? '+' : '-'}¥{Math.abs(t.amount).toLocaleString()}</span>
                              {isPaid ? (
                                <button onClick={() => handleUndoPayment(t)}
                                  style={{ padding: '4px 10px', borderRadius: '6px', cursor: 'pointer', border: `1px solid ${border}`, fontSize: '11px', fontWeight: '600', background: 'none', color: muted }}>戻す</button>
                              ) : (
                                <button onClick={async () => { await processPayment([t]); fetchData() }}
                                  style={{ padding: '4px 10px', borderRadius: '6px', cursor: 'pointer', border: 'none', fontSize: '11px', fontWeight: '600', background: redC, color: '#fff' }}>支払った</button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                    {reorderBtns}
                  </div>
                )
              }

              if (wid === 'recurring') {
                if (recurringSchedules.length === 0) return null
                return (
                  <div key="recurring" className="recurring-left" style={{ display: 'flex', alignItems: 'stretch', gap: 0 }}>
                    <div style={{ flex: 1, background: surface, border: dm ? `1px solid ${border}` : 'none', boxShadow: dm ? 'none' : '0 1px 6px rgba(0,0,0,0.07)', borderRadius: '12px', overflow: 'hidden' }}>
                      <div onClick={() => setCollapseRecurring(v => !v)} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px', borderBottom: collapseRecurring ? 'none' : `1px solid ${border}`, cursor: 'pointer' }}>
                        <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: accent, flexShrink: 0 }} />
                        <div style={{ fontSize: '13px', fontWeight: '600', color: accent }}>定期支払い</div>
                        <span style={{ fontSize: '13px', color: accent, marginLeft: 'auto', fontWeight: '600' }}>-¥{recurringSchedules.filter(s => {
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
                              <div style={{ fontSize: '13px', color: ink, fontWeight: '500' }}>
                                {s.name}
                                {!isDue && <span style={{ fontSize: '11px', color: muted, marginLeft: '6px', background: dm ? '#252a3a' : '#f0ede8', padding: '1px 5px', borderRadius: '4px' }}>今月対象外</span>}
                              </div>
                              <div style={{ fontSize: '12px', color: muted, marginTop: '2px' }}>
                                {s.payment_months > 1 ? `${s.payment_months}ヶ月ごと${s.payment_day}日` : `毎月${s.payment_day}日`} · {s.category}
                                {asset && <span style={{ color: asset.color, marginLeft: '4px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}><AssetIcon type={asset.type} size={11} color={asset.color} />{asset.name}</span>}
                                {s.credit_card && <span style={{ color: dm ? '#f08080' : '#c04040', marginLeft: '4px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}><HmIcn type="card" size={11} color={dm ? '#f08080' : '#c04040'} />{s.credit_card}</span>}
                              </div>
                            </div>
                            <span style={{ fontSize: '13px', fontWeight: '600', color: isDue ? accent : muted }}>-¥{s.amount.toLocaleString()}</span>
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
                const nextCreditItems = thisMonthCredits.filter(t => t.type !== 'deferred')
                const nextDeferredItems = thisMonthCredits.filter(t => t.type === 'deferred')
                const nextCreditTotal = nextCreditItems.reduce((s, t) => s + t.amount, 0)
                const nextDeferredTotal = nextDeferredItems.reduce((s, t) => s + t.amount, 0)
                const redC2 = dm ? '#f08080' : '#c04040'
                const yelC2 = dm ? '#fbbf24' : '#b45309'
                const redBg2 = dm ? 'rgba(220,38,38,0.18)' : '#fee2e2'
                const yelBg2 = dm ? 'rgba(234,179,8,0.15)' : '#fef3c7'
                return (
                  <div key="next_credit" style={{ display: 'flex', alignItems: 'stretch', gap: 0 }}>
                    <div style={{ flex: 1, background: surface, border: dm ? `1px solid ${border}` : 'none', boxShadow: dm ? 'none' : '0 1px 6px rgba(0,0,0,0.07)', borderRadius: '10px', padding: '10px 14px', cursor: 'pointer' }}
                      onClick={() => { const nextMk = format(addMonths(currentDate, 1), 'yyyy-MM'); sessionStorage.setItem('listMonth', nextMk); navigate('/list') }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '7px' }}>
                        <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: muted, flexShrink: 0 }} />
                        <span style={{ fontSize: '12px', color: muted, flex: 1 }}>来月の請求予定</span>
                        <span style={{ fontSize: '12px', color: accent }}>明細へ →</span>
                        <span style={{ fontSize: '13px', fontWeight: '700', color: redC2 }}>-¥{thisMonthCreditTotal.toLocaleString()}</span>
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {nextCreditItems.length > 0 && (
                          <span style={{ fontSize: '11px', background: redBg2, color: redC2, padding: '2px 10px', borderRadius: '20px', fontWeight: '600', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <HmIcn type="card" size={11} color={redC2} /> クレカ ¥{nextCreditTotal.toLocaleString()}
                          </span>
                        )}
                        {nextDeferredItems.length > 0 && (
                          <span style={{ fontSize: '11px', background: yelBg2, color: yelC2, padding: '2px 10px', borderRadius: '20px', fontWeight: '600', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <HmIcn type="clock" size={11} color={yelC2} /> 後払い ¥{nextDeferredTotal.toLocaleString()}
                          </span>
                        )}
                      </div>
                    </div>
                    {reorderBtns}
                  </div>
                )
              }

              if (wid === 'categories') {
                if (cats.length === 0) return null
                const donutData = cats.filter(([, amt]) => amt > 0).map(([cat, amt]) => ({ name: cat, value: amt, color: getCatColor(cat) }))
                return (
                  <div key="categories" style={{ display: 'flex', alignItems: 'stretch', gap: 0 }}>
                    <div style={{ flex: 1, background: surface, border: dm ? `1px solid ${border}` : 'none', boxShadow: dm ? 'none' : '0 1px 6px rgba(0,0,0,0.07)', borderRadius: '12px', overflow: 'hidden' }}>
                      <div style={{ padding: '10px 14px', borderBottom: `1px solid ${border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '11px', color: muted }}>カテゴリ別支出</span>
                          <span style={{ fontSize: '10px', color: muted, background: dm ? '#252a3a' : '#f0ede8', padding: '1px 6px', borderRadius: '4px', whiteSpace: 'nowrap', flexShrink: 0 }}>
                            {homeBudgetMode === 'cycle' ? '給料日' : '月'}予算
                          </span>
                          <span style={{ fontSize: '10px', color: muted }}>
                            クレカ・後払い含む
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                          <button onClick={() => navigate('/budget')}
                            style={{ fontSize: '10px', color: accent, background: accentLight, border: `1px solid ${accent}40`, borderRadius: '6px', padding: '3px 8px', cursor: 'pointer', fontWeight: '600', display: 'inline-flex', alignItems: 'center', gap: '4px' }}><HmIcn type="gear" size={10} color={accent} /> 予算設定 →</button>
                          <span style={{ fontSize: '12px', fontWeight: '600', color: dm ? '#f87171' : '#dc2626' }}>¥{budgetSpent.toLocaleString()}</span>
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
                              <span style={{ fontSize: '11px', color: ink, flex: 1, display: 'flex', alignItems: 'center', gap: '3px' }}>
                                {getCatIcon(d.name) && <CatIcon id={getCatIcon(d.name)} size={11} color={d.color} />}
                                {d.name}
                              </span>
                              <span style={{ fontSize: '10px', color: muted }}>{budgetSpent > 0 ? Math.round(d.value / budgetSpent * 100) : 0}%</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div style={{ padding: '4px 14px 10px' }}>
                        {/* 予算超過アラート */}
                        {overBudgetCats.length > 0 && (
                          <div style={{ background: dm ? 'rgba(239,68,68,0.12)' : '#fff5f5', border: `1px solid ${dm ? '#7f1d1d' : '#fca5a5'}`, borderRadius: '8px', padding: '8px 12px', marginBottom: '10px', fontSize: '12px', color: dm ? '#f87171' : '#dc2626', display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                            {overBudgetCats.map(([cat]) => cat).join('・')} が予算を超えています！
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
                              <div style={{ width: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                {icon
                                  ? <CatIcon id={icon} size={14} color={barColor} />
                                  : <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: barColor }} />
                                }
                              </div>
                              <div style={{ fontSize: '12px', width: '72px', flexShrink: 0, color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cat}</div>
                              <div style={{ flex: 1 }}>
                                <div style={{ position: 'relative', height: '6px', background: border, borderRadius: '3px', overflow: 'hidden' }}>
                                  <div style={{ height: '100%', width: `${barWidth}%`, background: barColor, borderRadius: '3px', transition: 'width 0.5s ease' }} />
                                </div>
                                {budget && (
                                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '2px' }}>
                                    <span style={{ fontSize: '10px', color: isOver ? barColor : muted }}>
                                      {isOver ? `¥${(amt - budget).toLocaleString()} 超過` : `残¥${(budget - amt).toLocaleString()}`}
                                    </span>
                                    <span style={{ fontSize: '10px', color: muted }}>予算¥{budget.toLocaleString()}</span>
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

              return null
            })}
          </div>

          {/* 右カラム（最近の取引＋定期支払い） */}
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
                    const isDiscount = isDiscountTx(t)
                    const color = isTransferTx ? (dm ? '#8892a4' : '#9a918a') : (isIncome || isDiscount) ? (dm ? '#4ade80' : '#16a34a') : isSaving ? accent : (dm ? '#f87171' : '#dc2626')
                    const sign = isTransferTx ? '⇄ ' : (isIncome || isDiscount) ? '+' : '-'
                    const catIcon = getCatIcon(t.category)
                    return (
                      <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', borderBottom: `1px solid ${border}` }}>
                        <div style={{ width: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          {catIcon
                            ? <CatIcon id={catIcon} size={14} color={getCatColor(t.category)} />
                            : <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: getCatColor(t.category) }} />
                          }
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: '13px', color: ink, fontWeight: '500', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.memo || t.category}</div>
                          <div style={{ fontSize: '11px', color: muted, marginTop: '2px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            <span>{fmtJST(t.created_at)}</span>
                            <span>{t.category}</span>
                            {t.asset_id && (() => { const a = assets.find(x => x.id === t.asset_id); return a ? <span style={{ color: a.color, display: 'inline-flex', alignItems: 'center', gap: '3px' }}><AssetIcon type={a.type} size={11} color={a.color} />{a.name}</span> : null })()}
                            {t.is_credit && <span style={{ color: dm ? '#f08080' : '#c04040' }}>クレカ</span>}
                            {t.type === 'deferred' && <span style={{ color: dm ? '#f08080' : '#c04040' }}>後払い</span>}
                            {t.is_recurring && <span style={{ color: accent }}>定期</span>}
                            {t.type === 'payment' && <span style={{ color: dm ? '#4ade80' : '#16a34a', display: 'inline-flex', alignItems: 'center', gap: '3px' }}><HmIcn type="card" size={10} color={dm ? '#4ade80' : '#16a34a'} /> 引き落とし</span>}
                          </div>
                        </div>
                        <div style={{ fontSize: '14px', fontWeight: '600', color, flexShrink: 0 }}>{sign}¥{Math.abs(t.amount).toLocaleString()}</div>
                      </div>
                    )
                  })}
                </>
              )}
            </div>

            {/* 定期支払い（PCのみ最近の取引の下に表示） */}
            {recurringSchedules.length > 0 && (
              <div className="recurring-right" style={{ background: surface, border: dm ? `1px solid ${border}` : 'none', boxShadow: dm ? 'none' : '0 1px 6px rgba(0,0,0,0.07)', borderRadius: '12px', overflow: 'hidden' }}>
                <div onClick={() => setCollapseRecurring(v => !v)} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px', borderBottom: collapseRecurring ? 'none' : `1px solid ${border}`, cursor: 'pointer' }}>
                  <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: accent, flexShrink: 0 }} />
                  <div style={{ fontSize: '13px', fontWeight: '600', color: accent }}>定期支払い</div>
                  <span style={{ fontSize: '13px', color: accent, marginLeft: 'auto', fontWeight: '600' }}>-¥{recurringSchedules.filter(s => {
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
                        <div style={{ fontSize: '13px', color: ink, fontWeight: '500' }}>
                          {s.name}
                          {!isDue && <span style={{ fontSize: '11px', color: muted, marginLeft: '6px', background: dm ? '#252a3a' : '#f0ede8', padding: '1px 5px', borderRadius: '4px' }}>今月対象外</span>}
                        </div>
                        <div style={{ fontSize: '12px', color: muted, marginTop: '2px' }}>
                          {s.payment_months > 1 ? `${s.payment_months}ヶ月ごと${s.payment_day}日` : `毎月${s.payment_day}日`} · {s.category}
                          {asset && <span style={{ color: asset.color, marginLeft: '4px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}><AssetIcon type={asset.type} size={11} color={asset.color} />{asset.name}</span>}
                          {s.credit_card && <span style={{ color: dm ? '#f08080' : '#c04040', marginLeft: '4px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}><HmIcn type="card" size={11} color={dm ? '#f08080' : '#c04040'} />{s.credit_card}</span>}
                        </div>
                      </div>
                      <span style={{ fontSize: '13px', fontWeight: '600', color: isDue ? accent : muted }}>-¥{s.amount.toLocaleString()}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

        </div>
        )}
      </div>
      <ActionNotice notice={notice} darkMode={darkMode} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
    </div>
  )
}
