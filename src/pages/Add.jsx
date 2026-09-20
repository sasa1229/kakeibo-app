import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { format, addMonths, subDays } from 'date-fns'
import CategoryManager from '../components/CategoryManager'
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

const TABS = [
  { key: 'normal',    label: '収支・貯金', icn: 'wallet' },
  { key: 'deferred',  label: 'クレカ',     icn: 'card'   },
  { key: 'transfer',  label: '振替',   icn: 'swap'   },
]

export default function Add({ session, darkMode, accentColor = 'rose', initialDate }) {
  const navigate = useNavigate()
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
  const [afterSave, setAfterSave] = useState(() => localStorage.getItem('addAfterSave') || 'home')
  const [showNumpad, setShowNumpad] = useState(false)
  const [dateMode, setDateMode] = useState('today')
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

  const { dm, accent, accentLight, bg, surface, ink, muted, border, inputBg } = getTheme(darkMode, accentColor)
  const isOnline = useOnlineStatus()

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
    setDateMode(mode)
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
    localStorage.setItem('addAfterSave', afterSave)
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
      setLoading(false)
      return
    }
    setDone(true)
    setTimeout(() => {
      setDone(false)
      setAmount('')
      setMemo('')
      setAdvance(current => ({ ...current, on: false, amount: '', receivedNow: false }))
      categoryLockedRef.current = false
      setAppliedRule(null)
      if (afterSave === 'continue') {
        amountInputRef.current?.focus()
        return
      }
      navigate(afterSave === 'list' ? '/list' : '/')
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
  const labelStyle = { fontSize: '13px', color: muted, marginBottom: '7px', display: 'block', fontWeight: '500' }
  const sectionGap = { marginBottom: '12px' }

  // 立替：支出（収支タブ）・クレカ/後払い（ポイント利用を除く）にだけ出す
  const advanceApplicable = (tab === 'normal' && type === 'expense') || (tab === 'deferred' && !isPointDiscount)
  const advanceTotal = parseInt(amount) || 0
  const advancePreview = advance.on && advanceTotal > 0
    ? resolveAdvance({ mode: advance.mode, total: advanceTotal, people: advance.people, amount: advance.amount })
    : null
  const advanceYen = value => `¥${Math.round(value).toLocaleString()}`
  const advancePill = active => ({
    flex: 1, padding: '9px', borderRadius: '10px', fontSize: '13px', cursor: 'pointer',
    border: `1px solid ${active ? accent : border}`, background: active ? accent : surface,
    color: active ? '#fff' : ink, fontWeight: active ? '700' : '400',
  })
  const advanceSection = advanceApplicable ? (
    <div style={{ ...sectionGap, background: surface, border: `1px solid ${advance.on ? accent : border}`, borderRadius: '12px', padding: '12px 14px' }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
        <input type="checkbox" checked={advance.on} onChange={e => updateAdvance({ on: e.target.checked })} />
        <div>
          <div style={{ fontSize: '14px', fontWeight: '600', color: ink }}>相手の分も払った（立替・割り勘）</div>
          <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>支出には自分の分だけを記録し、相手の分は「立替中」で管理します</div>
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
              <div style={{ fontSize: '16px', fontWeight: '700', color: ink, minWidth: '120px', textAlign: 'center' }}>{advance.people}人で割る<span style={{ fontSize: '11px', color: muted, fontWeight: '400' }}>（自分を含む）</span></div>
              <button type="button" onClick={() => updateAdvance({ people: Math.min(MAX_PEOPLE, advance.people + 1) })} style={{ width: '38px', height: '38px', borderRadius: '50%', border: `1px solid ${border}`, background: surface, color: ink, fontSize: '20px', cursor: 'pointer' }}>＋</button>
            </div>
          ) : (
            <input type="number" inputMode="numeric" value={advance.amount} onChange={e => updateAdvance({ amount: e.target.value })}
              placeholder="相手の分の金額（円）" style={{ ...inputStyle, marginBottom: '10px' }} />
          )}
          {advancePreview && (
            <div style={{ background: accentLight, borderRadius: '10px', padding: '10px 12px', marginBottom: '10px', fontSize: '13px', color: ink, textAlign: 'center' }}>
              {advancePreview.error
                ? <span style={{ color: '#c8553d' }}>{advancePreview.error}</span>
                : <>自分の分 <b>{advanceYen(advancePreview.own)}</b> ／ 相手の分 <b>{advanceYen(advancePreview.others)}</b></>}
            </div>
          )}
          <input type="text" value={advance.person} onChange={e => updateAdvance({ person: e.target.value })} maxLength={30}
            placeholder="相手の名前（例：彼氏、ゆか）" style={{ ...inputStyle, marginBottom: '8px' }} />
          {readAdvancePersons().length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
              {readAdvancePersons().map(name => (
                <button type="button" key={name} onClick={() => updateAdvance({ person: name })}
                  style={{ padding: '4px 11px', borderRadius: '999px', fontSize: '12px', cursor: 'pointer', border: `1px solid ${advance.person === name ? accent : border}`, background: advance.person === name ? accentLight : surface, color: ink }}>{name}</button>
              ))}
            </div>
          )}
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', color: ink }}>
            <input type="checkbox" checked={advance.receivedNow} onChange={e => updateAdvance({ receivedNow: e.target.checked })} />
            もうもらった（現金・PayPayなど）
          </label>
          {advance.receivedNow && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
              {assets.map(asset => (
                <button type="button" key={asset.id} onClick={() => updateAdvance({ receiveAssetId: asset.id })}
                  style={{ padding: '6px 12px', borderRadius: '999px', fontSize: '12px', cursor: 'pointer', border: `1px solid ${advance.receiveAssetId === asset.id ? accent : border}`, background: advance.receiveAssetId === asset.id ? accent : surface, color: advance.receiveAssetId === asset.id ? '#fff' : ink }}>
                  {asset.name}
                </button>
              ))}
              <div style={{ width: '100%', fontSize: '11px', color: muted }}>選んだ口座・財布の残高が、相手の分だけ増えます</div>
            </div>
          )}
        </div>
      )}
    </div>
  ) : null

  // カテゴリボタン
  const CatButtons = ({ catType }) => (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
      {getCats(catType).map(c => (
        <button key={c.id} onClick={() => chooseCategory(c.name)} style={{
          padding: '11px 14px', borderRadius: '12px', fontSize: '14px', cursor: 'pointer',
          border: `2px solid ${category === c.name ? c.color : border}`,
          background: category === c.name ? c.color : surface,
          color: category === c.name ? '#fff' : ink,
          fontWeight: category === c.name ? '600' : '400',
          display: 'flex', alignItems: 'center', gap: '8px', textAlign: 'left',
        }}>
          {c.icon && !c.icon.startsWith('ti-') ? (
            <CatIcon id={c.icon} size={17} color={category === c.name ? 'rgba(255,255,255,0.9)' : c.color} />
          ) : (
            <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: category === c.name ? 'rgba(255,255,255,0.8)' : c.color, display: 'inline-block', flexShrink: 0 }} />
          )}
          {c.name}
        </button>
      ))}
    </div>
  )

  // 資産ボタン
  const AssetButtons = ({ value, onChange, excludeCredit = false }) => {
    const list = excludeCredit ? assets.filter(a => a.type !== 'credit') : assets
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        <button onClick={() => onChange('')} style={{
          padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
          border: `2px solid ${value === '' ? ink : border}`,
          background: value === '' ? ink : surface, color: value === '' ? bg : ink,
        }}>未選択</button>
        {list.map(a => (
          <button key={a.id} onClick={() => onChange(a.id)} style={{
            padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
            border: `2px solid ${value === a.id ? a.color : border}`,
            background: value === a.id ? a.color : surface,
            color: value === a.id ? '#fff' : ink,
            display: 'flex', alignItems: 'center', gap: '5px',
          }}>
            <AssetIcon type={a.type} size={14} />
            <span>{a.name}</span>
            <span style={{ fontSize: '11px', opacity: 0.7 }}>¥{(a.balance||0).toLocaleString()}</span>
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

  // 貯金から出す：出し方の選択と、口座・カテゴリの選択
  const withdrawGoal = goals.find(goal => goal.id === savingGoalId)
  const withdrawSaved = withdrawGoal ? estimateGoalSaved(withdrawGoal, goalTransactions) : null
  const withdrawInfoBlock = (
    <div style={sectionGap}>
      {withdrawSaved !== null && (
        <div style={{ background: accentLight, borderRadius: '10px', padding: '9px 12px', marginBottom: '10px', fontSize: '13px', color: ink, display: 'flex', justifyContent: 'space-between' }}>
          <span>「{withdrawGoal.label}」の貯金額</span><b>¥{withdrawSaved.toLocaleString()}</b>
        </div>
      )}
      <label style={labelStyle}>出したお金は？</label>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
        {[
          { key: 'return', label: '口座・財布に戻す', description: '貯金口座から、選んだ口座へ移す' },
          { key: 'spend', label: '貯金から直接使った', description: '支出も同時に記録する' },
        ].map(option => (
          <button key={option.key} onClick={() => setWithdrawMode(option.key)} style={{
            padding: '11px 8px', borderRadius: '12px', cursor: 'pointer', textAlign: 'left',
            border: `2px solid ${withdrawMode === option.key ? accent : border}`,
            background: withdrawMode === option.key ? accentLight : surface,
            color: withdrawMode === option.key ? accent : ink,
          }}>
            <div style={{ fontSize: '13px', fontWeight: '700' }}>{option.label}</div>
            <div style={{ fontSize: '10px', color: muted, marginTop: '3px' }}>{option.description}</div>
          </button>
        ))}
      </div>
    </div>
  )
  const withdrawAccountsSection = (
    <>
      <div style={sectionGap}>
        <label style={labelStyle}>貯金がある口座（お金が出る口座） <span style={{ color: dm ? '#f87171' : '#dc2626', fontSize: '11px' }}>必須</span></label>
        <AssetButtons value={savingDestinationAssetId} onChange={setSavingDestinationAssetId} excludeCredit />
      </div>
      {withdrawMode === 'return' ? (
        <div style={sectionGap}>
          <label style={labelStyle}>戻す口座・財布 <span style={{ color: dm ? '#f87171' : '#dc2626', fontSize: '11px' }}>必須</span></label>
          <AssetButtons value={withdrawReturnAssetId} onChange={setWithdrawReturnAssetId} excludeCredit />
        </div>
      ) : (
        <div style={sectionGap}>
          <label style={labelStyle}>使ったもののカテゴリ <span style={{ color: dm ? '#f87171' : '#dc2626', fontSize: '11px' }}>必須</span></label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {getCats('expense').map(c => (
              <button key={c.id} onClick={() => setWithdrawCategory(c.name)} style={{
                padding: '8px 16px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                border: `2px solid ${withdrawCategory === c.name ? c.color : border}`,
                background: withdrawCategory === c.name ? c.color : surface,
                color: withdrawCategory === c.name ? '#fff' : ink,
                fontWeight: withdrawCategory === c.name ? '600' : '400',
              }}>{c.name}</button>
            ))}
          </div>
        </div>
      )}
    </>
  )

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

      {/* ヘッダー */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '10px 16px 10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '20px', fontWeight: '700', color: ink }}>収支を追加</div>
          </div>
          <button onClick={() => setShowCatManager(true)} style={{
            background: surface, border: `1px solid ${accent}`, color: accent,
            padding: '8px 14px', borderRadius: '20px', fontSize: '12px',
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
            fontSize: '12px', cursor: 'pointer',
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
                  padding: '14px 4px', borderRadius: '12px', fontSize: '13px', cursor: 'pointer',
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
                <button onClick={() => setShowNumpad(v => !v)} style={{ fontSize: '10px', color: accent, background: 'none', border: `1px solid ${accent}`, borderRadius: '6px', padding: '2px 8px', cursor: 'pointer' }}>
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
                    color: k === '⌫' ? '#c8553d' : ink, cursor: 'pointer',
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
                <div style={sectionGap}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <label style={{ ...labelStyle, marginBottom: 0 }}>貯金目標 <span style={{ color: dm ? '#f87171' : '#dc2626', fontSize: '11px' }}>必須</span></label>
                    <button onClick={() => navigate('/goals')} style={{ fontSize: '11px', color: accent, background: 'none', border: `1px solid ${border}`, borderRadius: '8px', padding: '3px 10px', cursor: 'pointer' }}>目標を管理</button>
                  </div>
                  {goals.length === 0 ? (
                    <button onClick={() => navigate('/goals')} style={{ width: '100%', padding: '12px', border: `1px dashed ${accent}`, borderRadius: '12px', background: surface, color: accent, cursor: 'pointer' }}>
                      先に貯金目標を作る
                    </button>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      {goals.map(goal => (
                        <button key={goal.id} onClick={() => setSavingGoalId(goal.id)} style={{
                          padding: '9px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                          border: `2px solid ${savingGoalId === goal.id ? accent : border}`,
                          background: savingGoalId === goal.id ? accent : surface,
                          color: savingGoalId === goal.id ? '#fff' : ink,
                          fontWeight: savingGoalId === goal.id ? '700' : '400',
                        }}>{goal.label}</button>
                      ))}
                    </div>
                  )}
                </div>

                {savingDirection === 'withdraw' && withdrawInfoBlock}
                {savingDirection === 'deposit' && <div style={sectionGap}>
                  <label style={labelStyle}>貯金方法</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    {[
                      { key: 'transfer', label: '口座から移す', description: '元の口座も残高更新' },
                      { key: 'direct', label: '直接入れる', description: '貯金先だけを増やす' },
                    ].map(option => (
                      <button key={option.key} onClick={() => setSavingMode(option.key)} style={{
                        padding: '11px 8px', borderRadius: '12px', cursor: 'pointer',
                        border: `2px solid ${savingMode === option.key ? accent : border}`,
                        background: savingMode === option.key ? accentLight : surface,
                        color: savingMode === option.key ? accent : ink,
                        textAlign: 'left',
                      }}>
                        <div style={{ fontSize: '13px', fontWeight: '700' }}>{option.label}</div>
                        <div style={{ fontSize: '10px', color: muted, marginTop: '3px' }}>{option.description}</div>
                      </button>
                    ))}
                  </div>
                  {savingMode === 'direct' && (
                    <div style={{ marginTop: '7px', fontSize: '11px', color: muted }}>
                      アプリに登録していない現金・口座などから入れる場合に使います。
                    </div>
                  )}
                </div>}
              </>
            ) : (
              <div style={sectionGap}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label style={{ ...labelStyle, marginBottom: 0 }}>カテゴリ</label>
                  <button onClick={() => setShowCatManager(true)} style={{ fontSize: '11px', color: accent, background: 'none', border: `1px solid ${border}`, borderRadius: '8px', padding: '3px 10px', cursor: 'pointer' }}>＋ 追加</button>
                </div>
                <CatButtons catType={type} />
              </div>
            )}

            {type === 'saving' ? (
              savingDirection === 'withdraw' ? withdrawAccountsSection : (
              <>
                {savingMode === 'transfer' && (
                  <div style={sectionGap}>
                    <label style={labelStyle}>お金を出す口座 <span style={{ color: dm ? '#f87171' : '#dc2626', fontSize: '11px' }}>必須</span></label>
                    <AssetButtons value={savingSourceAssetId} onChange={setSavingSourceAssetId} excludeCredit />
                  </div>
                )}
                <div style={sectionGap}>
                  <label style={labelStyle}>お金を入れる口座 <span style={{ color: dm ? '#f87171' : '#dc2626', fontSize: '11px' }}>必須</span></label>
                  <AssetButtons value={savingDestinationAssetId} onChange={setSavingDestinationAssetId} excludeCredit />
                </div>
              </>
              )
            ) : (
              <div style={sectionGap}>
                <label style={labelStyle}>口座・資産（任意）</label>
                <AssetButtons value={selectedAssetId} onChange={setSelectedAssetId} />
              </div>
            )}

            {/* 日付 */}
            <div style={sectionGap}>
              <label style={labelStyle}>日付</label>
              <div style={{ display: 'flex', gap: '6px', marginBottom: dateMode === 'custom' ? '8px' : 0 }}>
                {[
                  { mode: 'today', label: '今日' },
                  { mode: 'yesterday', label: '昨日' },
                  { mode: 'custom', label: '指定' },
                ].map(opt => (
                  <button key={opt.mode} onClick={() => handleDateMode(opt.mode)} style={{
                    flex: 1, padding: '11px 4px', borderRadius: '10px', fontSize: '14px', cursor: 'pointer',
                    border: `1.5px solid ${dateMode === opt.mode ? accent : border}`,
                    background: dateMode === opt.mode ? accent : surface,
                    color: dateMode === opt.mode ? '#fff' : muted,
                    fontWeight: dateMode === opt.mode ? '700' : '400',
                  }}>{opt.label}</button>
                ))}
              </div>
              {dateMode === 'custom' && (
                <input type="date" value={date} onChange={e => setDate(e.target.value)} style={inputStyle} />
              )}
            </div>

            {/* メモ */}
            <div style={sectionGap}>
              <label style={labelStyle}>メモ（任意）</label>
              <input type="text" value={memo} onChange={e => handleMemoChange(e.target.value)}
                placeholder={type === 'saving' ? (savingDirection === 'withdraw' ? '例：旅行の交通費' : '例：今月の先取り貯金') : '例：ランチ、ユニクロ...'} style={inputStyle} />
              {appliedRule && (
                <div style={{ marginTop: '6px', fontSize: '12px', color: accent }}>
                  ルール「{appliedRule.keyword}」で「{appliedRule.category}」を選びました
                  <button onClick={() => navigate('/rules')} style={{ marginLeft: '8px', border: 'none', background: 'none', color: muted, fontSize: '12px', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}>ルール設定</button>
                </div>
              )}
            </div>

            {advanceSection}

            {/* 遷移先選択 */}
            <details style={{ marginBottom: '12px', background: surface, border: `1px solid ${border}`, borderRadius: '10px', padding: '9px 11px' }}>
              <summary style={{ fontSize: '12px', color: muted, cursor: 'pointer' }}>
                保存後：{afterSave === 'home' ? 'ホームへ移動' : afterSave === 'list' ? '明細へ移動' : '続けて入力'}
              </summary>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '10px' }}>
                {[
                  { key: 'home', label: 'ホーム', icn: 'home' },
                  { key: 'list', label: '明細', icn: 'list' },
                  { key: 'continue', label: '続けて入力', icn: 'repeat' },
                ].map(opt => (
                  <button key={opt.key} onClick={() => setAfterSave(opt.key)} style={{
                    padding: '6px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${afterSave === opt.key ? accent : border}`,
                    background: afterSave === opt.key ? accent : surface,
                    color: afterSave === opt.key ? '#fff' : muted,
                    display: 'flex', alignItems: 'center', gap: '5px',
                  }}>
                    <AddIcn type={opt.icn} size={12} color={afterSave === opt.key ? '#fff' : muted} />
                    {opt.label}
                  </button>
                ))}
              </div>
            </details>

            {/* レシート撮影ボタン */}
            {type !== 'saving' && <label style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
              width: '100%', padding: '12px', marginBottom: '12px',
              background: surface, border: `1.5px dashed ${border}`,
              borderRadius: '12px', fontSize: '13px', color: muted,
              cursor: receiptLoading ? 'wait' : 'pointer', boxSizing: 'border-box',
            }}>
              <AddIcn type="camera" size={14} color={muted} />
              {receiptLoading ? '読み取り中...' : 'レシートを撮影・選択して自動入力'}
              <input type="file" accept="image/*" capture="environment" onChange={e => e.target.files[0] && handleReceiptScan(e.target.files[0])} style={{ display: 'none' }} />
            </label>}

            {amount && parseInt(amount) > 0 && (
              <div style={{
                marginTop: '14px', padding: '10px 12px', borderRadius: '10px',
                background: accentLight, color: ink, fontSize: '13px',
                display: 'flex', justifyContent: 'space-between', gap: '12px',
              }}>
                <span>
                  {type === 'income' ? '収入' : type === 'saving' ? (savingDirection === 'withdraw' ? '貯金から出す' : '貯金') : '支出'} · {
                    type === 'saving'
                      ? (goals.find(goal => goal.id === savingGoalId)?.label || '目標未選択')
                      : (category || 'カテゴリ未選択')
                  }
                </span>
                <strong style={{ color: accent, whiteSpace: 'nowrap' }}>¥{parseInt(amount).toLocaleString()}</strong>
              </div>
            )}

            {!isOnline && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '12px', fontSize: '12px', color: dm ? '#fca5a5' : '#b91c1c' }}>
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
                  flex: 1, padding: '10px 4px', borderRadius: '10px', fontSize: '13px', cursor: 'pointer',
                  border: `1.5px solid ${isPointDiscount === opt.key ? accent : border}`,
                  background: isPointDiscount === opt.key ? accent : surface,
                  color: isPointDiscount === opt.key ? '#fff' : muted,
                  fontWeight: isPointDiscount === opt.key ? '700' : '400',
                }}>{opt.label}</button>
              ))}
            </div>

            {isPointDiscount ? (
              <div style={{ background: accentLight, border: `1px solid ${accent}40`, borderRadius: '12px', padding: '12px 14px', marginBottom: '18px', fontSize: '13px', color: accent, lineHeight: '1.6', display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                <AddIcn type="piggy" size={14} color={accent} /><span>ポイントを使った分だけ、選んだカードの請求月の支払い額を減らします。実際に減るのは支払い時です</span>
              </div>
            ) : (
              <div style={{ background: accentLight, border: `1px solid ${accent}40`, borderRadius: '12px', padding: '12px 14px', marginBottom: '18px', fontSize: '13px', color: accent, lineHeight: '1.6', display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                <AddIcn type="card" size={14} color={accent} /><span>クレカ・後払いを記録します。使った日を入力すると請求月を自動計算します</span>
              </div>
            )}

            {/* 金額 */}
            <div style={sectionGap}>
              <label style={labelStyle}>{isPointDiscount ? '使うポイント（円換算）' : '使った金額'}</label>
              <input type="number" value={amount} onChange={e => setAmount(e.target.value)}
                placeholder="0" style={{ ...inputStyle, fontSize: '22px', fontWeight: '700', textAlign: 'right' }} />
            </div>

            {/* 日付 */}
            <div style={sectionGap}>
              <label style={labelStyle}>使った日付</label>
              <div style={{ display: 'flex', gap: '6px', marginBottom: dateMode === 'custom' ? '8px' : 0 }}>
                {[
                  { mode: 'today', label: '今日' },
                  { mode: 'yesterday', label: '昨日' },
                  { mode: 'custom', label: '指定' },
                ].map(opt => (
                  <button key={opt.mode} onClick={() => handleDateMode(opt.mode)} style={{
                    flex: 1, padding: '11px 4px', borderRadius: '10px', fontSize: '14px', cursor: 'pointer',
                    border: `1.5px solid ${dateMode === opt.mode ? accent : border}`,
                    background: dateMode === opt.mode ? accent : surface,
                    color: dateMode === opt.mode ? '#fff' : muted,
                    fontWeight: dateMode === opt.mode ? '700' : '400',
                  }}>{opt.label}</button>
                ))}
              </div>
              {dateMode === 'custom' && (
                <input type="date" value={date} onChange={e => {
                  setDate(e.target.value)
                  const [y, m, d] = e.target.value.split('-').map(Number)
                  setBillingMonth(format(addMonths(new Date(y, m - 1, d), 1), 'yyyy-MM'))
                }} style={inputStyle} />
              )}
            </div>

            {/* 請求月バッジ */}
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '12px 16px', marginBottom: '18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '12px', color: muted }}>請求月（自動計算）</span>
              <span style={{ fontSize: '16px', fontWeight: '700', color: accent }}>
                {billingMonth.replace('-', '年')}月
              </span>
            </div>

            {/* カード選択 */}
            <div style={sectionGap}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <label style={{ ...labelStyle, marginBottom: 0 }}>カード / 後払いサービス <span style={{ color: dm ? '#f87171' : '#dc2626', fontSize: '11px' }}>必須</span></label>
                <button onClick={() => setShowCatManager(true)} style={{ fontSize: '11px', color: accent, background: 'none', border: `1px solid ${border}`, borderRadius: '8px', padding: '3px 10px', cursor: 'pointer' }}>＋ 追加</button>
              </div>
              {paymentServices.length === 0 ? (
                <div style={{ fontSize: '13px', color: muted, padding: '12px', background: surface, borderRadius: '12px', border: `1px solid ${border}`, textAlign: 'center' }}>
                  カテゴリ管理からクレカ・後払いサービスを登録してください
                </div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {paymentServices.map(p => (
                    <button key={p.id} onClick={() => {
                      setCardName(p.name)
                      const billingMap = (() => { try { return JSON.parse(localStorage.getItem('psBilling') || '{}') } catch { return {} } })()
                      const billingId = billingMap[String(p.id)] || p.billing_asset_id || creditCards.find(c => c.name === p.name)?.billing_asset_id
                      if (billingId) setDeferredBillingAssetId(billingId)
                    }} style={{
                      padding: '8px 16px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                      border: `2px solid ${cardName === p.name ? p.color : border}`,
                      background: cardName === p.name ? p.color : surface,
                      color: cardName === p.name ? '#fff' : ink,
                      fontWeight: cardName === p.name ? '600' : '400',
                    }}>
                      <AddIcn type={p.kind === 'credit_card' ? 'card' : 'box'} size={12} color={cardName === p.name ? '#fff' : (p.color || accent)} /> {p.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* カテゴリ */}
            {!isPointDiscount && (
              <div style={sectionGap}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label style={{ ...labelStyle, marginBottom: 0 }}>カテゴリ</label>
                  <button onClick={() => setShowCatManager(true)} style={{ fontSize: '11px', color: accent, background: 'none', border: `1px solid ${border}`, borderRadius: '8px', padding: '3px 10px', cursor: 'pointer' }}>＋ 追加</button>
                </div>
                <CatButtons catType="expense" />
              </div>
            )}

            {/* メモ */}
            <div style={sectionGap}>
              <label style={labelStyle}>メモ（任意）</label>
              <input type="text" value={memo} onChange={e => handleMemoChange(e.target.value)}
                placeholder={isPointDiscount ? '例：誕生日ポイント利用' : '例：ユニクロ、SHEIN注文...'} style={inputStyle} />
              {appliedRule && (
                <div style={{ marginTop: '6px', fontSize: '12px', color: accent }}>
                  ルール「{appliedRule.keyword}」で「{appliedRule.category}」を選びました
                  <button onClick={() => navigate('/rules')} style={{ marginLeft: '8px', border: 'none', background: 'none', color: muted, fontSize: '12px', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}>ルール設定</button>
                </div>
              )}
            </div>

            {advanceSection}

            {/* 引き落とし先 */}
            <div style={{ marginBottom: '24px' }}>
              <label style={labelStyle}>引き落とし先 <span style={{ color: dm ? '#f87171' : '#dc2626', fontSize: '11px' }}>必須</span></label>
              <AssetButtons value={deferredBillingAssetId} onChange={setDeferredBillingAssetId} />
            </div>

            {!isOnline && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '12px', fontSize: '12px', color: dm ? '#fca5a5' : '#b91c1c' }}>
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
            <div style={{ background: dm ? '#1a1800' : '#fdf9ed', border: `1px solid ${dm ? '#3a3000' : '#f0d080'}`, borderRadius: '12px', padding: '12px 14px', marginBottom: '18px', fontSize: '13px', color: dm ? '#d4a800' : '#b8860b', lineHeight: '1.6', display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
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
                    padding: '8px 16px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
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
                <span style={{ fontSize: '14px', color: muted }}>ヶ月ごと</span>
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
                    padding: '8px 2px', borderRadius: '10px', fontSize: '12px', cursor: 'pointer',
                    border: `2px solid ${actualRecurringMonths === opt.val ? dm ? '#d4a800' : '#b8860b' : border}`,
                    background: actualRecurringMonths === opt.val ? (dm ? '#d4a800' : '#b8860b') : surface,
                    color: actualRecurringMonths === opt.val ? '#fff' : muted,
                    fontWeight: actualRecurringMonths === opt.val ? '700' : '400',
                  }}>{opt.label}</button>
                ))}
              </div>
            </div>

            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '12px 16px', marginBottom: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', color: muted, display: 'flex', alignItems: 'center', gap: '5px' }}><AddIcn type="calendar" size={13} color={muted} /> {actualRecurringMonths === 1 ? '毎月' : `${actualRecurringMonths}ヶ月ごと`} · 月初に自動記録</span>
              <span style={{ fontSize: '14px', fontWeight: '700', color: dm ? '#d4a800' : '#b8860b' }}>今月から自動登録</span>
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
                    padding: '8px 16px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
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
                    <div style={{ fontSize: '13px', color: muted, padding: '10px 12px', background: surface, borderRadius: '10px', border: `1px solid ${border}` }}>
                      カテゴリ管理からクレカを登録してください
                    </div>
                  ) : (
                    recurringCreditCardList.map(c => (
                      <button key={c.id} onClick={() => setRecurringCardName(c.name)} style={{
                        padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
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
            <div style={{ background: dm ? '#0d1628' : '#eff6ff', border: `1px solid ${dm ? '#1e3a6e' : '#bfdbfe'}`, borderRadius: '12px', padding: '12px 14px', marginBottom: '18px', fontSize: '13px', color: dm ? '#60a5fa' : '#1d4ed8', lineHeight: '1.6', display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
              <AddIcn type="swap" size={14} color={dm ? '#60a5fa' : '#1d4ed8'} /><span>資産間の移動です。総資産は変わりません。</span>
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>金額</label>
              <input type="number" value={transferAmount} onChange={e => setTransferAmount(e.target.value)}
                placeholder="0" style={{ ...inputStyle, fontSize: '18px', fontWeight: '600' }} />
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>振替元（どこから）</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {assets.map(a => (
                  <button key={a.id} onClick={() => setTransferFrom(a.id)} style={{
                    padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                    border: `2px solid ${transferFrom === a.id ? a.color : border}`,
                    background: transferFrom === a.id ? a.color : surface,
                    color: transferFrom === a.id ? '#fff' : ink,
                    display: 'flex', alignItems: 'center', gap: '5px',
                  }}>
                    <AssetIcon type={a.type} size={14} /><span>{a.name}</span>
                    <span style={{ fontSize: '11px', opacity: 0.7 }}>¥{(a.balance||0).toLocaleString()}</span>
                  </button>
                ))}
              </div>
            </div>

            <div style={{ textAlign: 'center', marginBottom: '18px', display: 'flex', justifyContent: 'center' }}>
              <AddIcn type="arrow-down" size={28} color={dm ? '#60a5fa' : '#3b82f6'} />
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>振替先（どこへ）</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {assets.filter(a => a.id !== transferFrom).map(a => (
                  <button key={a.id} onClick={() => setTransferTo(a.id)} style={{
                    padding: '8px 14px', borderRadius: '20px', fontSize: '13px', cursor: 'pointer',
                    border: `2px solid ${transferTo === a.id ? a.color : border}`,
                    background: transferTo === a.id ? a.color : surface,
                    color: transferTo === a.id ? '#fff' : ink,
                    display: 'flex', alignItems: 'center', gap: '5px',
                  }}>
                    <AssetIcon type={a.type} size={14} /><span>{a.name}</span>
                    <span style={{ fontSize: '11px', opacity: 0.7 }}>¥{(a.balance||0).toLocaleString()}</span>
                  </button>
                ))}
              </div>
            </div>

            <div style={sectionGap}>
              <label style={labelStyle}>メモ（任意）</label>
              <input type="text" value={transferMemo} onChange={e => setTransferMemo(e.target.value)}
                placeholder="例：貯蓄用に移動" style={inputStyle} />
            </div>

            {!isOnline && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px', fontSize: '12px', color: dm ? '#fca5a5' : '#b91c1c' }}>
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
      </div>
      <ActionNotice notice={notice} darkMode={darkMode} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
    </div>
  )
}
