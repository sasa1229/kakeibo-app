import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseOffline'
import { format, startOfMonth, endOfMonth, getDaysInMonth, addMonths, subMonths, addDays, differenceInCalendarDays } from 'date-fns'
import { ja } from 'date-fns/locale'
import { CatIcon } from '../lib/catIcons'
import { getTheme } from '../lib/theme'
import AssetIcon from '../components/AssetIcon'
import {
  calculateCashBudgetSpending,
  DEFERRED_BUDGET_KEY,
  makeBudgetPeriodKey,
  resolveBudgetPeriod,
  resolveDeferredBudgetMode,
} from '../lib/budgetPeriods'

function ProgressBar({ pct, color, bg: bgColor }) {
  return (
    <div style={{ height: '6px', background: bgColor, borderRadius: '3px', overflow: 'hidden' }}>
      <div style={{ height: '100%', width: `${Math.min(100, Math.max(0, pct))}%`, background: color, borderRadius: '3px', transition: 'width 0.5s ease' }} />
    </div>
  )
}

function BdIcon({ type, size = 15, color = 'currentColor' }) {
  const p = { width: size, height: size, fill: 'none', stroke: color, strokeWidth: '1.8', strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24', display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
  switch (type) {
    case 'calendar':
      return <svg {...p}><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
    case 'cycle':
      return <svg {...p}><polyline points="1 4 1 10 7 10"/><polyline points="23 20 23 14 17 14"/><path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10M23 14l-4.64 4.36A9 9 0 0 1 3.51 15"/></svg>
    case 'chart':
      return <svg {...p}><rect x="4" y="14" width="4" height="7" rx="1"/><rect x="10" y="9" width="4" height="12" rx="1"/><rect x="16" y="4" width="4" height="17" rx="1"/><line x1="2" y1="21" x2="22" y2="21"/></svg>
    case 'card':
      return <svg {...p}><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/><circle cx="17" cy="15" r="1.5" fill={color} stroke="none"/></svg>
    case 'tag':
      return <svg {...p}><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><circle cx="7" cy="7" r="1.5" fill={color} stroke="none"/></svg>
    case 'cash':
      return <svg {...p}><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><line x1="6" y1="12" x2="6.01" y2="12" strokeWidth="3"/><line x1="18" y1="12" x2="18.01" y2="12" strokeWidth="3"/></svg>
    case 'deferred':
      return <svg {...p}><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
    case 'reserve':
      return <svg {...p}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
    default:
      return null
  }
}

const PAY_ICONS = { cash: '💴', bank: '🏦', ewallet: '📱', credit: '💳', debit: '💳', savings: '🏛️', other: '💰' }

const NAME_TO_ICON = {
  食費: 'utensils', 外食: 'utensils', 食事: 'utensils', ランチ: 'utensils',
  昼食: 'utensils', 夕食: 'utensils', 朝食: 'utensils', ご飯: 'utensils',
  コーヒー: 'coffee', カフェ: 'coffee', 飲み物: 'coffee', ドリンク: 'coffee',
  お酒: 'beer', 酒: 'beer', アルコール: 'beer', 居酒屋: 'beer',
  交通費: 'train', 電車: 'train', バス: 'bus', 鉄道: 'train',
  車: 'car', ガソリン: 'gas', 駐車場: 'car', 自動車: 'car',
  飛行機: 'plane', 旅行: 'plane', 旅費: 'plane',
  衣服: 'shirt', 洋服: 'shirt', ファッション: 'shirt', 服: 'shirt', アパレル: 'shirt',
  美容: 'scissors', ネイル: 'scissors', 美容院: 'scissors', ヘア: 'scissors', 理容: 'scissors',
  娯楽: 'gamepad', ゲーム: 'gamepad', 趣味: 'gamepad', エンタメ: 'gamepad',
  医療費: 'hospital', 病院: 'hospital', 医療: 'hospital', クリニック: 'hospital',
  薬: 'pill', 医薬品: 'pill', ドラッグ: 'pill',
  日用品: 'shopping-bag', 消耗品: 'shopping-bag', 雑費: 'shopping-bag', 生活用品: 'shopping-bag',
  電気: 'bolt', 電気代: 'bolt', 光熱費: 'bolt', ガス: 'bolt', 水道: 'bolt',
  通信費: 'wifi', スマホ: 'wifi', インターネット: 'wifi', スマートフォン: 'wifi', 携帯: 'wifi',
  家賃: 'home', 住居: 'home', 住宅: 'home', マンション: 'home',
  保険: 'heart', 生命保険: 'heart', 医療保険: 'heart',
  スポーツ: 'dumbbell', ジム: 'dumbbell', 運動: 'dumbbell', フィットネス: 'dumbbell',
  書籍: 'book', 本: 'book', 雑誌: 'book', 教育: 'graduation',
  贈り物: 'gift', プレゼント: 'gift', 交際費: 'gift', お祝い: 'gift',
  子供: 'baby', 育児: 'baby', 子育て: 'baby', キッズ: 'baby',
  ペット: 'paw', 犬: 'paw', 猫: 'paw',
  植物: 'flower', 花: 'flower', 園芸: 'flower',
  音楽: 'music', ライブ: 'music', コンサート: 'music',
  映画: 'film', 動画: 'film', 映像: 'film',
  カメラ: 'camera', 写真: 'camera',
  旅: 'map-pin', 観光: 'map-pin',
  自転車: 'bike', サイクル: 'bike',
  スマホ代: 'phone', 電話: 'phone',
  家電: 'tv', 電化製品: 'tv',
  財布: 'wallet', 小遣い: 'wallet', 小づかい: 'wallet',
  投資: 'trending-up', 株: 'trending-up',
  銀行: 'landmark', 金融: 'landmark',
  時計: 'watch', アクセサリー: 'watch',
  アウトドア: 'tree', キャンプ: 'tree',
  仕事: 'briefcase', 仕事用: 'briefcase', 業務: 'briefcase',
}

function resolveIcon(c) {
  if (c.icon && !c.icon.startsWith('ti-')) return c.icon
  for (const [key, icon] of Object.entries(NAME_TO_ICON)) {
    if (c.name?.includes(key)) return icon
  }
  return null
}

function catKey(name, isCycle) { return isCycle ? `__cyc:${name}` : name }
function ccKey(id, isCycle) { return isCycle ? `__cyc_cc:${id}` : `__cc:${id}` }
function cashKey(id, isCycle) { return isCycle ? `__cyc_cash:${id}` : `__cash:${id}` }

export default function Budget({ session, darkMode, accentColor = 'rose' }) {
  const today = new Date()

  const [currentDate, setCurrentDate] = useState(new Date())
  const [activeTab, setActiveTab] = useState('overview')
  const [useCycle, setUseCycle] = useState(() => localStorage.getItem('budgetUseCycle') === 'true')
  const [payday, setPayday] = useState(25)
  const [editingPayday, setEditingPayday] = useState(false)
  const [paydayInput, setPaydayInput] = useState('25')
  const [assets, setAssets] = useState([])
  const [creditMethods, setCreditMethods] = useState([])
  const [transactions, setTransactions] = useState([])
  const [recurringSchedules, setRecurringSchedules] = useState([])
  const [allBudgets, setAllBudgets] = useState({})
  const [categories, setCategories] = useState([])
  const [editLimit, setEditLimit] = useState(null)
  const [limitInput, setLimitInput] = useState('')
  const [editBudget, setEditBudget] = useState(null)
  const [budgetInput, setBudgetInput] = useState('')
  const [editSpent, setEditSpent] = useState(null)
  const [spentInput, setSpentInput] = useState('')
  const [manualSpents, setManualSpents] = useState({})
  const [loading, setLoading] = useState(true)
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [homeBudgetMode, setHomeBudgetMode] = useState(() => localStorage.getItem('homeBudgetMode') || 'calendar')
  const [showGuide, setShowGuide] = useState(false)
  const [earmarkDone, setEarmarkDone] = useState({})
  const [addingEarmark, setAddingEarmark] = useState(false)
  const [earmarkNameInput, setEarmarkNameInput] = useState('')
  const [earmarkAmountInput, setEarmarkAmountInput] = useState('')
  const [selectedPaymentAssets, setSelectedPaymentAssets] = useState(() => {
    try { return JSON.parse(localStorage.getItem('paymentTabAssets') || '[]') } catch { return [] }
  })
  const [showAssetPicker, setShowAssetPicker] = useState(false)
  const [saveError, setSaveError] = useState('')

  const { dm, accent, accentLight, bg, surface, ink, muted, border } = getTheme(darkMode, accentColor)
  const surface2 = dm ? '#1a1f2e' : '#f8f6f3'
  const inputBg = dm ? '#1c2030' : '#faf8f5'
  const pbBg = dm ? '#252a3a' : '#f0ede8'

  const pd = Math.min(28, Math.max(1, parseInt(payday) || 25))

  // Period calculation
  let periodStart, periodEnd
  if (useCycle) {
    periodStart = new Date(currentDate.getFullYear(), currentDate.getMonth(), pd)
    periodEnd = addDays(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, pd), -1)
  } else {
    periodStart = startOfMonth(currentDate)
    periodEnd = endOfMonth(currentDate)
  }

  const periodStartKey = format(periodStart, 'yyyy-MM-dd')
  const periodEndKey = format(periodEnd, 'yyyy-MM-dd')
  const todayKey = format(today, 'yyyy-MM-dd')
  const daysInPeriod = differenceInCalendarDays(periodEnd, periodStart) + 1
  const isCurrentPeriod = todayKey >= periodStartKey && todayKey <= periodEndKey
  const isPastPeriod = periodEndKey < todayKey
  const dayOfPeriod = isCurrentPeriod ? differenceInCalendarDays(today, periodStart) + 1 : (isPastPeriod ? daysInPeriod : 0)
  const daysLeft = isCurrentPeriod ? Math.max(1, daysInPeriod - dayOfPeriod + 1) : (isPastPeriod ? 0 : daysInPeriod)
  const budgetMode = useCycle ? 'cycle' : 'calendar'
  const budgetPeriodId = useCycle ? periodStartKey : format(currentDate, 'yyyy-MM')
  const budgets = useMemo(
    () => resolveBudgetPeriod(allBudgets, budgetMode, budgetPeriodId),
    [allBudgets, budgetMode, budgetPeriodId],
  )
  const periodLabel = useCycle
    ? `${format(periodStart, 'M/d')}〜${format(periodEnd, 'M/d')}`
    : format(currentDate, 'yyyy年M月', { locale: ja })

  useEffect(() => { fetchData() }, [])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  useEffect(() => {
    const done = {}
    Object.keys(budgets).filter(k => k.startsWith('__earmark:')).forEach(k => {
      const name = k.slice(10)
      done[name] = localStorage.getItem(`emd:${periodStartKey}:${name}`) === '1'
    })
    setEarmarkDone(done)
  }, [periodStartKey, budgets])

  useEffect(() => {
    const map = {}
    categories.forEach(c => {
      const raw = localStorage.getItem(`mspent:${periodStartKey}:${c.name}`)
      if (raw !== null) map[c.name] = parseInt(raw) || 0
    })
    setManualSpents(map)
  }, [periodStartKey, categories])

  function saveHomeBudgetMode(mode) {
    setHomeBudgetMode(mode)
    localStorage.setItem('homeBudgetMode', mode)
    window.dispatchEvent(new Event('homeBudgetModeChange'))
  }

  async function fetchData() {
    setLoading(true)
    const [
      { data: assetData }, { data: txData }, { data: rsData },
      { data: budgetData }, { data: catData }, { data: profileData },
      { data: cardData }, { data: serviceData },
    ] = await Promise.all([
      supabase.from('assets').select('*').eq('user_id', session.user.id).order('sort_order'),
      supabase.from('transactions').select('*').eq('user_id', session.user.id),
      supabase.from('recurring_schedules').select('*').eq('user_id', session.user.id).eq('is_active', true),
      supabase.from('budgets').select('*').eq('user_id', session.user.id),
      supabase.from('categories').select('*').eq('user_id', session.user.id).eq('type', 'expense').order('sort_order'),
      supabase.from('profiles').select('payday').eq('id', session.user.id).single(),
      supabase.from('credit_cards').select('*').eq('user_id', session.user.id),
      supabase.from('payment_services').select('*').eq('user_id', session.user.id),
    ])
    if (assetData) setAssets(assetData)
    if (txData) setTransactions(txData)
    if (rsData) setRecurringSchedules(rsData)
    if (budgetData) {
      const map = {}
      budgetData.forEach(b => { map[b.category] = b.amount })
      setAllBudgets(map)
    }
    if (catData) setCategories(catData)
    if (profileData?.payday) {
      setPayday(profileData.payday)
      setPaydayInput(String(profileData.payday))
    }
    const methodMap = new Map()
    ;[...(cardData || []), ...(serviceData || []).filter(service => ['credit_card', 'deferred'].includes(service.kind))]
      .forEach(method => {
        if (method.name && !methodMap.has(method.name)) methodMap.set(method.name, method)
      })
    setCreditMethods([...methodMap.values()])
    setLoading(false)
  }

  function navigatePeriod(dir) {
    setCurrentDate(d => dir > 0 ? addMonths(d, 1) : subMonths(d, 1))
  }

  function toggleCycle() {
    const next = !useCycle
    localStorage.setItem('budgetUseCycle', String(next))
    if (next) {
      const thisMonthPD = new Date(today.getFullYear(), today.getMonth(), pd)
      setCurrentDate(today < thisMonthPD ? subMonths(today, 1) : today)
    } else {
      setCurrentDate(today)
    }
    setUseCycle(next)
  }

  async function persistBudget(key, amount) {
    const value = parseInt(amount) || 0
    const storageKey = key.startsWith('__earmark:')
      ? key
      : makeBudgetPeriodKey(key, budgetMode, budgetPeriodId)
    const { error } = await supabase.from('budgets').upsert(
      { user_id: session.user.id, category: storageKey, amount: value },
      { onConflict: 'user_id,category' }
    )
    if (error) {
      setSaveError(error.message || '予算を保存できませんでした')
      return false
    }
    setAllBudgets(p => ({ ...p, [storageKey]: value }))
    setSaveError('')
    return true
  }

  async function saveLimit(key, amount) {
    if (!await persistBudget(key, amount)) return
    setEditLimit(null)
  }

  async function saveBudgetKey(key, amount) {
    return persistBudget(key, amount)
  }

  async function saveCategoryBudget(cat, amount) {
    const key = catKey(cat, useCycle)
    if (!await persistBudget(key, amount)) return
    setEditBudget(null)
  }

  async function setDeferredMode(include) {
    await persistBudget(DEFERRED_BUDGET_KEY, include ? 1 : 0)
  }

  async function savePayday(day) {
    const d = Math.min(28, Math.max(1, parseInt(day) || 25))
    const { error } = await supabase.from('profiles').update({ payday: d }).eq('id', session.user.id)
    if (error) { setSaveError(error.message || '給料日を保存できませんでした'); return }
    setSaveError('')
    setPayday(d)
    setPaydayInput(String(d))
    setEditingPayday(false)
  }

  function toggleEarmarkDone(name) {
    const lsKey = `emd:${periodStartKey}:${name}`
    const next = !earmarkDone[name]
    if (next) localStorage.setItem(lsKey, '1')
    else localStorage.removeItem(lsKey)
    setEarmarkDone(p => ({ ...p, [name]: next }))
  }

  async function saveEarmark(name, amount) {
    if (!name.trim() || !amount) return
    if (!await saveBudgetKey(`__earmark:${name.trim()}`, amount)) return
    setAddingEarmark(false)
    setEarmarkNameInput('')
    setEarmarkAmountInput('')
  }

  async function deleteEarmark(name) {
    const key = `__earmark:${name}`
    const { error } = await supabase.from('budgets').delete().eq('user_id', session.user.id).eq('category', key)
    if (error) { setSaveError(error.message || '先取り項目を削除できませんでした'); return }
    setAllBudgets(p => { const n = { ...p }; delete n[key]; return n })
    setSaveError('')
  }

  function saveManualSpent(catName, value) {
    const key = `mspent:${periodStartKey}:${catName}`
    if (value === '' || value === null) {
      localStorage.removeItem(key)
      setManualSpents(p => { const n = { ...p }; delete n[catName]; return n })
    } else {
      const val = parseInt(value) || 0
      localStorage.setItem(key, String(val))
      setManualSpents(p => ({ ...p, [catName]: val }))
    }
    setEditSpent(null)
  }

  function togglePaymentAsset(id) {
    const next = selectedPaymentAssets.includes(id)
      ? selectedPaymentAssets.filter(x => x !== id)
      : [...selectedPaymentAssets, id]
    setSelectedPaymentAssets(next)
    localStorage.setItem('paymentTabAssets', JSON.stringify(next))
  }

  // Derived data
  const periodTx = transactions.filter(t => t.date && t.date >= periodStartKey && t.date <= periodEndKey)

  const deferredTotalKey = useCycle ? '__cyc_deferredtotal' : '__deferredtotal'
  const cashTotalKey = useCycle ? '__cyc_cashtotal' : '__cashtotal'
  const deferredSpent = periodTx.filter(t => ['deferred', 'credit'].includes(t.type)).reduce((s, t) => s + t.amount, 0)
  const includeDeferred = resolveDeferredBudgetMode(budgets)
  const { categorySpending: catMap, totalSpent } = calculateCashBudgetSpending(
    periodTx,
    categories,
    manualSpents,
    includeDeferred,
  )
  const cashSpent = totalSpent

  const totalBudget = categories.reduce((s, c) => s + (budgets[catKey(c.name, useCycle)] || 0), 0)
  const effectiveSpent = (catName) => catName in manualSpents ? manualSpents[catName] : (catMap[catName] || 0)

  const overBudgets = categories
    .filter(c => (budgets[catKey(c.name, useCycle)] || 0) > 0 && effectiveSpent(c.name) > budgets[catKey(c.name, useCycle)])
    .map(c => ({ cat: c.name, limit: budgets[catKey(c.name, useCycle)], spent: effectiveSpent(c.name), over: effectiveSpent(c.name) - budgets[catKey(c.name, useCycle)] }))

  const remaining = totalBudget - totalSpent
  const dailyRemaining = daysLeft > 0 ? Math.round(remaining / daysLeft) : 0
  const projectedTotal = (dayOfPeriod > 0 ? totalSpent / dayOfPeriod : 0) * daysInPeriod
  const totalPct = totalBudget > 0 ? Math.min(100, Math.round(totalSpent / totalBudget * 100)) : 0

  let paceLabel = isCurrentPeriod ? '-' : (isPastPeriod ? '期間終了' : '開始前'), paceColor = muted
  if (totalBudget > 0 && isCurrentPeriod) {
    const r = projectedTotal / totalBudget
    if (r > 1.15) { paceLabel = '多め ⚠️'; paceColor = '#dc2626' }
    else if (r > 1.0) { paceLabel = 'やや多め'; paceColor = '#f97316' }
    else if (r > 0.85) { paceLabel = 'ちょうど 👌'; paceColor = dm ? '#4ade80' : '#16a34a' }
    else { paceLabel = '少なめ ✨'; paceColor = accent }
  }

  const upcomingRecurring = recurringSchedules.filter(s => {
    const months = [...new Set([format(periodStart, 'yyyy-MM'), format(periodEnd, 'yyyy-MM')])]
    return months.some(m => {
      const dInM = getDaysInMonth(new Date(m + '-01'))
      if (s.payment_day > dInM) return false
      const dateStr = `${m}-${String(s.payment_day).padStart(2, '0')}`
      if (dateStr < format(today, 'yyyy-MM-dd') || dateStr < periodStartKey || dateStr > periodEndKey) return false
      if (s.payment_months > 1) {
        const created = new Date(s.created_at)
        const check = new Date(m + '-01')
        const diff = (check.getFullYear() - created.getFullYear()) * 12 + (check.getMonth() - created.getMonth())
        if (diff % s.payment_months !== 0) return false
      }
      return !periodTx.some(t => t.is_recurring && t.memo === s.name && t.date === dateStr)
    })
  })
  const upcomingTotal = upcomingRecurring.reduce((s, r) => s + r.amount, 0)
  const earmarks = Object.entries(budgets)
    .filter(([k]) => k.startsWith('__earmark:'))
    .map(([k, v]) => ({ name: k.slice(10), amount: v, done: earmarkDone[k.slice(10)] || false }))
  const incomeKey = useCycle ? '__cyc_income' : '__income'
  const income = budgets[incomeKey] || 0
  const totalEarmarksAll = earmarks.reduce((s, e) => s + e.amount, 0)
  const usableIncome = income > 0 ? income - totalEarmarksAll : 0
  const freeAmount = income > 0
    ? usableIncome - upcomingTotal
    : remaining - upcomingTotal
  const creditLimit = budgets[deferredTotalKey]
  const hasCreditLimit = creditLimit !== undefined && creditLimit > 0
  const creditFree = hasCreditLimit ? Math.max(0, creditLimit - deferredSpent) : 0
  const totalFreeAmount = freeAmount + creditFree

  const assetSpendMap = {}
  periodTx.filter(t => t.type === 'expense' && t.asset_id).forEach(t => {
    assetSpendMap[t.asset_id] = (assetSpendMap[t.asset_id] || 0) + t.amount
  })
  const creditSpendMap = {}
  periodTx.filter(t => ['credit', 'deferred'].includes(t.type) && t.credit_card).forEach(t => {
    creditSpendMap[t.credit_card] = (creditSpendMap[t.credit_card] || 0) + t.amount
  })

  const paymentOptions = useMemo(() => [
    ...creditMethods.map(method => ({ ...method, trackingId: `card:${method.name}`, trackingType: 'card', type: 'credit' })),
    ...assets.map(asset => ({ ...asset, trackingId: `asset:${asset.id}`, trackingType: 'asset' })),
  ], [assets, creditMethods])
  const selectedPaymentOptions = paymentOptions.filter(option =>
    selectedPaymentAssets.includes(option.trackingId) || selectedPaymentAssets.includes(option.id),
  )

  useEffect(() => {
    if (!paymentOptions.length || !selectedPaymentAssets.length) return
    const normalized = [...new Set(selectedPaymentAssets.map(selected => {
      const option = paymentOptions.find(item => item.trackingId === selected || item.id === selected)
      return option?.trackingId
    }).filter(Boolean))]
    if (JSON.stringify(normalized) !== JSON.stringify(selectedPaymentAssets)) {
      setSelectedPaymentAssets(normalized)
      localStorage.setItem('paymentTabAssets', JSON.stringify(normalized))
    }
  }, [paymentOptions, selectedPaymentAssets])
  const isSideNav = navStyle === 'side'

  const tabStyle = (key) => ({
    flex: 1, padding: '8px 4px', border: 'none', cursor: 'pointer',
    fontSize: '12px', fontWeight: activeTab === key ? '700' : '400',
    background: activeTab === key ? accent : 'transparent',
    color: activeTab === key ? '#fff' : muted,
    borderRadius: '8px', transition: 'all 0.15s',
  })

  function PaymentCard({ a, spent, limitKey, isCredit }) {
    const limit = budgets[limitKey] || 0
    const isOver = limit > 0 && spent > limit
    const pct = limit > 0 ? Math.round(spent / limit * 100) : 0
    const barColor = isOver ? '#dc2626' : (a.color || accent)
    const isEditing = editLimit === limitKey

    return (
      <div style={{ background: surface, border: `1px solid ${isOver ? '#fca5a5' : border}`, borderRadius: '14px', padding: '14px', marginBottom: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
          <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: (a.color || accent) + '22', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <AssetIcon type={isCredit ? 'credit' : a.type} size={20} color={a.color || accent} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: '14px', fontWeight: '600', color: ink }}>{a.name}</div>
            <div style={{ fontSize: '10px', color: muted }}>{isCredit ? '今期の利用合計' : '今期の支出'}</div>
          </div>
          {isOver && <span style={{ fontSize: '10px', color: '#dc2626', background: '#fee2e2', padding: '2px 8px', borderRadius: '4px', fontWeight: '600' }}>オーバー</span>}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '12px' }}>
          <div style={{ textAlign: 'center', background: surface2, borderRadius: '8px', padding: '8px 4px' }}>
            <div style={{ fontSize: '10px', color: muted, marginBottom: '3px' }}>使った</div>
            <div style={{ fontSize: '14px', fontWeight: '700', color: dm ? '#f87171' : '#dc2626' }}>¥{spent.toLocaleString()}</div>
          </div>
          <div
            style={{ textAlign: 'center', background: surface2, borderRadius: '8px', padding: '8px 4px', cursor: isEditing ? 'default' : 'pointer' }}
            onClick={() => !isEditing && (setEditLimit(limitKey), setLimitInput(budgets[limitKey] || ''))}
          >
            <div style={{ fontSize: '10px', color: muted, marginBottom: '3px' }}>{isCredit ? '月上限' : '月予算'}</div>
            {isEditing ? (
              <input type="number" value={limitInput} onChange={e => setLimitInput(e.target.value)}
                style={{ width: '68px', padding: '2px 4px', border: `1px solid ${accent}`, borderRadius: '4px', fontSize: '12px', background: surface, color: ink, outline: 'none', textAlign: 'center' }}
                autoFocus onClick={e => e.stopPropagation()} />
            ) : (
              <div style={{ fontSize: '14px', fontWeight: '700', color: limit > 0 ? ink : accent }}>
                {limit > 0 ? `¥${limit.toLocaleString()}` : '設定'}
              </div>
            )}
          </div>
          <div style={{ textAlign: 'center', background: isOver ? '#fee2e2' : surface2, borderRadius: '8px', padding: '8px 4px' }}>
            <div style={{ fontSize: '10px', color: muted, marginBottom: '3px' }}>{isOver ? 'オーバー' : 'あと使える'}</div>
            <div style={{ fontSize: '14px', fontWeight: '700', color: limit > 0 ? (isOver ? '#dc2626' : (dm ? '#4ade80' : '#16a34a')) : muted }}>
              {limit > 0 ? (isOver ? `+¥${(spent - limit).toLocaleString()}` : `¥${(limit - spent).toLocaleString()}`) : '-'}
            </div>
          </div>
        </div>

        {isEditing ? (
          <div style={{ display: 'flex', gap: '6px' }}>
            <button onClick={() => saveLimit(limitKey, limitInput)}
              style={{ flex: 1, padding: '8px', background: a.color || accent, color: '#fff', border: 'none', borderRadius: '8px', fontSize: '12px', cursor: 'pointer', fontWeight: '600' }}>保存</button>
            <button onClick={() => setEditLimit(null)}
              style={{ padding: '8px 14px', background: surface2, color: muted, border: 'none', borderRadius: '8px', fontSize: '12px', cursor: 'pointer' }}>×</button>
          </div>
        ) : limit > 0 ? (
          <>
            <ProgressBar pct={pct} color={barColor} bg={pbBg} />
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '4px', fontSize: '10px', color: muted }}>
              <span>¥{spent.toLocaleString()} / ¥{limit.toLocaleString()}</span>
              <span style={{ color: isOver ? '#dc2626' : muted, fontWeight: '600' }}>{pct}%</span>
            </div>
          </>
        ) : (
          <div style={{ fontSize: '11px', color: muted, textAlign: 'center' }}>「設定」をタップして予算を入力</div>
        )}
      </div>
    )
  }

  return (
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : '70px', maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>

      {/* Header */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '10px 16px 12px' }}>
        <div style={{ fontSize: '18px', fontWeight: '700', color: ink, marginBottom: '12px' }}>予算管理</div>
        {saveError && (
          <div role="alert" style={{ background: '#fee2e2', border: '1px solid #fca5a5', color: '#b42318', borderRadius: '8px', padding: '8px 10px', marginBottom: '10px', fontSize: '12px' }}>
            {saveError}
          </div>
        )}

        {/* Mode toggle */}
        <div style={{ display: 'flex', gap: '6px', marginBottom: '10px' }}>
          {[
            { label: 'カレンダー月', icon: 'calendar', val: false },
            { label: '給料日サイクル', icon: 'cycle', val: true },
          ].map(({ label, icon, val }) => (
            <button key={String(val)} onClick={() => val !== useCycle && toggleCycle()} style={{
              flex: 1, padding: '7px', borderRadius: '8px',
              border: `1px solid ${useCycle === val ? accent : border}`,
              background: useCycle === val ? accentLight : surface,
              color: useCycle === val ? accent : muted,
              fontSize: '12px', fontWeight: useCycle === val ? '700' : '400', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
            }}>
              <BdIcon type={icon} size={13} color={useCycle === val ? accent : muted} />
              {label}
            </button>
          ))}
        </div>

        {/* ホームへの反映モード */}
        <div style={{ background: surface, borderRadius: '10px', padding: '8px 12px', border: `1px solid ${border}`, marginBottom: '10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: '12px', color: muted }}>ホームへの反映</span>
          <div style={{ display: 'flex', gap: '5px' }}>
            {[
              { label: 'カレンダー月', val: 'calendar' },
              { label: '給料日サイクル', val: 'cycle' },
            ].map(({ label, val }) => (
              <button key={val} onClick={() => saveHomeBudgetMode(val)} style={{
                padding: '4px 10px', borderRadius: '6px',
                border: `1px solid ${homeBudgetMode === val ? accent : border}`,
                background: homeBudgetMode === val ? accentLight : 'transparent',
                color: homeBudgetMode === val ? accent : muted,
                fontSize: '11px', fontWeight: homeBudgetMode === val ? '700' : '400', cursor: 'pointer',
              }}>{label}</button>
            ))}
          </div>
        </div>

        {/* Payday setting */}
        {useCycle && (
          <div style={{ background: surface, borderRadius: '10px', padding: '8px 12px', border: `1px solid ${border}`, marginBottom: '10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '12px', color: muted }}>給料日</span>
            {editingPayday ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <input type="number" min="1" max="28" value={paydayInput}
                  onChange={e => setPaydayInput(e.target.value)}
                  style={{ width: '50px', padding: '4px 8px', border: `1px solid ${border}`, borderRadius: '6px', fontSize: '13px', background: inputBg, color: ink, outline: 'none', textAlign: 'center' }}
                  autoFocus />
                <span style={{ fontSize: '12px', color: muted }}>日</span>
                <button onClick={() => savePayday(paydayInput)}
                  style={{ padding: '4px 10px', background: accent, color: '#fff', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', fontWeight: '600' }}>保存</button>
                <button onClick={() => setEditingPayday(false)}
                  style={{ padding: '4px 8px', background: surface2, color: muted, border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}>×</button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '15px', fontWeight: '700', color: ink }}>毎月{payday}日</span>
                <button onClick={() => setEditingPayday(true)}
                  style={{ background: 'none', border: 'none', color: accent, fontSize: '11px', cursor: 'pointer' }}>変更</button>
              </div>
            )}
          </div>
        )}

        {/* Period navigation */}
        <div style={{ background: surface, borderRadius: '12px', padding: '8px 14px', border: `1px solid ${border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: totalBudget > 0 ? '10px' : '0' }}>
          <button onClick={() => navigatePeriod(-1)} style={{ width: '32px', height: '32px', borderRadius: '50%', background: accentLight, border: `1px solid ${border}`, color: accent, fontSize: '18px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>‹</button>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '16px', fontWeight: '700', color: ink }}>{periodLabel}</div>
            {isCurrentPeriod && <div style={{ fontSize: '10px', color: accent, marginTop: '1px' }}>今の期間</div>}
          </div>
          <button onClick={() => navigatePeriod(1)} style={{ width: '32px', height: '32px', borderRadius: '50%', background: accentLight, border: `1px solid ${border}`, color: accent, fontSize: '18px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>›</button>
        </div>

        {/* Summary bar */}
        {totalBudget > 0 && (
          <div style={{ background: surface, borderRadius: '12px', padding: '10px 14px', border: `1px solid ${remaining < 0 ? '#fca5a5' : border}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span style={{ fontSize: '12px', fontWeight: '600', color: ink }}>
                ¥{totalSpent.toLocaleString()} <span style={{ fontSize: '10px', color: muted, fontWeight: '400' }}>/ ¥{totalBudget.toLocaleString()}</span>
              </span>
              <span style={{ fontSize: '12px', fontWeight: '700', color: remaining < 0 ? '#dc2626' : (dm ? '#4ade80' : '#16a34a') }}>
                {remaining < 0 ? `¥${Math.abs(remaining).toLocaleString()} オーバー` : `残り ¥${remaining.toLocaleString()}`}
              </span>
            </div>
            <ProgressBar pct={totalPct} color={remaining < 0 ? '#dc2626' : accent} bg={pbBg} />
            <div style={{ fontSize: '10px', color: muted, marginTop: '4px', textAlign: 'right' }}>{totalPct}%使用</div>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div style={{ padding: '12px 16px 0' }}>
        <div style={{ display: 'flex', background: surface, borderRadius: '10px', padding: '3px', border: `1px solid ${border}` }}>
          {[
            { key: 'overview',  icon: 'chart',    label: '概要' },
            { key: 'category',  icon: 'tag',      label: 'カテゴリ' },
            { key: 'payment',   icon: 'card',     label: '支払い' },
          ].map(t => (
            <button key={t.key} onClick={() => setActiveTab(t.key)} style={{ ...tabStyle(t.key), display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}>
              <BdIcon type={t.icon} size={13} color={activeTab === t.key ? '#fff' : muted} />
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ padding: '14px 16px' }}>

        {/* ===== TAB: 概要 ===== */}
        {activeTab === 'overview' && (
          <>
            {/* セットアップガイド */}
            {(() => {
              const hasCatBudget = categories.some(c => (budgets[catKey(c.name, useCycle)] || 0) > 0)
              const items = [
                {
                  label: 'クレカ月上限',
                  desc: '後払い・クレカの月合計上限（使いすぎ防止）',
                  done: budgets[deferredTotalKey] !== undefined,
                  value: budgets[deferredTotalKey] !== undefined
                    ? (budgets[deferredTotalKey] === 0 ? '封印中' : `¥${budgets[deferredTotalKey].toLocaleString()}`)
                    : null,
                  action: () => { setEditLimit(deferredTotalKey); setLimitInput(budgets[deferredTotalKey] > 0 ? String(budgets[deferredTotalKey]) : '') },
                },
                {
                  label: '現金・口座予算',
                  desc: '現金・銀行口座での支出の月予算',
                  done: (budgets[cashTotalKey] || 0) > 0,
                  value: (budgets[cashTotalKey] || 0) > 0 ? `¥${(budgets[cashTotalKey]).toLocaleString()}` : null,
                  action: () => { setEditLimit(cashTotalKey); setLimitInput(String(budgets[cashTotalKey] || '')) },
                },
                {
                  label: 'カテゴリ別予算',
                  desc: '食費・交通費などの項目ごとの上限',
                  done: hasCatBudget,
                  value: hasCatBudget ? `${categories.filter(c => (budgets[catKey(c.name, useCycle)] || 0) > 0).length}件設定済み` : null,
                  action: () => setActiveTab('category'),
                },
              ]
              const doneCount = items.filter(i => i.done).length
              const allDone = doneCount === items.length
              const expanded = showGuide || !allDone

              return (
                <div style={{ background: dm ? '#1a1f2e' : (allDone ? surface : '#f8f6ff'), border: `1px solid ${allDone ? border : accent + '33'}`, borderRadius: '14px', marginBottom: '14px', overflow: 'hidden' }}>
                  {/* ヘッダー行（常時表示） */}
                  <div
                    onClick={() => allDone && setShowGuide(v => !v)}
                    style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: allDone ? 'pointer' : 'default' }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {allDone ? (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={dm ? '#4ade80' : '#16a34a'} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                      ) : (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                      )}
                      <span style={{ fontSize: '12px', fontWeight: '700', color: allDone ? (dm ? '#4ade80' : '#16a34a') : ink }}>
                        {allDone ? '予算の設定が完了しています' : '予算の設定をしてみよう'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {!allDone && <span style={{ fontSize: '11px', color: accent, fontWeight: '700' }}>{doneCount}/{items.length} 完了</span>}
                      {allDone && (
                        <span style={{ fontSize: '11px', color: muted, display: 'flex', alignItems: 'center', gap: '3px' }}>
                          {expanded ? '閉じる' : '見直す'}
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            {expanded ? <polyline points="18 15 12 9 6 15"/> : <polyline points="6 9 12 15 18 9"/>}
                          </svg>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 展開コンテンツ */}
                  {expanded && (
                    <div style={{ borderTop: `1px solid ${border}`, padding: '4px 16px 12px' }}>
                      {!allDone && (
                        <div style={{ height: '4px', background: dm ? '#252a3a' : '#e8e2da', borderRadius: '2px', overflow: 'hidden', margin: '10px 0 12px' }}>
                          <div style={{ height: '100%', width: `${doneCount / items.length * 100}%`, background: accent, borderRadius: '2px', transition: 'width 0.5s ease' }} />
                        </div>
                      )}
                      {items.map((item, i) => (
                        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 0', borderBottom: i < items.length - 1 ? `1px solid ${border}` : 'none' }}>
                          <div style={{ width: '22px', height: '22px', borderRadius: '50%', border: `2px solid ${item.done ? accent : (dm ? '#3a4050' : '#d0ccc8')}`, background: item.done ? accent : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'all 0.2s' }}>
                            {item.done && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>}
                          </div>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: '12px', fontWeight: '600', color: ink }}>{item.label}</div>
                            <div style={{ fontSize: '10px', color: muted, marginTop: '1px' }}>
                              {item.done && item.value ? <span style={{ color: accent, fontWeight: '600' }}>{item.value}</span> : item.desc}
                            </div>
                          </div>
                          <button onClick={item.action} style={{ padding: '5px 12px', background: item.done ? surface2 : accentLight, border: `1px solid ${item.done ? border : accent + '55'}`, borderRadius: '8px', color: item.done ? muted : accent, fontSize: '11px', fontWeight: '600', cursor: 'pointer', flexShrink: 0 }}>
                            {item.done ? '変更' : '設定する →'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })()}

            {/* 先取り・確保リスト */}
            {(() => {
              const reserveColor = dm ? '#a78bfa' : '#7c3aed'
              const doneCount = earmarks.filter(e => e.done).length
              const isEditingIncome = editLimit === incomeKey
              return (
                <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '12px 14px', marginBottom: '10px' }}>
                  {/* ヘッダー */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                    <div style={{ width: '28px', height: '28px', borderRadius: '8px', background: reserveColor + '20', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <BdIcon type="reserve" size={14} color={reserveColor} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <span style={{ fontSize: '13px', fontWeight: '600', color: ink }}>先取り・確保</span>
                      {earmarks.length > 0 && (
                        <span style={{ fontSize: '10px', color: muted, marginLeft: '6px' }}>{doneCount}/{earmarks.length} 確保済</span>
                      )}
                    </div>
                    {!addingEarmark && (
                      <button onClick={() => setAddingEarmark(true)}
                        style={{ padding: '3px 10px', background: reserveColor + '18', border: `1px solid ${reserveColor}44`, borderRadius: '6px', color: reserveColor, fontSize: '11px', cursor: 'pointer', fontWeight: '600' }}>
                        + 追加
                      </button>
                    )}
                  </div>

                  {/* 収入入力 */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderTop: `1px solid ${border}` }}>
                    <span style={{ fontSize: '12px', color: muted }}>今期の収入</span>
                    {isEditingIncome ? (
                      <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                        <input type="number" value={limitInput} onChange={e => setLimitInput(e.target.value)}
                          placeholder="例: 100000" autoFocus
                          style={{ width: '100px', padding: '4px 6px', border: `1px solid ${accent}`, borderRadius: '6px', fontSize: '13px', background: inputBg, color: ink, outline: 'none', textAlign: 'right' }} />
                        <button onClick={async () => { if (await saveBudgetKey(incomeKey, limitInput)) setEditLimit(null) }}
                          style={{ padding: '4px 10px', background: accent, color: '#fff', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', fontWeight: '600' }}>保存</button>
                        <button onClick={() => setEditLimit(null)}
                          style={{ padding: '4px 8px', background: surface2, color: muted, border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}>×</button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '15px', fontWeight: '700', color: income > 0 ? ink : muted }}>
                          {income > 0 ? `¥${income.toLocaleString()}` : '未設定'}
                        </span>
                        <button onClick={() => { setEditLimit(incomeKey); setLimitInput(income > 0 ? String(income) : '') }}
                          style={{ background: 'none', border: `1px solid ${border}`, borderRadius: '6px', padding: '2px 8px', color: muted, fontSize: '11px', cursor: 'pointer' }}>
                          {income > 0 ? '変更' : '入力'}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* 先取りリスト */}
                  {earmarks.map((e) => (
                    <div key={e.name} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 0', borderTop: `1px solid ${border}` }}>
                      <button onClick={() => toggleEarmarkDone(e.name)} style={{
                        width: '22px', height: '22px', borderRadius: '50%', flexShrink: 0, cursor: 'pointer',
                        border: `2px solid ${e.done ? reserveColor : (dm ? '#3a4050' : '#d0ccc8')}`,
                        background: e.done ? reserveColor : 'transparent',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        {e.done && <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>}
                      </button>
                      <span style={{ flex: 1, fontSize: '13px', color: e.done ? muted : ink, textDecoration: e.done ? 'line-through' : 'none' }}>{e.name}</span>
                      <span style={{ fontSize: '13px', fontWeight: '700', color: e.done ? muted : ink }}>¥{e.amount.toLocaleString()}</span>
                      <button onClick={() => deleteEarmark(e.name)}
                        style={{ background: 'none', border: 'none', color: muted, fontSize: '16px', cursor: 'pointer', lineHeight: 1, padding: '0 2px' }}>×</button>
                    </div>
                  ))}

                  {/* 追加フォーム */}
                  {addingEarmark && (
                    <div style={{ borderTop: `1px solid ${border}`, paddingTop: '10px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <input type="text" value={earmarkNameInput} onChange={e => setEarmarkNameInput(e.target.value)}
                        placeholder="例: クレカ返済" autoFocus
                        style={{ flex: 1, minWidth: '100px', padding: '6px 8px', border: `1px solid ${border}`, borderRadius: '6px', fontSize: '13px', background: inputBg, color: ink, outline: 'none' }} />
                      <input type="number" value={earmarkAmountInput} onChange={e => setEarmarkAmountInput(e.target.value)}
                        placeholder="金額"
                        style={{ width: '90px', padding: '6px 8px', border: `1px solid ${border}`, borderRadius: '6px', fontSize: '13px', background: inputBg, color: ink, outline: 'none', textAlign: 'right' }} />
                      <button onClick={() => saveEarmark(earmarkNameInput, earmarkAmountInput)}
                        style={{ padding: '6px 12px', background: reserveColor, color: '#fff', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', fontWeight: '600' }}>追加</button>
                      <button onClick={() => { setAddingEarmark(false); setEarmarkNameInput(''); setEarmarkAmountInput('') }}
                        style={{ padding: '6px 10px', background: surface2, color: muted, border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}>×</button>
                    </div>
                  )}

                  {/* 計算結果 */}
                  {income > 0 ? (
                    <div style={{ borderTop: `1px solid ${border}`, paddingTop: '10px', marginTop: '4px' }}>
                      {[
                        { label: '収入', val: `¥${income.toLocaleString()}`, color: ink },
                        { label: `先取り（${earmarks.length}件）`, val: `-¥${totalEarmarksAll.toLocaleString()}`, color: reserveColor },
                      ].map((row, i) => (
                        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '5px' }}>
                          <span style={{ color: muted }}>{row.label}</span>
                          <span style={{ fontWeight: '600', color: row.color }}>{row.val}</span>
                        </div>
                      ))}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '6px', borderTop: `1px solid ${border}` }}>
                        <span style={{ fontSize: '13px', fontWeight: '700', color: ink }}>= 使える予算</span>
                        <span style={{ fontSize: '18px', fontWeight: '800', color: usableIncome < 0 ? '#dc2626' : (dm ? '#4ade80' : '#16a34a') }}>
                          {usableIncome < 0 ? '-' : ''}¥{Math.abs(usableIncome).toLocaleString()}
                          {usableIncome < 0 && <span style={{ fontSize: '11px' }}> 不足</span>}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div style={{ borderTop: `1px solid ${border}`, paddingTop: '8px', marginTop: '4px', fontSize: '11px', color: muted, textAlign: 'center' }}>
                      収入を入力すると「使える予算」が自動計算されます
                    </div>
                  )}
                </div>
              )
            })()}

            {/* クレカ追跡カード（後払い累計 + 月上限） */}
            {(() => {
              const trackColor = dm ? '#f08080' : '#c04040'
              const warnColor = '#dc2626'
              const limit = budgets[deferredTotalKey]
              const hasLimit = limit !== undefined
              const isFrozen = hasLimit && limit === 0
              const isOver = hasLimit && limit > 0 && deferredSpent > limit
              const alerting = (isFrozen && deferredSpent > 0) || isOver
              const pct = hasLimit && limit > 0 ? Math.min(100, Math.round(deferredSpent / limit * 100)) : 0
              const isEditing = editLimit === deferredTotalKey
              const deferredCatMap = {}
              periodTx.filter(t => ['deferred', 'credit'].includes(t.type)).forEach(t => {
                if (t.category) deferredCatMap[t.category] = (deferredCatMap[t.category] || 0) + t.amount
              })
              const cats = Object.entries(deferredCatMap).sort((a, b) => b[1] - a[1])
              return (
                <div style={{ background: surface, border: `1px solid ${alerting ? '#fca5a5' : border}`, borderRadius: '12px', padding: '12px 14px', marginBottom: '10px' }}>
                  {/* ヘッダー */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                    <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: trackColor + '20', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <BdIcon type="card" size={16} color={trackColor} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '13px', fontWeight: '600', color: ink }}>クレカ追跡</div>
                      <div style={{ fontSize: '10px', color: muted }}>後払い累計 · メイン予算から除外</div>
                    </div>
                    {isFrozen && (
                      <span style={{ fontSize: '10px', fontWeight: '700', padding: '2px 8px', borderRadius: '4px',
                        color: alerting ? warnColor : (dm ? '#4ade80' : '#16a34a'),
                        background: alerting ? '#fee2e2' : (dm ? '#14532d' : '#dcfce7') }}>
                        {alerting ? '封印中⚠' : '封印中 ✓'}
                      </span>
                    )}
                    {isOver && (
                      <span style={{ fontSize: '10px', fontWeight: '700', color: warnColor, background: '#fee2e2', padding: '2px 8px', borderRadius: '4px' }}>上限オーバー</span>
                    )}
                  </div>

                  {/* 金額 + 上限設定 */}
                  <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: '10px' }}>
                    <div>
                      <div style={{ fontSize: '10px', color: muted, marginBottom: '2px' }}>今期の後払い合計</div>
                      <div style={{ fontSize: '26px', fontWeight: '800', lineHeight: 1, color: alerting ? warnColor : trackColor }}>
                        ¥{deferredSpent.toLocaleString()}
                      </div>
                    </div>
                    {isEditing ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', alignItems: 'flex-end' }}>
                        <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                          <input type="number" value={limitInput} onChange={e => setLimitInput(e.target.value)}
                            placeholder="例: 5000"
                            style={{ width: '80px', padding: '4px 6px', border: `1px solid ${accent}`, borderRadius: '6px', fontSize: '12px', background: inputBg, color: ink, outline: 'none', textAlign: 'right' }}
                            autoFocus />
                          <button onClick={async () => {
                              if (limitInput.trim() === '') { setEditLimit(null); return }
                              if (await saveBudgetKey(deferredTotalKey, limitInput)) setEditLimit(null)
                            }}
                            style={{ padding: '4px 10px', background: accent, color: '#fff', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', fontWeight: '600' }}>保存</button>
                          <button onClick={() => setEditLimit(null)}
                            style={{ padding: '4px 8px', background: surface2, color: muted, border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}>×</button>
                        </div>
                        <button onClick={async () => { if (await saveBudgetKey(deferredTotalKey, '0')) setEditLimit(null) }}
                          style={{ padding: '4px 12px', background: '#fee2e2', color: warnColor, border: 'none', borderRadius: '6px', fontSize: '11px', cursor: 'pointer', fontWeight: '700' }}>¥0で封印する</button>
                      </div>
                    ) : (
                      <div style={{ textAlign: 'right' }}>
                        {hasLimit ? (
                          <>
                            <div style={{ fontSize: '10px', color: muted, marginBottom: '3px' }}>月上限</div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span style={{ fontSize: '13px', fontWeight: '700', color: isFrozen ? (dm ? '#4ade80' : '#16a34a') : ink }}>
                                {isFrozen ? '¥0 封印' : `¥${limit.toLocaleString()}`}
                              </span>
                              <button onClick={() => { setEditLimit(deferredTotalKey); setLimitInput(limit > 0 ? String(limit) : '') }}
                                style={{ background: 'none', border: `1px solid ${border}`, borderRadius: '6px', padding: '2px 8px', color: muted, fontSize: '11px', cursor: 'pointer' }}>変更</button>
                            </div>
                          </>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-end' }}>
                            <button onClick={() => { setEditLimit(deferredTotalKey); setLimitInput('') }}
                              style={{ padding: '4px 10px', background: accentLight, border: `1px solid ${accent}44`, borderRadius: '6px', color: accent, fontSize: '11px', cursor: 'pointer', fontWeight: '600' }}>上限を設定</button>
                            <button onClick={async () => { await saveBudgetKey(deferredTotalKey, '0') }}
                              style={{ padding: '3px 10px', background: '#fee2e2', border: 'none', borderRadius: '6px', color: warnColor, fontSize: '10px', cursor: 'pointer', fontWeight: '700' }}>封印する</button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* プログレスバー（上限設定時のみ） */}
                  {hasLimit && !isFrozen && (
                    <>
                      <ProgressBar pct={pct} color={isOver ? warnColor : trackColor} bg={pbBg} />
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '4px', fontSize: '10px' }}>
                        <span style={{ color: muted }}>¥{deferredSpent.toLocaleString()} / ¥{limit.toLocaleString()} · {pct}%</span>
                        <span style={{ color: isOver ? warnColor : (dm ? '#4ade80' : '#16a34a'), fontWeight: '600' }}>
                          {isOver ? `+¥${(deferredSpent - limit).toLocaleString()} オーバー` : `残¥${(limit - deferredSpent).toLocaleString()}`}
                        </span>
                      </div>
                    </>
                  )}

                  {/* 封印破り警告 */}
                  {isFrozen && deferredSpent > 0 && (
                    <div style={{ background: '#fee2e2', borderRadius: '8px', padding: '8px 10px', marginTop: '8px', fontSize: '11px', color: warnColor, fontWeight: '600' }}>
                      封印中なのに¥{deferredSpent.toLocaleString()}の後払いがあります
                    </div>
                  )}

                  {/* カテゴリ内訳 */}
                  {cats.length > 0 && (
                    <div style={{ background: surface2, borderRadius: '8px', padding: '8px 10px', marginTop: '10px' }}>
                      {cats.map(([cat, amt]) => (
                        <div key={cat} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', padding: '2px 0' }}>
                          <span style={{ color: muted }}>{cat}</span>
                          <span style={{ color: trackColor, fontWeight: '600' }}>¥{amt.toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {cats.length === 0 && (
                    <div style={{ fontSize: '11px', color: muted }}>{isFrozen ? '後払い登録なし ✓' : '後払い登録なし'}</div>
                  )}
                </div>
              )
            })()}

            {/* 現金・口座予算カード */}
            {(() => {
              const budget = budgets[cashTotalKey] || 0
              const isOver = budget > 0 && cashSpent > budget
              const pct = budget > 0 ? Math.min(100, Math.round(cashSpent / budget * 100)) : 0
              const isEditing = editLimit === cashTotalKey
              return (
                <div style={{ background: surface, border: `1px solid ${isOver ? '#fca5a5' : border}`, borderRadius: '12px', padding: '12px 14px', marginBottom: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: budget && !isEditing ? '10px' : '0' }}>
                    <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: accent + '20', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <BdIcon type="cash" size={16} color={accent} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '13px', fontWeight: '600', color: ink }}>現金・口座</div>
                      <div style={{ fontSize: '10px', color: muted }}>今期: ¥{cashSpent.toLocaleString()}</div>
                    </div>
                    {isEditing ? (
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                        <input type="number" value={limitInput} onChange={e => setLimitInput(e.target.value)}
                          style={{ width: '80px', padding: '4px 6px', border: `1px solid ${accent}`, borderRadius: '6px', fontSize: '12px', background: inputBg, color: ink, outline: 'none', textAlign: 'right' }}
                          autoFocus />
                        <button onClick={async () => { if (await saveBudgetKey(cashTotalKey, limitInput)) setEditLimit(null) }}
                          style={{ padding: '4px 10px', background: accent, color: '#fff', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', fontWeight: '600' }}>保存</button>
                        <button onClick={() => setEditLimit(null)}
                          style={{ padding: '4px 8px', background: surface2, color: muted, border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}>×</button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '14px', fontWeight: '700', color: isOver ? '#dc2626' : (budget > 0 ? ink : muted) }}>
                          {budget > 0 ? `¥${budget.toLocaleString()}` : '未設定'}
                        </span>
                        <button onClick={() => { setEditLimit(cashTotalKey); setLimitInput(String(budget || '')) }}
                          style={{ background: 'none', border: `1px solid ${accent}44`, borderRadius: '6px', padding: '2px 8px', color: accent, fontSize: '11px', cursor: 'pointer', fontWeight: '600' }}>
                          {budget > 0 ? '編集' : '設定'}
                        </button>
                      </div>
                    )}
                  </div>
                  {budget > 0 && !isEditing && (
                    <>
                      <ProgressBar pct={pct} color={isOver ? '#dc2626' : accent} bg={pbBg} />
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '4px', fontSize: '10px' }}>
                        <span style={{ color: muted }}>¥{cashSpent.toLocaleString()} / ¥{budget.toLocaleString()} · {pct}%</span>
                        <span style={{ color: isOver ? '#dc2626' : (dm ? '#4ade80' : '#16a34a'), fontWeight: '600' }}>
                          {isOver ? `+¥${(cashSpent - budget).toLocaleString()} オーバー` : `残¥${(budget - cashSpent).toLocaleString()}`}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              )
            })()}

            {totalBudget === 0 && (
              <div style={{ background: dm ? '#1a1800' : '#fdf9ed', border: `1px solid ${dm ? '#3a3000' : '#f0d080'}`, borderRadius: '12px', padding: '14px', marginBottom: '14px', fontSize: '12px', color: dm ? '#d4a800' : '#b8860b', display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: '1px' }}><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                「カテゴリ」タブで月予算を設定すると、日割り計算・自由金額が表示されます。
              </div>
            )}

            {totalBudget > 0 && (
              <>
                {/* Summary card (Goals style) */}
                <div style={{ background: surface, border: `1px solid ${remaining < 0 ? '#f5c4b3' : border}`, borderRadius: '12px', padding: '14px 16px', marginBottom: '12px' }}>
                  <div style={{ fontSize: '11px', color: muted, marginBottom: '8px' }}>
                    {useCycle ? `${periodLabel} の予算サマリー` : '今月の予算サマリー'}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
                    <div>
                      <div style={{ fontSize: '10px', color: muted, marginBottom: '2px' }}>使った合計</div>
                      <div style={{ fontSize: '20px', fontWeight: '700', color: remaining < 0 ? '#c8553d' : ink }}>¥{totalSpent.toLocaleString()}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '10px', color: muted, marginBottom: '2px' }}>予算合計</div>
                      <div style={{ fontSize: '20px', fontWeight: '700', color: ink }}>¥{totalBudget.toLocaleString()}</div>
                    </div>
                  </div>
                  <ProgressBar pct={totalPct} color={remaining < 0 ? '#c8553d' : accent} bg={pbBg} />
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: '11px' }}>
                    <span style={{ color: remaining < 0 ? '#c8553d' : muted }}>
                      {remaining < 0 ? `¥${Math.abs(remaining).toLocaleString()} オーバー` : `残り ¥${remaining.toLocaleString()}`}
                    </span>
                    <span style={{ color: remaining < 0 ? '#c8553d' : muted, fontWeight: '600' }}>{totalPct}%使用</span>
                  </div>
                </div>

                {/* Daily card */}
                <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '14px', padding: '16px', marginBottom: '12px' }}>
                  <div style={{ fontSize: '11px', fontWeight: '700', color: muted, marginBottom: '12px', letterSpacing: '0.5px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <BdIcon type="calendar" size={13} color={muted} />
                    日割り残予算
                  </div>
                  <div style={{ background: accentLight, borderRadius: '12px', padding: '14px 16px', marginBottom: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>1日あたり使える</div>
                      <div style={{ fontSize: '32px', fontWeight: '800', color: dailyRemaining < 0 ? '#dc2626' : accent, lineHeight: 1 }}>
                        ¥{Math.abs(dailyRemaining).toLocaleString()}
                      </div>
                      {dailyRemaining < 0 && <div style={{ fontSize: '10px', color: '#dc2626', marginTop: '2px' }}>予算超過</div>}
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>使うペース</div>
                      <div style={{ fontSize: '15px', fontWeight: '700', color: paceColor }}>{paceLabel}</div>
                      <div style={{ fontSize: '10px', color: muted, marginTop: '4px' }}>残り {daysLeft}日</div>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                    {[
                      { label: '使った', val: `¥${totalSpent.toLocaleString()}`, color: dm ? '#f87171' : '#dc2626' },
                      { label: '残り予算', val: `¥${Math.abs(remaining).toLocaleString()}${remaining < 0 ? '⚠️' : ''}`, color: remaining < 0 ? '#dc2626' : ink },
                      { label: '残り日数', val: `${daysLeft}日`, color: ink },
                    ].map(item => (
                      <div key={item.label} style={{ textAlign: 'center', background: surface2, borderRadius: '8px', padding: '8px 4px' }}>
                        <div style={{ fontSize: '10px', color: muted, marginBottom: '3px' }}>{item.label}</div>
                        <div style={{ fontSize: '13px', fontWeight: '700', color: item.color }}>{item.val}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Free money card */}
                <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '14px', padding: '16px', marginBottom: '12px' }}>
                  <div style={{ fontSize: '11px', fontWeight: '700', color: muted, marginBottom: '12px', letterSpacing: '0.5px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <BdIcon type="cycle" size={13} color={muted} />
                    {income > 0 ? '収入から使える自由金額' : '定期を差し引いた自由金額'}
                  </div>
                  {(income > 0 ? [
                    { label: '収入', val: `¥${income.toLocaleString()}`, color: ink },
                    { label: `先取り（${earmarks.length}件）`, val: `-¥${totalEarmarksAll.toLocaleString()}`, color: dm ? '#a78bfa' : '#7c3aed' },
                    { label: '使える予算', val: `¥${Math.max(0, usableIncome).toLocaleString()}`, color: ink },
                    { label: `定期予定（${upcomingRecurring.length}件）`, val: `-¥${upcomingTotal.toLocaleString()}`, color: dm ? '#f87171' : '#dc2626' },
                  ] : [
                    { label: '予算残り', val: `¥${Math.max(0, remaining).toLocaleString()}`, color: ink },
                    { label: `定期予定（${upcomingRecurring.length}件）`, val: `-¥${upcomingTotal.toLocaleString()}`, color: dm ? '#f87171' : '#dc2626' },
                  ]).map((row, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: `1px solid ${border}` }}>
                      <span style={{ fontSize: '12px', color: muted }}>{row.label}</span>
                      <span style={{ fontSize: '14px', fontWeight: '600', color: row.color }}>{row.val}</span>
                    </div>
                  ))}
                  {/* 現金自由金額 */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0 4px' }}>
                    <span style={{ fontSize: '12px', fontWeight: '700', color: hasCreditLimit ? muted : ink }}>
                      {hasCreditLimit ? '= 現金・口座 自由金額' : '= 自由に使えるお金'}
                    </span>
                    <span style={{ fontSize: hasCreditLimit ? '16px' : '22px', fontWeight: '800', color: freeAmount < 0 ? '#dc2626' : (dm ? '#4ade80' : '#16a34a') }}>
                      {freeAmount < 0 ? '-' : ''}¥{Math.abs(freeAmount).toLocaleString()}
                      {freeAmount < 0 && <span style={{ fontSize: '11px' }}> 不足</span>}
                    </span>
                  </div>

                  {/* クレカ自由金額（上限設定時のみ） */}
                  {hasCreditLimit && (
                    <>
                      <div style={{ height: '1px', background: border, margin: '6px 0' }} />
                      {[
                        { label: 'クレカ月上限', val: `¥${creditLimit.toLocaleString()}`, color: dm ? '#f08080' : '#c04040' },
                        { label: 'クレカ使用済', val: `-¥${deferredSpent.toLocaleString()}`, color: dm ? '#f87171' : '#dc2626' },
                      ].map((row, i) => (
                        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: `1px solid ${border}` }}>
                          <span style={{ fontSize: '12px', color: muted }}>{row.label}</span>
                          <span style={{ fontSize: '13px', fontWeight: '600', color: row.color }}>{row.val}</span>
                        </div>
                      ))}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0' }}>
                        <span style={{ fontSize: '12px', fontWeight: '700', color: muted }}>= クレカ 自由金額</span>
                        <span style={{ fontSize: '16px', fontWeight: '800', color: dm ? '#f08080' : '#c04040' }}>
                          ¥{creditFree.toLocaleString()}
                        </span>
                      </div>

                      {/* 合計 */}
                      <div style={{ background: accentLight, borderRadius: '10px', padding: '12px 14px', marginTop: '4px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontSize: '11px', color: muted, marginBottom: '2px' }}>現金 + クレカ 合計自由金額</div>
                          <div style={{ fontSize: '10px', color: muted }}>
                            {freeAmount < 0 ? `-¥${Math.abs(freeAmount).toLocaleString()}` : `¥${freeAmount.toLocaleString()}`} + ¥{creditFree.toLocaleString()}
                          </div>
                        </div>
                        <span style={{ fontSize: '24px', fontWeight: '800', color: totalFreeAmount < 0 ? '#dc2626' : accent }}>
                          ¥{Math.abs(totalFreeAmount).toLocaleString()}
                          {totalFreeAmount < 0 && <span style={{ fontSize: '12px' }}> 不足</span>}
                        </span>
                      </div>
                    </>
                  )}

                  {upcomingRecurring.length > 0 && (
                    <div style={{ background: surface2, borderRadius: '10px', padding: '10px 12px', marginTop: '10px' }}>
                      <div style={{ fontSize: '11px', color: muted, fontWeight: '600', marginBottom: '6px' }}>残り定期引き落とし</div>
                      {upcomingRecurring.map(s => (
                        <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px', fontSize: '12px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <div style={{ width: '4px', height: '4px', borderRadius: '50%', background: muted }} />
                            <span style={{ color: ink }}>{s.name}</span>
                            <span style={{ color: muted, fontSize: '10px' }}>{s.payment_day}日</span>
                          </div>
                          <span style={{ color: dm ? '#f87171' : '#dc2626', fontWeight: '600' }}>-¥{s.amount.toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {!hasCreditLimit && upcomingRecurring.length === 0 && (
                    <div style={{ textAlign: 'center', fontSize: '11px', color: muted, marginTop: '8px' }}>定期引き落とし予定なし ✓</div>
                  )}
                </div>
              </>
            )}
          </>
        )}

        {/* ===== TAB: 支払い方法 ===== */}
        {activeTab === 'payment' && (
          <>
            {/* 資産ピッカー */}
            {showAssetPicker && (
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '14px', padding: '14px', marginBottom: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <span style={{ fontSize: '13px', fontWeight: '700', color: ink }}>表示する資産を選択</span>
                  <button onClick={() => setShowAssetPicker(false)}
                    style={{ background: 'none', border: 'none', color: muted, fontSize: '18px', cursor: 'pointer', lineHeight: 1 }}>×</button>
                </div>
                {paymentOptions.length === 0 ? (
                  <div style={{ fontSize: '12px', color: muted, textAlign: 'center', padding: '12px 0' }}>資産またはカードを登録してください</div>
                ) : (
                  paymentOptions.map(a => {
                    const checked = selectedPaymentAssets.includes(a.trackingId) || selectedPaymentAssets.includes(a.id)
                    return (
                      <button key={a.trackingId} onClick={() => togglePaymentAsset(a.trackingId)} style={{
                        width: '100%', display: 'flex', alignItems: 'center', gap: '10px', padding: '10px',
                        background: checked ? accent + '12' : 'transparent',
                        border: `1px solid ${checked ? accent + '44' : border}`,
                        borderRadius: '10px', cursor: 'pointer', marginBottom: '6px',
                      }}>
                        <div style={{ width: '20px', height: '20px', borderRadius: '50%', border: `2px solid ${checked ? accent : (dm ? '#3a4050' : '#d0ccc8')}`, background: checked ? accent : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          {checked && <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>}
                        </div>
                        <AssetIcon type={a.trackingType === 'card' ? 'credit' : a.type} size={18} color={a.color || accent} />
                        <span style={{ flex: 1, fontSize: '13px', color: ink, textAlign: 'left' }}>{a.name}</span>
                        <span style={{ fontSize: '10px', color: muted }}>{a.trackingType === 'card' ? 'クレカ・後払い' : a.type === 'bank' ? '口座' : a.type === 'cash' ? '現金' : a.type}</span>
                      </button>
                    )
                  })
                )}
              </div>
            )}

            {/* 追加ボタン */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '10px' }}>
              <button onClick={() => setShowAssetPicker(v => !v)} style={{
                padding: '6px 14px', background: accentLight, border: `1px solid ${accent}44`,
                borderRadius: '8px', color: accent, fontSize: '12px', cursor: 'pointer', fontWeight: '600',
                display: 'flex', alignItems: 'center', gap: '5px',
              }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                資産を追加
              </button>
            </div>

            {/* 選択済み資産のカード */}
            {selectedPaymentOptions.length === 0 ? (
              <div style={{ textAlign: 'center', color: muted, fontSize: '13px', padding: '40px 20px', background: surface, border: `1px solid ${border}`, borderRadius: '14px' }}>
                「資産を追加」から管理したい資産を選んでください
              </div>
            ) : (
              <>
                {selectedPaymentOptions.filter(option => option.trackingType === 'card').map(a => (
                  <PaymentCard key={a.trackingId} a={a} spent={creditSpendMap[a.name] || 0} limitKey={ccKey(a.trackingId, useCycle)} isCredit={true} />
                ))}
                {selectedPaymentOptions.filter(option => option.trackingType === 'asset').map(a => (
                  <PaymentCard key={a.trackingId} a={a} spent={assetSpendMap[a.id] || 0} limitKey={cashKey(a.id, useCycle)} isCredit={false} />
                ))}
              </>
            )}
          </>
        )}

        {/* ===== TAB: カテゴリ ===== */}
        {activeTab === 'category' && (
          <>
            {totalBudget > 0 && (
              <div style={{ background: surface, border: `1px solid ${remaining < 0 ? '#f5c4b3' : border}`, borderRadius: '12px', padding: '14px 16px', marginBottom: '12px' }}>
                <div style={{ fontSize: '11px', color: muted, marginBottom: '8px' }}>
                  {useCycle ? `${periodLabel} の予算サマリー` : '今月の予算サマリー'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
                  <div>
                    <div style={{ fontSize: '10px', color: muted, marginBottom: '2px' }}>使った合計</div>
                    <div style={{ fontSize: '20px', fontWeight: '700', color: remaining < 0 ? '#c8553d' : ink }}>¥{totalSpent.toLocaleString()}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '10px', color: muted, marginBottom: '2px' }}>予算合計</div>
                    <div style={{ fontSize: '20px', fontWeight: '700', color: ink }}>¥{totalBudget.toLocaleString()}</div>
                  </div>
                </div>
                <ProgressBar pct={totalPct} color={remaining < 0 ? '#c8553d' : accent} bg={pbBg} />
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: '11px' }}>
                  <span style={{ color: remaining < 0 ? '#c8553d' : muted }}>
                    {remaining < 0 ? `¥${Math.abs(remaining).toLocaleString()} オーバー` : `残り ¥${remaining.toLocaleString()}`}
                  </span>
                  <span style={{ color: remaining < 0 ? '#c8553d' : muted, fontWeight: '600' }}>{totalPct}%使用</span>
                </div>
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
              <span style={{ fontSize: '11px', color: muted }}>
                {useCycle ? '給料日サイクルの予算' : 'カレンダー月の予算'}
              </span>
              <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                <span style={{ fontSize: '10px', color: muted, background: dm ? '#252a3a' : '#f0ede8', padding: '2px 7px', borderRadius: '4px' }}>
                  後払いを{includeDeferred ? '含む' : '除く'}
                </span>
                {useCycle !== (homeBudgetMode === 'cycle') && (
                  <span style={{ fontSize: '10px', color: muted, background: dm ? '#252a3a' : '#f0ede8', padding: '2px 7px', borderRadius: '4px' }}>
                    ホームには{homeBudgetMode === 'cycle' ? '給料日サイクル' : 'カレンダー月'}を反映中
                  </span>
                )}
              </div>
            </div>
            <div style={{
              background: surface, border: `1px solid ${border}`, borderRadius: '12px',
              padding: '12px 14px', marginBottom: '12px',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
            }}>
              <div>
                <div style={{ fontSize: '12px', color: ink, fontWeight: '700', marginBottom: '3px' }}>予算に入れる支出</div>
                <div style={{ fontSize: '10px', color: muted }}>
                  「含む」にすると、すべてのカテゴリでクレカ・後払いも使用額に加算します
                </div>
              </div>
              <div style={{ display: 'flex', padding: '3px', borderRadius: '8px', background: surface2, border: `1px solid ${border}`, flexShrink: 0 }}>
                {[
                  { label: '後払いを除く', value: false },
                  { label: '後払いを含む', value: true },
                ].map(option => {
                  const selected = includeDeferred === option.value
                  return (
                    <button key={option.label} onClick={() => setDeferredMode(option.value)}
                      style={{
                        padding: '6px 10px', border: 'none', borderRadius: '6px', cursor: 'pointer',
                        fontSize: '10px', fontWeight: selected ? '700' : '500',
                        background: selected ? accent : 'transparent',
                        color: selected ? '#fff' : muted,
                      }}>
                      {option.label}
                    </button>
                  )
                })}
              </div>
            </div>
            {overBudgets.length > 0 && (
              <div style={{ background: dm ? '#2a1010' : '#fdf5f3', border: '1px solid #f5c4b3', borderRadius: '12px', padding: '12px 14px', marginBottom: '12px' }}>
                <div style={{ fontSize: '11px', color: '#c8553d', fontWeight: '700', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                  予算オーバー
                </div>
                {overBudgets.map(({ cat, limit, spent, over }) => (
                  <div key={cat} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px', fontSize: '12px' }}>
                    <div>
                      <span style={{ fontWeight: '600', color: ink }}>{cat}</span>
                      <span style={{ color: muted, marginLeft: '6px' }}>¥{limit.toLocaleString()} → ¥{spent.toLocaleString()}</span>
                    </div>
                    <span style={{ color: '#c8553d', fontWeight: '700' }}>+¥{over.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}

            {categories.map(c => {
              const cat = c.name
              const isManual = cat in manualSpents
              const spent = isManual ? manualSpents[cat] : (catMap[cat] || 0)
              const limit = budgets[catKey(cat, useCycle)] || 0
              const isOver = limit > 0 && spent > limit
              const pct = limit > 0 ? Math.min(100, Math.round(spent / limit * 100)) : 0
              const barColor = isOver ? '#c8553d' : (c.color || accent)
              return (
                <div key={cat} style={{ background: surface, border: `1px solid ${isOver ? '#f5c4b3' : border}`, borderRadius: '12px', padding: '12px 14px', marginBottom: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                    <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: (c.color || accent) + '20', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      {(() => {
                        const iconId = resolveIcon(c)
                        return iconId
                          ? <CatIcon id={iconId} size={17} color={c.color || accent} />
                          : <span style={{ fontSize: '14px', fontWeight: '700', color: c.color || accent }}>{c.name?.charAt(0) || '?'}</span>
                      })()}
                    </div>
                    <div style={{ flex: 1, fontSize: '13px', color: ink, display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {cat}
                      {isOver && <span style={{ fontSize: '10px', color: '#c8553d', background: '#fdf5f3', padding: '1px 6px', borderRadius: '3px' }}>オーバー</span>}
                    </div>
                    {editBudget === cat ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '12px', color: muted }}>¥</span>
                        <input type="number" value={budgetInput} onChange={e => setBudgetInput(e.target.value)}
                          style={{ width: '80px', padding: '4px 8px', border: `1px solid ${border}`, borderRadius: '4px', fontSize: '13px', outline: 'none', background: inputBg, color: ink }} autoFocus />
                        <button onClick={() => saveCategoryBudget(cat, budgetInput)}
                          style={{ padding: '4px 10px', background: c.color || accent, color: '#fff', border: 'none', borderRadius: '4px', fontSize: '11px', cursor: 'pointer' }}>保存</button>
                        <button onClick={() => setEditBudget(null)}
                          style={{ padding: '4px 8px', background: surface2, color: muted, border: 'none', borderRadius: '4px', fontSize: '11px', cursor: 'pointer' }}>×</button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '11px', color: muted }}>予算</span>
                        <span style={{ fontSize: '13px', color: isOver ? '#c8553d' : (limit ? ink : muted) }}>
                          {limit ? `¥${limit.toLocaleString()}` : '未設定'}
                        </span>
                        <button onClick={() => { setEditBudget(cat); setEditSpent(null); setBudgetInput(budgets[catKey(cat, useCycle)] || '') }}
                          style={{ background: 'none', border: 'none', color: muted, fontSize: '11px', cursor: 'pointer' }}>編集</button>
                      </div>
                    )}
                  </div>
                  {editBudget !== cat && (
                    <>
                      {limit > 0 && <ProgressBar pct={pct} color={barColor} bg={pbBg} />}
                      {editSpent === cat ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '8px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '11px', color: muted }}>使った ¥</span>
                          <input type="number" value={spentInput} onChange={e => setSpentInput(e.target.value)}
                            style={{ width: '90px', padding: '4px 8px', border: `1px solid ${c.color || accent}`, borderRadius: '4px', fontSize: '13px', outline: 'none', background: inputBg, color: ink }} autoFocus />
                          <button onClick={() => saveManualSpent(cat, spentInput)}
                            style={{ padding: '4px 10px', background: c.color || accent, color: '#fff', border: 'none', borderRadius: '4px', fontSize: '11px', cursor: 'pointer' }}>保存</button>
                          {isManual && (
                            <button onClick={() => saveManualSpent(cat, '')}
                              style={{ padding: '4px 8px', background: surface2, color: muted, border: 'none', borderRadius: '4px', fontSize: '11px', cursor: 'pointer' }}>実績に戻す</button>
                          )}
                          <button onClick={() => setEditSpent(null)}
                            style={{ padding: '4px 8px', background: surface2, color: muted, border: 'none', borderRadius: '4px', fontSize: '11px', cursor: 'pointer' }}>×</button>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px', fontSize: '10px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span style={{ color: muted }}>使った ¥{spent.toLocaleString()}{limit > 0 ? ` / ${pct}%` : ''}</span>
                            {isManual && <span style={{ color: accent, fontSize: '9px', background: accentLight, padding: '1px 4px', borderRadius: '3px' }}>手動</span>}
                            <button onClick={() => { setEditSpent(cat); setEditBudget(null); setSpentInput(String(spent)) }}
                              style={{ background: 'none', border: 'none', color: muted, fontSize: '10px', cursor: 'pointer', padding: '0 2px' }}>編集</button>
                          </div>
                          {limit > 0 && (
                            <span style={{ color: isOver ? '#c8553d' : (dm ? '#4ade80' : '#16a34a'), fontWeight: '600' }}>
                              {isOver ? `+¥${(spent - limit).toLocaleString()} オーバー` : `残り ¥${(limit - spent).toLocaleString()}`}
                            </span>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )
            })}

            {categories.length === 0 && (
              <div style={{ textAlign: 'center', color: muted, fontSize: '13px', padding: '32px 20px', background: surface, border: `1px solid ${border}`, borderRadius: '12px' }}>
                支出カテゴリがありません
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
