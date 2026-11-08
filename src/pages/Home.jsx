import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { format, addDays, addMonths, subMonths, endOfMonth } from 'date-fns'
import { ja } from 'date-fns/locale'
import { CatIcon } from '../lib/catIcons'
import { getReadableColors, getTheme } from '../lib/theme'
import { PickerRow, SubPage } from '../components/FormPicker'
import AssetIcon from '../components/AssetIcon'
import { calculateCashBudgetSpending, resolveBudgetPeriod } from '../lib/budgetPeriods'
import { dueTotalForMonth } from '../lib/recurring'
import { pendingAdvances, spendAmount } from '../lib/advances'
import { daysUntilNearest, isDueToday, periodProgress } from '../lib/dueDates'
import { mergeCardSettings } from '../../supabase/functions/_shared/cardReminders.js'
import { supabase as rawSupabase } from '../lib/supabase'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'
import { getUserErrorMessage } from '../lib/userError'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { offlineWriteError } from '../lib/offlinePolicy'
import HmIcn from '../components/HmIcn'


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
  const [nextMonthCredits, setNextMonthCredits] = useState([])
  const [thisMonthCredits, setThisMonthCredits] = useState([])
  const [categories, setCategories] = useState([])
  const [allBudgets, setAllBudgets] = useState({})
  const [profile, setProfile] = useState({ payday: 25, credit_payday: 25, saving_rate_goal: 30, salary_amount: 0, show_credit_info: true, carryover_enabled: false })
  const [loading, setLoading] = useState(true)
  const [showCreditPaydayModal, setShowCreditPaydayModal] = useState(false)
  const [cardSettings, setCardSettings] = useState([])
  const [dueCardNames, setDueCardNames] = useState([])
  const recurringApplied = useRef(false)
  const [recurringSchedules, setRecurringSchedules] = useState([])
  const [hideAmounts, setHideAmounts] = useState(false)
  const [paymentAlertModal, setPaymentAlertModal] = useState(null)
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [homeBudgetMode, setHomeBudgetMode] = useState(() => localStorage.getItem('homeBudgetMode') || 'calendar')
  const [notice, setNotice] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [homeView, setHomeView] = useState(() => localStorage.getItem('homeViewMode') || 'default')

  function changeHomeView(next) {
    setHomeView(next)
    localStorage.setItem('homeViewMode', next)
  }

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

  async function fetchData() {
    setLoading(true)
    // 対象月に入ったサブスク・定期支出を、1日付の明細として自動記録する（画面を開いたときに1回）
    if (!recurringApplied.current && isOnline) {
      recurringApplied.current = true
      const { error } = await supabase.rpc('apply_due_recurring')
      if (error) console.warn('定期支出の自動記録に失敗しました', error)
    }
    const [{ data: txData }, { data: catData }, { data: profileData }, { data: assetData }, { data: budgetData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id).order('date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('categories').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at'),
      supabase.from('profiles').select('payday, extra_paydays, credit_payday, saving_rate_goal, salary_amount, show_credit_info, carryover_enabled, avatar_emoji').eq('id', session.user.id).single(),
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
      // 今日が引き落とし日で、今月の未払いがあるカードを知らせる（登録のない明細だけ以前の支払日を使う）
      const [{ data: services }, { data: legacyCards }] = await Promise.all([
        supabase.from('payment_services').select('name, billing_day, billing_asset_id').eq('user_id', session.user.id),
        supabase.from('credit_cards').select('name, billing_day, billing_asset_id').eq('user_id', session.user.id),
      ])
      const cards = mergeCardSettings(services || [], legacyCards || [])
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
    const { data: schedules } = await supabase.from('recurring_schedules')
      .select('*').eq('user_id', session.user.id).eq('is_active', true).order('created_at')
    if (schedules) setRecurringSchedules(schedules)
    // 立替中（まだもらっていない）の判定に使う受け取り記録
    if ((txData || []).some(t => t.advance_amount > 0)) {
      const { data: receiptData } = await rawSupabase.from('advance_receipts').select('transaction_id, amount')
      setAdvanceReceipts(receiptData || [])
    } else {
      setAdvanceReceipts([])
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


  // 表示用の収支（今月取引ベース）
  const income = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  // 支出：使った月ベース（paymentは除外 → 二重計上防止）
  const expense = transactions.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + spendAmount(t), 0)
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

  // 予算ひと目画面用：予算ページのカテゴリ予算と同じ並び（登録順）で、支出がまだないカテゴリも全件表示
  const budgetCats = categories
    .filter(c => c.type === 'expense')
    .map(c => [c.name, catMap[c.name] || 0])
  const categoryBudgetTotal = categories
    .filter(c => c.type === 'expense')
    .reduce((s, c) => s + (catBudgetMap[c.name] || 0), 0)

  const allPaydays = [profile.payday || 25, ...(Array.isArray(profile.extra_paydays) ? profile.extra_paydays.map(extra => extra.day) : [])]
  const daysToPayday = daysUntilNearest(allPaydays)
  const daysToCreditPayday = daysUntilNearest(cardSettings.map(card => card.billing_day))
  const showCredit = profile.show_credit_info !== false
  const pendingAdvance = pendingAdvances(allTransactions, advanceReceipts)
  const dueCredits = nextMonthCredits.filter(t => !t.is_paid && dueCardNames.includes(t.credit_card || ''))

  const yen = value => (hideAmounts ? '¥ ****' : `¥${Math.abs(value).toLocaleString()}`)
  const pageColors = { accent, accentLight, surface, border, ink, muted, danger }
  const openHomeSub = kind => navigate('/home', { state: { homeSub: kind } })
  const closeHomeSub = () => navigate(-1)

  // 今月の請求の画面（一覧・一括支払い・1件ずつの支払い）
  const billsPage = (() => {
    if (homeSub !== 'bills') return null
    const unpaid = nextMonthCredits.filter(t => !t.is_paid)
    const creditItems = unpaid.filter(t => t.type !== 'deferred')
    const deferredItems = unpaid.filter(t => t.type === 'deferred')
    const creditTotal = creditItems.reduce((s, t) => s + t.amount, 0)
    const deferredTotal = deferredItems.reduce((s, t) => s + t.amount, 0)
    const redC = dm ? '#f08080' : '#b23a3a'
    const yelC = dm ? '#fbbf24' : '#92560a'
    const greenC = dm ? '#4ade80' : '#15803d'
    const payButton = color => ({ flex: 1, minWidth: '140px', padding: '10px 12px', borderRadius: '12px', fontSize: '14px', cursor: 'pointer', background: color, border: 'none', color: '#fff', fontWeight: '600' })
    return (
      <SubPage title="今月の請求" onBack={closeHomeSub} colors={pageColors}>
        <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '14px', marginBottom: '10px' }}>
          <div style={{ fontSize: '14px', color: muted }}>未払いの合計</div>
          <div style={{ fontSize: '26px', fontWeight: '700', color: ink, marginTop: '2px' }}>{yen(unpaid.reduce((s, t) => s + t.amount, 0))}</div>
          {unpaid.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '12px' }}>
              {creditItems.length > 0 && <button onClick={() => handleBulkPay('credit')} style={payButton(redC)}>クレカ {yen(creditTotal)} を一括</button>}
              {deferredItems.length > 0 && <button onClick={() => handleBulkPay('deferred')} style={payButton(yelC)}>後払い {yen(deferredTotal)} を一括</button>}
            </div>
          )}
        </div>
        {nextMonthCredits.length === 0 && <div style={{ fontSize: '15px', color: muted, textAlign: 'center', padding: '28px 12px' }}>この月の請求はありません</div>}
        {nextMonthCredits.map(t => {
          const isPaid = t.is_paid
          return (
            <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', marginBottom: '8px', background: surface, border: `1px solid ${border}`, borderRadius: '12px', opacity: isPaid ? 0.6 : 1 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '16px', color: ink, fontWeight: '500', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: isPaid ? 'line-through' : 'none' }}>{t.memo || t.category}</div>
                <div style={{ fontSize: '14px', color: muted, marginTop: '2px', lineHeight: 1.4 }}>{[t.credit_card, t.category, t.date.slice(5).replace('-', '/'), isPaid ? '支払済' : ''].filter(Boolean).join(' · ')}</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '5px', flexShrink: 0 }}>
                <span style={{ fontSize: '16px', fontWeight: '700', color: isPaid ? muted : (t.amount < 0 ? greenC : ink) }}>{t.amount < 0 ? '+' : '-'}{yen(t.amount)}</span>
                {isPaid ? (
                  <button onClick={() => handleUndoPayment(t)} style={{ padding: '5px 12px', borderRadius: '8px', cursor: 'pointer', border: `1px solid ${border}`, fontSize: '14px', background: 'none', color: muted }}>戻す</button>
                ) : (
                  <button onClick={async () => { await processPayment([t]); fetchData() }} style={{ padding: '5px 12px', borderRadius: '8px', cursor: 'pointer', border: 'none', fontSize: '14px', fontWeight: '600', background: accent, color: '#fff' }}>支払った</button>
                )}
              </div>
            </div>
          )
        })}
      </SubPage>
    )
  })()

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
            <div style={{ fontSize: '15px', color: dm ? '#8892a4' : '#9a918a', lineHeight: '1.7', marginBottom: '20px' }}>
              クレカ・後払いを使った月の明細で編集して引き落とし先を設定してください。
              <br /><br />
              口座・財布などが未登録の場合は先に資産管理ページで登録してください。
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button onClick={() => {
                setPaymentAlertModal(null)
                navigate('/assets')
              }} style={{ padding: '11px', background: 'transparent', border: `1px solid ${dm ? '#252a3a' : '#e8e2da'}`, borderRadius: '10px', fontSize: '15px', color: dm ? '#8892a4' : '#9a918a', cursor: 'pointer', textAlign: 'left' }}>
                <AssetIcon type="bank" size={13} color={dm ? '#8892a4' : '#9a918a'} /> 資産管理ページへ →
              </button>
              <button onClick={() => {
                const month = paymentAlertModal.date?.slice(0, 7) || format(currentDate, 'yyyy-MM')
                sessionStorage.setItem('listMonth', month)
                setPaymentAlertModal(null)
                navigate('/list')
              }} style={{ padding: '11px', background: 'transparent', border: `1px solid ${dm ? '#252a3a' : '#e8e2da'}`, borderRadius: '10px', fontSize: '15px', color: dm ? '#8892a4' : '#9a918a', cursor: 'pointer', textAlign: 'left' }}>
                この取引の明細画面へ（{paymentAlertModal.date?.slice(0, 7).replace('-', '年')}月）→
              </button>
              <button onClick={() => setPaymentAlertModal(null)} style={{ padding: '11px', background: 'transparent', border: 'none', fontSize: '15px', color: dm ? '#8892a4' : '#9a918a', cursor: 'pointer' }}>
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
          <div style={{ position: 'relative', background: dm ? '#1a1d2e' : '#fff', borderRadius: '20px', width: '100%', maxWidth: '420px', padding: '28px 24px 32px', zIndex: 1 }}>
            <div style={{ textAlign: 'center', marginBottom: '20px' }}>
              <div style={{ marginBottom: '8px', display: 'flex', justifyContent: 'center' }}><HmIcn type="card" size={36} color={accent} /></div>
              <div style={{ fontSize: '17px', fontWeight: '600', color: ink, marginBottom: '8px' }}>{dueCardNames.filter(Boolean).join('・') || 'クレカ'}の支払い日です！</div>
              <div style={{ fontSize: '15px', color: muted, lineHeight: '1.6' }}>今月の未払い分を、支払い済みにします。</div>
              <div style={{ marginTop: '16px', padding: '14px', background: accentLight, borderRadius: '10px' }}>
                <div style={{ fontSize: '13px', color: muted, marginBottom: '4px' }}>今月の支払い合計</div>
                <div style={{ fontSize: '24px', fontWeight: '600', color: accent }}>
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
            }} style={{ width: '100%', padding: '14px', background: accent, color: '#fff', border: 'none', borderRadius: '10px', fontSize: '16px', fontWeight: '600', cursor: 'pointer', marginBottom: '10px' }}>
              支払った！支出に計算する
            </button>
            <button onClick={() => setShowCreditPaydayModal(false)}
              style={{ width: '100%', padding: '12px', background: 'transparent', color: muted, border: `1px solid ${border}`, borderRadius: '10px', fontSize: '15px', cursor: 'pointer' }}>
              閉じる
            </button>
          </div>
        </div>
      )}

      {billsPage}

      {!billsPage && <>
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
              style={{ background: surface, border: `1px solid ${border}`, borderRadius: '20px', padding: '5px 12px', color: muted, fontSize: '13px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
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

          {/* 右：収入/支出/貯金 + 給料日バー */}
          <div className="home-hdr-right">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '10px' }}>
              {[
                { label: '収入', val: income, color: dm ? '#4ade80' : '#16a34a' },
                { label: '支出', val: expense, color: dm ? '#f87171' : '#dc2626' },
                { label: '貯金', val: saving, color: accent },
              ].map(item => (
                <div key={item.label} style={{ background: surface, borderRadius: '10px', padding: '8px 10px', border: dm ? `1px solid ${border}` : 'none', boxShadow: dm ? 'none' : '0 1px 6px rgba(0,0,0,0.07)' }}>
                  <div style={{ fontSize: '13px', color: muted, marginBottom: '3px' }}>{item.label}</div>
                  <div style={{ fontSize: '15px', fontWeight: '600', color: item.color }}>
                    {hideAmounts ? '****' : `¥${item.val.toLocaleString()}`}
                  </div>
                </div>
              ))}
            </div>
            <div style={{ fontSize: '14px', color: muted, marginBottom: '8px', display: 'flex', justifyContent: 'space-between' }}>
              <span>総資産</span><span style={{ color: ink, fontWeight: '600' }}>{hideAmounts ? '¥ ****' : `¥${netAssets.toLocaleString()}`}</span>
            </div>
            {(() => {
              const pct = periodProgress(allPaydays)
              const urgent = daysToPayday <= 3
              return (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                    <span style={{ fontSize: '14px', color: muted }}>給料日まで{showCredit && daysToCreditPayday !== null ? ` · クレカ支払まで${daysToCreditPayday}日` : ''}</span>
                    <span style={{ fontSize: '15px', color: urgent ? (dm ? '#f87171' : '#dc2626') : accent, fontWeight: '700' }}>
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
              fontSize: '14px', fontWeight: homeView === opt.key ? '700' : '500',
            }}>{opt.label}</button>
          ))}
        </div>

        {homeView === 'budget' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {/* 合計予算 */}
            <div style={{ background: surface, border: dm ? `1px solid ${border}` : 'none', boxShadow: dm ? 'none' : '0 1px 6px rgba(0,0,0,0.07)', borderRadius: '12px', padding: '14px 16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '14px', color: muted }}>合計予算（{homeBudgetMode === 'cycle' ? '給料日サイクル' : '今月'}）</span>
                <button onClick={() => navigate('/budget')} style={{ fontSize: '12px', color: accent, background: accentLight, border: `1px solid ${accent}40`, borderRadius: '6px', padding: '3px 8px', cursor: 'pointer', fontWeight: '600' }}>予算を編集 →</button>
              </div>
              {categoryBudgetTotal > 0 ? (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '6px' }}>
                    <span style={{ fontSize: '22px', fontWeight: '700', color: budgetSpent > categoryBudgetTotal ? (dm ? '#f87171' : '#dc2626') : ink }}>
                      {hideAmounts ? '¥ ****' : `¥${budgetSpent.toLocaleString()}`}
                    </span>
                    <span style={{ fontSize: '14px', color: muted }}>
                      / ¥{categoryBudgetTotal.toLocaleString()}
                    </span>
                  </div>
                  <div style={{ height: '8px', background: border, borderRadius: '4px', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${Math.min(100, Math.round(budgetSpent / categoryBudgetTotal * 100))}%`, background: budgetSpent > categoryBudgetTotal ? (dm ? '#f87171' : '#dc2626') : accent, borderRadius: '4px', transition: 'width 0.5s ease' }} />
                  </div>
                  <div style={{ fontSize: '13px', color: budgetSpent > categoryBudgetTotal ? (dm ? '#f87171' : '#dc2626') : muted, marginTop: '5px' }}>
                    {budgetSpent > categoryBudgetTotal
                      ? `¥${(budgetSpent - categoryBudgetTotal).toLocaleString()} 予算オーバー`
                      : `残り ¥${(categoryBudgetTotal - budgetSpent).toLocaleString()}`}
                  </div>
                </>
              ) : (
                <div style={{ fontSize: '14px', color: muted, textAlign: 'center', padding: '8px 0' }}>
                  カテゴリ予算が未設定です。
                  <button onClick={() => navigate('/budget')} style={{ marginLeft: '4px', background: 'none', border: 'none', color: accent, fontWeight: '600', cursor: 'pointer', fontSize: '14px' }}>設定する →</button>
                </div>
              )}
            </div>

            {/* カテゴリ別予算 */}
            <div style={{ background: surface, border: dm ? `1px solid ${border}` : 'none', boxShadow: dm ? 'none' : '0 1px 6px rgba(0,0,0,0.07)', borderRadius: '12px', overflow: 'hidden' }}>
              <div style={{ padding: '10px 14px', borderBottom: `1px solid ${border}` }}>
                <span style={{ fontSize: '14px', color: muted }}>カテゴリ別予算</span>
              </div>
              <div style={{ padding: '12px 14px' }}>
                {budgetCats.length === 0 ? (
                  <div style={{ fontSize: '14px', color: muted, textAlign: 'center', padding: '12px 0' }}>まだデータがありません</div>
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
                      <div style={{ fontSize: '14px', width: '72px', flexShrink: 0, color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cat}</div>
                      <div style={{ flex: 1 }}>
                        <div style={{ position: 'relative', height: '6px', background: border, borderRadius: '3px', overflow: 'hidden' }}>
                          {budget ? <div style={{ height: '100%', width: `${barWidth}%`, background: barColor, borderRadius: '3px', transition: 'width 0.5s ease' }} /> : null}
                        </div>
                        {budget ? (
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '2px' }}>
                            <span style={{ fontSize: '12px', color: isOver ? barColor : muted }}>
                              {isOver ? `¥${(amt - budget).toLocaleString()} 超過` : `残¥${(budget - amt).toLocaleString()}`}
                            </span>
                            <span style={{ fontSize: '12px', color: muted }}>予算¥{budget.toLocaleString()}</span>
                          </div>
                        ) : (
                          <div style={{ fontSize: '12px', color: muted, marginTop: '2px' }}>予算未設定</div>
                        )}
                      </div>
                      <div style={{ fontSize: '14px', fontWeight: '600', color: barColor, minWidth: '70px', textAlign: 'right' }}>¥{amt.toLocaleString()}</div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        ) : (
        <div>
          {pendingAdvance.total > 0 && <PickerRow label="立替中" value={yen(pendingAdvance.total)} onClick={() => navigate('/advances')} colors={pageColors} />}
          {nextMonthCredits.length > 0 && <PickerRow label="今月の請求" value={yen(nextMonthCredits.filter(t => !t.is_paid).reduce((s, t) => s + t.amount, 0))} onClick={() => openHomeSub('bills')} colors={pageColors} />}
          {showCredit && thisMonthCreditTotal !== 0 && (
            <PickerRow label="来月の請求予定" value={yen(thisMonthCreditTotal)} colors={pageColors}
              onClick={() => { sessionStorage.setItem('listMonth', monthKey); sessionStorage.setItem('listFilterType', 'card_group'); navigate('/list') }} />
          )}
          {recurringSchedules.length > 0 && <PickerRow label="サブスク" value={yen(dueTotalForMonth(recurringSchedules, monthKey))} onClick={() => navigate('/recurring')} colors={pageColors} />}

          {cats.length > 0 && (
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', marginTop: '12px', overflow: 'hidden' }}>
              <div style={{ padding: '10px 14px', borderBottom: `1px solid ${border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '15px', fontWeight: '600', color: ink }}>カテゴリ別</span>
                <span style={{ fontSize: '15px', fontWeight: '600', color: ink }}>{yen(budgetSpent)}</span>
              </div>
              <div style={{ padding: '12px 14px 4px' }}>
                {overBudgetCats.length > 0 && (
                  <div style={{ background: dm ? 'rgba(239,68,68,0.12)' : '#fff5f5', border: `1px solid ${dm ? '#7f1d1d' : '#fca5a5'}`, borderRadius: '8px', padding: '8px 12px', marginBottom: '10px', fontSize: '14px', color: danger }}>
                    {overBudgetCats.map(([cat]) => cat).join('・')} が予算を超えています
                  </div>
                )}
                {cats.map(([cat, amt]) => {
                  const budget = catBudgetMap[cat]
                  const isOver = budget && amt > budget
                  const barWidth = budget ? Math.min(100, Math.round(amt / budget * 100)) : Math.round(amt / maxCat * 100)
                  const barColor = isOver ? danger : getCatColor(cat)
                  const icon = getCatIcon(cat)
                  return (
                    <div key={cat} style={{ marginBottom: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '5px' }}>
                        {icon
                          ? <CatIcon id={icon} size={15} color={getCatColor(cat)} />
                          : <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: getCatColor(cat), flexShrink: 0 }} />}
                        <span style={{ flex: 1, minWidth: 0, fontSize: '15px', color: ink }}>{cat}</span>
                        <span style={{ fontSize: '15px', fontWeight: '600', color: isOver ? danger : ink, flexShrink: 0 }}>{yen(amt)}</span>
                      </div>
                      <div style={{ height: '6px', background: border, borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${barWidth}%`, background: barColor, borderRadius: '3px', transition: 'width 0.5s ease' }} />
                      </div>
                      {budget ? (
                        <div style={{ fontSize: '13px', color: isOver ? danger : muted, marginTop: '3px' }}>
                          {isOver ? `¥${(amt - budget).toLocaleString()} 超過` : `残り ¥${(budget - amt).toLocaleString()}`}（予算 ¥{budget.toLocaleString()}）
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

        </div>
        )}
      </div>
      </>}
      <ActionNotice notice={notice} darkMode={darkMode} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
    </div>
  )
}
