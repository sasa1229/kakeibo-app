import { useEffect, useMemo, useRef, useState } from 'react'
import { findCategory } from '../lib/categoryLookup'
import { useLocation, useNavigate } from 'react-router-dom'
import { readCache, supabase } from '../lib/supabaseOffline'
import { byManualOrder } from '../lib/cachedOrder'
import { format, addDays, addMonths, subMonths, endOfMonth } from 'date-fns'
import { ja } from 'date-fns/locale'
import { CatIcon, resolveCategoryIcon } from '../lib/catIcons'
import { getReadableColors, getTheme } from '../lib/theme'
import { PickerRow, SubPage } from '../components/FormPicker'
import AssetIcon from '../components/AssetIcon'
import { calculateCashBudgetSpending, resolveBudgetPeriod } from '../lib/budgetPeriods'
import { pendingAdvances, spendAmount } from '../lib/advances'
import { daysUntilNearest, isDueToday } from '../lib/dueDates'
import { mergeCardSettings } from '../../supabase/functions/_shared/cardReminders.js'
import { supabase as rawSupabase } from '../lib/supabase'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'
import { getUserErrorMessage } from '../lib/userError'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { offlineWriteError } from '../lib/offlinePolicy'
import HmIcn from '../components/HmIcn'
import { useCountUp } from '../hooks/useCountUp'
import { goalAmount, monthSavings } from '../lib/goalSavings'
import { billingSinceMonth, triageCandidates } from '../lib/emailCandidates'


