import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { billingMonthFor } from '../lib/billingMonth'
import { format, addDays, addMonths, subDays } from 'date-fns'
import CategoryManager from '../components/CategoryManager'
import { OptionList, PickerRow, SubPage } from '../components/FormPicker'
import { CatIcon, resolveCategoryIcon } from '../lib/catIcons'
import { getReadableColors, getTheme } from '../lib/theme'
import AssetBadge from '../components/AssetBadge'
import AddIcn from '../components/AddIcn'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'
import { getUserErrorMessage } from '../lib/userError'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { offlineWriteError } from '../lib/offlinePolicy'
import { supabase as rawSupabase } from '../lib/supabase'
import { findMatchingRule, normalizeText } from '../lib/categorizationRules'
import { ruleToLearn } from '../lib/emailCandidates'
import { MAX_PEOPLE, MIN_PEOPLE, resolveAdvance } from '../lib/advances'
import { estimateGoalSaved, goalAmount } from '../lib/goalSavings'
import { orderServices } from '../lib/paymentServices'
import { FREQUENT_DAYS, findFrequentEntries } from '../lib/frequentEntries'
import { isDemoUser } from '../lib/demo'
import { POINT_DISCOUNT_CATEGORY, signedCardAmount, withDiscountCategory } from '../lib/transactionDisplay'

// 上の切り替え。クレカは支出の「支払い方法」、貯金は振替の中で選ぶ
const MODES = [
  { key: 'expense', label: '支出' },
  { key: 'income', label: '収入' },
  { key: 'transfer', label: '振替' },
]

// 選んだチップ（色の背景）の上でも口座アイコンが見えるよう、白い台にのせる
function SelectedBadge({ active, children }) {
  if (!active) return children
  return <span style={{ display: 'inline-flex', background: '#fff', borderRadius: '6px', flexShrink: 0 }}>{children}</span>
}

// 横に並ぶチップの行：右にまだ続きがあるときだけ、右はしをうすく消して「続きがある」と見せる
function markChipScrollEnd(element) {
  if (!element) return
  element.dataset.more = element.scrollLeft + element.clientWidth < element.scrollWidth - 4 ? 'true' : 'false'
}

