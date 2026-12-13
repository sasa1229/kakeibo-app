import { useEffect, useState } from 'react'
import { SubPageHeader } from '../components/FormPicker'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { getReadableColors, getTheme } from '../lib/theme'
import { getUserErrorMessage } from '../lib/userError'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { offlineNotice } from '../lib/offlinePolicy'
import ListIcn from '../components/ListIcn'
import AddIcn from '../components/AddIcn'
import AssetBadge from '../components/AssetBadge'
import { useCountUp } from '../hooks/useCountUp'
import { orderServices } from '../lib/paymentServices'
import { groupByPayMonth, isOverdue, payInfo } from '../lib/plannedPayments'
import { billingSinceMonth, learnedMerchantKey, planBatchRecords, planCardPayments, reconcileBilling, suggestCandidateCategory, triageCandidates } from '../lib/emailCandidates'

const EMPTY_FORM = { memo: '', amount: '', category: '', payMethod: '', dueType: 'date', due_date: '', due_month: '' }

function todayStr() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
function currentMonthKey() {
  return todayStr().slice(0, 7)
}
// '2026-12' → '12月'（今年でなければ '2027年1月'）
function monthTitle(key) {
  if (key === '9999-99') return '日付なし'
  const [year, month] = key.split('-').map(Number)
  return year === new Date().getFullYear() ? `${month}月` : `${year}年${month}月`
}
// '2026-12-05' → '12/5'
function shortDate(dateStr) {
  const [, month, day] = dateStr.split('-').map(Number)
  return `${month}/${day}`
}
// '2026-12-05' → '12月5日'、'2026-12' → '12月中'
function longDate(dateStr, monthKey) {
  if (dateStr) { const [, month, day] = dateStr.split('-').map(Number); return `${month}月${day}日` }
  if (monthKey) return `${Number(monthKey.split('-')[1])}月中`
  return '未定'
}

