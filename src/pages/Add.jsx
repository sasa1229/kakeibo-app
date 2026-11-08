import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { format, addMonths, subDays } from 'date-fns'
import CategoryManager from '../components/CategoryManager'
import { OptionList, PickerRow, SubPage } from '../components/FormPicker'
import { CatIcon } from '../lib/catIcons'
import { getTheme } from '../lib/theme'
import AssetIcon from '../components/AssetIcon'
import AddIcn from '../components/AddIcn'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'
import { getUserErrorMessage } from '../lib/userError'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { offlineWriteError } from '../lib/offlinePolicy'
import { supabase as rawSupabase } from '../lib/supabase'
import { findMatchingRule } from '../lib/categorizationRules'
import { MAX_PEOPLE, MIN_PEOPLE, resolveAdvance } from '../lib/advances'
import { estimateGoalSaved } from '../lib/goalSavings'

// 読みやすさの試行：追加画面だけ、ライトモードの文字色を濃くしている（背景との差 4.5 以上）
const READABLE_ACCENT = {
  rose: '#a8545e', sky: '#4f6d8c', green: '#44705f', yellow: '#756a18',
  orchid: '#6f5f92', blue: '#4f6d8c', violet: '#7f6060',
}

const TABS = [
  { key: 'normal',    label: '収支・貯金', icn: 'wallet' },
  { key: 'deferred',  label: 'クレカ',     icn: 'card'   },
  { key: 'transfer',  label: '振替',   icn: 'swap'   },
]