export default function Home({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const location = useLocation()
  const homeSub = location.state?.homeSub || null
  const isOnline = useOnlineStatus()
  const [currentDate, setCurrentDate] = useState(new Date())
  const [transactions, setTransactions] = useState([])
  const [allTransactions, setAllTransactions] = useState([])
  const [advanceReceipts, setAdvanceReceipts] = useState([])
  const [assets, setAssets] = useState([])
  // 貯金目標に選んだ口座（ここへの振替を「貯金」として数える）
  const [goals, setGoals] = useState([])
  const [nextMonthCredits, setNextMonthCredits] = useState([])
  const [thisMonthCredits, setThisMonthCredits] = useState([])
  const [categories, setCategories] = useState([])
  const [allBudgets, setAllBudgets] = useState({})
  const [profile, setProfile] = useState({ payday: 25, credit_payday: 25, saving_rate_goal: 30, salary_amount: 0, show_credit_info: true, carryover_enabled: false })
  const [loading, setLoading] = useState(true)
  const [hasData, setHasData] = useState(false)
  const [showCreditPaydayModal, setShowCreditPaydayModal] = useState(false)
  const [cardSettings, setCardSettings] = useState([])
  const [serviceIdByName, setServiceIdByName] = useState({})
  const [dueCardNames, setDueCardNames] = useState([])
  const recurringApplied = useRef(false)
  const cacheShownRef = useRef(false)
  const [paymentAlertModal, setPaymentAlertModal] = useState(null)
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [homeBudgetMode, setHomeBudgetMode] = useState(() => localStorage.getItem('homeBudgetMode') || 'calendar')
  const [notice, setNotice] = useState(null)
  const [dialog, setDialog] = useState(null)
  // カードの請求：今月／来月の切り替えと、支払ったカード（スタンプを出す）
  const [billTab, setBillTab] = useState('this')
  const [stampCard, setStampCard] = useState(null)
  const [openBillCards, setOpenBillCards] = useState({})
  const [plannedCount, setPlannedCount] = useState(0)

  const { dm, accentLight, bg, surface, ink, border } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)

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
  // 下に引っ張って更新
  useEffect(() => {
    const handler = () => fetchData()
    window.addEventListener('app-refresh', handler)
    return () => window.removeEventListener('app-refresh', handler)
  }, [currentDate])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  useEffect(() => { window.scrollTo(0, 0) }, [homeSub])

  useEffect(() => {
    const handler = () => setHomeBudgetMode(localStorage.getItem('homeBudgetMode') || 'calendar')
    window.addEventListener('homeBudgetModeChange', handler)
    return () => window.removeEventListener('homeBudgetModeChange', handler)
  }, [])

  useEffect(() => {
    if (!session) return
    async function fetchPlannedCount() {
      // 未記録の予定に、メールから検出した確認待ちも足す（どちらも「今後の支払い予定」画面で処理する）
      // 定期支出と一致して記録不要になった候補は、件数に入れない
      const [{ count: planned }, { data: candidates }, { data: schedules }, { data: billingTransactions }, { data: learnedMerchants }] = await Promise.all([
        rawSupabase.from('planned_payments').select('id', { count: 'exact', head: true })
          .eq('user_id', session.user.id).eq('is_done', false),
        rawSupabase.from('email_payment_candidates').select('id,kind,suspected_card_name,suspected_label,suspected_amount,raw_subject,due_date')
          .eq('user_id', session.user.id).eq('status', 'pending'),
        rawSupabase.from('recurring_schedules').select('id,name,amount,credit_card,is_active').eq('user_id', session.user.id),
        rawSupabase.from('transactions').select('amount,type,is_credit,billing_month,credit_card')
          .eq('user_id', session.user.id).in('type', ['credit', 'deferred']).gte('billing_month', billingSinceMonth()),
        rawSupabase.from('email_recurring_merchants').select('card_name,label_key').eq('user_id', session.user.id),
      ])
      const fromEmail = triageCandidates(candidates || [], { schedules: schedules || [], billingTransactions: billingTransactions || [], learnedMerchants: learnedMerchants || [] }).review.length
      setPlannedCount((planned || 0) + fromEmail)
    }
    fetchPlannedCount()
    window.addEventListener('plannedPaymentsChanged', fetchPlannedCount)
    return () => window.removeEventListener('plannedPaymentsChanged', fetchPlannedCount)
  }, [session])

  function applyTransactions(txData) {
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

  function applyGoals(goalData) {
    setGoals(goalData)
  }

  function applyBudgets(budgetData) {
    const map = {}
    budgetData.forEach(b => { map[b.category] = b.amount })
    setAllBudgets(map)
  }

  // 開いた直後は前回の内容をすぐ出し、最新の内容はこのあと読み込んで入れ替える
  async function showCached() {
    const userId = session.user.id
    const [txData, catData, profileRows, assetData, budgetData, goalData] = await Promise.all(
      ['transactions', 'categories', 'profiles', 'assets', 'budgets', 'goals'].map(table => readCache(table, userId)))
    if (txData) applyTransactions(txData)
    if (catData) setCategories(byManualOrder(catData))
    if (assetData) setAssets(assetData)
    if (budgetData) applyBudgets(budgetData)
    if (goalData) applyGoals(goalData)
    const cachedProfile = profileRows?.[0]
    if (cachedProfile) {
      setProfile(previous => ({ ...previous, ...cachedProfile }))
    }
    if (txData || catData || budgetData) setHasData(true)
  }

  async function fetchData() {
    setLoading(true)
    if (!cacheShownRef.current) {
      cacheShownRef.current = true
      await showCached()
    }
    // 対象月に入ったサブスク・定期支出を、1日付の明細として自動記録する（画面を開いたときに1回）
    if (!recurringApplied.current && isOnline) {
      recurringApplied.current = true
      const { data, error } = await supabase.rpc('apply_due_recurring')
      if (error) console.warn('定期支出の自動記録に失敗しました', error)
      else if (data?.asset_missing > 0) {
        setNotice({
          type: 'error', title: '一部、口座なしで記録されました',
          message: `定期支出のうち${data.asset_missing}件は、紐づけていた口座が見つからず残高に反映されていません。「定期支出・固定費」の設定画面で支払い元を選び直してください。`,
        })
      }
    }
    const [{ data: txData }, { data: catData }, { data: profileData }, { data: assetData }, { data: budgetData }, { data: goalData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id).order('date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('categories').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at'),
      supabase.from('profiles').select('payday, extra_paydays, credit_payday, saving_rate_goal, salary_amount, show_credit_info, carryover_enabled, avatar_emoji').eq('id', session.user.id).single(),
      supabase.from('assets').select('*').eq('user_id', session.user.id),
      supabase.from('budgets').select('*').eq('user_id', session.user.id),
      supabase.from('goals').select('*').eq('user_id', session.user.id),
    ])
    if (txData) applyTransactions(txData)
    if (catData) setCategories(catData)
    if (assetData) setAssets(assetData)
    if (budgetData) applyBudgets(budgetData)
    if (goalData) applyGoals(goalData)
    if (profileData) {
      setProfile(profileData)
      // 今日が引き落とし日で、今月の未払いがあるカードを知らせる（登録のない明細だけ以前の支払日を使う）
      const [{ data: services }, { data: legacyCards }] = await Promise.all([
        supabase.from('payment_services').select('id, name, billing_day, billing_asset_id').eq('user_id', session.user.id),
        supabase.from('credit_cards').select('name, billing_day, billing_asset_id').eq('user_id', session.user.id),
      ])
      const cards = mergeCardSettings(services || [], legacyCards || [])
      setServiceIdByName(Object.fromEntries((services || []).map(service => [service.name, service.id])))
      setCardSettings(cards)
      const today = new Date()
      const currentMonthKey = format(today, 'yyyy-MM')
      const dueNames = [...new Set((txData || [])
        .filter(t => (t.type === 'credit' || t.type === 'deferred' || t.is_credit === true) && t.billing_month?.trim() === currentMonthKey && !t.is_paid)
        .filter(t => {
          const card = cards.find(item => item.name === t.credit_card)
          return isDueToday(card ? card.billing_day : profileData.credit_payday, today)
        })
        .map(t => t.credit_card || ''))]
      const modalShownKey = `creditPaydayModalShown_${format(today, 'yyyy-MM-dd')}`
      if (dueNames.length > 0 && !sessionStorage.getItem(modalShownKey)) {
        setDueCardNames(dueNames)
        setShowCreditPaydayModal(true)
        sessionStorage.setItem(modalShownKey, 'true')
      }
    }
    // 立替中（まだもらっていない）の判定に使う受け取り記録
    if ((txData || []).some(t => t.advance_amount > 0)) {
      const { data: receiptData } = await rawSupabase.from('advance_receipts').select('transaction_id, amount')
      setAdvanceReceipts(receiptData || [])
    } else {
      setAdvanceReceipts([])
    }
    setHasData(true)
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
      // 減額・返金の明細は単独で精算できないため、一括支払いに任せる
      if (t.amount < 0) {
        setNotice({ type: 'error', title: '単独では支払えません', message: '減額・返金は「一括支払い」でまとめて精算してください' })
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

  function payCard(cardName, items) {
    if (!isOnline) {
      const { message } = offlineWriteError('transactions')
      setNotice({ type: 'error', title: '支払い処理できませんでした', message })
      return
    }
    const total = items.reduce((sum, t) => sum + t.amount, 0)
    setDialog({
      title: `${cardName}を支払い済みにしますか？`,
      message: `未払い ${items.length}件・合計¥${total.toLocaleString()}`,
      confirmLabel: '支払った',
      onConfirm: async () => {
        await doBulkPay(items, items.every(t => t.type === 'deferred') ? 'deferred' : 'credit')
        setStampCard(cardName)
        setTimeout(() => setStampCard(null), 1600)
      },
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
    return findCategory(categories, name)?.color || '#9a918a'
  }

  function getCatIcon(name) {
    return resolveCategoryIcon(name, findCategory(categories, name)?.icon)
  }


  // 表示用の収支（今月取引ベース）
  const income = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  // 支出：使った月ベース（paymentは除外 → 二重計上防止）
  const expense = transactions.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + spendAmount(t), 0)
  // 貯金：貯金目標の口座へ振替したお金 ＋ 以前の「貯金」記録
  const saving = monthSavings(transactions, goals)

  // 今月いちばん使ったカテゴリ（「支出の分析」の行に出す）
  const topCategory = (() => {
    const totals = {}
    transactions.filter(t => ['expense', 'credit', 'deferred'].includes(t.type) && t.category)
      .forEach(t => { totals[t.category] = (totals[t.category] || 0) + spendAmount(t) })
    return Object.entries(totals).sort((a, b) => b[1] - a[1])[0]?.[0] || ''
  })()

  const unpaidCreditTotal = nextMonthCredits.filter(t => !t.is_paid).reduce((s, t) => s + t.amount, 0)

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
  const budgetedCats = categories
    .filter(c => c.type === 'expense' && (catBudgetMap[c.name] || 0) > 0)
    .map(c => ({ name: c.name, spent: catMap[c.name] || 0, limit: catBudgetMap[c.name] }))
  const categoryBudgetTotal = budgetedCats.reduce((s, c) => s + c.limit, 0)
  const categorySpentTotal = Object.values(catMap).reduce((s, value) => s + value, 0)
  const budgetRemaining = categoryBudgetTotal - categorySpentTotal
  const shownRemaining = useCountUp(budgetRemaining)

  const allPaydays = [profile.payday || 25, ...(Array.isArray(profile.extra_paydays) ? profile.extra_paydays.map(extra => extra.day) : [])]
  const daysToPayday = daysUntilNearest(allPaydays)
  // 未設定のカードを押したら、そのカードの設定画面を直接開く（カード登録のない古い設定だけのものは設定の一覧へ）
  function openUnsetCard(card) {
    const id = card && serviceIdByName[card.name]
    navigate('/profile', { state: id ? { settingsSub: 'card', settingsCardId: id } : {} })
  }
  const unsetCardList = cardSettings.filter(card => card.name && (!card.billing_day || !card.billing_asset_id))
  const unsetCards = unsetCardList.map(card => card.name)
  const daysToCreditPayday = daysUntilNearest(cardSettings.map(card => card.billing_day))
  const showCredit = profile.show_credit_info !== false
  const pendingAdvance = pendingAdvances(allTransactions, advanceReceipts)
  const dueCredits = nextMonthCredits.filter(t => !t.is_paid && dueCardNames.includes(t.credit_card || ''))

  const yen = value => `¥${Math.abs(value).toLocaleString()}`
  const pageColors = { accent, accentLight, surface, border, ink, muted, danger }
  const openHomeSub = kind => { setBillTab('this'); setOpenBillCards({}); navigate('/home', { state: { homeSub: kind } }) }
  const closeHomeSub = () => navigate(-1)
  // 明細はその明細を使った月で開く（「戻る」で請求の一覧へ戻る）
  const openBillDetail = t => {
    sessionStorage.setItem('listMonth', t.date.slice(0, 7))
    sessionStorage.removeItem('listFilterType')
    navigate('/list', { state: { listSub: 'tx', listTxId: t.id } })
  }

  // 今月の請求の画面（一覧・一括支払い・1件ずつの支払い）
  // 来月に引き落とされる予定のクレカ・後払い
  const nextBillCredits = allTransactions.filter(t =>
    (t.type === 'credit' || t.type === 'deferred' || t.is_credit === true) && t.billing_month?.trim() === nextMonthKey)
  const nextBillTotal = nextBillCredits.reduce((sum, t) => sum + t.amount, 0)

  const billsPage = (() => {
    if (homeSub !== 'bills') return null
    const isNext = billTab === 'next'
    const thisTotal = nextMonthCredits.filter(t => !t.is_paid).reduce((sum, t) => sum + t.amount, 0)
    const items = isNext ? nextBillCredits : nextMonthCredits
    const billMonth = isNext ? addMonths(currentDate, 1) : currentDate
    // カードごとにまとめる
    const groups = []
    for (const t of items) {
      const name = t.credit_card || (t.type === 'deferred' ? '後払い' : 'クレカ')
      let group = groups.find(item => item.name === name)
      if (!group) { group = { name, items: [] }; groups.push(group) }
      group.items.push(t)
    }
    for (const group of groups) group.items.sort((a, b) => Number(!!a.is_paid) - Number(!!b.is_paid))
    if (!isNext) groups.sort((a, b) => Number(a.items.every(t => t.is_paid)) - Number(b.items.every(t => t.is_paid)))
    const isOpen = name => openBillCards[name] ?? groups.length === 1
    const toggleCard = name => setOpenBillCards(current => ({ ...current, [name]: !isOpen(name) }))
    const anyOpen = groups.some(group => isOpen(group.name))
    const setAll = open => setOpenBillCards(Object.fromEntries(groups.map(group => [group.name, open])))
    const creditLimit = budgets[budgetMode === 'cycle' ? '__cyc_deferredtotal' : '__deferredtotal'] || 0
    const greenC = dm ? '#4ade80' : '#15803d'
    const tabButton = (key, label, amount) => {
      const active = billTab === key
      return (
        <button key={key} type="button" onClick={() => setBillTab(key)} style={{
          flex: 1, padding: '10px 8px', borderRadius: '14px', cursor: 'pointer', textAlign: 'center',
          border: `1.5px solid ${active ? accent : border}`, background: active ? accentLight : surface, color: ink,
        }}>
          <div style={{ fontSize: '13px', color: active ? accent : muted, fontWeight: '700' }}>{label}</div>
          <div style={{ fontSize: '18px', fontWeight: '800', marginTop: '2px' }}>{yen(amount)}</div>
        </button>
      )
    }
    return (
      <SubPage title="カードの請求" onBack={closeHomeSub} colors={pageColors}>
        <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
          {tabButton('this', '今月の請求', thisTotal)}
          {tabButton('next', '来月の請求予定', nextBillTotal)}
        </div>

        <div key={billTab} className="modal-in">
          {/* 来月：クレカで使っていい額に対して、どこまで使ったか */}
          {isNext && creditLimit > 0 && (
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '12px 14px', marginBottom: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '6px' }}>
                <span style={{ color: muted }}>今月クレカで使った</span>
                <b style={{ color: thisMonthCreditTotal > creditLimit ? danger : ink }}>{yen(thisMonthCreditTotal)} <span style={{ color: muted, fontWeight: '400' }}>/ 上限 {yen(creditLimit)}</span></b>
              </div>
              <div style={{ height: '8px', borderRadius: '4px', background: border, overflow: 'hidden' }}>
                <div className="bar-grow" style={{ height: '100%', width: `${Math.min(100, thisMonthCreditTotal / creditLimit * 100)}%`, background: thisMonthCreditTotal > creditLimit ? danger : accent, borderRadius: '4px' }} />
              </div>
            </div>
          )}

          {groups.length > 1 && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '6px' }}>
              <button className="compact" onClick={() => setAll(!anyOpen)} style={{ border: 'none', background: 'none', color: accent, fontSize: '13px', fontWeight: '700', cursor: 'pointer', padding: '4px 2px' }}>
                {anyOpen ? '明細をすべて閉じる ▴' : '明細をすべて開く ▾'}
              </button>
            </div>
          )}
          {groups.length === 0 && <div style={{ fontSize: '15px', color: muted, textAlign: 'center', padding: '28px 12px' }}>{isNext ? '来月の請求予定はまだありません' : 'この月の請求はありません'}</div>}

          {groups.map(group => {
            const setting = cardSettings.find(card => card.name === group.name)
            const unpaidItems = group.items.filter(t => !t.is_paid)
            const unpaidTotal = unpaidItems.reduce((sum, t) => sum + t.amount, 0)
            const total = group.items.reduce((sum, t) => sum + t.amount, 0)
            const allPaid = !isNext && unpaidItems.length === 0
            const billingAsset = assets.find(asset => asset.id === (setting?.billing_asset_id || group.items.find(t => t.asset_id)?.asset_id))
            const billingDay = setting?.billing_day ? Math.min(setting.billing_day, endOfMonth(billMonth).getDate()) : null
            const dueDate = billingDay ? new Date(billMonth.getFullYear(), billMonth.getMonth(), billingDay) : null
            const daysLeft = dueDate ? Math.ceil((dueDate - new Date(new Date().toDateString())) / 86400000) : null
            const amount = isNext || allPaid ? total : unpaidTotal
            const balance = Number(billingAsset?.balance) || 0
            const short = billingAsset ? amount - balance : 0
            const stamped = stampCard === group.name
            return (
              <div key={group.name} style={{ marginBottom: '14px' }}>
                {/* 請求カード：白地で、項目ごとに行を分けて読みやすく */}
                <div style={{ position: 'relative', overflow: 'hidden', borderRadius: '18px', marginBottom: '8px', background: surface, border: `1px solid ${border}`, borderTop: `5px solid ${accent}`, padding: '14px 16px 16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <HmIcn type="card" size={18} color={accent} />
                    <span style={{ flex: 1, minWidth: 0, fontSize: '15px', fontWeight: '800', color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{group.name}</span>
                    {isNext && <span style={{ fontSize: '13px', color: muted, background: bg, borderRadius: '999px', padding: '3px 10px', flexShrink: 0 }}>まだ増えます</span>}
                  </div>
                  <div style={{ fontSize: '32px', fontWeight: '800', color: allPaid ? muted : ink, margin: '6px 0 10px', lineHeight: 1.2 }}>{yen(amount)}</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: '14px', rowGap: '6px', fontSize: '13px', alignItems: 'center' }}>
                    <span style={{ color: muted }}>引き落とし</span>
                    <span style={{ color: ink, fontWeight: '700' }}>
                      {dueDate ? format(dueDate, 'M月d日') : '未設定'}
                      {dueDate && !isNext && daysLeft !== null && daysLeft >= 0 && <span style={{ color: daysLeft <= 3 ? danger : muted, fontWeight: '400' }}>（{daysLeft === 0 ? '今日' : `あと${daysLeft}日`}）</span>}
                    </span>
                    <span style={{ color: muted }}>口座</span>
                    <span style={{ color: ink, fontWeight: '700', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{billingAsset ? billingAsset.name : '未設定'}</span>
                    {billingAsset && (
                      <>
                        <span style={{ color: muted }}>残高</span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <b style={{ color: ink }}>{yen(balance)}</b>
                          {!allPaid && (short > 0
                            ? <span style={{ fontSize: '13px', fontWeight: '700', color: danger, background: dm ? '#3a1a1a' : '#fdecea', borderRadius: '999px', padding: '2px 8px' }}>¥{short.toLocaleString()} 足りない</span>
                            : <span style={{ fontSize: '13px', fontWeight: '700', color: muted, background: bg, borderRadius: '999px', padding: '2px 8px' }}>✓ 足りる</span>)}
                        </span>
                      </>
                    )}
                  </div>
                  {!isNext && !allPaid && (
                    <button onClick={() => payCard(group.name, unpaidItems)} style={{ width: '100%', marginTop: '14px', padding: '12px', borderRadius: '12px', border: 'none', background: accent, color: '#fff', fontSize: '15px', fontWeight: '800', cursor: 'pointer' }}>
                      支払った
                    </button>
                  )}
                  {(allPaid || stamped) && (
                    <span className={stamped ? 'stamp-in' : undefined} style={{ position: 'absolute', right: '14px', top: '40px', transform: 'rotate(-12deg)', border: `3px solid ${greenC}`, color: greenC, background: surface, borderRadius: '10px', padding: '4px 10px', fontSize: '15px', fontWeight: '800', letterSpacing: '0.05em' }}>支払い済み ✓</span>
                  )}
                </div>

                {/* そのカードの明細（開く／閉じる） */}
                <button type="button" className="compact" onClick={() => toggleCard(group.name)} aria-expanded={isOpen(group.name)}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '8px', marginBottom: isOpen(group.name) ? '8px' : 0, border: 'none', background: 'none', color: muted, fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}>
                  明細 {group.items.length}件
                  <span aria-hidden="true" style={{ display: 'inline-block', transition: 'transform 0.25s', transform: isOpen(group.name) ? 'rotate(180deg)' : 'none' }}>▾</span>
                </button>
                {isOpen(group.name) && <div className="modal-in" style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', overflow: 'hidden' }}>
                  {group.items.map((t, index) => (
                    <div key={t.id} onClick={() => openBillDetail(t)} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', cursor: 'pointer', borderTop: index > 0 ? `1px solid ${border}` : 'none', opacity: t.is_paid ? 0.55 : 1 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '15px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: t.is_paid ? 'line-through' : 'none' }}>{t.memo || t.category}</div>
                        <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>{[t.category, t.date.slice(5).replace('-', '/')].filter(Boolean).join(' · ')}</div>
                      </div>
                      <span style={{ fontSize: '15px', fontWeight: '700', color: t.amount < 0 ? greenC : ink, flexShrink: 0 }}>{t.amount < 0 ? '+' : ''}{yen(t.amount)}</span>
                      {!isNext && (
                        <button className="compact" aria-label={t.is_paid ? '支払い済みを取り消す' : '支払い済みにする'}
                          onClick={async event => { event.stopPropagation(); if (t.is_paid) handleUndoPayment(t); else { await processPayment([t]); fetchData() } }}
                          style={{ width: '28px', height: '28px', minHeight: '28px', borderRadius: '50%', flexShrink: 0, padding: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '14px', fontWeight: '800',
                            border: `2px solid ${t.is_paid ? greenC : border}`, background: t.is_paid ? greenC : 'transparent', color: '#fff' }}>
                          {t.is_paid ? '✓' : ''}
                        </button>
                      )}
                    </div>
                  ))}
                </div>}
              </div>
            )
          })}
        </div>
      </SubPage>
    )
  })()

  const isSideNav = navStyle === 'side'

  return (
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : 'calc(110px + env(safe-area-inset-bottom, 0px))', paddingLeft: 0, maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>

      {/* 引き落とし先未設定カスタムモーダル */}
      {paymentAlertModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)' }} onClick={() => setPaymentAlertModal(null)} />
          <div style={{ position: 'relative', background: dm ? '#1a1d2e' : '#fff', borderRadius: '16px', width: '100%', maxWidth: '380px', padding: '24px', zIndex: 1, boxShadow: '0 8px 28px rgba(0,0,0,0.22)' }}>
            <div style={{ fontSize: '15px', fontWeight: '700', color: dm ? '#e8eaf0' : '#1c1816', marginBottom: '12px' }}>
              引き落とし先が設定されていません
            </div>
            <div style={{ fontSize: '15px', color: dm ? '#a8b0c0' : '#6b635c', lineHeight: '1.7', marginBottom: '20px' }}>
              クレカ・後払いを使った月の明細で編集して引き落とし先を設定してください。
              <br /><br />
              口座・財布などが未登録の場合は先に資産管理ページで登録してください。
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button onClick={() => {
                setPaymentAlertModal(null)
                navigate('/assets')
              }} style={{ padding: '11px', background: 'transparent', border: `1px solid ${dm ? '#252a3a' : '#e8e2da'}`, borderRadius: '12px', fontSize: '15px', color: dm ? '#a8b0c0' : '#6b635c', cursor: 'pointer', textAlign: 'left' }}>
                <AssetIcon type="bank" size={13} color={dm ? '#a8b0c0' : '#6b635c'} /> 資産管理ページへ →
              </button>
              <button onClick={() => {
                const month = paymentAlertModal.date?.slice(0, 7) || format(currentDate, 'yyyy-MM')
                sessionStorage.setItem('listMonth', month)
                setPaymentAlertModal(null)
                navigate('/list')
              }} style={{ padding: '11px', background: 'transparent', border: `1px solid ${dm ? '#252a3a' : '#e8e2da'}`, borderRadius: '12px', fontSize: '15px', color: dm ? '#a8b0c0' : '#6b635c', cursor: 'pointer', textAlign: 'left' }}>
                この取引の明細画面へ（{paymentAlertModal.date?.slice(0, 7).replace('-', '年')}月）→
              </button>
              <button onClick={() => setPaymentAlertModal(null)} style={{ padding: '11px', background: 'transparent', border: 'none', fontSize: '15px', color: dm ? '#a8b0c0' : '#6b635c', cursor: 'pointer' }}>
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}

      {/* クレカ支払い日モーダル */}
      {showCreditPaydayModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)' }} />
          <div style={{ position: 'relative', background: dm ? '#1a1d2e' : '#fff', borderRadius: '16px', width: '100%', maxWidth: '420px', padding: '28px 24px 32px', zIndex: 1 }}>
            <div style={{ textAlign: 'center', marginBottom: '20px' }}>
              <div style={{ marginBottom: '8px', display: 'flex', justifyContent: 'center' }}><HmIcn type="card" size={36} color={accent} /></div>
              <div style={{ fontSize: '15px', fontWeight: '700', color: ink, marginBottom: '8px' }}>{dueCardNames.filter(Boolean).join('・') || 'クレカ'}の支払い日です！</div>
              <div style={{ fontSize: '15px', color: muted, lineHeight: '1.6' }}>今月の未払い分を、支払い済みにします。</div>
              <div style={{ marginTop: '16px', padding: '14px', background: accentLight, borderRadius: '12px' }}>
                <div style={{ fontSize: '13px', color: muted, marginBottom: '4px' }}>今月の支払い合計</div>
                <div style={{ fontSize: '28px', fontWeight: '700', color: accent }}>
                  -¥{dueCredits.reduce((s, t) => s + t.amount, 0).toLocaleString()}
                </div>
              </div>
            </div>
            <button onClick={async () => {
              const unpaid = dueCredits
              if (unpaid.length > 0) {
                await processPayment(unpaid)
              }
              setShowCreditPaydayModal(false)
              fetchData()
            }} style={{ width: '100%', padding: '14px', background: accent, color: '#fff', border: 'none', borderRadius: '12px', fontSize: '15px', fontWeight: '700', cursor: 'pointer', marginBottom: '10px' }}>
              支払った！支出に計算する
            </button>
            <button onClick={() => setShowCreditPaydayModal(false)}
              style={{ width: '100%', padding: '12px', background: 'transparent', color: muted, border: `1px solid ${border}`, borderRadius: '12px', fontSize: '15px', cursor: 'pointer' }}>
              閉じる
            </button>
          </div>
        </div>
      )}

      {billsPage}

      {!billsPage && <>
      {/* ヘッダー */}
      <div className="page-header" style={{ background: accentLight, borderBottom: `1px solid ${border}`, '--header-border': border, padding: '10px 14px 12px' }}>

        {/* 年月ナビ + 設定（アイコン） */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button className="compact" aria-label="前の月" onClick={() => setCurrentDate(d => subMonths(d, 1))} style={{ width: '34px', height: '34px', borderRadius: '50%', background: surface, border: `1px solid ${border}`, color: accent, fontSize: '18px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, padding: 0 }}>‹</button>
            <div style={{ fontSize: '18px', fontWeight: '700', color: ink, minWidth: '3.2em', textAlign: 'center' }}>{format(currentDate, currentDate.getFullYear() === new Date().getFullYear() ? 'M月' : 'yyyy年M月', { locale: ja })}</div>
            <button className="compact" aria-label="次の月" onClick={() => setCurrentDate(d => addMonths(d, 1))} style={{ width: '34px', height: '34px', borderRadius: '50%', background: surface, border: `1px solid ${border}`, color: accent, fontSize: '18px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, padding: 0 }}>›</button>
            {monthKey !== format(new Date(), 'yyyy-MM') && (
              <button className="compact" onClick={() => setCurrentDate(new Date())} style={{ height: '30px', padding: '0 10px', borderRadius: '999px', border: `1px solid ${accent}55`, background: surface, color: accent, fontSize: '12px', fontWeight: '700', cursor: 'pointer', flexShrink: 0 }}>
                今月
              </button>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button className="compact" aria-label="今後の支払い予定" onClick={() => navigate('/planned-payments', { state: { from: 'home' } })} style={{
              position: 'relative', height: '34px', padding: '0 12px', borderRadius: '17px',
              background: surface, border: `1px solid ${border}`, color: accent,
              cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px',
              fontSize: '13px', fontWeight: '700', flexShrink: 0, whiteSpace: 'nowrap',
            }}>
              予定
              {plannedCount > 0 && (
                <span style={{ minWidth: '17px', height: '17px', padding: '0 3px', borderRadius: '9px', background: danger, color: '#fff', fontSize: '11px', fontWeight: '700', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {plannedCount > 99 ? '99+' : plannedCount}
                </span>
              )}
            </button>
            <button onClick={() => navigate('/profile')} aria-label="設定" style={{
              background: surface,
              border: `1px solid ${border}`,
              borderRadius: '50%', width: '38px', height: '38px', minHeight: '38px',
              cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0, overflow: 'hidden', padding: 0,
            }}>
              <HmIcn type="gear" size={18} color={accent} />
            </button>
          </div>
        </div>

        <div style={{ fontSize: '12px', color: muted, marginBottom: '8px' }}>
          給料日まで <span style={{ color: daysToPayday <= 3 ? danger : ink, fontWeight: '700' }}>{daysToPayday === 0 ? '今日' : `あと${daysToPayday}日`}</span>
          {showCredit && daysToCreditPayday !== null && (
            <> · クレカ支払いまで <span style={{ color: daysToCreditPayday <= 3 ? danger : ink, fontWeight: '700' }}>{daysToCreditPayday === 0 ? '今日' : `あと${daysToCreditPayday}日`}</span></>
          )}
        </div>

        {/* カードの引き落とし日か引き落とし先が未設定なら知らせる（支払い済みにするときに困らないように） */}
        {unsetCards.length > 0 && (
          <button className="compact" onClick={() => openUnsetCard(unsetCardList[0])} style={{ width: '100%', textAlign: 'left', margin: '0 0 8px', padding: '8px 12px', borderRadius: '12px', border: `1px solid ${border}`, background: surface, color: ink, fontSize: '12px', cursor: 'pointer' }}>
            <span style={{ color: danger, fontWeight: '700' }}>設定が必要です</span>{" "}{unsetCards.slice(0, 2).join('・')}{unsetCards.length > 2 ? `ほか${unsetCards.length - 2}件` : ''}の引き落とし日・引き落とし先が未設定です →
          </button>
        )}

        {/* 収入・支出・貯金：3つに区切って、見出しの下に金額 */}
        {loading && !hasData ? (
          <div className={dm ? 'sk-dark' : 'sk'} style={{ height: '50px', borderRadius: '14px' }} />
        ) : (
          <div className="card-elevated" style={{ display: 'flex', background: surface, border: `1px solid ${border}`, borderRadius: '14px', padding: '7px 0' }}>
            {[['収入', income, dm ? '#4ade80' : '#15803d'], ['支出', expense, danger], ['貯金', saving, accent]].map(([label, value, color], index) => (
              <div key={label} style={{ flex: 1, minWidth: 0, textAlign: 'center', borderLeft: index > 0 ? `1px solid ${border}` : 'none' }}>
                <div style={{ fontSize: '11px', color: muted, marginBottom: '1px' }}>{label}</div>
                <div style={{ fontSize: '15px', fontWeight: '800', color, whiteSpace: 'nowrap' }}>¥{value.toLocaleString()}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* メインコンテンツ */}
      {loading && !hasData ? (
        <div style={{ padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div className={dm ? 'sk-dark' : 'sk'} style={{ height: '280px', borderRadius: '18px' }} />
          <div className={dm ? 'sk-dark' : 'sk'} style={{ height: '60px', borderRadius: '16px' }} />
        </div>
      ) : (
      <div className="rise-stagger" style={{ padding: '10px 14px' }}>
        {/* カテゴリごとの予算を主役に：全体の残りは小さく1行、カテゴリ別をグリッドで一望 */}
        <div className={categoryBudgetTotal > 0 ? 'card-elevated' : 'card-elevated pressable glow-hint'} onClick={categoryBudgetTotal > 0 ? undefined : () => navigate('/budget')} style={{ '--glow': accent + '40', background: surface, border: `1px solid ${border}`, borderRadius: '18px', padding: '12px 12px 13px', marginBottom: '10px', cursor: categoryBudgetTotal > 0 ? 'default' : 'pointer' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px', marginBottom: categoryBudgetTotal > 0 ? '9px' : '4px' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', flexWrap: 'wrap', minWidth: 0 }}>
              <span style={{ fontSize: '13px', fontWeight: '700', color: muted }}>予算の残り</span>
              {categoryBudgetTotal > 0 && (
                <>
                  <span style={{ fontSize: '16px', fontWeight: '800', color: budgetRemaining < 0 ? danger : accent }}>
                    {shownRemaining < 0 ? '−' : ''}{yen(shownRemaining)}
                  </span>
                  <span style={{ fontSize: '11px', color: muted }}>
                    / {yen(categoryBudgetTotal)}
                  </span>
                </>
              )}
            </div>
            <button type="button" className="compact" onClick={() => navigate('/budget')} style={{ border: 'none', background: 'none', padding: '2px 0', minHeight: 0, fontSize: '13px', fontWeight: '700', color: accent, cursor: 'pointer', flexShrink: 0 }}>
              予算を見る ›
            </button>
          </div>
          {categoryBudgetTotal > 0 ? (
            <div className="home-budget-grid">
              {[...budgetedCats].sort((a, b) => (a.limit - a.spent) / a.limit - (b.limit - b.spent) / b.limit).map(({ name, spent, limit }) => {
                const left = limit - spent
                const over = left < 0
                const low = !over && left < limit * 0.1
                const icon = getCatIcon(name)
                const catColor = getCatColor(name)
                const warn = dm ? '#fb923c' : '#c2410c'
                const color = over ? danger : low ? warn : ink
                const tileBg = over
                  ? (dm ? '#2b1618' : '#fef5f4')
                  : low
                    ? (dm ? '#2a1f14' : '#fff8f1')
                    : (dm ? '#1a1e2b' : '#faf8f5')
                const tileBorder = over
                  ? `${danger}44`
                  : low
                    ? `${warn}44`
                    : border
                return (
                  <button key={name} type="button" className="compact cat-row-btn" onClick={() => navigate('/list', { state: { month: monthKey, filterCategory: name } })} style={{
                    width: '100%', display: 'block', textAlign: 'left',
                    background: tileBg, border: `1px solid ${tileBorder}`, borderRadius: '12px',
                    padding: '8px 9px 7px', cursor: 'pointer', color: ink,
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ width: '20px', height: '20px', borderRadius: '50%', background: `${catColor}20`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        {icon
                          ? <CatIcon id={icon} size={12} color={catColor} />
                          : <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: catColor }} />}
                      </span>
                      <span style={{ flex: 1, minWidth: 0, fontSize: '12px', fontWeight: '600', color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '4px', marginTop: '4px' }}>
                      <span style={{ fontSize: '17px', fontWeight: '800', letterSpacing: '-0.02em', color, lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                        {over ? '−' : ''}{yen(left)}
                      </span>
                      <span style={{ fontSize: '10px', fontWeight: over ? '700' : '500', color: over ? danger : muted, whiteSpace: 'nowrap', flexShrink: 0 }}>
                        {over ? '超過' : `/${yen(limit)}`}
                      </span>
                    </div>
                    <div style={{ height: '5px', background: border, borderRadius: '3px', overflow: 'hidden', marginTop: '5px' }}>
                      <div className="bar-grow" style={{ height: '100%', width: `${Math.max(0, Math.min(100, Math.round(spent / limit * 100)))}%`, background: over ? danger : low ? warn : catColor, borderRadius: '3px' }} />
                    </div>
                  </button>
                )
              })}
            </div>
          ) : (
            <div style={{ fontSize: '15px', color: muted, padding: '8px 0 2px' }}>タップしてカテゴリ予算を決める</div>
          )}
        </div>

        {pendingAdvance.total > 0 && <PickerRow label="立替中" value={yen(pendingAdvance.total)} onClick={() => navigate('/advances')} colors={pageColors} />}
        {(nextMonthCredits.length > 0 || (showCredit && thisMonthCreditTotal !== 0)) && (
          <button type="button" className="card-subtle" onClick={() => openHomeSub('bills')} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 14px', marginBottom: '8px', background: surface, border: `1px solid ${border}`, borderRadius: '16px', cursor: 'pointer', textAlign: 'left' }}>
            <span style={{ flex: 1, fontSize: '15px', color: muted }}>カードの請求</span>
            <span style={{ textAlign: 'right', lineHeight: 1.5, fontSize: '15px', color: muted }}>
              今月 <b style={{ color: ink, fontSize: '15px' }}>{yen(nextMonthCredits.filter(t => !t.is_paid).reduce((s, t) => s + t.amount, 0))}</b><br />
              来月 <b style={{ color: ink, fontSize: '15px' }}>{yen(nextBillTotal)}</b>
            </span>
            <span aria-hidden="true" style={{ fontSize: '18px', color: muted }}>›</span>
          </button>
        )}
        <PickerRow label="支出の分析" value={topCategory ? `${topCategory}が一番多い` : ''} placeholder="今月の記録はまだありません" onClick={() => navigate('/analysis')} colors={pageColors} />
        {/* 貯金目標の進み具合（小さく） */}
        {goals.length > 0 && (
          <button type="button" className="card-subtle" onClick={() => navigate('/assets')} style={{ width: '100%', display: 'block', textAlign: 'left', background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '12px 14px', marginBottom: '8px', cursor: 'pointer', color: ink }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '15px', color: muted, marginBottom: '4px' }}><span>貯金目標</span><span aria-hidden="true" style={{ fontSize: '18px' }}>›</span></div>
            {goals.slice(0, 3).map(goal => {
              const pct = goal.target_amount > 0 ? Math.min(100, Math.max(0, Math.round(goalAmount(goal, assets) / goal.target_amount * 100))) : 0
              return (
                <div key={goal.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
                  <span style={{ width: '6.5em', flexShrink: 0, fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{goal.label}</span>
                  <span style={{ flex: 1, height: '6px', borderRadius: '3px', background: border, overflow: 'hidden' }}>
                    <span className="bar-grow" style={{ display: 'block', height: '100%', width: `${pct}%`, background: goal.color || accent, borderRadius: '3px' }} />
                  </span>
                  <b style={{ width: '3em', textAlign: 'right', fontSize: '13px', color: goal.color || accent }}>{pct}%</b>
                </div>
              )
            })}
          </button>
        )}
      </div>
      )}
      </>}
      <ActionNotice notice={notice} darkMode={darkMode} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
    </div>
  )
}