export default function Add({ session, darkMode, accentColor = 'rose', initialDate }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const requestedSavingGoalId = searchParams.get('savingGoal') || ''
  // 「今後の支払い予定」の「記録する」から来た時は、内容を埋めて、保存できたらそちらを済みにする
  const prefillPlannedPaymentId = location.state?.plannedPaymentId || null
  // メールから検出した候補の「記録する」から来た時は、保存できたら確認待ちから消す
  const prefillEmailCandidateId = location.state?.emailCandidateId || null
  const prefillEmailCandidateKind = location.state?.emailCandidateKind || null
  const prefillEmailCandidateLabel = location.state?.emailCandidateLabel || ''
  const prefillCategory = location.state?.prefillCategory || null
  // 支払い予定で選んだ支払い方法（'a:口座id' / 'c:カード名'）。最初の1回だけ一番左より優先する
  const prefillPayMethodRef = useRef(location.state?.prefillPayMethod || null)
  const prefillCategoryRef = useRef(prefillCategory)
  const amountInputRef = useRef(null)
  // 立替を使う人だけ、追加画面に「その他（立替・割り勘）」を出す（設定でオン／オフ。デモはいつもオン）
  const advanceFeatureOn = (() => {
    if (isDemoUser(session.user)) return true
    try { return localStorage.getItem('advanceFeatureOn') === '1' } catch { return false }
  })()
  const baseDate = (() => {
    if (!initialDate) return new Date()
    if (initialDate.length === 10) return new Date(initialDate)
    return new Date()
  })()

  const [tab, setTab] = useState('normal')
  const [type, setType] = useState(() => {
    const quickType = sessionStorage.getItem('quickAddType')
    if (quickType) sessionStorage.removeItem('quickAddType')
    return quickType || location.state?.prefillType || 'expense'
  })
  const [amount, setAmount] = useState(() => location.state?.prefillAmount ? String(location.state.prefillAmount) : '')
  const [date, setDate] = useState(location.state?.prefillDate || format(baseDate, 'yyyy-MM-dd'))
  const [category, setCategory] = useState('')
  const [memo, setMemo] = useState(() => location.state?.prefillMemo || '')
  const [cardName, setCardName] = useState('')
  const [isCardDiscount, setIsCardDiscount] = useState(false)
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [deferredBillingAssetId, setDeferredBillingAssetId] = useState('')
  const [billingMonth, setBillingMonth] = useState(format(addMonths(baseDate, 1), 'yyyy-MM'))
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [showNumpad, setShowNumpad] = useState(false)
  const [categories, setCategories] = useState([])
  const [showCatManager, setShowCatManager] = useState(false)
  const [catManagerKey, setCatManagerKey] = useState(0)
  const [transferFrom, setTransferFrom] = useState('')
  const [transferTo, setTransferTo] = useState('')
  const [transferAmount, setTransferAmount] = useState('')
  const [transferMemo, setTransferMemo] = useState('')
  const [assets, setAssets] = useState([])
  const [creditCards, setCreditCards] = useState([])
  const [paymentServices, setPaymentServices] = useState([])
  const [selectedAssetId, setSelectedAssetId] = useState('')
  const [goals, setGoals] = useState([])
  const [savingGoalId, setSavingGoalId] = useState(requestedSavingGoalId)
  const [savingMode, setSavingMode] = useState('transfer')
  const [savingSourceAssetId, setSavingSourceAssetId] = useState('')
  const [savingDestinationAssetId, setSavingDestinationAssetId] = useState('')
  // 貯金から出す：'return'＝口座・財布に戻す / 'spend'＝貯金から直接使った
  const [savingDirection, setSavingDirection] = useState(() => (searchParams.get('withdraw') === '1' ? 'withdraw' : 'deposit'))
  const [withdrawMode, setWithdrawMode] = useState('return')
  const [withdrawReturnAssetId, setWithdrawReturnAssetId] = useState('')
  const [withdrawCategory, setWithdrawCategory] = useState('')
  const [goalTransactions, setGoalTransactions] = useState([])
  const [notice, setNotice] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [rules, setRules] = useState([])
  const [frequentEntries, setFrequentEntries] = useState({ expense: [], income: [] })
  const [historyRows, setHistoryRows] = useState([])
  const [memoFocused, setMemoFocused] = useState(false)
  const memoInputRef = useRef(null)
  const [appliedRule, setAppliedRule] = useState(null)
  // カテゴリを自分で選んだあとは、メモからの自動選択で上書きしない
  const categoryLockedRef = useRef(false)
  // 「よく使う」の履歴（historyRows）を読み終えたか。開いた時・種類を切り替えた時の初期選択を
  // 一番左（よく使う順の先頭）に合わせるため、読み終わるまで待つのに使う
  const historyLoadedRef = useRef(false)
  // 資産・カードを読み終えたか（支払い方法の初期選択は、これも読み終わるまで待つ）
  const assetsLoadedRef = useRef(false)
  // 直近にこの自動選択を適用したtype。同じtypeのままなら手動選択を尊重して何もしない
  const initialDefaultAppliedRef = useRef(null)
  // 立替：まとめて払って、相手の分をあとでもらう（またはその場でもらう）
  const [advance, setAdvance] = useState(() => ({
    on: false, mode: 'equal', people: 2, amount: '',
    person: localStorage.getItem('advanceLastPerson') || '',
    receivedNow: false, receiveAssetId: localStorage.getItem('advanceLastReceiveAssetId') || '',
  }))

  const { dm, accentLight, bg, surface, ink, border, inputBg } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)
  const isOnline = useOnlineStatus()

  // 選択画面：履歴に積むので、スマホの「戻る」でも入力中の画面へ戻れる
  const subPage = location.state?.addSub || null
  const subPageRef = useRef(subPage)
  const formScrollRef = useRef(0)
  subPageRef.current = subPage

  function openSubPage(kind) {
    if (!subPage) formScrollRef.current = window.scrollY
    navigate(`${location.pathname}${location.search}`, { state: { ...location.state, addSub: kind } })
  }
  function closeSubPage() { navigate(-1) }
  const swipeStartRef = useRef(null)
  const swipeBackEnabled = subPage === 'category' || subPage === 'asset' || subPage === 'payment'
  const swipeBackHandlers = swipeBackEnabled ? {
    onTouchStart: event => {
      const touch = event.touches[0]
      swipeStartRef.current = event.touches.length === 1 && touch.clientX <= 32 ? { x: touch.clientX, y: touch.clientY } : null
    },
    onTouchEnd: event => {
      const start = swipeStartRef.current
      swipeStartRef.current = null
      if (!start) return
      const touch = event.changedTouches[0]
      const dx = touch.clientX - start.x
      if (dx > 70 && Math.abs(touch.clientY - start.y) < dx * 0.6) closeSubPage()
    },
  } : {}

  useEffect(() => {
    document.querySelectorAll('.chip-scroll [data-selected="true"]').forEach(el => el.scrollIntoView({ inline: 'nearest', block: 'nearest' }))
    // チップが読み込まれたあとも、右に続きがあるかを付け直す
    document.querySelectorAll('.chip-scroll').forEach(markChipScrollEnd)
  })
  useEffect(() => {
    window.scrollTo(0, subPage ? 0 : formScrollRef.current)
  }, [subPage])

  useEffect(() => { fetchCategories(); fetchAssets(); fetchGoals(); fetchRules(); fetchFrequent() }, [])
  // カテゴリの読み込みが終わったあと、支払い予定からの指定があればそれを優先する
  useEffect(() => {
    if (prefillCategory && categories.some(c => c.type === 'expense' && c.name === prefillCategory)) {
      setCategory(prefillCategory)
    }
  }, [categories, prefillCategory])
  // 開いたらすぐ金額を打てるようにする（iPhone は画面を触るまでキーボードを出さないことがある）
  useEffect(() => {
    if (!subPageRef.current && !requestedSavingGoalId) amountInputRef.current?.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    if (savingDirection !== 'withdraw') return
    rawSupabase.from('transactions').select('type, amount, goal_id, category')
      .eq('user_id', session.user.id).or('type.eq.saving,goal_id.not.is.null')
      .then(({ data }) => { if (data) setGoalTransactions(data) })
  }, [savingDirection])
  // 貯金目標の画面の「振替で貯金する」から来たら、振替先にその口座を入れておく
  useEffect(() => {
    const transferToId = searchParams.get('transferTo')
    if (transferToId) {
      setTab('transfer')
      setTransferTo(transferToId)
    }
  }, [searchParams])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  async function fetchCategories() {
    const { data } = await supabase.from('categories').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at')
    if (!data || data.length === 0) {
      const { data: prof } = await supabase.from('profiles').select('categories_initialized').eq('id', session.user.id).single()
      if (!prof?.categories_initialized) {
        await supabase.rpc('insert_default_categories', { uid: session.user.id })
        await supabase.from('profiles').update({ categories_initialized: true }).eq('id', session.user.id)
      }
      const { data: data2 } = await supabase.from('categories').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at')
      if (data2) {
        setCategories(data2)
        const first = data2.find(c => c.type === type)
        if (first) setCategory(first.name)
      }
      return
    }
    setCategories(data)
    const first = data.find(c => c.type === type)
    if (first) setCategory(first.name)
  }

  async function fetchAssets() {
    const [{ data: aData }, { data: ccData }, { data: psData }] = await Promise.all([
      supabase.from('assets').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at'),
      supabase.from('credit_cards').select('*').eq('user_id', session.user.id).order('sort_order'),
      supabase.from('payment_services').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at'),
    ])
    if (aData) {
      setAssets(aData)
      const savedSourceId = localStorage.getItem('addLastSavingSourceAssetId')
      const savedDestinationId = localStorage.getItem('addLastSavingDestinationAssetId')
      if (savedSourceId && aData.some(a => a.id === savedSourceId)) setSavingSourceAssetId(savedSourceId)
      if (savedDestinationId && aData.some(a => a.id === savedDestinationId)) setSavingDestinationAssetId(savedDestinationId)
      setSavingMode(localStorage.getItem('addLastSavingMode') === 'direct' ? 'direct' : 'transfer')
    }
    if (ccData) setCreditCards(ccData)
    // payment_servicesからcredit_cardのみ抽出してcreditCardsとしても使う
    if (psData) {
      setPaymentServices(orderServices(psData))
      // credit_cardsテーブルが空の場合はpayment_servicesのcredit_cardを使う
      if (!ccData || ccData.length === 0) {
        setCreditCards(psData.filter(p => p.kind === 'credit_card'))
      }
    }
    assetsLoadedRef.current = true
  }

  async function fetchGoals() {
    const { data } = await supabase.from('goals')
      .select('id,label,keyword,target_amount,is_event,priority')
      .eq('user_id', session.user.id)
      .order('priority')
    if (data) {
      setGoals(data)
      const savedGoalId = localStorage.getItem('addLastSavingGoalId')
      if (!requestedSavingGoalId && savedGoalId && data.some(goal => goal.id === savedGoalId)) {
        setSavingGoalId(savedGoalId)
      } else if (!requestedSavingGoalId && data.length === 1) {
        setSavingGoalId(data[0].id)
      }
    }
  }

  async function fetchFrequent() {
    const todayKey = format(new Date(), 'yyyy-MM-dd')
    const { data } = await rawSupabase.from('transactions')
      .select('type, memo, category, asset_id, credit_card, amount, date, goal_id, is_recurring')
      .eq('user_id', session.user.id)
      .gte('date', format(subDays(new Date(), 365), 'yyyy-MM-dd'))
    if (data) {
      setHistoryRows(data)
      setFrequentEntries({
        expense: findFrequentEntries(data, { todayKey, types: ['expense', 'credit', 'deferred'] }),
        income: findFrequentEntries(data, { todayKey, types: ['income'] }),
      })
    }
    historyLoadedRef.current = true
  }

  function clearForm() {
    categoryLockedRef.current = false
    setAppliedRule(null)
    setAmount('')
    setMemo('')
    setTab('normal')
    setCardName('')
    setDeferredBillingAssetId('')
    setIsCardDiscount(false)
    handleTypeChange(type === 'income' ? 'income' : 'expense')
    const savedAssetId = localStorage.getItem('addLastAssetId')
    setSelectedAssetId(savedAssetId && assets.some(a => a.id === savedAssetId) ? savedAssetId : '')
  }

  // 「よく使う」を押したら、種類・カテゴリ・支払い方法・メモを入れる（金額は毎回打つ）
  function applyFrequent(entry) {
    if (entry.cardName) {
      selectCard(entry.cardName)
    } else {
      selectAsset(entry.assetId && assets.some(a => a.id === entry.assetId) ? entry.assetId : '', entry.type)
    }
    setAppliedRule(null)
    if (categories.some(c => c.type === (entry.cardName ? 'expense' : entry.type) && c.name === entry.category)) {
      categoryLockedRef.current = true
      setCategory(entry.category)
    }
    setMemo(entry.memo)
  }

  async function fetchRules() {
    const { data } = await rawSupabase.from('categorization_rules').select('*').eq('user_id', session.user.id).order('sort_order')
    if (data) setRules(data)
  }

  // メモに合うルールがあれば、カテゴリを自動で選ぶ（貯金は対象外）
  function ruleTargetType() {
    if (tab === 'normal') return type === 'income' || type === 'expense' ? type : null
    if (tab === 'deferred') return 'expense'
    return null
  }

  function applyRuleFor(memoText, { force = false } = {}) {
    const ruleType = ruleTargetType()
    if (!ruleType || (categoryLockedRef.current && !force)) return null
    const rule = findMatchingRule(rules, memoText, ruleType)
    if (!rule || !categories.some(c => c.type === ruleType && c.name === rule.category)) {
      setAppliedRule(null)
      return null
    }
    setCategory(rule.category)
    setAppliedRule(rule)
    return rule
  }

  function handleMemoChange(value) {
    setMemo(value)
    applyRuleFor(value)
  }

  function chooseCategory(name) {
    categoryLockedRef.current = true
    setAppliedRule(null)
    setCategory(name)
  }

  function getCats(t) {
    const typeMap = { income: 'income', expense: 'expense', saving: 'saving' }
    return categories.filter(c => c.type === (typeMap[t] || 'expense'))
  }

  function handleTypeChange(t) {
    categoryLockedRef.current = false
    setAppliedRule(null)
    setType(t)
    // カテゴリの初期選択は、下の「よく使う順の一番左に合わせる」効果に任せる
  }

  function notify(message) {
    setNotice({ type: 'error', title: '入力を確認してください', message })
  }

  function handleCustomDate(value) {
    if (!value) return
    setDate(value)
  }

  // 請求月は、利用日とカードの締め日・引き落とし日から自動で決める（締め日が未設定なら利用月の翌月）。手で直した値は、日付かカードを変えるまで残る
  const billingService = paymentServices.find(item => item.name === cardName)
  const billingClosingDay = billingService?.closing_day
  const billingPayDay = billingService?.billing_day
  useEffect(() => {
    setBillingMonth(billingMonthFor(date, billingClosingDay, billingPayDay))
  }, [date, billingClosingDay, billingPayDay])

  async function handleSubmit(options) {
    if (!amount || parseInt(amount) <= 0) return notify('金額を入力してください')
    if (!isOnline) {
      const { message } = offlineWriteError('transactions')
      setNotice({ type: 'error', title: '保存できませんでした', message })
      return
    }
    if (tab === 'normal' && type === 'expense' && selectedAssetId && options?.skipNegativeCheck !== true) {
      const asset = assets.find(item => item.id === selectedAssetId)
      const after = (Number(asset?.balance) || 0) - parseInt(amount)
      if (asset && after < 0) {
        setDialog({
          title: `${asset.name}の残高がマイナスになります`,
          message: `記録すると、残高は −¥${Math.abs(after).toLocaleString()} になります。
このまま記録しますか？`,
          cancelLabel: 'やめる', confirmLabel: '記録する',
          onConfirm: () => handleSubmit({ ...options, skipNegativeCheck: true }),
        })
        return
      }
    }
    const isWithdraw = tab === 'normal' && type === 'saving' && savingDirection === 'withdraw'
    if (tab === 'normal' && type === 'saving') {
      if (!savingGoalId) return notify('貯金目標を選んでください')
      if (isWithdraw) {
        if (!savingDestinationAssetId) return notify('貯金がある口座を選んでください')
        if (withdrawMode === 'return') {
          if (!withdrawReturnAssetId) return notify('戻す口座・財布を選んでください')
          if (withdrawReturnAssetId === savingDestinationAssetId) return notify('貯金がある口座と、戻す口座は別にしてください')
        } else if (!withdrawCategory) {
          return notify('使ったもののカテゴリを選んでください')
        }
        const goal = goals.find(item => item.id === savingGoalId)
        const saved = goal ? (goal.asset_id ? goalAmount(goal, assets) : estimateGoalSaved(goal, goalTransactions)) : null
        if (saved !== null && parseInt(amount) > saved && options?.skipOverCheck !== true) {
          setDialog({
            title: '貯金額を超えています',
            message: `「${goal.label}」の貯金額は ¥${saved.toLocaleString()} です。\nそれより多く（¥${parseInt(amount).toLocaleString()}）出しますか？`,
            confirmLabel: 'このまま記録する',
            onConfirm: () => handleSubmit({ skipOverCheck: true }),
          })
          return
        }
      } else {
        if (!savingDestinationAssetId) return notify('貯金先口座を選んでください')
        if (savingMode === 'transfer' && !savingSourceAssetId) return notify('お金を出す口座を選んでください')
        if (savingMode === 'transfer' && savingSourceAssetId === savingDestinationAssetId) {
          return notify('出す口座と貯金先口座は別にしてください')
        }
      }
    }
    // 立替（相手の分）の確定と入力チェック
    let adv = null
    if (advanceApplicable && advance.on) {
      const resolved = resolveAdvance({ mode: advance.mode, total: parseInt(amount), people: advance.people, amount: advance.amount })
      if (resolved.error) return notify(resolved.error)
      if (advance.receivedNow && !advance.receiveAssetId) return notify('受け取った口座・財布を選んでください')
      adv = { others: resolved.others, person: advance.person.trim() }
    }
    setLoading(true)
    let payload = { user_id: session.user.id, amount: parseInt(amount), date, category, memo }
    if (tab === 'normal') {
      payload.type = type
      if (selectedAssetId) payload.asset_id = selectedAssetId
    } else if (tab === 'deferred') {
      if (!cardName) { setLoading(false); notify('カード / 後払いサービスを選択してください'); return }
      if (!deferredBillingAssetId) {
        setLoading(false)
        setDialog({
          title: '引き落とし先が設定されていません',
          message: '資産管理画面で口座・財布などを登録してから設定してください。\n\n資産管理画面へ移動しますか？',
          confirmLabel: '移動する',
          onConfirm: () => navigate('/assets'),
        })
        return
      }
      const selectedService = paymentServices.find(p => p.name === cardName)
      if (selectedService?.kind === 'credit_card') {
        payload.type = 'credit'; payload.is_credit = true; payload.credit_card = cardName
      } else {
        payload.type = 'deferred'; payload.credit_card = cardName
      }
      payload.billing_month = billingMonth.trim()
      payload.is_paid = false
      payload.asset_id = deferredBillingAssetId
      if (isCardDiscount) {
        payload.amount = signedCardAmount(amount, { isCard: true, isDiscount: true })
        payload.category = category || POINT_DISCOUNT_CATEGORY
      }
    }
    let saveError
    let savedId = null
    if (isWithdraw) {
      const { error } = await rawSupabase.rpc('create_goal_withdrawal', {
        p_goal_id: savingGoalId, p_amount: parseInt(amount), p_date: date,
        p_savings_asset_id: savingDestinationAssetId, p_mode: withdrawMode,
        p_return_asset_id: withdrawMode === 'return' ? withdrawReturnAssetId : null,
        p_category: withdrawMode === 'spend' ? withdrawCategory : null,
        p_memo: memo || null,
      })
      saveError = error
    } else if (tab === 'normal' && type === 'saving') {
      const { error } = await supabase.rpc('create_goal_saving', {
        p_goal_id: savingGoalId,
        p_amount: parseInt(amount),
        p_date: date,
        p_destination_asset_id: savingDestinationAssetId,
        p_mode: savingMode,
        p_source_asset_id: savingMode === 'transfer' ? savingSourceAssetId : null,
        p_memo: memo || null,
      })
      saveError = error
    } else if (tab === 'normal' && selectedAssetId && (payload.type === 'income' || payload.type === 'expense')) {
      if (adv && payload.type === 'expense') {
        const { data, error } = await rawSupabase.rpc('create_transaction_with_advance', {
          p_type: 'expense', p_amount: parseInt(amount), p_date: date,
          p_category: category, p_memo: memo, p_asset_id: selectedAssetId,
          p_advance_amount: adv.others, p_advance_person: adv.person || null,
        })
        saveError = error
        savedId = data
      } else {
        const { error } = await supabase.rpc('create_transaction_with_balance', {
          p_type: payload.type, p_amount: parseInt(amount), p_date: date,
          p_category: category, p_memo: memo, p_asset_id: selectedAssetId,
        })
        saveError = error
      }
    } else if (adv) {
      const { data, error } = await rawSupabase.from('transactions')
        .insert({ ...payload, advance_amount: adv.others, advance_person: adv.person || null })
        .select('id').single()
      saveError = error
      savedId = data?.id
    } else {
      const { error } = await supabase.from('transactions').insert(payload)
      saveError = error
    }
    if (saveError) {
      setNotice({
        type: 'error', title: '保存できませんでした',
        message: getUserErrorMessage(saveError, '収支の保存に失敗しました'),
        onRetry: handleSubmit,
      })
      setLoading(false)
      return
    }
    // 引き落とし先が未設定のカード・後払いは、今回選んだ口座を設定として覚える（次からは聞かれない。失敗しても明細は保存済み）
    if (tab === 'deferred' && deferredBillingAssetId) {
      const service = paymentServices.find(item => item.name === cardName)
      if (service && !service.billing_asset_id) {
        const { error: rememberError } = await rawSupabase.from('payment_services')
          .update({ billing_asset_id: deferredBillingAssetId }).eq('id', service.id).eq('user_id', session.user.id)
        if (!rememberError) setPaymentServices(current => current.map(item => item.id === service.id ? { ...item, billing_asset_id: deferredBillingAssetId } : item))
      }
    }
    // その場でもらった場合は、受け取りも続けて記録する（失敗しても明細は保存済み）
    let receiveError = null
    if (adv) {
      if (advance.person.trim()) {
        const persons = [advance.person.trim(), ...readAdvancePersons().filter(name => name !== advance.person.trim())].slice(0, 6)
        localStorage.setItem('advancePersons', JSON.stringify(persons))
        localStorage.setItem('advanceLastPerson', advance.person.trim())
      }
      if (advance.receivedNow && savedId) {
        const { error } = await rawSupabase.rpc('receive_advance', {
          p_transaction_id: savedId, p_asset_id: advance.receiveAssetId, p_amount: adv.others, p_date: date,
        })
        receiveError = error
        if (!error) localStorage.setItem('advanceLastReceiveAssetId', advance.receiveAssetId)
      }
    }
    if (tab === 'normal') {
      localStorage.setItem('addLastType', type)
      if (type === 'saving') {
        localStorage.setItem('addLastSavingMode', savingMode)
        localStorage.setItem('addLastSavingGoalId', savingGoalId)
        localStorage.setItem('addLastSavingDestinationAssetId', savingDestinationAssetId)
        if (savingSourceAssetId) localStorage.setItem('addLastSavingSourceAssetId', savingSourceAssetId)
      } else {
        if (selectedAssetId) localStorage.setItem('addLastAssetId', selectedAssetId)
        else localStorage.removeItem('addLastAssetId')
      }
    }
    if (receiveError) {
      setNotice({
        type: 'error', title: '受け取りを記録できませんでした',
        message: '保存しました。受け取りは「立替」画面で記録できます',
      })
      setAmount(''); setMemo('')
      setAdvance(current => ({ ...current, on: false, amount: '', receivedNow: false }))
      setLoading(false)
      return
    }
    if (prefillPlannedPaymentId) {
      const { error } = await supabase.from('planned_payments').update({ is_done: true }).eq('id', prefillPlannedPaymentId).eq('user_id', session.user.id)
      if (error) {
        setNotice({
          type: 'error', title: '明細は保存しましたが',
          message: '「今後の支払い予定」を済みにできませんでした。お手数ですが、その画面で済みにしてください。',
        })
        setAmount(''); setMemo('')
        setLoading(false)
        return
      }
      window.dispatchEvent(new Event('plannedPaymentsChanged'))
    }
    if (prefillEmailCandidateId) {
      await supabase.from('email_payment_candidates').update({ status: 'confirmed' }).eq('id', prefillEmailCandidateId).eq('user_id', session.user.id)
      // 自分で選んだカテゴリを、この利用先の自動分類ルールとして覚える（失敗しても記録には影響しない）
      const learned = ruleToLearn({
        kind: prefillEmailCandidateKind, label: prefillEmailCandidateLabel, category: payload.category,
        chosenByUser: categoryLockedRef.current, rules, categories,
      })
      if (learned) await rawSupabase.from('categorization_rules').insert({ ...learned, user_id: session.user.id })
    }
    setDone(true)
    setTimeout(() => {
      setDone(false)
      setAmount('')
      setMemo('')
      setAdvance(current => ({ ...current, on: false, amount: '', receivedNow: false }))
      categoryLockedRef.current = false
      setAppliedRule(null)
      // 追加したあとは、新しい入力の追加画面に戻す（/ は /add へ転送され、入力欄が初期状態になる）
      navigate('/')
    }, 900)
    setLoading(false)
  }

  async function handleTransfer(options) {
    if (!transferAmount || parseInt(transferAmount) <= 0) return notify('金額を入力してください')
    if (!transferFrom) return notify('振替元を選んでください')
    if (!transferTo) return notify('振替先を選んでください')
    if (transferFrom === transferTo) return notify('振替元と振替先は別の資産を選んでください')
    const fromAsset = assets.find(item => item.id === transferFrom)
    const fromAfter = (Number(fromAsset?.balance) || 0) - parseInt(transferAmount)
    if (fromAsset && fromAfter < 0 && options?.skipNegativeCheck !== true) {
      setDialog({
        title: `${fromAsset.name}の残高がマイナスになります`,
        message: `振替すると、残高は −¥${Math.abs(fromAfter).toLocaleString()} になります。
このまま振替しますか？`,
        cancelLabel: 'やめる', confirmLabel: '振替する',
        onConfirm: () => handleTransfer({ skipNegativeCheck: true }),
      })
      return
    }
    if (!isOnline) {
      const { message } = offlineWriteError('transactions')
      setNotice({ type: 'error', title: '振替できませんでした', message })
      return
    }
    setLoading(true)
    const amt = parseInt(transferAmount)
    const { error } = await supabase.rpc('transfer_between_assets', {
      p_from_asset_id: transferFrom,
      p_to_asset_id: transferTo,
      p_amount: amt,
      p_date: date,
      p_memo: transferMemo || null,
    })
    if (error) {
      console.error(error)
      setNotice({
        type: 'error', title: '振替できませんでした',
        message: getUserErrorMessage(error, '振替に失敗しました'),
        onRetry: handleTransfer,
      })
      setLoading(false)
      return
    }
    setDone(true)
    setTimeout(() => { setDone(false); setTransferAmount(''); setTransferMemo(''); setTransferFrom(''); setTransferTo(''); navigate('/') }, 900)
    setLoading(false)
  }

  function readAdvancePersons() {
    try { return JSON.parse(localStorage.getItem('advancePersons') || '[]') } catch { return [] }
  }
  function updateAdvance(patch) { setAdvance(current => ({ ...current, ...patch })) }

  // 共通スタイル
  const inputStyle = {
    width: '100%', padding: '13px 14px', border: `1px solid ${border}`,
    borderRadius: '12px', fontSize: '15px', background: inputBg,
    outline: 'none', color: ink, boxSizing: 'border-box',
  }
  const labelStyle = { fontSize: '15px', color: muted, marginBottom: '7px', display: 'block', fontWeight: '500' }
  const sectionGap = { marginBottom: '12px' }

  // 立替：支出（収支タブ）・クレカ/後払い（減額・返金を除く）にだけ出す
  const advanceApplicable = (tab === 'normal' && type === 'expense') || (tab === 'deferred' && !isCardDiscount)
  const advanceTotal = parseInt(amount) || 0
  const advancePreview = advance.on && advanceTotal > 0
    ? resolveAdvance({ mode: advance.mode, total: advanceTotal, people: advance.people, amount: advance.amount })
    : null
  const advanceYen = value => `¥${Math.round(value).toLocaleString()}`
  const advancePill = active => ({
    flex: 1, padding: '9px', borderRadius: '12px', fontSize: '15px', cursor: 'pointer',
    border: `1px solid ${active ? accent : border}`, background: active ? accent : surface,
    color: active ? '#fff' : ink, fontWeight: active ? '700' : '400',
  })
  const advanceSection = advanceApplicable ? (
    <div style={{ ...sectionGap, background: surface, border: `1px solid ${advance.on ? accent : border}`, borderRadius: '16px', padding: '12px 14px' }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
        <input type="checkbox" checked={advance.on} onChange={e => updateAdvance({ on: e.target.checked })} />
        <div>
          <div style={{ fontSize: '15px', fontWeight: '700', color: ink }}>相手の分も払った（立替・割り勘）</div>
          <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>自分の分だけ支出に、相手の分は立替中へ</div>
        </div>
      </label>
      {advance.on && (
        <div style={{ marginTop: '12px' }}>
          <div style={{ display: 'flex', gap: '6px', marginBottom: '10px' }}>
            <button type="button" onClick={() => updateAdvance({ mode: 'equal' })} style={advancePill(advance.mode === 'equal')}>人数で割る</button>
            <button type="button" onClick={() => updateAdvance({ mode: 'amount' })} style={advancePill(advance.mode === 'amount')}>金額を入力</button>
          </div>
          {advance.mode === 'equal' ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '14px', marginBottom: '10px' }}>
              <button type="button" onClick={() => updateAdvance({ people: Math.max(MIN_PEOPLE, advance.people - 1) })} style={{ width: '44px', height: '44px', borderRadius: '50%', border: `1px solid ${border}`, background: surface, color: ink, fontSize: '18px', cursor: 'pointer' }}>−</button>
              <div style={{ fontSize: '15px', fontWeight: '700', color: ink, minWidth: '120px', textAlign: 'center' }}>{advance.people}人で割る<span style={{ fontSize: '13px', color: muted, fontWeight: '400' }}>（自分を含む）</span></div>
              <button type="button" onClick={() => updateAdvance({ people: Math.min(MAX_PEOPLE, advance.people + 1) })} style={{ width: '44px', height: '44px', borderRadius: '50%', border: `1px solid ${border}`, background: surface, color: ink, fontSize: '18px', cursor: 'pointer' }}>＋</button>
            </div>
          ) : (
            <input type="number" inputMode="numeric" value={advance.amount} onChange={e => updateAdvance({ amount: e.target.value })}
              placeholder="相手の分の金額（円）" style={{ ...inputStyle, marginBottom: '10px' }} />
          )}
          {!advancePreview && (
            <div style={{ background: accentLight, borderRadius: '12px', padding: '10px 12px', marginBottom: '10px', fontSize: '15px', color: muted, textAlign: 'center' }}>
              金額を入れると、自分の分と相手の分を表示します
            </div>
          )}
          {advancePreview && (
            <div style={{ background: accentLight, borderRadius: '12px', padding: '10px 12px', marginBottom: '10px', fontSize: '15px', color: ink, textAlign: 'center' }}>
              {advancePreview.error
                ? <span style={{ color: danger }}>{advancePreview.error}</span>
                : <>自分の分 <b>{advanceYen(advancePreview.own)}</b> ／ 相手の分 <b>{advanceYen(advancePreview.others)}</b></>}
            </div>
          )}
          <input type="text" value={advance.person} onChange={e => updateAdvance({ person: e.target.value })} maxLength={30}
            placeholder="相手の名前（例：彼氏、ゆか）" style={{ ...inputStyle, marginBottom: '8px' }} />
          {readAdvancePersons().length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
              {readAdvancePersons().map(name => (
                <button type="button" key={name} onClick={() => updateAdvance({ person: name })}
                  style={{ padding: '4px 11px', borderRadius: '999px', fontSize: '15px', cursor: 'pointer', border: `1px solid ${advance.person === name ? accent : border}`, background: advance.person === name ? accentLight : surface, color: ink }}>{name}</button>
              ))}
            </div>
          )}
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '15px', color: ink }}>
            <input type="checkbox" checked={advance.receivedNow} onChange={e => updateAdvance({ receivedNow: e.target.checked })} />
            もうもらった（現金・PayPayなど）
          </label>
          {advance.receivedNow && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
              {assets.map(asset => (
                <button type="button" key={asset.id} onClick={() => updateAdvance({ receiveAssetId: asset.id })}
                  style={{ padding: '6px 12px', borderRadius: '999px', fontSize: '15px', cursor: 'pointer', border: `1px solid ${advance.receiveAssetId === asset.id ? accent : border}`, background: advance.receiveAssetId === asset.id ? accent : surface, color: advance.receiveAssetId === asset.id ? '#fff' : ink }}>
                  {asset.name}
                </button>
              ))}
              <div style={{ width: '100%', fontSize: '13px', color: muted }}>相手の分だけ残高が増えます</div>
            </div>
          )}
        </div>
      )}
    </div>
  ) : null

  // 「よく使う」は選んでいる種類（収入／支出）のものだけ出す
  const shownFrequent = isCardDiscount ? [] : tab === 'deferred' ? frequentEntries.expense : (frequentEntries[type] || [])

  const frequentRow = (
    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '12px', minWidth: 0 }}>
      {shownFrequent.length > 0 && <span style={{ fontSize: '13px', color: muted, flexShrink: 0 }}>よく使う</span>}
      {shownFrequent.map(entry => (
        <button key={[entry.type, entry.memo, entry.category, entry.assetId, entry.cardName].join('|')} className="compact" onClick={() => applyFrequent(entry)} style={{
          padding: '4px 10px', borderRadius: '999px', fontSize: '15px', cursor: 'pointer', minWidth: 0,
          border: `1px solid ${border}`, background: surface, color: ink,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>{entry.memo || entry.category}</button>
      ))}
      <button className="compact" onClick={clearForm} style={{
        marginLeft: 'auto', padding: '4px 10px', borderRadius: '999px', fontSize: '15px', cursor: 'pointer', flexShrink: 0,
        border: `1px solid ${border}`, background: 'none', color: muted,
      }}>クリア</button>
    </div>
  )

  // 今どの切り替えか：クレカ（deferred）は支出、貯金は振替の中
  const mode = tab === 'transfer' || type === 'saving' ? 'transfer' : tab === 'deferred' ? 'expense' : (type === 'income' ? 'income' : 'expense')
  const modeColor = key => (key === 'income' ? (dm ? '#4ade80' : '#15803d') : key === 'transfer' ? (dm ? '#60a5fa' : '#2563eb') : (dm ? '#f87171' : '#b42318'))
  function changeMode(next) {
    if (next === mode) return
    if (next === 'transfer') { setTab('transfer'); return }
    setTab('normal')
    setCardName('')
    setDeferredBillingAssetId('')
    setIsCardDiscount(false)
    handleTypeChange(next)
  }
  function changeTransferKind(kind) {
    if (kind === 'move') { setTab('transfer'); return }
    setTab('normal')
    handleTypeChange('saving')
  }

  // カテゴリ・支払い方法は、過去90日によく使った順に横1列で並べる
  const usage = (() => {
    const counts = { category: {}, asset: {}, card: {} }
    const since = format(subDays(new Date(), FREQUENT_DAYS), 'yyyy-MM-dd')
    for (const row of historyRows) {
      if (row.is_recurring || row.goal_id || !row.date || row.date < since) continue
      const kind = row.type === 'income' ? 'income' : ['expense', 'credit', 'deferred'].includes(row.type) ? 'expense' : null
      if (kind !== mode) continue
      if (row.category) counts.category[row.category] = (counts.category[row.category] || 0) + 1
      if (row.type === 'credit' || row.type === 'deferred') {
        if (row.credit_card) counts.card[row.credit_card] = (counts.card[row.credit_card] || 0) + 1
      } else if (row.asset_id) {
        counts.asset[row.asset_id] = (counts.asset[row.asset_id] || 0) + 1
      }
    }
    return counts
  })()
  const byUsage = (list, count) => list.map((item, index) => ({ item, index, n: count(item) }))
    .sort((a, b) => b.n - a.n || a.index - b.index).map(entry => entry.item)
  const orderedCategories = byUsage(getCats(mode === 'income' ? 'income' : 'expense'), c => usage.category[c.name] || 0)
  const displayedCategories = withDiscountCategory(orderedCategories, {
    includePointCategory: tab === 'deferred' && isCardDiscount,
    selectedCategory: category,
    color: dm ? '#4ade80' : '#15803d',
  })
  const paymentItems = byUsage([
    ...assets.filter(asset => asset.type !== 'credit').map(asset => ({
      key: `a:${asset.id}`, label: asset.name, color: asset.color, n: usage.asset[asset.id] || 0,
      badge: active => <SelectedBadge active={active}><AssetBadge asset={asset} size={18} /></SelectedBadge>,
    })),
    ...(mode === 'expense' ? paymentServices.map(service => ({
      key: `c:${service.name}`, label: service.name, color: service.color, n: usage.card[service.name] || 0,
      badge: active => <AddIcn type={service.kind === 'credit_card' ? 'card' : 'box'} size={14} color={active ? '#fff' : (service.color || accent)} />,
    })) : []),
  ], item => item.n)
  const selectedPaymentKey = tab === 'deferred' ? `c:${cardName}` : selectedAssetId ? `a:${selectedAssetId}` : ''

  // 開いた時・収入⇄支出を切り替えた時は、カテゴリ・支払い方法を「よく使う順」の一番左
  // （＝一番よく使うもの）に合わせる（前回使ったものを覚えて出す、というのはやめる）。
  // 履歴を読み終わるまで待ち、同じtypeに対しては1回だけ（手動で選んだ後に上書きしないため）行う
  useEffect(() => {
    if (!historyLoadedRef.current || !assetsLoadedRef.current || categories.length === 0) return
    if (initialDefaultAppliedRef.current === type) return
    initialDefaultAppliedRef.current = type
    const prefillCategoryItem = prefillCategoryRef.current && orderedCategories.find(item => item.name === prefillCategoryRef.current)
    prefillCategoryRef.current = null
    const firstCategory = prefillCategoryItem || orderedCategories[0]
    if (firstCategory) setCategory(firstCategory.name)
    const prefillPayment = prefillPayMethodRef.current && paymentItems.find(item => item.key === prefillPayMethodRef.current)
    prefillPayMethodRef.current = null
    const leftmostPayment = prefillPayment || paymentItems[0]
    if (leftmostPayment?.key?.startsWith('a:')) {
      setTab('normal')
      setCardName('')
      setDeferredBillingAssetId('')
      setIsCardDiscount(false)
      setSelectedAssetId(leftmostPayment.key.slice(2))
    } else if (leftmostPayment?.key?.startsWith('c:')) {
      const name = leftmostPayment.key.slice(2)
      const service = paymentServices.find(item => item.name === name) || creditCards.find(item => item.name === name)
      if (service) {
        setTab('deferred')
        setIsCardDiscount(false)
        setDeferredBillingAssetId('')
        chooseCard(service)
      }
    }
  }, [type, categories, orderedCategories, paymentItems])
  function resetVirtualDiscountCategory() {
    if (category === POINT_DISCOUNT_CATEGORY && !orderedCategories.some(c => c.name === POINT_DISCOUNT_CATEGORY)) {
      setCategory(orderedCategories[0]?.name || '')
    }
  }
  function toggleCardDiscount() {
    setIsCardDiscount(prev => {
      if (prev) resetVirtualDiscountCategory()
      return !prev
    })
  }
  function selectAsset(id, nextType = mode === 'income' ? 'income' : 'expense') {
    setTab('normal')
    setCardName('')
    setDeferredBillingAssetId('')
    setIsCardDiscount(false)
    resetVirtualDiscountCategory()
    setType(nextType)
    setSelectedAssetId(id)
  }
  function selectCard(name) {
    const service = paymentServices.find(item => item.name === name) || creditCards.find(item => item.name === name)
    if (!service) return
    const wasDeferred = tab === 'deferred'
    setTab('deferred')
    setType('expense')
    if (!wasDeferred) setIsCardDiscount(false)
    setDeferredBillingAssetId('')
    chooseCard(service)
  }
  // もう一度押すと選択を外す
  function tapPayment(key) {
    if (key === selectedPaymentKey) selectAsset('')
    else if (key.startsWith('c:')) selectCard(key.slice(2))
    else selectAsset(key.slice(2))
  }
  // ── 選択画面の定義 ──
  const pickerColors = { accent, accentLight, surface, border, ink, muted, danger }
  const yen = value => `¥${(Number(value) || 0).toLocaleString()}`
  const assetName = id => assets.find(asset => asset.id === id)?.name || ''
  const chooseCard = service => {
    setCardName(service.name)
    const billingMap = (() => { try { return JSON.parse(localStorage.getItem('psBilling') || '{}') } catch { return {} } })()
    const billingId = service.billing_asset_id || billingMap[String(service.id)] || creditCards.find(c => c.name === service.name)?.billing_asset_id
    if (billingId) setDeferredBillingAssetId(billingId)
  }
  const assetOptions = ({ excludeCredit = false, exclude = null, allowNone = false, list = assets } = {}) => [
    ...(allowNone ? [{ key: '', label: '未選択', description: '残高を変えずに記録します' }] : []),
    ...list
      .filter(asset => !(excludeCredit && asset.type === 'credit') && asset.id !== exclude)
      .map(asset => ({ key: asset.id, label: asset.name, sub: yen(asset.balance), icon: <AssetBadge asset={asset} size={28} /> })),
  ]
  const categoryOptions = list => list.map(c => {
    const iconId = resolveCategoryIcon(c.name, c.icon)
    return {
      key: c.name,
      label: c.name,
      icon: iconId
        ? <CatIcon id={iconId} size={17} color={c.color} />
        : <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: c.color, display: 'inline-block' }} />,
    }
  })
  const noAssets = '口座・資産がまだありません。資産画面で登録してください'
  const pickers = {
    category: {
      title: 'カテゴリ', value: category, onSelect: chooseCategory,
      options: categoryOptions(displayedCategories), emptyText: 'カテゴリがまだありません',
      footer: { label: '＋ カテゴリを追加・編集', onClick: () => setShowCatManager(true) },
    },
    asset: { title: '口座・資産', value: selectedAssetId, onSelect: setSelectedAssetId, options: assetOptions({ allowNone: true, list: byUsage(assets, asset => usage.asset[asset.id] || 0) }) },
    goal: {
      title: '貯金目標', value: savingGoalId, onSelect: setSavingGoalId,
      options: goals.map(goal => ({ key: goal.id, label: goal.label })), emptyText: '貯金目標がまだありません',
      footer: { label: '目標を作る・管理する', onClick: () => navigate('/goals') },
    },
    savingMethod: {
      title: '貯金方法', value: savingMode, onSelect: setSavingMode,
      options: [
        { key: 'transfer', label: '口座から移す', description: '元の口座の残高も更新します' },
        { key: 'direct', label: '直接入れる', description: '登録していないお金から入れるとき' },
      ],
    },
    savingSource: { title: 'お金を出す口座', value: savingSourceAssetId, onSelect: setSavingSourceAssetId, options: assetOptions({ excludeCredit: true }), emptyText: noAssets },
    savingDestination: { title: 'お金を入れる口座', value: savingDestinationAssetId, onSelect: setSavingDestinationAssetId, options: assetOptions({ excludeCredit: true }), emptyText: noAssets },
    withdrawMode: {
      title: '出したお金は？', value: withdrawMode, onSelect: setWithdrawMode,
      options: [
        { key: 'return', label: '口座・財布に戻す', description: '貯金口座から、選んだ口座へ移します' },
        { key: 'spend', label: '貯金から直接使った', description: '支出も同時に記録します' },
      ],
    },
    withdrawSavings: { title: '貯金がある口座', value: savingDestinationAssetId, onSelect: setSavingDestinationAssetId, options: assetOptions({ excludeCredit: true }), emptyText: noAssets },
    withdrawReturn: { title: '戻す口座・財布', value: withdrawReturnAssetId, onSelect: setWithdrawReturnAssetId, options: assetOptions({ excludeCredit: true }), emptyText: noAssets },
    withdrawCategory: {
      title: '使ったもののカテゴリ', value: withdrawCategory, onSelect: setWithdrawCategory,
      options: categoryOptions(getCats('expense')), emptyText: 'カテゴリがまだありません',
    },
    card: {
      title: 'カード / 後払いサービス', value: cardName,
      onSelect: name => chooseCard(paymentServices.find(service => service.name === name)),
      options: paymentServices.map(service => ({
        key: service.name, label: service.name,
        icon: <AddIcn type={service.kind === 'credit_card' ? 'card' : 'box'} size={16} color={service.color || accent} />,
      })),
      emptyText: 'クレカ・後払いサービスがまだありません',
      footer: { label: '＋ カード・サービスを追加・編集', onClick: () => setShowCatManager(true) },
    },
    payment: {
      title: '支払い方法', value: tab === 'deferred' ? `c:${cardName}` : `a:${selectedAssetId}`,
      onSelect: key => (key.startsWith('c:') ? selectCard(key.slice(2)) : selectAsset(key.slice(2))),
      options: [
        { key: 'a:', label: '未選択', description: '残高を変えずに記録します' },
        ...paymentItems.map(item => {
          const asset = assets.find(a => `a:${a.id}` === item.key)
          if (asset) return { key: item.key, label: asset.name, sub: yen(asset.balance), icon: <AssetBadge asset={asset} size={28} /> }
          const service = paymentServices.find(s => `c:${s.name}` === item.key)
          return {
            key: item.key, label: service.name, description: service.kind === 'credit_card' ? 'クレカ' : '後払い',
            icon: <AddIcn type={service.kind === 'credit_card' ? 'card' : 'box'} size={16} color={service.color || accent} />,
          }
        }),
      ],
      emptyText: noAssets,
      footer: { label: '＋ カード・サービスを追加・編集', onClick: () => setShowCatManager(true) },
    },
    billingAsset: { title: '引き落とし先', value: deferredBillingAssetId, onSelect: setDeferredBillingAssetId, options: assetOptions(), emptyText: noAssets },
    transferFrom: {
      title: '振替元（どこから）', value: transferFrom,
      onSelect: id => { setTransferFrom(id); if (id === transferTo) setTransferTo('') },
      options: assetOptions(), emptyText: noAssets,
    },
    transferTo: { title: '振替先（どこへ）', value: transferTo, onSelect: setTransferTo, options: assetOptions({ exclude: transferFrom || null }), emptyText: noAssets },
  }

  const advanceSummary = !advance.on
    ? ''
    : advancePreview && !advancePreview.error ? `立替 ${yen(advancePreview.others)}` : '立替あり'
  const otherSummary = advanceSummary

  const backButtonStyle = { width: '100%', marginTop: '14px', padding: '13px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '15px', fontWeight: '700', cursor: 'pointer' }
  const subPageContent = (() => {
    if (subPage === 'other' && (tab === 'deferred' || (tab === 'normal' && type === 'expense'))) {
      return (
        <SubPage title="その他" onBack={closeSubPage} colors={pickerColors}>
          <PickerRow label="立替・割り勘" value={advanceSummary} placeholder="なし" onClick={() => openSubPage('advance')} colors={pickerColors} />
          <button type="button" onClick={closeSubPage} style={backButtonStyle}>完了</button>
        </SubPage>
      )
    }
    if (subPage === 'advance' && advanceApplicable) {
      return (
        <SubPage title="立替・割り勘" onBack={closeSubPage} colors={pickerColors}>
          {advanceSection}
          <button type="button" onClick={closeSubPage} style={backButtonStyle}>完了</button>
        </SubPage>
      )
    }
    const picker = pickers[subPage]
    if (!picker) return null
    return (
      <SubPage title={picker.title} onBack={closeSubPage} colors={pickerColors}>
        <OptionList options={picker.options} value={picker.value} emptyText={picker.emptyText} colors={pickerColors}
          onSelect={key => { picker.onSelect(key); closeSubPage() }} />
        {picker.footer && (
          <button type="button" onClick={picker.footer.onClick} style={{ width: '100%', marginTop: '12px', padding: '12px', background: 'none', border: `1px dashed ${accent}`, borderRadius: '12px', color: accent, fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}>
            {picker.footer.label}
          </button>
        )}
      </SubPage>
    )
  })()

  // 日付：‹ › で1日ずつ動かし、真ん中を押すとカレンダーで選べる
  const todayKey = format(new Date(), 'yyyy-MM-dd')
  const yesterdayKey = format(subDays(new Date(), 1), 'yyyy-MM-dd')
  const shiftDate = days => {
    const [y, m, d] = date.split('-').map(Number)
    handleCustomDate(format(addDays(new Date(y, m - 1, d), days), 'yyyy-MM-dd'))
  }
  const dateLabel = (() => {
    const [y, m, d] = date.split('-').map(Number)
    const week = '日月火水木金土'[new Date(y, m - 1, d).getDay()]
    return `${y === new Date().getFullYear() ? '' : `${y}年`}${m}月${d}日(${week})`
  })()
  const dateRelative = date === todayKey ? '今日' : date === yesterdayKey ? '昨日' : ''
  const stepButton = { width: '40px', height: '40px', minHeight: '40px', flexShrink: 0, borderRadius: '50%', border: `1px solid ${border}`, background: surface, color: ink, fontSize: '18px', cursor: 'pointer' }
  const memoRowStyle = { display: 'flex', alignItems: 'center', gap: '12px', minHeight: '50px', padding: '2px 14px', boxSizing: 'border-box', borderTop: `1px solid ${border}` }
  const memoInputStyle = { flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', color: ink, fontSize: '15px', textAlign: 'right', padding: '8px 0' }
  const dateRow = (
    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minHeight: '52px', padding: '5px 6px 5px 14px', boxSizing: 'border-box' }}>
      <span style={{ fontSize: '15px', color: muted, flexShrink: 0 }}>{tab === 'deferred' ? '使った日' : '日付'}</span>
      {dateRelative && <span style={{ fontSize: '13px', color: accent, background: accentLight, padding: '2px 8px', borderRadius: '999px', fontWeight: '700', flexShrink: 0 }}>{dateRelative}</span>}
      <button type="button" className="compact" aria-label="前の日" onClick={() => shiftDate(-1)} style={{ ...stepButton, marginLeft: 'auto' }}>‹</button>
      <label style={{ position: 'relative', flex: '0 1 auto', width: '8.6em', minWidth: 0, textAlign: 'center', padding: '0 2px', cursor: 'pointer' }}>
        <span style={{ fontSize: '15px', fontWeight: '700', color: ink, whiteSpace: 'nowrap' }}>{dateLabel}</span>
        <input type="date" aria-label="日付を選ぶ" value={date} onChange={e => handleCustomDate(e.target.value)}
          onClick={e => { try { e.currentTarget.showPicker?.() } catch { /* 対応していないブラウザは標準の動作に任せる */ } }}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', border: 'none', padding: 0, minHeight: 0 }} />
      </label>
      <button type="button" className="compact" aria-label="次の日" onClick={() => shiftDate(1)} style={stepButton}>›</button>
    </div>
  )

  const withdrawGoal = goals.find(goal => goal.id === savingGoalId)
  const withdrawSaved = withdrawGoal ? (withdrawGoal.asset_id ? goalAmount(withdrawGoal, assets) : estimateGoalSaved(withdrawGoal, goalTransactions)) : null

  const isSideNav = navStyle === 'side'

  const chipStyle = (active, color = accent) => ({
    flexShrink: 0, padding: '6px 12px', borderRadius: '999px', fontSize: '15px', cursor: 'pointer', whiteSpace: 'nowrap',
    display: 'inline-flex', alignItems: 'center', gap: '5px',
    border: `1px solid ${active ? color : border}`, background: active ? color : surface,
    color: active ? '#fff' : ink, fontWeight: active ? '700' : '400',
  })
  const chipRow = (label, chips, onMore) => (
    <div style={{ marginBottom: '10px' }}>
      <div style={{ fontSize: '13px', color: muted, marginBottom: '5px' }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <div className="chip-scroll" ref={markChipScrollEnd} onScroll={event => markChipScrollEnd(event.currentTarget)} style={{
          flex: 1, minWidth: 0, display: 'flex', gap: '6px', overflowX: 'auto', padding: '1px 0 2px', scrollbarWidth: 'none',
        }}>{chips}</div>
        <button className="compact" onClick={onMore} style={{ flexShrink: 0, padding: '6px 8px', borderRadius: '999px', fontSize: '13px', cursor: 'pointer', border: 'none', background: 'none', color: accent, fontWeight: '700' }}>一覧 ›</button>
      </div>
    </div>
  )

  // 口座を横1列で選ぶ（振替・貯金用）。もう一度押すと選択を外す
  const assetChipRow = (label, value, onChange, { exclude = null, more } = {}) => chipRow(label,
    assets.filter(asset => asset.type !== 'credit' && asset.id !== exclude).map(asset => (
      <button key={asset.id} className="compact" data-selected={value === asset.id} onClick={() => onChange(value === asset.id ? '' : asset.id)} style={chipStyle(value === asset.id, asset.color || accent)}>
        <SelectedBadge active={value === asset.id}><AssetBadge asset={asset} size={18} /></SelectedBadge>{asset.name}
      </button>
    )), () => openSubPage(more))
  const optionChips = (options, value, onChange) => (
    <div style={{ display: 'flex', gap: '6px', marginBottom: '10px' }}>
      {options.map(option => (
        <button key={option.key} className="compact" onClick={() => onChange(option.key)} style={{ ...chipStyle(value === option.key), flex: 1, justifyContent: 'center' }}>{option.label}</button>
      ))}
    </div>
  )

  const amountValue = tab === 'transfer' ? transferAmount : amount
  const setAmountValue = value => (tab === 'transfer' ? setTransferAmount(value) : setAmount(value))
  const memoValue = tab === 'transfer' ? transferMemo : memo
  // メモの候補：打った言葉を含む過去のメモ（よく使った順）と、そのメモでよく選んだカテゴリ
  const memoSuggestions = (() => {
    const query = normalizeText(memoValue)
    if (!query || mode === 'transfer') return []
    const types = mode === 'income' ? ['income'] : ['expense', 'credit', 'deferred']
    const groups = new Map()
    for (const row of historyRows) {
      if (!types.includes(row.type) || !row.memo || row.is_recurring) continue
      const key = normalizeText(row.memo)
      if (!key.includes(query) || key === query) continue
      const group = groups.get(key) || { memo: row.memo.trim(), count: 0, categories: {} }
      group.count += 1
      if (row.category) group.categories[row.category] = (group.categories[row.category] || 0) + 1
      groups.set(key, group)
    }
    return [...groups.values()].sort((a, b) => b.count - a.count).slice(0, 4)
      .map(group => ({ memo: group.memo, category: Object.entries(group.categories).sort((a, b) => b[1] - a[1])[0]?.[0] || '' }))
  })()
  function applyMemoSuggestion(item) {
    setMemo(item.memo)
    setAppliedRule(null)
    if (item.category && getCats(mode === 'income' ? 'income' : 'expense').some(c => c.name === item.category)) chooseCategory(item.category)
  }
  const submitLabel = tab === 'transfer' ? '振替する'
    : type === 'saving' ? (savingDirection === 'withdraw' ? '貯金から出す' : '貯金する')
    : isCardDiscount ? '減額・返金を追加' : '追加する'
  const amountNumber = parseInt(amountValue) || 0
  const submitDoneLabel = tab === 'transfer' ? '振替しました！' : '追加しました！'

  const amountTint = isCardDiscount
    ? (dm ? '#4ade80' : '#15803d')
    : modeColor(mode)
  const amountPrefix = (mode === 'income' || isCardDiscount) ? '+¥' : '¥'

  return (
    <div style={{
      paddingLeft: 0,
      background: bg, minHeight: '100vh',
      boxSizing: 'border-box',
    }}>
    <div style={{
      paddingBottom: isSideNav ? '20px' : 'calc(210px + env(safe-area-inset-bottom, 0px))',
      maxWidth: '700px', margin: '0 auto',
      color: ink, minHeight: '100vh',
      boxSizing: 'border-box', overflowX: 'hidden',
    }}>

      {showCatManager && (
        <CategoryManager session={session} darkMode={darkMode} accentColor={accentColor}
          onClose={() => { setShowCatManager(false); setCatManagerKey(k => k + 1); fetchCategories(); fetchAssets() }} />
      )}

      {subPageContent && <div {...swipeBackHandlers}>{subPageContent}</div>}

      {!subPageContent && <>
      {/* ヘッダー */}
      <div className="page-header" style={{ background: accentLight, borderBottom: `1px solid ${border}`, '--header-border': border, padding: '10px 16px 10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '18px', fontWeight: '700', color: ink }}>収支を追加</div>
          </div>
          <button className="compact" aria-label="カテゴリ管理" title="カテゴリ管理" onClick={() => setShowCatManager(true)} style={{
            width: '40px', height: '40px', minHeight: '40px', borderRadius: '50%', padding: 0, flexShrink: 0,
            background: surface, border: `1px solid ${border}`, cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <AddIcn type="gear" size={18} color={muted} />
          </button>
        </div>
      </div>

      {/* 支出・収入・振替の切り替え */}
      <div style={{ padding: '10px 16px 0' }}>
        <div role="tablist" className="card-subtle" style={{ display: 'flex', gap: '2px', background: surface, border: `1px solid ${border}`, borderRadius: '999px', padding: '3px' }}>
          {MODES.map(item => {
            const active = mode === item.key
            const color = modeColor(item.key)
            return (
              <button key={item.key} role="tab" aria-selected={active} className="compact" onClick={() => changeMode(item.key)} style={{
                flex: 1, padding: '9px 4px', borderRadius: '999px', fontSize: '15px', cursor: 'pointer', border: 'none',
                background: active ? color : 'transparent', color: active ? '#fff' : muted, fontWeight: active ? '800' : '500',
              }}>{item.label}</button>
            )
          })}
        </div>
      </div>

      <div style={{ padding: '12px 16px', boxSizing: 'border-box' }}>

        {mode !== 'transfer' && frequentRow}

        {/* 金額：モード色と¥プレフィックスを連動 */}
        <div style={{ marginBottom: showNumpad ? '8px' : sectionGap.marginBottom }}>
          <label style={{ ...labelStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ color: isCardDiscount ? amountTint : muted, fontWeight: isCardDiscount ? '700' : '500' }}>{isCardDiscount ? '減額・返金額' : '金額'}</span>
            <button className="compact" onClick={() => setShowNumpad(v => !v)} style={{ fontSize: '13px', color: accent, background: 'none', border: `1px solid ${accent}`, borderRadius: '8px', padding: '2px 8px', cursor: 'pointer' }}>
              {showNumpad ? 'キーボード' : 'テンキー'}
            </button>
          </label>
          <div className="amount-shell card-elevated" style={{
            display: 'flex', alignItems: 'center', gap: '6px',
            padding: '6px 14px', borderRadius: '16px',
            background: surface,
            border: `1.5px solid ${amountNumber > 0 ? `${amountTint}66` : border}`,
            '--focus-ring': `${amountTint}28`,
          }}>
            <span aria-hidden="true" style={{ fontSize: '20px', fontWeight: '800', color: amountTint, flexShrink: 0, opacity: amountNumber > 0 ? 1 : 0.65 }}>
              {amountPrefix}
            </span>
            <input ref={amountInputRef} type="number" inputMode="numeric" enterKeyHint="next" value={amountValue} onChange={e => setAmountValue(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); memoInputRef.current?.focus() } }}
              readOnly={showNumpad}
              placeholder="0" data-size="big" style={{
                flex: 1, minWidth: 0, border: 'none', background: 'transparent', outline: 'none',
                fontSize: '30px', fontWeight: '800', letterSpacing: '-0.02em', textAlign: 'right',
                padding: '6px 0', color: amountNumber > 0 ? amountTint : ink,
              }} />
          </div>
        </div>
        {showNumpad && (
          <div className="card-subtle" style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '10px', marginBottom: sectionGap.marginBottom, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
            {['7','8','9','4','5','6','1','2','3','000','0','⌫'].map(k => (
              <button key={k} onClick={() => {
                if (k === '⌫') setAmountValue(amountValue.slice(0, -1))
                else setAmountValue((amountValue === '0' ? k : amountValue + k).replace(/^0+(\d)/, '$1'))
              }} style={{
                padding: '18px 8px', borderRadius: '12px', fontSize: '18px', fontWeight: '700',
                border: `1px solid ${border}`, background: k === '⌫' ? (dm ? '#2a1010' : '#fdf5f3') : surface,
                color: k === '⌫' ? danger : ink, cursor: 'pointer',
              }}>{k}</button>
            ))}
          </div>
        )}

        {/* 支出・収入：カテゴリと支払い方法を横1列で選ぶ */}
        {(mode === 'expense' || mode === 'income') && (
          <>
            {chipRow('カテゴリ', displayedCategories.map(c => {
              const iconId = resolveCategoryIcon(c.name, c.icon)
              return (
                <button key={c.id || c.name} className="compact" data-selected={category === c.name} onClick={() => chooseCategory(c.name)} style={chipStyle(category === c.name, c.color || accent)}>
                  {iconId
                    ? <CatIcon id={iconId} size={14} color={category === c.name ? '#fff' : (c.color || accent)} />
                    : <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: category === c.name ? '#fff' : c.color, flexShrink: 0 }} />}
                  {c.name}
                </button>
              )
            }), () => openSubPage('category'))}

            {chipRow(mode === 'income' ? '入金先' : '支払い方法', paymentItems.map(item => (
              <button key={item.key} className="compact" data-selected={item.key === selectedPaymentKey} onClick={() => tapPayment(item.key)} style={chipStyle(item.key === selectedPaymentKey, item.color || accent)}>
                {item.badge(item.key === selectedPaymentKey)}{item.label}
              </button>
            )), () => openSubPage(mode === 'income' ? 'asset' : 'payment'))}

            {tab === 'deferred' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '-4px 2px 10px', fontSize: '13px', color: muted }}>
                {/* 請求月は編集画面と同じくタップで月を変更できる */}
                <label style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap', cursor: 'pointer', padding: '10px 4px', margin: '-10px -4px' }}>
                  請求月 <b style={{ color: ink }}>{billingMonth.replace('-', '年')}月</b> ›
                  <input type="month" aria-label="請求月" value={billingMonth} onChange={e => e.target.value && setBillingMonth(e.target.value)}
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', minHeight: 0, opacity: 0, border: 'none', padding: 0, margin: 0, cursor: 'pointer' }} />
                </label>
                <button className="compact" onClick={toggleCardDiscount} style={{ marginLeft: 'auto', padding: '3px 10px', borderRadius: '999px', fontSize: '13px', cursor: 'pointer', border: `1px solid ${isCardDiscount ? accent : border}`, background: isCardDiscount ? accentLight : 'none', color: isCardDiscount ? accent : muted }}>
                  減額・返金{isCardDiscount ? ' ✓' : ''}
                </button>
              </div>
            )}
            {tab === 'deferred' && !deferredBillingAssetId && (
              <PickerRow label="引き落とし先" value="" placeholder="選んでください" required onClick={() => openSubPage('billingAsset')} colors={pickerColors} />
            )}
          </>
        )}

        {/* 振替：口座の移動 */}
        {tab === 'transfer' && (
          <>
            {assetChipRow('どこから', transferFrom, id => { setTransferFrom(id); if (id && id === transferTo) setTransferTo('') }, { more: 'transferFrom' })}
            {assetChipRow('どこへ', transferTo, setTransferTo, { exclude: transferFrom || null, more: 'transferTo' })}
          </>
        )}

        {/* 日付・メモ・その他を1枚のカードに */}
        <div className="card-subtle" style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', overflow: 'hidden', marginBottom: '8px' }}>
          {dateRow}
          <div style={memoRowStyle}>
            <span style={{ fontSize: '15px', color: muted, flexShrink: 0 }}>メモ</span>
            <input ref={memoInputRef} type="text" aria-label="メモ" enterKeyHint="done" value={memoValue}
              onChange={e => (tab === 'transfer' ? setTransferMemo(e.target.value) : handleMemoChange(e.target.value))}
              onFocus={() => setMemoFocused(true)} onBlur={() => setTimeout(() => setMemoFocused(false), 150)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
              placeholder={tab === 'transfer' ? '例：貯金用に移動' : type === 'saving' ? (savingDirection === 'withdraw' ? '例：旅行の交通費' : '例：先取り貯金') : isCardDiscount ? '例：返品返金、ポイント利用' : '例：ランチ、ユニクロ'} style={memoInputStyle} />
          </div>
          {mode === 'expense' && !isCardDiscount && advanceFeatureOn && (
            <button type="button" onClick={() => openSubPage('other')} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '12px', minHeight: '50px', padding: '2px 14px', border: 'none', borderTop: `1px solid ${border}`, background: 'transparent', color: ink, cursor: 'pointer', textAlign: 'left' }}>
              <span style={{ fontSize: '15px', color: muted }}>その他</span>
              <span style={{ marginLeft: 'auto', fontSize: '15px', color: otherSummary ? ink : muted, fontWeight: otherSummary ? '700' : '400' }}>{otherSummary || 'なし'}</span>
              <span aria-hidden="true" style={{ fontSize: '18px', color: muted }}>›</span>
            </button>
          )}
        </div>
        {/* メモの候補（打つと過去のメモが出る） */}
        <div style={{ ...sectionGap, position: 'relative' }}>
          {memoFocused && memoSuggestions.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
              {memoSuggestions.map(item => (
                <button key={item.memo} className="compact" onMouseDown={e => e.preventDefault()} onClick={() => applyMemoSuggestion(item)} style={{ padding: '4px 10px', borderRadius: '999px', fontSize: '15px', cursor: 'pointer', border: `1px solid ${border}`, background: surface, color: ink }}>
                  {item.memo}{item.category ? <span style={{ color: muted, fontSize: '13px' }}>・{item.category}</span> : null}
                </button>
              ))}
            </div>
          )}
          {appliedRule && (
            <div style={{ marginTop: '6px', fontSize: '15px', color: accent }}>
              ルール「{appliedRule.keyword}」で「{appliedRule.category}」を選びました
              <button onClick={() => navigate('/rules')} style={{ marginLeft: '8px', border: 'none', background: 'none', color: muted, fontSize: '15px', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}>ルール設定</button>
            </div>
          )}
        </div>


        {!isOnline && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '12px', fontSize: '15px', color: dm ? '#fca5a5' : '#b42318' }}>
            <span aria-hidden="true">！</span>残高を安全に保つため、この操作はオンライン時のみ行えます
          </div>
        )}

        {/* 追加するボタン：スマホでは下のメニューのすぐ上に固定する */}
        <div style={isSideNav ? { marginTop: '16px' } : {
          position: 'fixed', zIndex: 90, left: '50%', transform: 'translateX(-50%)', width: 'min(calc(100% - 32px), 668px)',
          bottom: 'calc(70px + env(safe-area-inset-bottom, 0px))',
        }}>
          <button onClick={() => (tab === 'transfer' ? handleTransfer() : handleSubmit())} disabled={loading || !isOnline || (!done && amountNumber <= 0)} style={{
            width: '100%', padding: '15px', background: done ? (dm ? '#4ade80' : '#15803d') : (isCardDiscount || mode !== 'expense' ? amountTint : accent),
            color: '#fff', border: 'none', borderRadius: '14px', boxShadow: isSideNav ? 'var(--card-shadow)' : '0 4px 14px rgba(0,0,0,0.18)',
            fontSize: '15px', fontWeight: '700', cursor: (loading || !isOnline || amountNumber <= 0) ? 'not-allowed' : 'pointer',
            opacity: (loading || !isOnline) ? 0.7 : amountNumber > 0 || done ? 1 : 0.55, transition: 'background 0.3s, opacity 0.2s',
          }}>
            {done
              ? <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}><span className="pop-in" style={{ display: 'inline-flex' }}><AddIcn type="check" size={17} color="#fff" /></span> {submitDoneLabel}</span>
              : loading ? '処理中...'
              : !isOnline ? 'オフラインでは利用できません'
              : submitLabel}
          </button>
        </div>
      </div>
      </>}
      </div>
      <ActionNotice notice={notice} darkMode={darkMode} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
    </div>
  )
}