export default function Add({ session, darkMode, accentColor = 'rose', initialDate }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const requestedSavingGoalId = searchParams.get('savingGoal') || ''
  const amountInputRef = useRef(null)
  const baseDate = (() => {
    if (!initialDate) return new Date()
    if (initialDate.length === 10) return new Date(initialDate)
    return new Date()
  })()

  const [tab, setTab] = useState('normal')
  const [type, setType] = useState(() => {
    const quickType = sessionStorage.getItem('quickAddType')
    if (quickType) sessionStorage.removeItem('quickAddType')
    return quickType || localStorage.getItem('addLastType') || 'expense'
  })
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(format(baseDate, 'yyyy-MM-dd'))
  const [category, setCategory] = useState('')
  const [memo, setMemo] = useState('')
  const [cardName, setCardName] = useState('')
  const [isPointDiscount, setIsPointDiscount] = useState(false)
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [deferredBillingAssetId, setDeferredBillingAssetId] = useState('')
  const [billingMonth, setBillingMonth] = useState(format(addMonths(baseDate, 1), 'yyyy-MM'))
  const [recurringName, setRecurringName] = useState('')
  const [recurringAmount, setRecurringAmount] = useState('')
  const [recurringCategory, setRecurringCategory] = useState('')
  const [recurringMonths, setRecurringMonths] = useState('custom')
  const [recurringMonthsCustom, setRecurringMonthsCustom] = useState('1')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [showNumpad, setShowNumpad] = useState(false)
  const [receiptApplied, setReceiptApplied] = useState(false)
  const [receiptLoading, setReceiptLoading] = useState(false)
  const [categories, setCategories] = useState([])
  const [showCatManager, setShowCatManager] = useState(false)
  const [catManagerKey, setCatManagerKey] = useState(0)
  const [transferFrom, setTransferFrom] = useState('')
  const [transferTo, setTransferTo] = useState('')
  const [transferAmount, setTransferAmount] = useState('')
  const [transferMemo, setTransferMemo] = useState('')
  const [recurringPaymentType, setRecurringPaymentType] = useState('')
  const [recurringAssetId, setRecurringAssetId] = useState('')
  const [recurringCardName, setRecurringCardName] = useState('')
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
  const [appliedRule, setAppliedRule] = useState(null)
  // カテゴリを自分で選んだあとは、メモからの自動選択で上書きしない
  const categoryLockedRef = useRef(false)
  // 立替：まとめて払って、相手の分をあとでもらう（またはその場でもらう）
  const [advance, setAdvance] = useState(() => ({
    on: false, mode: 'equal', people: 2, amount: '',
    person: localStorage.getItem('advanceLastPerson') || '',
    receivedNow: false, receiveAssetId: localStorage.getItem('advanceLastReceiveAssetId') || '',
  }))

  const { dm, accent: themeAccent, accentLight, bg, surface, ink, border, inputBg } = getTheme(darkMode, accentColor)
  const accent = dm ? themeAccent : (READABLE_ACCENT[accentColor] || themeAccent)
  const muted = dm ? '#a8b0c0' : '#6b635c'
  const danger = dm ? '#f87171' : '#b5462f'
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

  useEffect(() => {
    window.scrollTo(0, subPage ? 0 : formScrollRef.current)
  }, [subPage])

  useEffect(() => { fetchCategories(); fetchAssets(); fetchGoals(); fetchRules() }, [])
  useEffect(() => {
    if (savingDirection !== 'withdraw') return
    rawSupabase.from('transactions').select('type, amount, goal_id, category')
      .eq('user_id', session.user.id).or('type.eq.saving,goal_id.not.is.null')
      .then(({ data }) => { if (data) setGoalTransactions(data) })
  }, [savingDirection])
  useEffect(() => {
    if (requestedSavingGoalId) {
      setTab('normal')
      setType('saving')
      setSavingGoalId(requestedSavingGoalId)
      if (searchParams.get('withdraw') === '1') setSavingDirection('withdraw')
    }
  }, [requestedSavingGoalId])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  async function fetchCategories() {
    const { data } = await supabase.from('categories').select('*').eq('user_id', session.user.id).order('sort_order')
    if (!data || data.length === 0) {
      const { data: prof } = await supabase.from('profiles').select('categories_initialized').eq('id', session.user.id).single()
      if (!prof?.categories_initialized) {
        await supabase.rpc('insert_default_categories', { uid: session.user.id })
        await supabase.from('profiles').update({ categories_initialized: true }).eq('id', session.user.id)
      }
      const { data: data2 } = await supabase.from('categories').select('*').eq('user_id', session.user.id).order('sort_order')
      if (data2) {
        setCategories(data2)
        const savedCategory = localStorage.getItem(`addLastCategory:${type}`)
        const first = data2.find(c => c.type === type && c.name === savedCategory) || data2.find(c => c.type === type)
        if (first) setCategory(first.name)
        const expFirst = data2.find(c => c.type === 'expense')
        if (expFirst) setRecurringCategory(expFirst.name)
      }
      return
    }
    setCategories(data)
    const savedCategory = localStorage.getItem(`addLastCategory:${type}`)
    const first = data.find(c => c.type === type && c.name === savedCategory) || data.find(c => c.type === type)
    if (first) setCategory(first.name)
    const expFirst = data.find(c => c.type === 'expense')
    if (expFirst) setRecurringCategory(expFirst.name)
  }

  async function fetchAssets() {
    const [{ data: aData }, { data: ccData }, { data: psData }] = await Promise.all([
      supabase.from('assets').select('*').eq('user_id', session.user.id).order('sort_order'),
      supabase.from('credit_cards').select('*').eq('user_id', session.user.id).order('sort_order'),
      supabase.from('payment_services').select('*').eq('user_id', session.user.id).order('sort_order'),
    ])
    if (aData) {
      setAssets(aData)
      const savedAssetId = localStorage.getItem('addLastAssetId')
      if (savedAssetId && aData.some(a => a.id === savedAssetId)) setSelectedAssetId(savedAssetId)
      const savedSourceId = localStorage.getItem('addLastSavingSourceAssetId')
      const savedDestinationId = localStorage.getItem('addLastSavingDestinationAssetId')
      if (savedSourceId && aData.some(a => a.id === savedSourceId)) setSavingSourceAssetId(savedSourceId)
      if (savedDestinationId && aData.some(a => a.id === savedDestinationId)) setSavingDestinationAssetId(savedDestinationId)
      setSavingMode(localStorage.getItem('addLastSavingMode') === 'direct' ? 'direct' : 'transfer')
    }
    if (ccData) setCreditCards(ccData)
    // payment_servicesからcredit_cardのみ抽出してcreditCardsとしても使う
    if (psData) {
      setPaymentServices(psData)
      // credit_cardsテーブルが空の場合はpayment_servicesのcredit_cardを使う
      if (!ccData || ccData.length === 0) {
        setCreditCards(psData.filter(p => p.kind === 'credit_card'))
      }
    }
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

  async function fetchRules() {
    const { data } = await rawSupabase.from('categorization_rules').select('*').eq('user_id', session.user.id).order('sort_order')
    if (data) setRules(data)
  }

  // メモに合うルールがあれば、カテゴリを自動で選ぶ（貯金・ポイント利用は対象外）
  function ruleTargetType() {
    if (tab === 'normal') return type === 'income' || type === 'expense' ? type : null
    if (tab === 'deferred') return isPointDiscount ? null : 'expense'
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
    const savedCategory = localStorage.getItem(`addLastCategory:${t}`)
    const first = getCats(t).find(c => c.name === savedCategory) || getCats(t)[0]
    if (first) setCategory(first.name)
  }

  function notify(message) {
    setNotice({ type: 'error', title: '入力を確認してください', message })
  }

  function handleTabChange(t) {
    categoryLockedRef.current = false
    setAppliedRule(null)
    setTab(t)
    if (t === 'normal') {
      const savedType = localStorage.getItem('addLastType') || 'expense'
      setType(savedType)
      const savedCategory = localStorage.getItem(`addLastCategory:${savedType}`)
      const first = getCats(savedType).find(c => c.name === savedCategory) || getCats(savedType)[0]
      if (first) setCategory(first.name)
    } else if (t === 'deferred') {
      setCardName(''); setDeferredBillingAssetId(''); setSelectedAssetId(''); setIsPointDiscount(false)
      const first = getCats('expense')[0]
      if (first) setCategory(first.name)
    }
  }

  function handleDateMode(mode) {
    if (mode === 'today') {
      const d = format(new Date(), 'yyyy-MM-dd')
      setDate(d)
      setBillingMonth(format(addMonths(new Date(), 1), 'yyyy-MM'))
    } else if (mode === 'yesterday') {
      const d = format(subDays(new Date(), 1), 'yyyy-MM-dd')
      setDate(d)
      const [y, m, day] = d.split('-').map(Number)
      setBillingMonth(format(addMonths(new Date(y, m - 1, day), 1), 'yyyy-MM'))
    }
  }

  function handleCustomDate(value) {
    if (!value) return
    setDate(value)
    const [y, m, d] = value.split('-').map(Number)
    setBillingMonth(format(addMonths(new Date(y, m - 1, d), 1), 'yyyy-MM'))
  }

  // 実際の繰り返し月数（プリセット or カスタム入力）
  const actualRecurringMonths = recurringMonths === 'custom'
    ? (parseInt(recurringMonthsCustom) || 1)
    : recurringMonths

  async function handleReceiptScan(file) {
    if (!file) return
    setReceiptLoading(true)
    const reader = new FileReader()
    reader.onload = async (e) => {
      try {
        const base64 = e.target.result.split(',')[1]
        const { data: parsed, error } = await supabase.functions.invoke('scan-receipt', {
          body: { imageBase64: base64, mediaType: file.type },
        })
        if (error) throw error
        if (parsed.amount) setAmount(String(parsed.amount))
        if (parsed.memo) setMemo(parsed.memo)
        if (parsed.category) setCategory(parsed.category)
        // 自動分類ルールに合う店名なら、AIの推測よりルールを優先する
        if (parsed.memo) applyRuleFor(parsed.memo, { force: true })
        setReceiptApplied(true)
        if (subPageRef.current === 'other') closeSubPage()
        if (parsed.date) setDate(parsed.date)
      } catch (e) {
        console.error(e)
        setNotice({
          type: 'error', title: 'レシートを読み取れませんでした',
          message: getUserErrorMessage(e, 'レシートの読み取りに失敗しました'),
          onRetry: () => handleReceiptScan(file),
        })
      } finally {
        setReceiptLoading(false)
      }
    }
    reader.readAsDataURL(file)
  }

  async function handleSubmit(options) {
    if (!amount || parseInt(amount) <= 0) return notify('金額を入力してください')
    if (!isOnline) {
      const { message } = offlineWriteError('transactions')
      setNotice({ type: 'error', title: '保存できませんでした', message })
      return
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
        const saved = goal ? estimateGoalSaved(goal, goalTransactions) : null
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
      if (isPointDiscount) {
        payload.amount = -parseInt(amount)
        payload.category = 'ポイント利用'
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
        if (category) localStorage.setItem(`addLastCategory:${type}`, category)
        if (selectedAssetId) localStorage.setItem('addLastAssetId', selectedAssetId)
        else localStorage.removeItem('addLastAssetId')
      }
    }
    if (receiveError) {
      setNotice({
        type: 'error', title: '受け取りを記録できませんでした',
        message: '明細は保存できました。「立替」の画面から「もらった」を押して、受け取りを記録してください。',
      })
      setAmount(''); setMemo('')
      setAdvance(current => ({ ...current, on: false, amount: '', receivedNow: false }))
      setReceiptApplied(false)
      setLoading(false)
      return
    }
    setDone(true)
    setTimeout(() => {
      setDone(false)
      setAmount('')
      setMemo('')
      setAdvance(current => ({ ...current, on: false, amount: '', receivedNow: false }))
      setReceiptApplied(false)
      categoryLockedRef.current = false
      setAppliedRule(null)
      // 追加したあとは、新しい入力の追加画面に戻す（/ は /add へ転送され、入力欄が初期状態になる）
      navigate('/')
    }, 900)
    setLoading(false)
  }

  async function handleRecurring() {
    if (!recurringName || !recurringAmount) return notify('名前と金額を入力してください')
    setLoading(true)
    const { error } = await supabase.from('recurring_schedules').insert({
      user_id: session.user.id, name: recurringName, amount: parseInt(recurringAmount),
      category: recurringCategory, payment_day: 1,
      payment_months: actualRecurringMonths,
      start_month: format(new Date(), 'yyyy-MM'),
      asset_id: recurringAssetId || null, credit_card: recurringCardName || null,
      is_credit: !!recurringCardName, is_active: true,
    })
    if (error) {
      setNotice({
        type: 'error', title: '定期払いを保存できませんでした',
        message: getUserErrorMessage(error, '定期払いの保存に失敗しました'),
        onRetry: handleRecurring,
      })
      setLoading(false)
      return
    }
    // 今月分をすぐ明細へ記録する（失敗しても次にホームを開いたときに記録される）
    if (isOnline) await supabase.rpc('apply_due_recurring')
    setDone(true)
    setTimeout(() => { setDone(false); navigate('/') }, 900)
    setLoading(false)
  }

  async function handleTransfer() {
    if (!transferAmount || parseInt(transferAmount) <= 0) return notify('金額を入力してください')
    if (!transferFrom) return notify('振替元を選んでください')
    if (!transferTo) return notify('振替先を選んでください')
    if (transferFrom === transferTo) return notify('振替元と振替先は別の資産を選んでください')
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
      p_date: format(new Date(), 'yyyy-MM-dd'),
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

  // 立替：支出（収支タブ）・クレカ/後払い（ポイント利用を除く）にだけ出す
  const advanceApplicable = (tab === 'normal' && type === 'expense') || (tab === 'deferred' && !isPointDiscount)
  const advanceTotal = parseInt(amount) || 0
  const advancePreview = advance.on && advanceTotal > 0
    ? resolveAdvance({ mode: advance.mode, total: advanceTotal, people: advance.people, amount: advance.amount })
    : null
  const advanceYen = value => `¥${Math.round(value).toLocaleString()}`
  const advancePill = active => ({
    flex: 1, padding: '9px', borderRadius: '10px', fontSize: '15px', cursor: 'pointer',
    border: `1px solid ${active ? accent : border}`, background: active ? accent : surface,
    color: active ? '#fff' : ink, fontWeight: active ? '700' : '400',
  })
  const advanceSection = advanceApplicable ? (
    <div style={{ ...sectionGap, background: surface, border: `1px solid ${advance.on ? accent : border}`, borderRadius: '12px', padding: '12px 14px' }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
        <input type="checkbox" checked={advance.on} onChange={e => updateAdvance({ on: e.target.checked })} />
        <div>
          <div style={{ fontSize: '16px', fontWeight: '600', color: ink }}>相手の分も払った（立替・割り勘）</div>
          <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>支出には自分の分だけを記録し、相手の分は「立替中」で管理します</div>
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
              <button type="button" onClick={() => updateAdvance({ people: Math.max(MIN_PEOPLE, advance.people - 1) })} style={{ width: '38px', height: '38px', borderRadius: '50%', border: `1px solid ${border}`, background: surface, color: ink, fontSize: '20px', cursor: 'pointer' }}>−</button>
              <div style={{ fontSize: '16px', fontWeight: '700', color: ink, minWidth: '120px', textAlign: 'center' }}>{advance.people}人で割る<span style={{ fontSize: '13px', color: muted, fontWeight: '400' }}>（自分を含む）</span></div>
              <button type="button" onClick={() => updateAdvance({ people: Math.min(MAX_PEOPLE, advance.people + 1) })} style={{ width: '38px', height: '38px', borderRadius: '50%', border: `1px solid ${border}`, background: surface, color: ink, fontSize: '20px', cursor: 'pointer' }}>＋</button>
            </div>
          ) : (
            <input type="number" inputMode="numeric" value={advance.amount} onChange={e => updateAdvance({ amount: e.target.value })}
              placeholder="相手の分の金額（円）" style={{ ...inputStyle, marginBottom: '10px' }} />
          )}
          {!advancePreview && (
            <div style={{ background: accentLight, borderRadius: '10px', padding: '10px 12px', marginBottom: '10px', fontSize: '14px', color: muted, textAlign: 'center' }}>
              金額を入れると、自分の分と相手の分を表示します
            </div>
          )}
          {advancePreview && (
            <div style={{ background: accentLight, borderRadius: '10px', padding: '10px 12px', marginBottom: '10px', fontSize: '15px', color: ink, textAlign: 'center' }}>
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
                  style={{ padding: '4px 11px', borderRadius: '999px', fontSize: '14px', cursor: 'pointer', border: `1px solid ${advance.person === name ? accent : border}`, background: advance.person === name ? accentLight : surface, color: ink }}>{name}</button>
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
                  style={{ padding: '6px 12px', borderRadius: '999px', fontSize: '14px', cursor: 'pointer', border: `1px solid ${advance.receiveAssetId === asset.id ? accent : border}`, background: advance.receiveAssetId === asset.id ? accent : surface, color: advance.receiveAssetId === asset.id ? '#fff' : ink }}>
                  {asset.name}
                </button>
              ))}
              <div style={{ width: '100%', fontSize: '13px', color: muted }}>選んだ口座・財布の残高が、相手の分だけ増えます</div>
            </div>
          )}
        </div>
      )}
    </div>
  ) : null

  // 資産ボタン
  const AssetButtons = ({ value, onChange, excludeCredit = false }) => {
    const list = excludeCredit ? assets.filter(a => a.type !== 'credit') : assets
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        <button onClick={() => onChange('')} style={{
          padding: '8px 14px', borderRadius: '20px', fontSize: '15px', cursor: 'pointer',
          border: `2px solid ${value === '' ? ink : border}`,
          background: value === '' ? ink : surface, color: value === '' ? bg : ink,
        }}>未選択</button>
        {list.map(a => (
          <button key={a.id} onClick={() => onChange(a.id)} style={{
            padding: '8px 14px', borderRadius: '20px', fontSize: '15px', cursor: 'pointer',
            border: `2px solid ${value === a.id ? a.color : border}`,
            background: value === a.id ? a.color : surface,
            color: value === a.id ? '#fff' : ink,
            display: 'flex', alignItems: 'center', gap: '5px',
          }}>
            <AssetIcon type={a.type} size={14} />
            <span>{a.name}</span>
            <span style={{ fontSize: '13px', opacity: 0.7 }}>¥{(a.balance||0).toLocaleString()}</span>
          </button>
        ))}
      </div>
    )
  }

  // 定期払いのクレカ一覧（payment_servicesのcredit_card種別 + credit_cardsテーブル両方対応）
  const recurringCreditCardList = (() => {
    const fromPs = paymentServices.filter(p => p.kind === 'credit_card')
    if (fromPs.length > 0) return fromPs
    return creditCards
  })()

  // ── 選択画面の定義 ──
  const pickerColors = { accent, accentLight, surface, border, ink, muted, danger }
  const yen = value => `¥${(Number(value) || 0).toLocaleString()}`
  const assetName = id => assets.find(asset => asset.id === id)?.name || ''
  const chooseCard = service => {
    setCardName(service.name)
    const billingMap = (() => { try { return JSON.parse(localStorage.getItem('psBilling') || '{}') } catch { return {} } })()
    const billingId = billingMap[String(service.id)] || service.billing_asset_id || creditCards.find(c => c.name === service.name)?.billing_asset_id
    if (billingId) setDeferredBillingAssetId(billingId)
  }
  const assetOptions = ({ excludeCredit = false, exclude = null, allowNone = false } = {}) => [
    ...(allowNone ? [{ key: '', label: '未選択', description: '残高を変えずに記録します' }] : []),
    ...assets
      .filter(asset => !(excludeCredit && asset.type === 'credit') && asset.id !== exclude)
      .map(asset => ({ key: asset.id, label: asset.name, sub: yen(asset.balance), icon: <AssetIcon type={asset.type} size={16} /> })),
  ]
  const categoryOptions = list => list.map(c => ({
    key: c.name,
    label: c.name,
    icon: c.icon && !c.icon.startsWith('ti-')
      ? <CatIcon id={c.icon} size={17} color={c.color} />
      : <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: c.color, display: 'inline-block' }} />,
  }))
  const noAssets = '口座・資産がまだありません。資産画面で登録してください'
  const pickers = {
    category: {
      title: 'カテゴリ', value: category, onSelect: chooseCategory,
      options: categoryOptions(getCats(tab === 'deferred' ? 'expense' : type)), emptyText: 'カテゴリがまだありません',
      footer: { label: '＋ カテゴリを追加・編集', onClick: () => setShowCatManager(true) },
    },
    asset: { title: '口座・資産', value: selectedAssetId, onSelect: setSelectedAssetId, options: assetOptions({ allowNone: true }) },
    goal: {
      title: '貯金目標', value: savingGoalId, onSelect: setSavingGoalId,
      options: goals.map(goal => ({ key: goal.id, label: goal.label })), emptyText: '貯金目標がまだありません',
      footer: { label: '目標を作る・管理する', onClick: () => navigate('/goals') },
    },
    savingMethod: {
      title: '貯金方法', value: savingMode, onSelect: setSavingMode,
      options: [
        { key: 'transfer', label: '口座から移す', description: '元の口座の残高も更新します' },
        { key: 'direct', label: '直接入れる', description: 'アプリに登録していない現金・口座などから入れるときに使います' },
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
  const otherSummary = [advanceSummary, receiptApplied ? 'レシート読取済み' : ''].filter(Boolean).join('・')

  const backButtonStyle = { width: '100%', marginTop: '14px', padding: '13px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '16px', fontWeight: '700', cursor: 'pointer' }
  const subPageContent = (() => {
    if (subPage === 'other' && tab === 'normal' && type === 'expense') {
      return (
        <SubPage title="その他" onBack={closeSubPage} colors={pickerColors}>
          <PickerRow label="立替・割り勘" value={advanceSummary} placeholder="なし" onClick={() => openSubPage('advance')} colors={pickerColors} />
          <label style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
            minHeight: '50px', padding: '10px 14px', boxSizing: 'border-box',
            background: surface, border: `1px solid ${border}`, borderRadius: '12px', cursor: receiptLoading ? 'wait' : 'pointer',
          }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '15px', color: muted }}><AddIcn type="camera" size={15} color={muted} />レシートを撮影</span>
            <span style={{ fontSize: '15px', color: ink, fontWeight: receiptApplied ? '600' : '400' }}>
              {receiptLoading ? '読み取り中...' : receiptApplied ? '読取済み' : '撮影・選択'}
            </span>
            <input type="file" accept="image/*" capture="environment" onChange={e => e.target.files[0] && handleReceiptScan(e.target.files[0])} style={{ display: 'none' }} />
          </label>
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
          <button type="button" onClick={picker.footer.onClick} style={{ width: '100%', marginTop: '12px', padding: '12px', background: 'none', border: `1px dashed ${accent}`, borderRadius: '12px', color: accent, fontSize: '15px', fontWeight: '600', cursor: 'pointer' }}>
            {picker.footer.label}
          </button>
        )}
      </SubPage>
    )
  })()

  // 日付：今日／昨日／指定を1行に収める。指定を押すとカレンダーが開き、選んだ日がボタンに出る
  const todayKey = format(new Date(), 'yyyy-MM-dd')
  const yesterdayKey = format(subDays(new Date(), 1), 'yyyy-MM-dd')
  const isCustomDate = date !== todayKey && date !== yesterdayKey
  const customDateLabel = (() => {
    if (!isCustomDate) return '指定'
    const [y, m, d] = date.split('-').map(Number)
    return y === new Date().getFullYear() ? `${m}/${d}` : `${y}/${m}/${d}`
  })()
  const dateButtonStyle = active => ({
    flex: 1, minWidth: 0, padding: '9px 2px', borderRadius: '9px', fontSize: '15px', cursor: 'pointer', textAlign: 'center', boxSizing: 'border-box',
    border: `1.5px solid ${active ? accent : border}`,
    background: active ? accent : surface,
    color: active ? '#fff' : muted,
    fontWeight: active ? '700' : '400',
  })
  const memoRowStyle = { display: 'flex', alignItems: 'center', gap: '12px', minHeight: '50px', padding: '2px 14px', boxSizing: 'border-box', background: surface, border: `1px solid ${border}`, borderRadius: '12px' }
  const memoInputStyle = { flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', color: ink, fontSize: '16px', textAlign: 'right', padding: '8px 0' }
  const dateRow = label => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minHeight: '50px', padding: '6px 10px 6px 14px', marginBottom: '8px', boxSizing: 'border-box', background: surface, border: `1px solid ${border}`, borderRadius: '12px' }}>
      <span style={{ fontSize: '15px', color: muted, flexShrink: 0 }}>{label}</span>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', gap: '6px' }}>
        <button type="button" onClick={() => handleDateMode('today')} style={dateButtonStyle(date === todayKey)}>今日</button>
        <button type="button" onClick={() => handleDateMode('yesterday')} style={dateButtonStyle(date === yesterdayKey)}>昨日</button>
        <label style={{ ...dateButtonStyle(isCustomDate), position: 'relative', overflow: 'hidden' }}>
          {customDateLabel}
          <input type="date" aria-label="日付を指定" value={date} onChange={e => handleCustomDate(e.target.value)}
            onClick={e => { try { e.currentTarget.showPicker?.() } catch { /* 対応していないブラウザは標準の動作に任せる */ } }}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', border: 'none', padding: 0 }} />
        </label>
      </div>
    </div>
  )

  const withdrawGoal = goals.find(goal => goal.id === savingGoalId)
  const withdrawSaved = withdrawGoal ? estimateGoalSaved(withdrawGoal, goalTransactions) : null

  const isSideNav = navStyle === 'side'

  return (
    <div style={{
      paddingLeft: 0,
      background: bg, minHeight: '100vh',
      boxSizing: 'border-box',
    }}>
    <div style={{
      paddingBottom: isSideNav ? '20px' : '80px',
      maxWidth: '700px', margin: '0 auto',
      color: ink, minHeight: '100vh',
      boxSizing: 'border-box', overflowX: 'hidden',
    }}>

      {showCatManager && (
        <CategoryManager session={session} darkMode={darkMode} accentColor={accentColor}
          onClose={() => { setShowCatManager(false); setCatManagerKey(k => k + 1); fetchCategories(); fetchAssets() }} />
      )}

      {subPageContent}

      {!subPageContent && <>
      {/* ヘッダー */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '10px 16px 10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '20px', fontWeight: '700', color: ink }}>収支を追加</div>
          </div>
          <button onClick={() => setShowCatManager(true)} style={{
            background: surface, border: `1px solid ${accent}`, color: accent,
            padding: '8px 14px', borderRadius: '20px', fontSize: '14px',
            cursor: 'pointer', fontWeight: '600', flexShrink: 0,
            display: 'flex', alignItems: 'center', gap: '5px',
          }}>
            <AddIcn type="gear" size={13} color={accent} /> カテゴリ管理
          </button>
        </div>
      </div>

      {/* タブ */}
      <div style={{ display: 'flex', background: surface, borderBottom: `1px solid ${border}` }}>
        {TABS.map(t => (
          <button key={t.key} onClick={() => handleTabChange(t.key)} style={{
            flex: 1, padding: '8px 4px', background: 'none', border: 'none',
            borderBottom: tab === t.key ? `2px solid ${accent}` : '2px solid transparent',
            fontSize: '14px', cursor: 'pointer',
            color: tab === t.key ? accent : muted,
            fontWeight: tab === t.key ? '700' : '400',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
          }}>
            <AddIcn type={t.icn} size={17} color={tab === t.key ? accent : muted} />
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      <div style={{ padding: '12px 16px', boxSizing: 'border-box' }}>

        {/* ── 通常タブ ── */}
        {tab === 'normal' && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '12px' }}>
              {[
                { key: 'income',  label: '収入', icn: null,     color: dm ? '#4ade80' : '#16a34a' },
                { key: 'expense', label: '支出', icn: null,     color: dm ? '#f87171' : '#dc2626' },
                { key: 'saving',  label: '貯金', icn: 'piggy',  color: accent },
              ].map(t => (
                <button key={t.key} onClick={() => handleTypeChange(t.key)} style={{
                  padding: '14px 4px', borderRadius: '12px', fontSize: '15px', cursor: 'pointer',
                  border: `2px solid ${type === t.key ? t.color : border}`,
                  background: type === t.key ? (dm ? t.color + '22' : t.color + '12') : surface,
                  color: type === t.key ? t.color : muted,
                  fontWeight: type === t.key ? '700' : '400',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
                  boxSizing: 'border-box',
                }}>
                  {t.icn
                    ? <AddIcn type={t.icn} size={18} color={type === t.key ? t.color : muted} />
                    : <span style={{ fontSize: '18px', fontWeight: '700', lineHeight: 1 }}>{t.key === 'income' ? '＋' : '－'}</span>
                  }
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            {/* 金額 */}
            <div style={{ marginBottom: showNumpad ? '8px' : sectionGap.marginBottom }}>
              <label style={{ ...labelStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '7px' }}>
                <span>金額</span>
                <button onClick={() => setShowNumpad(v => !v)} style={{ fontSize: '12px', color: accent, background: 'none', border: `1px solid ${accent}`, borderRadius: '6px', padding: '2px 8px', cursor: 'pointer' }}>
                  {showNumpad ? 'キーボード' : 'テンキー'}
                </button>
              </label>
              <input ref={amountInputRef} type="number" value={amount} onChange={e => setAmount(e.target.value)}
                readOnly={showNumpad}
                placeholder="0" style={{ ...inputStyle, fontSize: '24px', fontWeight: '700', textAlign: 'right', paddingRight: '14px' }} />
            </div>
            {showNumpad && (
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '10px', marginBottom: sectionGap.marginBottom, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                {['7','8','9','4','5','6','1','2','3','000','0','⌫'].map(k => (
                  <button key={k} onClick={() => {
                    if (k === '⌫') setAmount(v => v.slice(0, -1))
                    else setAmount(v => (v === '0' ? k : v + k).replace(/^0+(\d)/, '$1'))
                  }} style={{
                    padding: '18px 8px', borderRadius: '10px', fontSize: '20px', fontWeight: '600',
                    border: `1px solid ${border}`, background: k === '⌫' ? (dm ? '#2a1010' : '#fdf5f3') : surface,
                    color: k === '⌫' ? danger : ink, cursor: 'pointer',
                  }}>{k}</button>
                ))}
              </div>
            )}

            {type === 'saving' ? (
              <>
                <div style={{ ...sectionGap, display: 'flex', gap: '6px' }}>
                  <button onClick={() => setSavingDirection('deposit')} style={advancePill(savingDirection === 'deposit')}>貯金を入れる</button>
                  <button onClick={() => setSavingDirection('withdraw')} style={advancePill(savingDirection === 'withdraw')}>貯金から出す</button>
                </div>
                <PickerRow label="貯金目標" value={withdrawGoal?.label} required onClick={() => openSubPage('goal')} colors={pickerColors} />
                {savingDirection === 'withdraw' ? (
                  <>
                    {withdrawSaved !== null && (
                      <div style={{ background: accentLight, borderRadius: '10px', padding: '9px 12px', marginBottom: '8px', fontSize: '15px', color: ink, display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                        <span>「{withdrawGoal.label}」の貯金額</span><b>¥{withdrawSaved.toLocaleString()}</b>
                      </div>
                    )}
                    <PickerRow label="出したお金は？" value={withdrawMode === 'return' ? '口座・財布に戻す' : '貯金から直接使った'} onClick={() => openSubPage('withdrawMode')} colors={pickerColors} />
                    <PickerRow label="貯金がある口座" value={assetName(savingDestinationAssetId)} required onClick={() => openSubPage('withdrawSavings')} colors={pickerColors} />
                    {withdrawMode === 'return'
                      ? <PickerRow label="戻す口座・財布" value={assetName(withdrawReturnAssetId)} required onClick={() => openSubPage('withdrawReturn')} colors={pickerColors} />
                      : <PickerRow label="使ったもののカテゴリ" value={withdrawCategory} required onClick={() => openSubPage('withdrawCategory')} colors={pickerColors} />}
                  </>
                ) : (
                  <>
                    <PickerRow label="貯金方法" value={savingMode === 'transfer' ? '口座から移す' : '直接入れる'} onClick={() => openSubPage('savingMethod')} colors={pickerColors} />
                    {savingMode === 'transfer' && <PickerRow label="お金を出す口座" value={assetName(savingSourceAssetId)} required onClick={() => openSubPage('savingSource')} colors={pickerColors} />}
                    <PickerRow label="お金を入れる口座" value={assetName(savingDestinationAssetId)} required onClick={() => openSubPage('savingDestination')} colors={pickerColors} />
                  </>
                )}
              </>
            ) : (
              <>
                <PickerRow label="カテゴリ" value={category} onClick={() => openSubPage('category')} colors={pickerColors} />
                <PickerRow label="口座・資産" value={assetName(selectedAssetId)} placeholder="未選択" onClick={() => openSubPage('asset')} colors={pickerColors} />
              </>
            )}

            {dateRow('日付')}

            {/* メモ */}
            <div style={sectionGap}>
              <div style={memoRowStyle}>
                <span style={{ fontSize: '15px', color: muted, flexShrink: 0 }}>メモ</span>
                <input type="text" aria-label="メモ" value={memo} onChange={e => handleMemoChange(e.target.value)}
                  placeholder={type === 'saving' ? (savingDirection === 'withdraw' ? '例：旅行の交通費' : '例：先取り貯金') : '例：ランチ、ユニクロ'} style={memoInputStyle} />
              </div>
              {appliedRule && (
                <div style={{ marginTop: '6px', fontSize: '14px', color: accent }}>
                  ルール「{appliedRule.keyword}」で「{appliedRule.category}」を選びました
                  <button onClick={() => navigate('/rules')} style={{ marginLeft: '8px', border: 'none', background: 'none', color: muted, fontSize: '14px', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}>ルール設定</button>
                </div>
              )}
            </div>

            {type === 'expense' && <PickerRow label="その他" value={otherSummary} placeholder="なし" onClick={() => openSubPage('other')} colors={pickerColors} />}

            {!isOnline && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '12px', fontSize: '14px', color: dm ? '#fca5a5' : '#b91c1c' }}>
                <span aria-hidden="true">！</span>残高を安全に保つため、この操作はオンライン時のみ行えます
              </div>
            )}
            <button onClick={handleSubmit} disabled={loading || !isOnline} style={{
              width: '100%', padding: '18px', background: done ? (dm ? '#4ade80' : '#16a34a') : accent,
              color: '#fff', border: 'none', borderRadius: '14px',
              fontSize: '17px', fontWeight: '700', cursor: (loading || !isOnline) ? 'not-allowed' : 'pointer',
              opacity: (loading || !isOnline) ? 0.7 : 1, transition: 'background 0.3s',
              marginTop: '16px',
            }}>
              {done
                ? <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}><AddIcn type="check" size={17} color="#fff" /> 追加しました！</span>
                : loading ? '処理中...'
                : !isOnline ? 'オフラインでは利用できません'
                : type === 'saving' ? (savingDirection === 'withdraw' ? '貯金から出す' : '貯金する') : '追加する'}
            </button>
          </>
        )}

        {/* ── 後払い・クレカタブ ── */}
        {tab === 'deferred' && (
          <>
            <div style={{ display: 'flex', gap: '6px', marginBottom: '14px' }}>
              {[
                { key: false, label: '利用を記録' },
                { key: true,  label: 'ポイントで減額' },
              ].map(opt => (
                <button key={String(opt.key)} onClick={() => setIsPointDiscount(opt.key)} style={{
                  flex: 1, padding: '10px 4px', borderRadius: '10px', fontSize: '15px', cursor: 'pointer',
                  border: `1.5px solid ${isPointDiscount === opt.key ? accent : border}`,
                  background: isPointDiscount === opt.key ? accent : surface,
                  color: isPointDiscount === opt.key ? '#fff' : muted,
                  fontWeight: isPointDiscount === opt.key ? '700' : '400',
                }}>{opt.label}</button>
              ))}
            </div>

            {isPointDiscount ? (
              <div style={{ background: accentLight, border: `1px solid ${accent}40`, borderRadius: '12px', padding: '12px 14px', marginBottom: '18px', fontSize: '15px', color: accent, lineHeight: '1.6', display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                <AddIcn type="piggy" size={14} color={accent} /><span>ポイントを使った分だけ、選んだカードの請求月の支払い額を減らします。実際に減るのは支払い時です</span>
              </div>
            ) : (
              <div style={{ background: accentLight, border: `1px solid ${accent}40`, borderRadius: '12px', padding: '12px 14px', marginBottom: '18px', fontSize: '15px', color: accent, lineHeight: '1.6', display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                <AddIcn type="card" size={14} color={accent} /><span>クレカ・後払いを記録します。使った日を入力すると請求月を自動計算します</span>
              </div>
            )}

            {/* 金額 */}
            <div style={sectionGap}>
              <label style={labelStyle}>{isPointDiscount ? '使うポイント（円換算）' : '使った金額'}</label>
              <input type="number" value={amount} onChange={e => setAmount(e.target.value)}
                placeholder="0" style={{ ...inputStyle, fontSize: '22px', fontWeight: '700', textAlign: 'right' }} />
            </div>

            {dateRow('使った日付')}

            {/* 請求月バッジ */}
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '12px 16px', marginBottom: '18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '14px', color: muted }}>請求月（自動計算）</span>
              <span style={{ fontSize: '16px', fontWeight: '700', color: accent }}>
                {billingMonth.replace('-', '年')}月
              </span>
            </div>

            <PickerRow label="カード / 後払い" value={cardName} required onClick={() => openSubPage('card')} colors={pickerColors} />
            {!isPointDiscount && <PickerRow label="カテゴリ" value={category} onClick={() => openSubPage('category')} colors={pickerColors} />}

            {/* メモ */}
            <div style={sectionGap}>
              <div style={memoRowStyle}>
                <span style={{ fontSize: '15px', color: muted, flexShrink: 0 }}>メモ</span>
                <input type="text" aria-label="メモ" value={memo} onChange={e => handleMemoChange(e.target.value)}
                  placeholder={isPointDiscount ? '例：誕生日ポイント' : '例：ユニクロ、SHEIN'} style={memoInputStyle} />
              </div>
              {appliedRule && (
                <div style={{ marginTop: '6px', fontSize: '14px', color: accent }}>
                  ルール「{appliedRule.keyword}」で「{appliedRule.category}」を選びました
                  <button onClick={() => navigate('/rules')} style={{ marginLeft: '8px', border: 'none', background: 'none', color: muted, fontSize: '14px', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}>ルール設定</button>
                </div>
              )}
            </div>

            {advanceApplicable && <PickerRow label="立替・割り勘" value={advanceSummary} placeholder="なし" onClick={() => openSubPage('advance')} colors={pickerColors} />}
            <PickerRow label="引き落とし先" value={assetName(deferredBillingAssetId)} required onClick={() => openSubPage('billingAsset')} colors={pickerColors} />

            {!isOnline && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '12px', fontSize: '14px', color: dm ? '#fca5a5' : '#b91c1c' }}>
                <span aria-hidden="true">！</span>残高を安全に保つため、この操作はオンライン時のみ行えます
              </div>
            )}
            <button onClick={handleSubmit} disabled={loading || !isOnline} style={{
              width: '100%', padding: '18px', background: done ? (dm ? '#4ade80' : '#16a34a') : accent,
              color: '#fff', border: 'none', borderRadius: '14px',
              fontSize: '17px', fontWeight: '700', cursor: (loading || !isOnline) ? 'not-allowed' : 'pointer',
              opacity: (loading || !isOnline) ? 0.7 : 1, transition: 'background 0.3s',
              marginTop: '24px',
            }}>
              {done
                ? <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}><AddIcn type="check" size={17} color="#fff" /> {isPointDiscount ? '適用しました！' : '追加しました！'}</span>
                : loading ? '処理中...'
                : !isOnline ? 'オフラインでは利用できません'
                : isPointDiscount ? 'ポイントを適用する' : '追加する'}
            </button>
          </>
        )}

        {/* ── 定期タブ ── */}
        {tab === 'recurring' && (
          <>
            <div style={{ background: dm ? '#1a1800' : '#fdf9ed', border: `1px solid ${dm ? '#3a3000' : '#f0d080'}`, borderRadius: '12px', padding: '12px 14px', marginBottom: '18px', fontSize: '15px', color: dm ? '#d4a800' : '#b8860b', lineHeight: '1.6', display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
              <AddIcn type="repeat" size={14} color={dm ? '#d4a800' : '#b8860b'} /><span>一度登録すると毎月（または数ヶ月ごと）自動で記録されます</span>
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>支出名</label>
              <input type="text" value={recurringName} onChange={e => setRecurringName(e.target.value)}
                placeholder="例：Netflix、家賃..." style={inputStyle} />
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>金額（1回の支払い）</label>
              <input type="number" value={recurringAmount} onChange={e => setRecurringAmount(e.target.value)}
                placeholder="0" style={{ ...inputStyle, fontSize: '18px', fontWeight: '600' }} />
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>カテゴリ</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {getCats('expense').map(c => (
                  <button key={c.id} onClick={() => setRecurringCategory(c.name)} style={{
                    padding: '8px 16px', borderRadius: '20px', fontSize: '15px', cursor: 'pointer',
                    border: `2px solid ${recurringCategory === c.name ? c.color : border}`,
                    background: recurringCategory === c.name ? c.color : surface,
                    color: recurringCategory === c.name ? '#fff' : ink,
                    fontWeight: recurringCategory === c.name ? '600' : '400',
                    display: 'flex', alignItems: 'center', gap: '6px',
                  }}>
                    {c.icon && !c.icon.startsWith('ti-') ? (
                      <CatIcon id={c.icon} size={14} color={recurringCategory === c.name ? 'rgba(255,255,255,0.9)' : c.color} />
                    ) : (
                      <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: recurringCategory === c.name ? 'rgba(255,255,255,0.8)' : c.color, display: 'inline-block', flexShrink: 0 }} />
                    )}
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            {/* ── 繰り返し間隔（プリセット＋直接入力） ── */}
            <div style={sectionGap}>
              <label style={labelStyle}>繰り返し間隔</label>
              {/* 直接入力欄（常時表示） */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                <input
                  type="number"
                  value={recurringMonthsCustom}
                  onChange={e => {
                    setRecurringMonths('custom')
                    setRecurringMonthsCustom(e.target.value)
                  }}
                  onBlur={e => {
                    const v = Math.max(1, Math.min(24, parseInt(e.target.value) || 1))
                    setRecurringMonthsCustom(String(v))
                  }}
                  min={1}
                  max={24}
                  style={{ ...inputStyle, maxWidth: '80px', textAlign: 'center', fontSize: '18px', fontWeight: '700' }}
                />
                <span style={{ fontSize: '16px', color: muted }}>ヶ月ごと</span>
              </div>
              {/* プリセットショートカット */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '6px' }}>
                {[
                  { val: 1, label: '毎月' },
                  { val: 2, label: '2ヶ月' },
                  { val: 3, label: '3ヶ月' },
                  { val: 6, label: '半年' },
                ].map(opt => (
                  <button key={opt.val} onClick={() => { setRecurringMonths('custom'); setRecurringMonthsCustom(String(opt.val)) }} style={{
                    padding: '8px 2px', borderRadius: '10px', fontSize: '14px', cursor: 'pointer',
                    border: `2px solid ${actualRecurringMonths === opt.val ? dm ? '#d4a800' : '#b8860b' : border}`,
                    background: actualRecurringMonths === opt.val ? (dm ? '#d4a800' : '#b8860b') : surface,
                    color: actualRecurringMonths === opt.val ? '#fff' : muted,
                    fontWeight: actualRecurringMonths === opt.val ? '700' : '400',
                  }}>{opt.label}</button>
                ))}
              </div>
            </div>

            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '12px 16px', marginBottom: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '14px', color: muted, display: 'flex', alignItems: 'center', gap: '5px' }}><AddIcn type="calendar" size={13} color={muted} /> {actualRecurringMonths === 1 ? '毎月' : `${actualRecurringMonths}ヶ月ごと`} · 月初に自動記録</span>
              <span style={{ fontSize: '16px', fontWeight: '700', color: dm ? '#d4a800' : '#b8860b' }}>今月から自動登録</span>
            </div>

            {/* 支払い元 */}
            <div style={sectionGap}>
              <label style={labelStyle}>支払い元（任意）</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                {[
                  { key: '',       label: '未設定', icn: null    },
                  { key: 'asset',  label: '口座',   icn: 'bank'  },
                  { key: 'credit', label: 'クレカ', icn: 'card'  },
                ].map(opt => (
                  <button key={opt.key} onClick={() => { setRecurringPaymentType(opt.key); setRecurringAssetId(''); setRecurringCardName('') }} style={{
                    padding: '8px 16px', borderRadius: '20px', fontSize: '15px', cursor: 'pointer',
                    border: `2px solid ${recurringPaymentType === opt.key ? accent : border}`,
                    background: recurringPaymentType === opt.key ? accent : surface,
                    color: recurringPaymentType === opt.key ? '#fff' : muted,
                    fontWeight: recurringPaymentType === opt.key ? '600' : '400',
                    display: 'flex', alignItems: 'center', gap: '5px',
                  }}>
                    {opt.icn && <AddIcn type={opt.icn} size={13} color={recurringPaymentType === opt.key ? '#fff' : muted} />}
                    {opt.label}
                  </button>
                ))}
              </div>
              {recurringPaymentType === 'asset' && (
                <AssetButtons value={recurringAssetId} onChange={setRecurringAssetId} />
              )}
              {recurringPaymentType === 'credit' && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {recurringCreditCardList.length === 0 ? (
                    <div style={{ fontSize: '15px', color: muted, padding: '10px 12px', background: surface, borderRadius: '10px', border: `1px solid ${border}` }}>
                      カテゴリ管理からクレカを登録してください
                    </div>
                  ) : (
                    recurringCreditCardList.map(c => (
                      <button key={c.id} onClick={() => setRecurringCardName(c.name)} style={{
                        padding: '8px 14px', borderRadius: '20px', fontSize: '15px', cursor: 'pointer',
                        border: `2px solid ${recurringCardName === c.name ? c.color : border}`,
                        background: recurringCardName === c.name ? c.color : surface,
                        color: recurringCardName === c.name ? '#fff' : ink,
                        display: 'flex', alignItems: 'center', gap: '5px',
                      }}><AddIcn type="card" size={12} color={recurringCardName === c.name ? '#fff' : (c.color || accent)} /> {c.name}</button>
                    ))
                  )}
                </div>
              )}
            </div>

            <button onClick={handleRecurring} disabled={loading} style={{
              width: '100%', padding: '16px', background: done ? (dm ? '#4ade80' : '#16a34a') : (dm ? '#d4a800' : '#b8860b'),
              color: '#fff', border: 'none', borderRadius: '14px',
              fontSize: '16px', fontWeight: '700', cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.7 : 1,
            }}>
              {done
                ? <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}><AddIcn type="check" size={17} color="#fff" /> 登録しました！</span>
                : loading ? '登録中...'
                : <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}><AddIcn type="repeat" size={17} color="#fff" /> 定期支出を登録する</span>}
            </button>
          </>
        )}

        {/* ── 振替タブ ── */}
        {tab === 'transfer' && (
          <>
            <div style={{ background: dm ? '#0d1628' : '#eff6ff', border: `1px solid ${dm ? '#1e3a6e' : '#bfdbfe'}`, borderRadius: '12px', padding: '12px 14px', marginBottom: '18px', fontSize: '15px', color: dm ? '#60a5fa' : '#1d4ed8', lineHeight: '1.6', display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
              <AddIcn type="swap" size={14} color={dm ? '#60a5fa' : '#1d4ed8'} /><span>資産間の移動です。総資産は変わりません。</span>
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>金額</label>
              <input type="number" value={transferAmount} onChange={e => setTransferAmount(e.target.value)}
                placeholder="0" style={{ ...inputStyle, fontSize: '18px', fontWeight: '600' }} />
            </div>

            <PickerRow label="振替元（どこから）" value={assetName(transferFrom)} required onClick={() => openSubPage('transferFrom')} colors={pickerColors} />
            <PickerRow label="振替先（どこへ）" value={assetName(transferTo)} required onClick={() => openSubPage('transferTo')} colors={pickerColors} />

            <div style={sectionGap}>
              <div style={memoRowStyle}>
                <span style={{ fontSize: '15px', color: muted, flexShrink: 0 }}>メモ</span>
                <input type="text" aria-label="メモ" value={transferMemo} onChange={e => setTransferMemo(e.target.value)}
                  placeholder="例：貯蓄用に移動" style={memoInputStyle} />
              </div>
            </div>

            {!isOnline && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px', fontSize: '14px', color: dm ? '#fca5a5' : '#b91c1c' }}>
                <span aria-hidden="true">！</span>残高を安全に保つため、この操作はオンライン時のみ行えます
              </div>
            )}
            <button onClick={handleTransfer} disabled={loading || !isOnline} style={{
              width: '100%', padding: '16px', background: done ? (dm ? '#4ade80' : '#16a34a') : (dm ? '#60a5fa' : '#3b82f6'),
              color: '#fff', border: 'none', borderRadius: '14px',
              fontSize: '16px', fontWeight: '700', cursor: (loading || !isOnline) ? 'not-allowed' : 'pointer',
              opacity: (loading || !isOnline) ? 0.7 : 1,
            }}>
              {done
                ? <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}><AddIcn type="check" size={17} color="#fff" /> 振替しました！</span>
                : loading ? '処理中...'
                : !isOnline ? 'オフラインでは利用できません'
                : <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}><AddIcn type="swap" size={17} color="#fff" /> 振替する</span>}
            </button>
          </>
        )}

      </div>
      </>}
      </div>
      <ActionNotice notice={notice} darkMode={darkMode} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
    </div>
  )
}