export default function PlannedPayments({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const location = useLocation()
  const backTo = location.state?.from === 'home' ? '/home' : '/profile'
  const { dm, accentLight, bg, surface, ink, border, inputBg } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)
  const [payments, setPayments] = useState([])
  const [emailCandidates, setEmailCandidates] = useState([])
  // 候補の仕分けに使う：定期支出・直近の明細・自動分類ルール
  const [schedules, setSchedules] = useState([])
  const [recentTransactions, setRecentTransactions] = useState([])
  const [billingTransactions, setBillingTransactions] = useState([])
  const [learnedMerchants, setLearnedMerchants] = useState([])
  const [rules, setRules] = useState([])
  const [showRecurringCandidates, setShowRecurringCandidates] = useState(false)
  const [categories, setCategories] = useState([])
  const [assets, setAssets] = useState([])
  const [services, setServices] = useState([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [editId, setEditId] = useState(null)
  const [showForm, setShowForm] = useState(false)
  // 行を押した時に出す小窓（くわしい内容と「記録する」）
  const [detail, setDetail] = useState(null)
  const [emailDetail, setEmailDetail] = useState(null)
  const [showDone, setShowDone] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(null)
  const isOnline = useOnlineStatus()
  const [dialog, setDialog] = useState(null)
  // 「済みにする」を押した直後、チェックのアニメーションを見せている間だけ入れておくid
  const [completingIds, setCompletingIds] = useState(new Set())

  const today = todayStr()

  useEffect(() => { fetchAll() }, [])
  // 編集で開いた時、選ばれているカテゴリ・支払い方法が横スクロールの外に隠れないようにする
  useEffect(() => {
    if (!showForm) return
    document.querySelectorAll('.modal-in .chip-scroll [data-selected="true"]').forEach(element => element.scrollIntoView({ inline: 'nearest', block: 'nearest' }))
  }, [showForm, editId])

  async function fetchAll() {
    const userId = session.user.id
    const since = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    // 請求額の照合に使う明細は直近の請求月だけ（全件だと1回の取得上限で切れて、ずれと誤判定するため）
    const billingSince = billingSinceMonth()
    const [{ data: paymentData }, { data: categoryData }, { data: assetData }, { data: serviceData }, { data: cardData }, { data: candidateData }, { data: scheduleData }, { data: transactionData }, { data: ruleData }, { data: billingData }, { data: merchantData }] = await Promise.all([
      supabase.from('planned_payments').select('*').eq('user_id', userId),
      supabase.from('categories').select('*').eq('user_id', userId).eq('type', 'expense').order('sort_order').order('created_at'),
      supabase.from('assets').select('*').eq('user_id', userId).order('sort_order').order('created_at'),
      supabase.from('payment_services').select('*').eq('user_id', userId).order('sort_order').order('created_at'),
      supabase.from('credit_cards').select('*').eq('user_id', userId).order('sort_order'),
      supabase.from('email_payment_candidates').select('*').eq('user_id', userId).eq('status', 'pending').order('created_at', { ascending: false }),
      supabase.from('recurring_schedules').select('id,name,amount,credit_card,is_active').eq('user_id', userId),
      supabase.from('transactions').select('id,amount,date').eq('user_id', userId).gte('date', since),
      supabase.from('categorization_rules').select('*').eq('user_id', userId).order('sort_order'),
      // 請求額メールの照合用：クレカ・後払いの明細
      supabase.from('transactions').select('id,amount,type,is_credit,is_paid,asset_id,billing_month,credit_card').eq('user_id', userId).in('type', ['credit', 'deferred']).gte('billing_month', billingSince),
      supabase.from('email_recurring_merchants').select('*').eq('user_id', userId),
    ])
    setBillingTransactions(billingData || [])
    setLearnedMerchants(merchantData || [])
    setSchedules(scheduleData || [])
    setRecentTransactions(transactionData || [])
    setRules(ruleData || [])
    setPayments(paymentData || [])
    setEmailCandidates(candidateData || [])
    setCategories(categoryData || [])
    setAssets((assetData || []).filter(asset => asset.type !== 'credit'))
    // カード・後払いは payment_services が中心。古い credit_cards にしかないものも足しておく
    const serviceList = orderServices(serviceData || [])
    const extraCards = (cardData || []).filter(card => !serviceList.some(service => service.name === card.name)).map(card => ({ ...card, kind: 'credit_card' }))
    setServices([...serviceList, ...extraCards])
    // アプリのアイコンバッジ（期限切れ件数）を最新にする
    window.dispatchEvent(new Event('plannedPaymentsChanged'))
  }

  function notify(message) {
    setNotice({ type: 'error', title: '入力を確認してください', message })
  }

  function updateForm(field, value) {
    setForm(current => ({ ...current, [field]: value }))
  }

  // 支払い方法の選択肢（口座・財布 → カード・後払い の順。追加画面と同じ書き方のキー）
  const methodItems = [
    ...assets.map(asset => ({ key: `a:${asset.id}`, label: asset.name, icon: <AssetBadge asset={asset} size={18} /> })),
    ...services.map(service => ({ key: `c:${service.name}`, label: service.name, card: service })),
  ]
  const methodLabel = key => methodItems.find(item => item.key === key)?.label || (key?.startsWith('c:') ? key.slice(2) : '')

  function closeForm() {
    setShowForm(false)
    setEditId(null)
  }

  // 追加：カテゴリ・支払い方法は一番左を選んだ状態で開く
  function startAdd() {
    setForm({ ...EMPTY_FORM, category: categories[0]?.name || '', payMethod: methodItems[0]?.key || '', due_date: today, due_month: currentMonthKey() })
    setEditId(null)
    setShowForm(true)
  }

  function startEdit(payment) {
    setDetail(null)
    setEditId(payment.id)
    setForm({
      memo: payment.memo, amount: String(payment.amount), category: payment.category || categories[0]?.name || '',
      payMethod: payment.pay_method || '',
      dueType: payment.due_date ? 'date' : 'month',
      due_date: payment.due_date || today, due_month: payment.due_month || currentMonthKey(),
    })
    setShowForm(true)
  }

  // 内容を埋めた追加画面に移動する（保存できたらここを済みにする）
  function recordPlanned(payment) {
    navigate('/add', {
      state: {
        month: payment.due_date || today,
        plannedPaymentId: payment.id, prefillMemo: payment.memo,
        prefillAmount: payment.amount, prefillCategory: payment.category,
        prefillPayMethod: payment.pay_method || null,
      },
    })
  }

  // メールから検出した候補の「記録する」：わかった範囲で埋めた追加画面へ（カード名は登録済みの支払い方法と一致したときだけ）
  function recordEmailCandidate(candidate) {
    const matchedService = services.find(service => service.name === candidate.suspected_card_name)
    const isBank = candidate.kind === 'bank_deposit' || candidate.kind === 'bank_withdrawal'
    navigate('/add', {
      state: {
        emailCandidateId: candidate.id,
        emailCandidateKind: candidate.kind,
        emailCandidateLabel: candidate.suspected_label || '',
        prefillMemo: candidate.suspected_label || candidate.suspected_card_name || (candidate.raw_subject || '').slice(0, 40),
        prefillAmount: candidate.suspected_amount || '',
        prefillType: candidate.kind === 'bank_deposit' ? 'income' : 'expense',
        prefillDate: candidate.suspected_date || null,
        prefillPayMethod: !isBank && matchedService ? `c:${matchedService.name}` : null,
        prefillCategory: suggestCandidateCategory(candidate, rules, categories),
      },
    })
  }

  // 種別ごとの表示。銀行メールは金額が書かれていないことが多いので、記録するときに金額を入れてもらう
  const CANDIDATE_KINDS = {
    card_usage: '利用',
    card_billing: '請求額',
    bank_deposit: '入金',
    bank_withdrawal: '出金',
  }
  function candidateSummary(candidate) {
    const amount = candidate.suspected_amount ? yen(candidate.suspected_amount) : '金額はメールにありません'
    if (candidate.kind === 'card_billing') {
      return `${amount}${candidate.due_date ? `・${shortDate(candidate.due_date)}に引き落とし` : ''}`
    }
    return `${amount}${candidate.suspected_date ? `・${shortDate(candidate.suspected_date)}` : ''}`
  }

  // 一覧は「いちばん大事な状態」を1つだけ短く出す。詳しい説明は詳細の小窓で見せる
  function candidateStatus(candidate, duplicate, possibleRecurring) {
    if (candidate.kind === 'card_billing') {
      const result = reconcileBilling(candidate, billingTransactions)
      if (result.status === 'diff') return { short: 'ずれあり', full: `アプリの記録（${yen(result.appAmount)}）と${yen(Math.abs(result.difference))}ずれています。記録漏れがないか確認してください。`, color: '#b91c1c', bg: '#fee2e2' }
      if (result.status === 'match') return { short: '一致', full: 'アプリの記録と一致しています。', color: '#047857', bg: '#d1fae5' }
    }
    if (duplicate) return { short: '記録済みかも', full: '同じ金額・日付の明細がすでにあります。二重に記録しないよう確認してください。', color: '#b45309', bg: '#fef3c7' }
    if (possibleRecurring) return { short: '定期支出かも', full: `定期支出「${possibleRecurring.name}」と同じ内容の可能性があります。`, color: '#1d4ed8', bg: '#dbeafe' }
    return null
  }
  function candidateTitle(candidate) {
    return candidate.suspected_label || candidate.suspected_card_name || candidate.raw_subject || '内容不明のメール'
  }

  // 定期支出と一致した候補（月初に一括記録済みなので記録不要）と、確認が必要な候補に分ける
  const triaged = triageCandidates(emailCandidates, { schedules, transactions: recentTransactions, billingTransactions, learnedMerchants })

  // 「この利用先は定期支出」と覚えさせる（次から同じカード・同じ利用先のメールは「記録不要」に分かれる）
  async function learnMerchant(candidate) {
    const key = learnedMerchantKey(candidate)
    if (!key) return
    const { data, error } = await supabase.from('email_recurring_merchants')
      .insert({ user_id: session.user.id, card_name: candidate.suspected_card_name || null, label_key: key }).select().single()
    if (error) return setNotice({ type: 'error', title: '覚えられませんでした', message: getUserErrorMessage(error) })
    setLearnedMerchants(current => [...current, data])
    window.dispatchEvent(new Event('plannedPaymentsChanged'))
  }

  async function forgetMerchant(merchant) {
    const { error } = await supabase.from('email_recurring_merchants').delete().eq('id', merchant.id).eq('user_id', session.user.id)
    if (error) return setNotice({ type: 'error', title: '解除できませんでした', message: getUserErrorMessage(error) })
    setLearnedMerchants(current => current.filter(item => item.id !== merchant.id))
    window.dispatchEvent(new Event('plannedPaymentsChanged'))
  }

  // 迷う余地のない候補（登録済みカード・ルールでカテゴリ決定・重複や定期支出の目印なし）を、まとめて記録する
  const batchPlans = planBatchRecords(triaged.review, { services, rules, categories })

  function askBatchRecord() {
    if (!isOnline) return setNotice(offlineNotice('記録できません'))
    const lines = batchPlans.map(({ payload }) => `・${shortDate(payload.date)} ${payload.memo} ${yen(payload.amount)}（${payload.credit_card}・${payload.category}）`)
    setDialog({
      title: `${batchPlans.length}件をまとめて記録しますか？`,
      message: `${lines.join('\n')}\n\n記録すると明細と請求額に反映されます。`,
      confirmLabel: `${batchPlans.length}件を記録する`,
      onConfirm: doBatchRecord,
    })
  }

  async function doBatchRecord() {
    const failed = []
    const done = []
    for (const { candidate, payload } of batchPlans) {
      const { error } = await supabase.from('transactions').insert({ ...payload, user_id: session.user.id })
      if (error) { failed.push(candidate); continue }
      // 明細は保存済み。候補を「記録済み」にできなくても、重複の目印で気づけるので続ける
      await supabase.from('email_payment_candidates').update({ status: 'confirmed' }).eq('id', candidate.id).eq('user_id', session.user.id)
      done.push(candidate.id)
    }
    setEmailCandidates(current => current.filter(item => !done.includes(item.id)))
    window.dispatchEvent(new Event('plannedPaymentsChanged'))
    if (failed.length > 0) {
      setNotice({ type: 'error', title: `${failed.length}件を記録できませんでした`, message: `${done.length}件は記録しました。残りは確認待ちに残っています。もう一度お試しください。` })
    } else {
      setNotice({ type: 'success', title: `${done.length}件を記録しました`, message: '明細で確認できます。' })
    }
  }

  // 引き落とし日が過ぎた照合済みカードを、1タップで支払い済みにする（口座から引き落とす処理は、ホームの支払いと同じ）
  const paymentPlans = planCardPayments(triaged.reconciled, billingTransactions, today)

  function askCardPayment(plan) {
    if (!isOnline) return setNotice(offlineNotice('支払い済みにできません'))
    setDialog({
      title: `${plan.cardName}を支払い済みにしますか？`,
      message: `${Number(plan.month.slice(5))}月分・${plan.items.length}件・合計${yen(plan.total)}。口座から引き落とした記録になります。`,
      confirmLabel: '支払い済みにする',
      onConfirm: () => doCardPayment(plan),
    })
  }

  async function doCardPayment(plan) {
    const userId = session.user.id
    const [{ data: cards }, { data: allAssets }] = await Promise.all([
      supabase.from('credit_cards').select('*').eq('user_id', userId),
      supabase.from('assets').select('id,name').eq('user_id', userId),
    ])
    const groups = {}
    for (const transaction of plan.items) {
      const card = (cards || []).find(item => item.name === transaction.credit_card)
      const assetId = transaction.asset_id || card?.billing_asset_id || null
      if (!assetId || !(allAssets || []).some(asset => asset.id === assetId)) {
        return setNotice({ type: 'error', title: '引き落とし先が未設定です', message: `${plan.cardName}の引き落とし先の口座を、設定のカード管理で選んでください。` })
      }
      ;(groups[assetId] ||= []).push(transaction.id)
    }
    for (const [assetId, ids] of Object.entries(groups)) {
      const { error } = await supabase.rpc('process_card_payment', { p_asset_id: assetId, p_transaction_ids: ids, p_date: todayStr() })
      if (error) {
        console.error(error)
        return setNotice({ type: 'error', title: '支払い済みにできませんでした', message: getUserErrorMessage(error, 'カードの引き落としに失敗しました'), onRetry: () => doCardPayment(plan) })
      }
    }
    await supabase.from('email_payment_candidates').update({ status: 'confirmed' }).eq('id', plan.candidate.id).eq('user_id', userId)
    setEmailCandidates(current => current.filter(item => item.id !== plan.candidate.id))
    setBillingTransactions(current => current.map(item => plan.items.some(paid => paid.id === item.id) ? { ...item, is_paid: true } : item))
    window.dispatchEvent(new Event('plannedPaymentsChanged'))
    setNotice({ type: 'success', title: `${plan.cardName}を支払い済みにしました`, message: '口座の残高に反映しました。' })
  }

  async function dismissRecurringCandidates(items = triaged.recurring) {
    const ids = items.map(item => item.candidate.id)
    if (ids.length === 0) return
    const { error } = await supabase.from('email_payment_candidates').update({ status: 'dismissed' }).in('id', ids).eq('user_id', session.user.id)
    if (error) setNotice({ type: 'error', title: '削除できませんでした', message: getUserErrorMessage(error) })
    else {
      setEmailCandidates(current => current.filter(item => !ids.includes(item.id)))
      window.dispatchEvent(new Event('plannedPaymentsChanged'))
    }
  }

  async function dismissEmailCandidate(candidate) {
    const { error } = await supabase.from('email_payment_candidates').update({ status: 'dismissed' }).eq('id', candidate.id).eq('user_id', session.user.id)
    if (error) setNotice({ type: 'error', title: '削除できませんでした', message: getUserErrorMessage(error) })
    else {
      setEmailCandidates(current => current.filter(item => item.id !== candidate.id))
      window.dispatchEvent(new Event('plannedPaymentsChanged'))
    }
  }

  async function savePayment() {
    if (!form.memo.trim()) return notify('何の支払いか入力してください')
    if (!form.amount || Number(form.amount) <= 0) return notify('金額を入力してください')
    if (form.dueType === 'date' && !form.due_date) return notify('日付を選んでください')
    if (form.dueType === 'month' && !/^\d{4}-\d{2}$/.test(form.due_month)) return notify('月を選んでください')
    const payload = {
      user_id: session.user.id,
      memo: form.memo.trim(), amount: Number(form.amount), category: form.category,
      pay_method: form.payMethod || null,
      due_date: form.dueType === 'date' ? form.due_date : null,
      due_month: form.dueType === 'month' ? form.due_month : null,
    }
    if (!isOnline) return setNotice(offlineNotice('保存できません'))
    setSaving(true)
    const { error } = editId
      ? await supabase.from('planned_payments').update(payload).eq('id', editId).eq('user_id', session.user.id)
      : await supabase.from('planned_payments').insert({ ...payload, is_done: false })
    setSaving(false)
    if (error) {
      setNotice({ type: 'error', title: '保存できませんでした', message: getUserErrorMessage(error, '支払い予定の保存に失敗しました'), onRetry: savePayment })
      return
    }
    closeForm()
    fetchAll()
  }

  async function applyToggle(payment) {
    const { error } = await supabase.from('planned_payments').update({ is_done: !payment.is_done }).eq('id', payment.id).eq('user_id', session.user.id)
    setCompletingIds(current => { const next = new Set(current); next.delete(payment.id); return next })
    if (error) setNotice({ type: 'error', title: '変更できませんでした', message: getUserErrorMessage(error) })
    else fetchAll()
  }

  // 済みにする時は、チェックが入って消えるアニメーションを見せてから実際に済みにする
  function toggleDone(payment) {
    if (!isOnline) { setNotice(offlineNotice('変更できません')); return }
    if (payment.is_done) { applyToggle(payment); return }
    setCompletingIds(current => new Set(current).add(payment.id))
    setTimeout(() => applyToggle(payment), 320)
  }

  function deletePayment(payment) {
    setDetail(null)
    setDialog({
      title: `「${payment.memo}」を削除しますか？`,
      message: 'この操作は取り消せません。',
      confirmLabel: '削除する', danger: true,
      onConfirm: () => doDeletePayment(payment),
    })
  }

  async function doDeletePayment(payment) {
    if (!isOnline) return setNotice(offlineNotice('削除できません'))
    const { error } = await supabase.from('planned_payments').delete().eq('id', payment.id).eq('user_id', session.user.id)
    if (error) setNotice({ type: 'error', title: '削除できませんでした', message: getUserErrorMessage(error) })
    else { closeForm(); fetchAll() }
  }

  const inputStyle = { width: '100%', padding: '11px 12px', border: `1px solid ${border}`, borderRadius: '12px', background: inputBg, color: ink, fontSize: '15px', boxSizing: 'border-box' }
  const labelStyle = { display: 'block', fontSize: '13px', color: muted, marginBottom: '6px' }
  const listStyle = { background: surface, border: `1px solid ${border}`, borderRadius: '16px', overflow: 'hidden' }
  const yen = value => `¥${Math.round(value).toLocaleString()}`
  const chip = active => ({ padding: '7px 12px', borderRadius: '999px', fontSize: '15px', cursor: 'pointer', border: `1px solid ${active ? accent : border}`, background: active ? accent : surface, color: active ? '#fff' : ink, fontWeight: active ? '700' : '400', display: 'inline-flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap', flexShrink: 0 })

  const activePayments = payments.filter(payment => !payment.is_done)
  const donePayments = payments.filter(payment => payment.is_done)
  const monthGroups = groupByPayMonth(activePayments, services)
  const totalActive = activePayments.reduce((sum, payment) => sum + Number(payment.amount), 0)
  const shownTotal = useCountUp(totalActive)
  // 入力中の内容から出す支払日（カードを選んだ時だけ見せる）
  const formPay = payInfo({ pay_method: form.payMethod, due_date: form.dueType === 'date' ? form.due_date : null, due_month: form.dueType === 'month' ? form.due_month : null }, services)

  // 画面の真ん中に出す小窓の外枠
  const modal = (onClose, children) => (
    <div style={{ position: 'fixed', inset: 0, zIndex: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)' }} />
      <div className="modal-in" style={{ position: 'relative', width: '100%', maxWidth: '420px', maxHeight: 'calc(100dvh - 32px - env(safe-area-inset-top) - env(safe-area-inset-bottom))', overflowY: 'auto', overscrollBehavior: 'contain', background: surface, color: ink, borderRadius: '20px', padding: '18px', boxShadow: '0 12px 32px rgba(0,0,0,0.22)', boxSizing: 'border-box' }}>
        {children}
      </div>
    </div>
  )

  const detailInfo = detail ? payInfo(detail, services) : null
  const detailRow = (label, value, color) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '10px 0', borderTop: `1px solid ${border}`, fontSize: '15px' }}>
      <span style={{ color: muted }}>{label}</span>
      <span style={{ fontWeight: '700', textAlign: 'right', color: color || ink }}>{value}</span>
    </div>
  )

  return (
    <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '80px' }}>
      {notice && <ActionNotice notice={notice} darkMode={dm} accent={accent} onClose={() => setNotice(null)} />}
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
      <SubPageHeader title="今後の支払い予定" onBack={() => navigate(backTo)} colors={{ accent, accentLight, border, ink }} />

      <div style={{ maxWidth: '700px', margin: '0 auto', padding: '14px 16px' }}>
        {/* メールから検出した候補（確認待ち）。確認して記録するまでは残高・明細に反映されない */}
        {triaged.review.length > 0 && (
          <div style={{ marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '0 4px 6px' }}>
              <span style={{ flex: 1, fontSize: '15px', fontWeight: '800' }}>メールから検出（{triaged.review.length}件）</span>
              {batchPlans.length >= 2 && (
                <button className="compact" onClick={askBatchRecord} style={{ flexShrink: 0, padding: '6px 12px', border: 'none', borderRadius: '999px', background: accent, color: '#fff', fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}>{batchPlans.length}件をまとめて記録</button>
              )}
            </div>
            <div style={listStyle}>
              {triaged.review.map(({ candidate, duplicate, possibleRecurring }, index) => {
                const status = candidateStatus(candidate, duplicate, possibleRecurring)
                const isBilling = candidate.kind === 'card_billing'
                return (
                  <div key={candidate.id} className="pressable" onClick={() => setEmailDetail({ candidate, status })} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 14px', borderTop: index > 0 ? `1px solid ${border}` : 'none', cursor: 'pointer' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '12px', fontWeight: '700', color: accent }}>
                        {CANDIDATE_KINDS[candidate.kind] || '利用'}{candidate.suspected_card_name && candidate.suspected_label ? `・${candidate.suspected_card_name}` : ''}
                      </div>
                      <div style={{ fontSize: '15px', fontWeight: '700', marginTop: '1px', overflowWrap: 'anywhere' }}>{candidateTitle(candidate)}</div>
                      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px', fontSize: '13px', color: muted, marginTop: '2px' }}>
                        <span>{candidateSummary(candidate)}</span>
                        {status && <span style={{ fontSize: '11px', fontWeight: '800', color: status.color, background: status.bg, padding: '2px 7px', borderRadius: '999px' }}>{status.short}</span>}
                      </div>
                    </div>
                    <button className="compact" onClick={event => { event.stopPropagation(); isBilling ? dismissEmailCandidate(candidate) : recordEmailCandidate(candidate) }} style={{ flexShrink: 0, padding: '8px 14px', border: 'none', borderRadius: '999px', background: accent, color: '#fff', fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}>{isBilling ? '確認した' : '記録する'}</button>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {paymentPlans.length > 0 && (
          <div style={{ marginBottom: '16px' }}>
            <div style={{ padding: '0 4px 6px', fontSize: '15px', fontWeight: '800' }}>引き落とし日が過ぎました</div>
            <div style={listStyle}>
              {paymentPlans.map((plan, index) => (
                <div key={plan.candidate.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 14px', borderTop: index > 0 ? `1px solid ${border}` : 'none' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '15px', fontWeight: '700' }}>{plan.cardName} {Number(plan.month.slice(5))}月分</div>
                    <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>{yen(plan.total)}・請求額のお知らせと一致</div>
                  </div>
                  <button className="compact" onClick={() => askCardPayment(plan)} style={{ flexShrink: 0, padding: '8px 14px', border: 'none', borderRadius: '999px', background: accent, color: '#fff', fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}>支払い済みにする</button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 請求額のお知らせがアプリ内の請求額と一致：照合済み（ずれたものだけ上の確認待ちに残る） */}
        {triaged.reconciled.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '0 4px 16px' }}>
            <span style={{ flex: 1, minWidth: 0, fontSize: '14px', fontWeight: '700', color: muted }}>
              カード請求額のお知らせ {triaged.reconciled.length}件は、アプリの記録と一致しています
            </span>
            <button className="compact" onClick={() => dismissRecurringCandidates(triaged.reconciled)} style={{ flexShrink: 0, padding: '6px 10px', border: `1px solid ${border}`, borderRadius: '999px', background: 'none', color: muted, fontSize: '13px', cursor: 'pointer' }}>消す</button>
          </div>
        )}

        {/* 定期支出と一致した候補：月初にまとめて記録している分なので、記録は不要（念のため残して、まとめて消せる） */}
        {triaged.recurring.length > 0 && (
          <div style={{ marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '0 4px 6px' }}>
              <button onClick={() => setShowRecurringCandidates(open => !open)} style={{ flex: 1, minWidth: 0, textAlign: 'left', border: 'none', background: 'none', color: muted, fontSize: '14px', fontWeight: '700', cursor: 'pointer', padding: 0 }}>
                定期支出と一致（記録不要・{triaged.recurring.length}件） {showRecurringCandidates ? '▲' : '▼'}
              </button>
              <button className="compact" onClick={() => dismissRecurringCandidates()} style={{ flexShrink: 0, padding: '6px 10px', border: `1px solid ${border}`, borderRadius: '999px', background: 'none', color: muted, fontSize: '13px', cursor: 'pointer' }}>まとめて消す</button>
            </div>
            {showRecurringCandidates && (
              <div style={listStyle}>
                {triaged.recurring.map(({ candidate, schedule, learned }, index) => (
                  <div key={candidate.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', borderTop: index > 0 ? `1px solid ${border}` : 'none' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '14px', fontWeight: '700', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[candidate.suspected_card_name, candidate.suspected_label].filter(Boolean).join('・') || candidate.raw_subject}</div>
                      <div style={{ fontSize: '12px', color: muted, marginTop: '2px' }}>{candidateSummary(candidate)}・{learned ? '定期支出として覚えた利用先' : `定期支出「${schedule.name}」`}</div>
                    </div>
                    {learned && <button className="compact" onClick={() => forgetMerchant(learned)} style={{ flexShrink: 0, padding: '6px 10px', border: `1px solid ${border}`, borderRadius: '999px', background: 'none', color: muted, fontSize: '13px', cursor: 'pointer' }}>覚えを解除</button>}
                    <button className="compact" onClick={() => recordEmailCandidate(candidate)} style={{ flexShrink: 0, padding: '6px 10px', border: `1px solid ${border}`, borderRadius: '999px', background: 'none', color: muted, fontSize: '13px', cursor: 'pointer' }}>記録する</button>
                    <button className="compact" onClick={() => dismissEmailCandidate(candidate)} style={{ flexShrink: 0, padding: '6px 10px', border: `1px solid ${border}`, borderRadius: '999px', background: 'none', color: muted, fontSize: '13px', cursor: 'pointer' }}>消す</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 合計と追加ボタンを1行に */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', margin: '0 2px 16px' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '13px', color: muted }}>これからの合計</div>
            <div style={{ fontSize: '26px', fontWeight: '800', color: accent, lineHeight: 1.2 }}>{yen(shownTotal)}</div>
          </div>
          <button className="pressable" onClick={startAdd} style={{ flexShrink: 0, padding: '11px 18px', border: 'none', borderRadius: '999px', background: accent, color: '#fff', fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}>＋ 追加</button>
        </div>

        {activePayments.length === 0 && (
          <div style={{ ...listStyle, textAlign: 'center', color: muted, fontSize: '15px', padding: '28px 14px' }}>まだ登録がありません</div>
        )}

        {/* 支払日の月ごと：見出しに月と合計 */}
        {monthGroups.map(group => (
          <div key={group.month} style={{ marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', padding: '0 4px 6px' }}>
              <span style={{ fontSize: '15px', fontWeight: '800' }}>{monthTitle(group.month)}</span>
              <span style={{ fontSize: '15px', fontWeight: '800' }}>{yen(group.total)}</span>
            </div>
            <div style={listStyle}>
              {group.items.map(({ payment, info }, index) => {
                const overdue = isOverdue(payment, today)
                const completing = completingIds.has(payment.id)
                return (
                  <div key={payment.id} className={completing ? 'payment-complete' : undefined}
                    style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 14px', borderTop: index > 0 ? `1px solid ${border}` : 'none' }}>
                    <button className="compact" onClick={() => toggleDone(payment)} aria-label="済みにする" style={{
                      width: '24px', height: '24px', minWidth: '24px', minHeight: '24px', flexShrink: 0, borderRadius: '50%',
                      border: completing ? 'none' : `2px solid ${border}`, background: completing ? accent : 'none',
                      color: '#fff', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                      transition: 'background 0.15s ease',
                    }}>{completing && <ListIcn type="check" size={13} color="#fff" />}</button>
                    <div className="pressable" onClick={() => setDetail(payment)} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '15px', fontWeight: '700', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{payment.memo}</span>
                          {info.card && <span aria-label="カード払い" style={{ display: 'inline-flex', flexShrink: 0 }}><AddIcn type={info.card.kind === 'deferred' ? 'box' : 'card'} size={15} color={info.card.color || muted} /></span>}
                        </span>
                        {/* カード払いは、右の日付が支払日なので、買う日を下に小さく出す */}
                        {info.card && (
                          <span style={{ display: 'block', fontSize: '13px', marginTop: '2px', color: danger, fontWeight: overdue ? '700' : '400' }}>
                            {payment.due_date ? shortDate(payment.due_date) : longDate(null, payment.due_month)}に買う
                          </span>
                        )}
                      </span>
                      <span style={{ fontSize: '13px', color: overdue && !info.card ? danger : muted, fontWeight: overdue && !info.card ? '700' : '400', flexShrink: 0 }}>
                        {info.date ? shortDate(info.date) : '月中'}
                      </span>
                      <span style={{ fontSize: '15px', fontWeight: '800', flexShrink: 0, minWidth: '72px', textAlign: 'right' }}>{yen(payment.amount)}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ))}

        {donePayments.length > 0 && (
          <>
            <button onClick={() => setShowDone(current => !current)} style={{ background: 'none', border: 'none', color: muted, fontSize: '13px', cursor: 'pointer', padding: '6px 2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <ListIcn type="check" size={13} color={muted} />済み（{donePayments.length}件）を{showDone ? '隠す' : '表示'}
            </button>
            {showDone && (
              <div style={{ ...listStyle, marginTop: '8px', opacity: 0.6 }}>
                {donePayments.map((payment, index) => (
                  <div key={payment.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 14px', borderTop: index > 0 ? `1px solid ${border}` : 'none' }}>
                    <button className="compact" onClick={() => toggleDone(payment)} aria-label="未完了に戻す" style={{
                      width: '24px', height: '24px', minWidth: '24px', minHeight: '24px', flexShrink: 0, borderRadius: '50%', border: 'none',
                      background: accent, color: '#fff', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}><ListIcn type="check" size={13} color="#fff" /></button>
                    <div style={{ flex: 1, minWidth: 0, textDecoration: 'line-through', cursor: 'pointer' }} onClick={() => startEdit(payment)}>
                      <span style={{ fontSize: '15px' }}>{payment.memo}</span> <span style={{ fontSize: '13px', color: muted }}>{yen(payment.amount)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* 行を押した時：くわしい内容と「記録する」 */}
      {detail && modal(() => setDetail(null), (
        <>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '12px' }}>
            <span style={{ flex: 1, minWidth: 0, fontSize: '17px', fontWeight: '800', overflowWrap: 'anywhere' }}>{detail.memo}</span>
            <span style={{ fontSize: '20px', fontWeight: '800', flexShrink: 0 }}>{yen(detail.amount)}</span>
          </div>
          {detailRow('買う日', longDate(detail.due_date, detail.due_month) + (isOverdue(detail, today) ? '（過ぎています）' : ''), danger)}
          {detailRow('支払日', longDate(detailInfo.date, detailInfo.month) + (detailInfo.card ? `（${detailInfo.card.name}）` : ''))}
          {!detailInfo.card && detail.pay_method && detailRow('支払い方法', methodLabel(detail.pay_method))}
          {detail.category && detailRow('カテゴリ', detail.category)}
          <button className="pressable" onClick={() => recordPlanned(detail)} style={{ width: '100%', marginTop: '14px', padding: '13px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}>記録する</button>
          <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
            <button className="pressable" onClick={() => startEdit(detail)} style={{ flex: 1, padding: '12px', border: `1px solid ${border}`, borderRadius: '12px', background: surface, color: ink, fontSize: '15px', cursor: 'pointer' }}>編集</button>
            <button className="pressable" onClick={() => deletePayment(detail)} style={{ flex: 1, padding: '12px', border: `1px solid ${border}`, borderRadius: '12px', background: surface, color: danger, fontSize: '15px', cursor: 'pointer' }}>削除</button>
          </div>
        </>
      ))}

      {/* メールから検出した候補の詳細（一覧では省略した内容を全部見せる） */}
      {emailDetail && (() => {
        const { candidate, status } = emailDetail
        const isBilling = candidate.kind === 'card_billing'
        const close = () => setEmailDetail(null)
        return modal(close, (
          <>
            <div style={{ fontSize: '12px', fontWeight: '700', color: accent }}>{CANDIDATE_KINDS[candidate.kind] || '利用'}</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '6px' }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: '17px', fontWeight: '800', overflowWrap: 'anywhere' }}>{candidateTitle(candidate)}</span>
              <span style={{ fontSize: '20px', fontWeight: '800', flexShrink: 0 }}>{candidate.suspected_amount ? yen(candidate.suspected_amount) : '金額なし'}</span>
            </div>
            {!candidate.suspected_amount && <div style={{ fontSize: '13px', color: muted, marginBottom: '6px' }}>このメールには金額が書かれていません。記録するときに入力してください。</div>}
            {status && <div style={{ fontSize: '13px', fontWeight: '700', color: status.color, background: status.bg, borderRadius: '10px', padding: '8px 10px', margin: '8px 0' }}>{status.full}</div>}
            {candidate.suspected_card_name && detailRow(candidate.kind.startsWith('bank') ? '銀行' : 'カード', candidate.suspected_card_name)}
            {candidate.suspected_label && detailRow('内容', candidate.suspected_label)}
            {candidate.suspected_date && detailRow(isBilling ? 'メールの日付' : '日付', longDate(candidate.suspected_date))}
            {candidate.due_date && detailRow('引き落とし日', longDate(candidate.due_date))}
            {candidate.raw_subject && detailRow('メールの件名', candidate.raw_subject)}
            {candidate.raw_body && (
              <details style={{ borderTop: `1px solid ${border}`, padding: '10px 0', fontSize: '14px' }}>
                <summary style={{ color: muted, cursor: 'pointer' }}>メール本文を見る</summary>
                <div style={{ marginTop: '8px', maxHeight: '180px', overflowY: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: muted, fontSize: '13px' }}>{candidate.raw_body.slice(0, 1500)}</div>
              </details>
            )}
            {learnedMerchantKey(candidate) && (
              <button className="pressable" onClick={() => { close(); learnMerchant(candidate) }} style={{ width: '100%', marginTop: '14px', padding: '11px', border: `1px solid ${accent}`, borderRadius: '12px', background: 'none', color: accent, fontSize: '14px', fontWeight: '700', cursor: 'pointer' }}>この利用先は定期支出にする（次から記録不要）</button>
            )}
            <button className="pressable" onClick={() => { close(); isBilling ? dismissEmailCandidate(candidate) : recordEmailCandidate(candidate) }} style={{ width: '100%', marginTop: '14px', padding: '13px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}>{isBilling ? '確認した' : '記録する'}</button>
            <button className="pressable" onClick={() => { close(); dismissEmailCandidate(candidate) }} style={{ width: '100%', marginTop: '8px', padding: '12px', border: `1px solid ${border}`, borderRadius: '12px', background: surface, color: muted, fontSize: '15px', cursor: 'pointer' }}>{isBilling ? '閉じる（無視）' : '無視する'}</button>
          </>
        ))
      })()}

      {/* 追加・編集 */}
      {showForm && modal(closeForm, (
        <>
          <div style={{ fontSize: '17px', fontWeight: '800', marginBottom: '14px' }}>{editId ? '支払い予定を編集' : '支払い予定を追加'}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '3fr 2fr', gap: '10px', marginBottom: '12px' }}>
            <div><label style={labelStyle}>何の支払い</label><input value={form.memo} onChange={e => updateForm('memo', e.target.value)} placeholder="例：美容院" style={inputStyle} /></div>
            <div><label style={labelStyle}>金額</label><input type="number" inputMode="numeric" value={form.amount} onChange={e => updateForm('amount', e.target.value)} placeholder="0" style={inputStyle} /></div>
          </div>
          <div style={{ marginBottom: '12px' }}>
            <label style={labelStyle}>カテゴリ</label>
            <div className="chip-scroll" style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
              {categories.map(category => (
                <button key={category.id || category.name} type="button" className="compact" data-selected={form.category === category.name} onClick={() => updateForm('category', category.name)} style={chip(form.category === category.name)}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: form.category === category.name ? '#fff' : category.color, flexShrink: 0 }} />{category.name}
                </button>
              ))}
            </div>
          </div>
          <div style={{ marginBottom: '12px' }}>
            <label style={labelStyle}>支払い方法</label>
            <div className="chip-scroll" style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
              {methodItems.map(item => {
                const active = form.payMethod === item.key
                return (
                  <button key={item.key} type="button" className="compact" data-selected={active} onClick={() => updateForm('payMethod', active ? '' : item.key)} style={chip(active)}>
                    {item.card ? <AddIcn type={item.card.kind === 'deferred' ? 'box' : 'card'} size={14} color={active ? '#fff' : (item.card.color || accent)} /> : item.icon}
                    {item.label}
                  </button>
                )
              })}
            </div>
          </div>
          <div style={{ marginBottom: '12px' }}>
            <label style={labelStyle}>買う日</label>
            <div style={{ display: 'flex', gap: '6px', marginBottom: '8px' }}>
              {[['date', '日付を決める'], ['month', '月だけ決める']].map(([type, label]) => (
                <button key={type} type="button" className="compact" data-selected={form.dueType === type} onClick={() => updateForm('dueType', type)} style={chip(form.dueType === type)}>{label}</button>
              ))}
            </div>
            {form.dueType === 'date'
              ? <input type="date" value={form.due_date} onChange={e => updateForm('due_date', e.target.value)} style={inputStyle} />
              : <input type="month" value={form.due_month} onChange={e => updateForm('due_month', e.target.value)} style={inputStyle} />}
          </div>
          {formPay.card && (
            <div key={formPay.date || formPay.month} className="pop-in" style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', borderRadius: '12px', background: accentLight, fontSize: '15px', marginBottom: '12px' }}>
              <AddIcn type="calendar" size={16} color={accent} />
              <span style={{ color: muted }}>支払日</span>
              <b style={{ marginLeft: 'auto' }}>{longDate(formPay.date, formPay.month)}</b>
            </div>
          )}
          <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
            <button onClick={closeForm} style={{ flex: 1, padding: '13px', border: `1px solid ${border}`, borderRadius: '12px', background: surface, color: muted, fontSize: '15px', cursor: 'pointer' }}>やめる</button>
            <button className="pressable" onClick={savePayment} disabled={saving} style={{ flex: 2, padding: '13px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '15px', cursor: 'pointer', fontWeight: '700' }}>{saving ? '保存中...' : '保存する'}</button>
          </div>
        </>
      ))}
    </div>
  )
}
