import { useEffect, useState, useRef, forwardRef, useImperativeHandle } from 'react'
import { findCategory } from '../lib/categoryLookup'
import { useNavigate, useLocation } from 'react-router-dom'
import { CatIcon, resolveCategoryIcon } from '../lib/catIcons'
import { readCache, supabase } from '../lib/supabaseOffline'
import { byManualOrder, byNewest } from '../lib/cachedOrder'
import { supabase as rawSupabase } from '../lib/supabase'
import { format, subMonths, addMonths } from 'date-fns'
import { ja } from 'date-fns/locale'
import { getReadableColors, getTheme } from '../lib/theme'
import { BackIcon, OptionList, SubPage } from '../components/FormPicker'
import AssetIcon from '../components/AssetIcon'
import ListIcn from '../components/ListIcn'
import ViewSwitch from '../components/ViewSwitch'
import { monthSavings } from '../lib/goalSavings'
import { fmtJST } from '../lib/utils'
import { spendAmount } from '../lib/advances'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'
import { getUserErrorMessage } from '../lib/userError'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { POINT_DISCOUNT_CATEGORY, isDiscountTx, signedCardAmount, withDiscountCategory } from '../lib/transactionDisplay'
import { offlineWriteError } from '../lib/offlinePolicy'
import { orderServices } from '../lib/paymentServices'
import AssetBadge from '../components/AssetBadge'
import AddIcn from '../components/AddIcn'

const LONG_PRESS_MS = 1100

// 横に並ぶチップの行：右にまだ続きがあるときだけ、右はしをうすく消して「続きがある」と見せる
function markChipScrollEnd(element) {
  if (!element) return
  element.dataset.more = element.scrollLeft + element.clientWidth < element.scrollWidth - 4 ? 'true' : 'false'
}
const LONG_PRESS_CANCEL_PX = 10

// タップで開き、長押しで削除する行。長押ししている間、左から赤いバーが右端まで
// 伸びていき、到達すると削除確認（onDelete）を呼ぶ。確認が出ない（オフライン等）・
// キャンセルされた場合は、親からref.reset()を呼んでもらって赤いバーを元に戻す
const LongPressRow = forwardRef(function LongPressRow({ children, onDelete, id, hint = false, disabled = false }, ref) {
  const rowRef = useRef(null)
  const fillRef = useRef(null)
  const timerRef = useRef(null)
  const rafRef = useRef(null)
  const startPos = useRef(null)
  const firedRef = useRef(false)

  function resetFill() {
    if (!fillRef.current) return
    fillRef.current.style.transition = 'width 0.15s ease-out'
    fillRef.current.style.width = '0%'
  }

  useImperativeHandle(ref, () => ({
    reset: () => { firedRef.current = false; resetFill() },
  }))

  function clearPress() {
    clearTimeout(timerRef.current)
    timerRef.current = null
    cancelAnimationFrame(rafRef.current)
    startPos.current = null
    if (!firedRef.current) resetFill()
  }

  function onPointerDown(e) {
    if (disabled) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    // 前回の長押しが途中で（テキスト選択などに奪われて）pointerup/cancelを受け取れず
    // 残っていることがあるので、新しく始める前に必ず止めておく
    clearTimeout(timerRef.current)
    cancelAnimationFrame(rafRef.current)
    firedRef.current = false
    startPos.current = { x: e.clientX, y: e.clientY }
    if (fillRef.current) {
      fillRef.current.style.transition = 'none'
      fillRef.current.style.width = '0%'
    }
    rafRef.current = requestAnimationFrame(() => {
      if (!fillRef.current) return
      fillRef.current.style.transition = `width ${LONG_PRESS_MS}ms linear`
      fillRef.current.style.width = '100%'
    })
    timerRef.current = setTimeout(() => {
      firedRef.current = true
      setTimeout(onDelete, 150)
    }, LONG_PRESS_MS)
  }
  function onPointerMove(e) {
    if (!startPos.current) return
    const dx = e.clientX - startPos.current.x
    const dy = e.clientY - startPos.current.y
    if (Math.hypot(dx, dy) > LONG_PRESS_CANCEL_PX) clearPress()
  }
  function onClickCapture(e) {
    if (firedRef.current) { e.preventDefault(); e.stopPropagation() }
  }

  return (
    <div id={id} style={{ position: 'relative', overflow: 'hidden' }}>
      {hint && <span aria-hidden="true" className="press-finger" />}
      <div ref={fillRef} aria-hidden="true" className={hint ? 'delete-demo' : undefined} style={{
        position: 'absolute', inset: 0, width: '0%', zIndex: 2, pointerEvents: 'none',
        background: 'linear-gradient(90deg, rgba(180,35,24,0.45), rgba(180,35,24,0.6))',
      }} />
      <div ref={rowRef}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove}
        onPointerUp={clearPress} onPointerCancel={clearPress} onPointerLeave={clearPress}
        onClickCapture={onClickCapture} onContextMenu={e => e.preventDefault()}
        style={{
          position: 'relative', zIndex: 1, touchAction: 'manipulation',
          userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none',
        }}>
        {children}
      </div>
    </div>
  )
})

const TYPE_OPTIONS = {
  income:   { key: 'income',   label: '収入',     color: '#34d399' },
  expense:  { key: 'expense',  label: '支出',     color: '#f87171' },
  saving:   { key: 'saving',   label: '貯金',     color: '#60a5fa' },
  credit:   { key: 'credit',   label: 'クレカ',   color: '#fb923c' },
  deferred: { key: 'deferred', label: '後払い',   color: '#c084fc' },
}

// 編集画面の上の切り替え（追加画面と同じ）。クレカ・後払いは「支出」の支払い方法でカードを選ぶ
const EDIT_MODES = [
  { key: 'expense', label: '支出' },
  { key: 'income', label: '収入' },
]
const CASH_AND_CARD_TYPES = ['income', 'expense', 'credit', 'deferred']

// 選んだチップ（色の背景）の上でも口座アイコンが見えるよう、白い台にのせる
function SelectedBadge({ active, children }) {
  if (!active) return children
  return <span style={{ display: 'inline-flex', background: '#fff', borderRadius: '6px', flexShrink: 0 }}>{children}</span>
}

// 支出・クレカ・後払いはどれも「現金/口座で払うか、カードで払うか」の違いなので、
// お互いに切り替えられる。収入だけは性質が違うので、収入⇄支出のみ。
function getEditableTypeOptions(originalType) {
  if (originalType === 'income') {
    return [TYPE_OPTIONS.income, TYPE_OPTIONS.expense]
  }
  if (originalType === 'expense') {
    return [TYPE_OPTIONS.income, TYPE_OPTIONS.expense, TYPE_OPTIONS.credit, TYPE_OPTIONS.deferred]
  }
  if (originalType === 'credit' || originalType === 'deferred') {
    return [TYPE_OPTIONS.expense, TYPE_OPTIONS.credit, TYPE_OPTIONS.deferred]
  }
  return [TYPE_OPTIONS[originalType] || TYPE_OPTIONS.expense]
}

const LIST_FILTERS = [
  { key: 'all', label: 'すべて' },
  { key: 'income', label: '収入' },
  { key: 'expense_group', label: '支出' },
  { key: 'saving', label: '貯金' },
  { key: 'credit_only', label: 'クレカ' },
  { key: 'card_group', label: 'カード・後払い' },
  { key: 'transfer', label: '振替' },
]

export default function List({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const location = useLocation()
  const highlightId = location.state?.highlightId || null
  const isOnline = useOnlineStatus()
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [currentDate, setCurrentDate] = useState(() => {
    const stateMonth = location.state?.month
    const saved = stateMonth || sessionStorage.getItem('listMonth')
    if (saved) {
      const [y, m] = saved.split('-').map(Number)
      return new Date(y, m - 1, 1)
    }
    return new Date()
  })
  const [transactions, setTransactions] = useState([])
  const [plannedPayments, setPlannedPayments] = useState([])
  // 「今月中の支払い予定（日付未定）」を畳んでいるか。閉じた状態はこの端末に保存する
  const [monthOnlyCollapsed, setMonthOnlyCollapsed] = useState(() => {
    try { return localStorage.getItem('listPlannedMonthOnlyCollapsed') === '1' } catch { return false }
  })
  function setMonthOnlyCollapsedPersist(collapsed) {
    setMonthOnlyCollapsed(collapsed)
    try { localStorage.setItem('listPlannedMonthOnlyCollapsed', collapsed ? '1' : '0') } catch { /* 保存できなくても動く */ }
  }
  const cacheShownRef = useRef(false)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [showSearch, setShowSearch] = useState(false)
  // 長押しで削除できることの案内（指のマークと赤いバーのお手本）
  const [deleteGuide] = useState(() => {
    try {
      // 明細画面を開いた最初の2回だけ見せる。一度でも削除したら、もう見せない
      const shown = Number(localStorage.getItem('deleteGuideShown') || 0)
      const show = localStorage.getItem('deleteGuideDone') !== '1' && Number(localStorage.getItem('deleteCount') || 0) < 1 && shown < 2
      if (show) localStorage.setItem('deleteGuideShown', String(shown + 1))
      return show
    } catch { return false }
  })
  // まとめて削除：選択中かどうかと、選んだ明細
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const toggleSelected = id => setSelectedIds(current => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })
  function exitSelectMode() {
    setSelectMode(false)
    setSelectedIds(new Set())
  }
  // 並び順（新しい順／古い順）。この端末で前に選んだものを使う
  const [sortOrder, setSortOrder] = useState(() => {
    try { return localStorage.getItem('listSortOrder') === 'asc' ? 'asc' : 'desc' } catch { return 'desc' }
  })
  function changeSortOrder(value) {
    setSortOrder(value)
    try { localStorage.setItem('listSortOrder', value) } catch { /* 保存できなくても表示は切り替える */ }
  }
  const [filterType, setFilterType] = useState(() => sessionStorage.getItem('listFilterType') || 'all')
  const [filterCategory, setFilterCategory] = useState(() => location.state?.filterCategory || '')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [categories, setCategories] = useState([])
  const [assets, setAssets] = useState([])
  const [paymentServices, setPaymentServices] = useState([])
  const [goals, setGoals] = useState([])
  const [editTx, setEditTx] = useState(null)
  const [editForm, setEditForm] = useState({})
  // 編集中に「支出⇄収入」を行き来したとき、それぞれで選んでいたカテゴリ・支払い方法を覚えておく
  const editModeMemory = useRef({})
  // 編集画面の「カテゴリ」「資産」「カード」は、選ぶ時だけ一覧を出す（普段は今の選択を1行で見せる）
  const [editPicker, setEditPicker] = useState(null)
  const [paymentAlertModal, setPaymentAlertModal] = useState(null)
  const [showHighlight, setShowHighlight] = useState(!!highlightId)
  const [pendingDelete, setPendingDelete] = useState(null)
  const [notice, setNotice] = useState(null)
  const [dialog, setDialog] = useState(null)
  // 削除確認を出している明細のid（閉じたとき、その行のLongPressRowをresetするために使う）
  const confirmTargetIdRef = useRef(null)
  // tx.id -> LongPressRowのref。確認が出ない/キャンセルされた時に赤いバーを戻すのに使う
  const rowRefs = useRef({})

  function notify(message) {
    setNotice({ type: 'error', title: '入力を確認してください', message })
  }
  const [editSaving, setEditSaving] = useState(false)
  const pendingDeleteRef = useRef(null)
  const scrolledRef = useRef(false)

  const { dm, accentLight, bg, surface, ink, border, inputBg } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)

  // 絞り込み・明細の詳細は別の画面で開く（履歴に積むので「戻る」で一覧へ戻れる）
  const listSub = location.state?.listSub || null
  const listScrollRef = useRef(0)
  function openListSub(kind, txId = null) {
    if (!listSub) listScrollRef.current = window.scrollY
    navigate('/list', { state: { ...location.state, listSub: kind, listTxId: txId } })
  }
  function closeListSub() { navigate(-1) }
  useEffect(() => {
    window.scrollTo(0, listSub ? 0 : listScrollRef.current)
  }, [listSub])

  const monthKey = format(currentDate, 'yyyy-MM')
  const today = format(new Date(), 'yyyy-MM-dd')

  useEffect(() => {
    sessionStorage.setItem('listMonth', monthKey)
    return () => sessionStorage.removeItem('listMonth')
  }, [monthKey])

  useEffect(() => {
    sessionStorage.setItem('listFilterType', filterType)
    return () => sessionStorage.removeItem('listFilterType')
  }, [filterType])

  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  useEffect(() => { fetchData() }, [currentDate])
  // 下に引っ張って更新
  useEffect(() => {
    const handler = () => fetchData({ quiet: true })
    window.addEventListener('app-refresh', handler)
    return () => window.removeEventListener('app-refresh', handler)
  }, [currentDate])

  useEffect(() => {
    if (!highlightId || loading || scrolledRef.current) return
    const el = document.getElementById(`tx-${highlightId}`)
    if (!el) return
    scrolledRef.current = true
    setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150)
    setTimeout(() => setShowHighlight(false), 2200)
  }, [loading, highlightId])

  async function fetchData({ quiet = false } = {}) {
    let shown = false
    // 開いた直後は前回の内容をすぐ出し、最新の内容はこのあと読み込んで入れ替える
    if (!cacheShownRef.current) {
      cacheShownRef.current = true
      const [cTx, cCat, cAsset, cGoals] = await Promise.all(['transactions', 'categories', 'assets', 'goals'].map(table => readCache(table, session.user.id)))
      if (cTx) {
        setTransactions(byNewest(cTx).filter(t => t.date?.startsWith(monthKey)))
        shown = true
      }
      if (cCat) setCategories(cCat)
      if (cAsset) setAssets(byManualOrder(cAsset))
      if (cGoals) setGoals(cGoals)
      if (shown) setLoading(false)
    }
    if (!quiet && !shown) setLoading(true)
    const [{ data: txData }, { data: catData }, { data: assetData }, { data: goalData }, { data: plannedData }, { data: psData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id).order('date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('categories').select('*').eq('user_id', session.user.id),
      supabase.from('assets').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at'),
      supabase.from('goals').select('id,label,asset_id').eq('user_id', session.user.id),
      supabase.from('planned_payments').select('*').eq('user_id', session.user.id).eq('is_done', false),
      supabase.from('payment_services').select('*').eq('user_id', session.user.id),
    ])
    if (txData) setTransactions(txData.filter(t => t.date?.startsWith(monthKey)))
    if (catData) setCategories(catData)
    if (assetData) setAssets(assetData)
    if (goalData) setGoals(goalData)
    if (plannedData) setPlannedPayments(plannedData.filter(p => p.due_date?.startsWith(monthKey) || p.due_month === monthKey))
    if (psData) setPaymentServices(orderServices(psData))
    setLoading(false)
  }

  async function commitDelete(item) {
    if (!item) return
    clearTimeout(item.timer)
    pendingDeleteRef.current = null
    setPendingDelete(null)
    const { error } = await supabase.rpc('delete_transaction_with_advance', {
      p_transaction_id: item.tx.id,
      p_skip_recurring_rollback: !!item.skipRecurringRollback,
    })
    if (error) {
      setTransactions(prev => [...prev, item.tx].sort((a, b) =>
        b.date.localeCompare(a.date) || (b.created_at || '').localeCompare(a.created_at || '')
      ))
      setNotice({
        type: 'error', title: '削除できませんでした',
        message: getUserErrorMessage(error, '明細の削除に失敗しました'),
        onRetry: () => handleDelete(item.tx.id),
      })
      return
    }
    await fetchData()
  }

  // 「今後の支払い予定」の薄い予定を押して、内容を埋めた追加画面に移動する（保存できたら向こうを済みにする）
  function recordPlanned(payment) {
    // 月だけ指定で、見ている月が今月なら今日の日付、別の月ならその月の1日を初期値にする
    const fallbackDate = today.startsWith(monthKey) ? today : `${monthKey}-01`
    navigate('/add', {
      state: {
        month: payment.due_date || fallbackDate,
        plannedPaymentId: payment.id, prefillMemo: payment.memo,
        prefillAmount: payment.amount, prefillCategory: payment.category,
      },
    })
  }

  // 同じ内容（種類・カテゴリ・支払い方法・メモ・金額）で追加画面を開く。日付は今日
  function copyTransaction(t) {
    const isCard = t.type === 'credit' || t.type === 'deferred' || t.is_credit
    navigate('/add', {
      state: {
        prefillType: t.type === 'income' ? 'income' : 'expense',
        prefillAmount: Math.abs(t.amount), prefillMemo: t.memo || '', prefillCategory: t.category,
        prefillPayMethod: isCard ? (t.credit_card ? `c:${t.credit_card}` : null) : (t.asset_id ? `a:${t.asset_id}` : null),
      },
    })
  }

  async function handleDelete(id) {
    const tx = transactions.find(t => t.id === id)
    if (!tx) { rowRefs.current[id]?.reset(); return }
    if (!isOnline) {
      const { message } = offlineWriteError('transactions')
      setNotice({ type: 'error', title: '削除できませんでした', message })
      rowRefs.current[id]?.reset()
      return
    }
    confirmTargetIdRef.current = id
    // 相手から受け取り済みの立替がある明細は、受け取りも取り消されることを先に確認する
    if (Number(tx.advance_amount) > 0) {
      const { data: receipts } = await rawSupabase.from('advance_receipts').select('amount, asset_id').eq('transaction_id', id)
      if (receipts?.length) {
        const total = receipts.reduce((sum, receipt) => sum + (Number(receipt.amount) || 0), 0)
        const places = [...new Set(receipts.map(receipt => assets.find(asset => asset.id === receipt.asset_id)?.name).filter(Boolean))]
        setDialog({
          title: '受け取り済みの立替も取り消しますか？',
          message: `この明細には、相手から受け取り済みの ¥${total.toLocaleString()} があります。削除すると、その受け取りも取り消され、${places.length ? places.join('・') + 'の' : '受け取り先の'}残高が ¥${total.toLocaleString()} 減ります。`,
          confirmLabel: '削除する', danger: true,
          onConfirm: () => startDelete(tx),
        })
        return
      }
    }
    // 定期支出が自動記録した明細は、消し方によって次回また記録されるかが変わるので先に確認する。
    // ただし「もう一度記録される」のは、その定期支出の中で一番新しい月を消した時だけ
    // （last_paid_monthは一番新しい月までしか巻き戻らないため）。それ以外の月は普通に消えるだけ。
    if (tx.is_recurring && tx.recurring_schedule_id) {
      const { data: latest } = await rawSupabase.from('transactions')
        .select('date').eq('recurring_schedule_id', tx.recurring_schedule_id)
        .order('date', { ascending: false }).limit(1).maybeSingle()
      if (latest?.date === tx.date) {
        setDialog({
          title: '定期支出の明細を削除します',
          message: 'このまま削除すると、アプリを開き直した時に同じ月の分がもう一度自動で記録されます。今月はこの支出自体を無しにしたい場合は「今月はスキップ」を選んでください。',
          confirmLabel: '削除する（また記録される）',
          secondaryLabel: '今月はスキップする（記録しない）',
          cancelLabel: 'キャンセル',
          onConfirm: () => startDelete(tx, false),
          onSecondary: () => startDelete(tx, true),
        })
        return
      }
    }
    confirmTargetIdRef.current = null
    startDelete(tx)
  }

  async function startDelete(tx, skipRecurringRollback = false) {
    try { localStorage.setItem('deleteCount', String(Number(localStorage.getItem('deleteCount') || 0) + 1)) } catch { /* 数えられなくても削除はする */ }
    const id = tx.id
    if (pendingDeleteRef.current) await commitDelete(pendingDeleteRef.current)
    setTransactions(prev => prev.filter(t => t.id !== id))
    const item = { tx, skipRecurringRollback, timer: null }
    item.timer = setTimeout(() => commitDelete(item), 5000)
    pendingDeleteRef.current = item
    setPendingDelete(item)
  }

  function confirmBulkDelete() {
    if (!isOnline) {
      const { message } = offlineWriteError('transactions')
      setNotice({ type: 'error', title: '削除できませんでした', message })
      return
    }
    const targets = transactions.filter(t => selectedIds.has(t.id))
    if (targets.length === 0) return
    const recurringCount = targets.filter(t => t.is_recurring).length
    setDialog({
      title: `${targets.length}件を削除しますか？`,
      message: `口座の残高も自動で元に戻ります。${recurringCount > 0 ? `\nサブスクの自動記録 ${recurringCount}件は、アプリを開き直すとまた記録されることがあります。` : ''}`,
      confirmLabel: '削除する', danger: true,
      onConfirm: () => runBulkDelete(targets),
    })
  }

  async function runBulkDelete(targets) {
    if (pendingDeleteRef.current) await commitDelete(pendingDeleteRef.current)
    let failed = 0
    for (const tx of targets) {
      const { error } = await supabase.rpc('delete_transaction_with_advance', { p_transaction_id: tx.id, p_skip_recurring_rollback: false })
      if (error) failed += 1
    }
    exitSelectMode()
    setNotice(failed > 0
      ? { type: 'error', title: `${failed}件を削除できませんでした`, message: '通信状態を確かめて、もう一度お試しください' }
      : { type: 'success', title: `${targets.length}件を削除しました` })
    await fetchData()
  }

  function undoDelete() {
    const item = pendingDeleteRef.current
    if (!item) return
    clearTimeout(item.timer)
    pendingDeleteRef.current = null
    setPendingDelete(null)
    setTransactions(prev => [...prev, item.tx].sort((a, b) =>
      b.date.localeCompare(a.date) || (b.created_at || '').localeCompare(a.created_at || '')
    ))
  }

  async function handleTogglePaid(t) {
    if (!isOnline) {
      const { message } = offlineWriteError('transactions')
      setNotice({ type: 'error', title: '支払い状態を変更できませんでした', message })
      return
    }
    let error
    if (!t.is_paid) {
      if (t.amount < 0) {
        setNotice({ type: 'error', title: '単独では支払えません', message: '減額・返金は「一括支払い」でまとめて精算してください' })
        return
      }
      const { data: cards } = await supabase.from('credit_cards').select('*').eq('user_id', session.user.id)
      const card = (cards || []).find(c => c.name === t.credit_card)
      const billingAssetId = t.asset_id || card?.billing_asset_id || null
      if (!billingAssetId) { setPaymentAlertModal({ memo: t.memo || t.category, date: t.date }); return }
      ;({ error } = await supabase.rpc('process_card_payment', {
        p_asset_id: billingAssetId, p_transaction_ids: [t.id],
        p_date: new Date().toISOString().slice(0, 10),
      }))
    } else {
      ;({ error } = await supabase.rpc('undo_card_payment', { p_transaction_id: t.id }))
    }
    if (error) {
      setNotice({
        type: 'error', title: '支払い状態を変更できませんでした',
        message: getUserErrorMessage(error, '支払い状態の変更に失敗しました'),
        onRetry: () => handleTogglePaid(t),
      })
      return
    }
    fetchData()
  }

  function openEdit(t) {
    if (t.type === 'saving' && t.saving_mode) {
      setNotice({
        type: 'error', title: 'この貯金は編集できません',
        message: '貯金の記録は編集できません。削除して記録し直してください',
      })
      return
    }
    setEditTx(t)
    editModeMemory.current = {}
    setEditForm({
      type: t.type,
      amount: String(Math.abs(t.amount)),
      isDiscount: isDiscountTx(t),
      date: t.date,
      memo: t.memo || '',
      category: t.category || '',
      asset_id: t.asset_id || '',
      credit_card: t.credit_card || '',
      billing_month: t.billing_month || format(addMonths(new Date(t.date), 1), 'yyyy-MM'),
    })
    setEditPicker(null)
  }

  // 編集画面の「カテゴリ」「資産」「カード・後払いサービス」の一覧をその場で切り替える
  function editPickerOptions(kind) {
    if (kind === 'category') {
      return getEditCats().map(c => ({ key: c.name, label: c.name, icon: <span style={{ width: '12px', height: '12px', borderRadius: '50%', background: c.color, display: 'inline-block' }} /> }))
    }
    if (kind === 'asset') {
      const isCard = ['credit', 'deferred'].includes(editForm.type)
      const list = isCard ? assets.filter(a => a.type !== 'credit') : assets
      return [{ key: '', label: '未設定' }, ...list.map(a => ({ key: a.id, label: a.name, icon: <AssetIcon type={a.type} size={16} color={ink} /> }))]
    }
    if (kind === 'card') {
      return paymentServices.map(s => ({ key: s.name, label: s.name, sub: s.kind === 'credit_card' ? 'クレカ' : '後払い' }))
    }
    if (kind === 'payment') {
      return [
        { key: 'a:', label: '未選択', description: '残高を変えずに記録します' },
        ...editPaymentItems().map(item => item.asset
          ? { key: item.key, label: item.asset.name, sub: `¥${(Number(item.asset.balance) || 0).toLocaleString()}`, icon: <AssetBadge asset={item.asset} size={28} /> }
          : { key: item.key, label: item.service.name, description: item.service.kind === 'credit_card' ? 'クレカ' : '後払い', icon: <AddIcn type={item.service.kind === 'credit_card' ? 'card' : 'box'} size={16} color={item.service.color || accent} /> }),
      ]
    }
    if (kind === 'billingAsset') {
      return assets.filter(a => a.type !== 'credit').map(a => ({ key: a.id, label: a.name, icon: <AssetBadge asset={a} size={28} /> }))
    }
    return []
  }
  function editPickerSelect(kind, key) {
    if (kind === 'category') setEditForm(f => ({ ...f, category: key }))
    else if (kind === 'asset') setEditForm(f => ({ ...f, asset_id: key }))
    else if (kind === 'card') {
      const service = paymentServices.find(s => s.name === key)
      setEditForm(f => ({ ...f, credit_card: key, type: service?.kind === 'credit_card' ? 'credit' : 'deferred' }))
    }
    else if (kind === 'payment') choosePayment(key, { toggle: false })
    else if (kind === 'billingAsset') setEditForm(f => ({ ...f, asset_id: key }))
    setEditPicker(null)
  }

  // ── 編集画面の「支出・収入」と「支払い方法」（追加画面と同じ形） ──
  const editMode = editForm.type === 'income' ? 'income' : 'expense'
  const editIsCard = ['credit', 'deferred'].includes(editForm.type)
  const editPaymentKey = editIsCard ? `c:${editForm.credit_card}` : editForm.asset_id ? `a:${editForm.asset_id}` : ''
  // この月の明細でよく使った順（同じ回数なら元の並び）
  function editUsageOrder(keyOf, mode = editMode) {
    const counts = {}
    for (const t of transactions) {
      const kind = t.type === 'income' ? 'income' : ['expense', 'credit', 'deferred'].includes(t.type) ? 'expense' : null
      if (kind !== mode || t.is_recurring || t.goal_id) continue
      for (const key of keyOf(t)) counts[key] = (counts[key] || 0) + 1
    }
    return { counts, sort: (items, key) => items.map((item, index) => ({ item, index, n: counts[key(item)] || 0 }))
      .sort((a, b) => b.n - a.n || a.index - b.index).map(entry => entry.item) }
  }
  function editPaymentItems(mode = editMode) {
    const { sort } = editUsageOrder(t => (['credit', 'deferred'].includes(t.type) ? [`c:${t.credit_card}`] : t.asset_id ? [`a:${t.asset_id}`] : []), mode)
    return sort([
      ...assets.filter(a => a.type !== 'credit').map(asset => ({ key: `a:${asset.id}`, asset, label: asset.name, color: asset.color })),
      ...(mode === 'expense' ? paymentServices.map(service => ({ key: `c:${service.name}`, service, label: service.name, color: service.color })) : []),
    ], item => item.key)
  }
  function changeEditMode(next) {
    if (next === editMode) return
    // 今の選択を覚えておき、戻ってきたらそのまま戻す
    const { type, category, asset_id, credit_card, billing_month, isDiscount } = editForm
    editModeMemory.current[editMode] = { type, category, asset_id, credit_card, billing_month, isDiscount }
    const saved = editModeMemory.current[next]
    if (saved) {
      setEditForm(f => ({ ...f, ...saved }))
      return
    }
    // 初めて切り替えたときは、追加画面と同じく「よく使う順」の一番左を選ぶ。
    // 口座で払っていたならその口座のまま（収入にはカードがないので、カードだったら一番左の口座）
    const firstCategory = editCatsFor(next)[0]?.name || ''
    const keepAsset = !editIsCard && editForm.asset_id
    const firstAsset = editPaymentItems(next).find(item => item.asset)?.asset.id || ''
    setEditForm(f => ({ ...f, type: next, category: firstCategory, asset_id: keepAsset ? f.asset_id : firstAsset, credit_card: '', isDiscount: false }))
  }
  // 口座を選ぶ＝現金・口座の支出/収入、カードを選ぶ＝クレカ・後払い。
  // 横1列のチップはもう一度押すと選択を外す（一覧から選んだときは外さない）
  function choosePayment(key, { toggle = true } = {}) {
    if (key === editPaymentKey && !toggle) return
    const resetDiscountCategory = (currentCategory, nextMode) => {
      if (currentCategory !== POINT_DISCOUNT_CATEGORY) return currentCategory
      const list = editCatsFor(nextMode)
      return list.some(c => c.name === POINT_DISCOUNT_CATEGORY) ? currentCategory : (list[0]?.name || '')
    }
    if (!key || key === 'a:' || key === editPaymentKey) {
      setEditForm(f => ({ ...f, type: editMode, asset_id: '', credit_card: '', isDiscount: false, category: resetDiscountCategory(f.category, editMode) }))
      return
    }
    if (key.startsWith('a:')) {
      setEditForm(f => ({ ...f, type: editMode, asset_id: key.slice(2), credit_card: '', isDiscount: false, category: resetDiscountCategory(f.category, editMode) }))
      return
    }
    const service = paymentServices.find(s => s.name === key.slice(2))
    if (!service) return
    setEditForm(f => ({
      ...f,
      type: service.kind === 'credit_card' ? 'credit' : 'deferred',
      credit_card: service.name,
      // 引き落とし先はカードの設定から。設定がなければ下で選んでもらう
      asset_id: service.billing_asset_id || (['credit', 'deferred'].includes(f.type) ? f.asset_id : ''),
      billing_month: f.billing_month || format(addMonths(new Date(f.date), 1), 'yyyy-MM'),
    }))
  }

  function exportCSV() {
    const typeLabel = { income: '収入', expense: '支出', saving: '貯金', credit: 'クレカ', deferred: '後払い', payment: 'クレカ支払い', transfer_out: '振替出', transfer_in: '振替入' }
    const headers = ['日付', '種別', 'カテゴリ', 'メモ', '金額（円）', '資産']
    const rows = filtered.map(t => {
      const asset = assets.find(a => a.id === t.asset_id)
      return [
        t.date,
        typeLabel[t.type] || t.type,
        t.category || '',
        t.memo || '',
        (t.type === 'income' || t.type === 'adjustment') ? t.amount : -t.amount,
        asset ? asset.name : '',
      ]
    })
    const csv = [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `家計簿_${monthKey}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function handleEditSave() {
    if (editSaving) return
    const absAmount = parseInt(editForm.amount, 10)
    if (!absAmount || absAmount <= 0) return notify('金額を入力してください')
    if (['credit', 'deferred'].includes(editForm.type) && !editForm.credit_card) return notify('カード・後払いサービスを選択してください')
    if (!isOnline) {
      const { message } = offlineWriteError('transactions')
      setNotice({ type: 'error', title: '変更を保存できませんでした', message })
      return
    }
    setEditSaving(true)
    const isCardType = ['credit', 'deferred'].includes(editForm.type)
    const newAmount = signedCardAmount(absAmount, { isCard: isCardType, isDiscount: editForm.isDiscount })
    const newCategory = isCardType && editForm.isDiscount ? (editForm.category || POINT_DISCOUNT_CATEGORY) : editForm.category
    const { error } = await supabase.rpc('update_transaction_with_balance', {
      p_transaction_id: editTx.id, p_type: editForm.type, p_amount: newAmount,
      p_date: editForm.date, p_memo: editForm.memo, p_category: newCategory,
      p_asset_id: editForm.asset_id || null, p_receipt_url: editTx.receipt_url || null,
      p_credit_card: isCardType ? editForm.credit_card : null,
      p_billing_month: isCardType ? editForm.billing_month : null,
    })
    if (error) {
      setNotice({
        type: 'error', title: '変更を保存できませんでした',
        message: getUserErrorMessage(error, '明細の更新に失敗しました'),
        onRetry: handleEditSave,
      })
      setEditSaving(false)
      return
    }
    setEditSaving(false)
    setEditTx(null)
    fetchData()
  }

  function getCatColor(name) {
    return findCategory(categories, name)?.color || '#9a918a'
  }

  function getEditCats() {
    if (!editTx) return []
    const base = CASH_AND_CARD_TYPES.includes(editTx.type)
      ? editCatsFor(editMode)
      : categories.filter(c => c.type === ({ income: 'income', expense: 'expense', saving: 'saving', credit: 'expense', deferred: 'expense' }[editForm.type] || 'expense'))
    return withDiscountCategory(base, {
      includePointCategory: editIsCard && editForm.isDiscount,
      selectedCategory: editForm.category,
      color: dm ? '#4ade80' : '#15803d',
    })
  }
  // 支出・収入それぞれのカテゴリを、よく使った順に
  function editCatsFor(mode) {
    const list = categories.filter(c => c.type === mode)
    return editUsageOrder(t => (t.category ? [t.category] : []), mode).sort(list, c => c.name)
  }

  const isTransfer = (type) => type === 'transfer_out' || type === 'transfer_in'

  const filtered = transactions.filter(t => {
    if (t.type === 'transfer_in') return false
    const query = search.trim().toLocaleLowerCase('ja')
    const assetName = assets.find(a => a.id === t.asset_id)?.name || ''
    const sourceAssetName = assets.find(a => a.id === t.source_asset_id)?.name || ''
    const goalName = goals.find(g => g.id === t.goal_id)?.label || ''
    const searchable = [t.memo, t.category, assetName, sourceAssetName, goalName, t.credit_card, t.amount]
      .filter(value => value !== null && value !== undefined)
      .join(' ')
      .toLocaleLowerCase('ja')
    const matchSearch = query === '' || searchable.includes(query)
    const typeGroups = {
      expense_group: ['expense', 'credit', 'deferred'],
      card_group: ['credit', 'deferred', 'payment'],
      credit_only: ['credit'],
      transfer: ['transfer_out', 'transfer_in'],
    }
    const matchType = filterType === 'all'
      || (typeGroups[filterType]?.includes(t.type) ?? t.type === filterType)
    const matchCategory = !filterCategory || t.category === filterCategory
    const matchDateFrom = !dateFrom || t.date >= dateFrom
    const matchDateTo = !dateTo || t.date <= dateTo
    return matchSearch && matchType && matchCategory && matchDateFrom && matchDateTo
  })

  const grouped = filtered.reduce((acc, t) => {
    const key = t.date
    if (!acc[key]) acc[key] = []
    acc[key].push(t)
    return acc
  }, {})
  if (sortOrder === 'asc') Object.values(grouped).forEach(items => items.reverse())

  // 「今後の支払い予定」も、絞り込みをしていない時だけ薄く表示する（日付指定はその日、月だけ指定は月のまとめ）
  const noFilterActive = search.trim() === '' && filterType === 'all' && !filterCategory && !dateFrom && !dateTo
  const plannedByDate = {}
  const plannedMonthOnly = []
  if (noFilterActive) {
    plannedPayments.forEach(p => {
      if (p.due_date) {
        if (!plannedByDate[p.due_date]) plannedByDate[p.due_date] = []
        plannedByDate[p.due_date].push(p)
      } else if (p.due_month) {
        plannedMonthOnly.push(p)
      }
    })
  }

  const sortedDates = [...new Set([...Object.keys(grouped), ...Object.keys(plannedByDate)])]
    .sort((a, b) => (sortOrder === 'asc' ? a.localeCompare(b) : b.localeCompare(a)))

  // 今月の収入・支出・貯金（ホームと同じ数え方）
  const monthIncome = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const monthExpense = transactions.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + spendAmount(t), 0)
  const monthSaving = monthSavings(transactions, goals)


  const inputStyle = {
    width: '100%', padding: '9px 12px', border: `1px solid ${border}`,
    borderRadius: '12px', fontSize: '15px', background: inputBg, color: ink,
    outline: 'none', boxSizing: 'border-box',
  }
  const pickerColors = { accent, accentLight, surface, border, ink, muted, danger }

  const chipStyle = (active, color = accent) => ({
    flexShrink: 0, padding: '6px 12px', borderRadius: '999px', fontSize: '15px', cursor: 'pointer', whiteSpace: 'nowrap',
    display: 'inline-flex', alignItems: 'center', gap: '5px',
    border: `1px solid ${active ? color : border}`, background: active ? color : surface,
    color: active ? '#fff' : ink, fontWeight: active ? '700' : '400',
  })
  // 横1列・左右スワイプで選べるチップの行。入りきらない時だけ「一覧」で全部見られる
  const chipRow = (label, chips, onMore) => (
    <div style={{ marginBottom: '14px' }}>
      <div style={{ fontSize: '15px', color: muted, marginBottom: '5px' }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <div className="chip-scroll" ref={markChipScrollEnd} onScroll={event => markChipScrollEnd(event.currentTarget)} style={{
          flex: 1, minWidth: 0, display: 'flex', gap: '6px', overflowX: 'auto', padding: '1px 0 2px', scrollbarWidth: 'none',
        }}>{chips}</div>
        <button className="compact" onClick={onMore} style={{ flexShrink: 0, padding: '6px 8px', borderRadius: '999px', fontSize: '13px', cursor: 'pointer', border: 'none', background: 'none', color: accent, fontWeight: '700' }}>一覧 ›</button>
      </div>
    </div>
  )

  useEffect(() => {
    if (!editTx) return
    document.querySelectorAll('.chip-scroll [data-selected="true"]').forEach(el => el.scrollIntoView({ inline: 'nearest', block: 'nearest' }))
    document.querySelectorAll('.chip-scroll').forEach(markChipScrollEnd)
  })

  function getCatIcon(name) {
    return resolveCategoryIcon(name, findCategory(categories, name)?.icon)
  }

  function getBalanceImpact(t) {
    const destination = assets.find(a => a.id === t.asset_id)?.name
    const source = assets.find(a => a.id === t.source_asset_id)?.name
    if (t.type === 'saving' && t.saving_mode === 'transfer') {
      // 引き出し（マイナス金額）は、貯金のある口座から戻し先へ
      if (t.amount < 0) return `${destination || '貯蓄口座'} → ${source || '戻し先'}`
      return `${source || '元口座'} → ${destination || '貯蓄口座'}`
    }
    if (t.type === 'saving' && t.saving_mode === 'direct') {
      return `${destination || '貯蓄口座'} ＋¥${t.amount.toLocaleString()}`
    }
    if (!t.asset_id) return '口座残高への反映なし'
    if (t.type === 'adjustment') return `残高 ${t.amount > 0 ? '＋' : '−'}¥${Math.abs(t.amount).toLocaleString()}（実際の残高に合わせた差額）`
    if (t.type === 'income') return `残高 ＋¥${t.amount.toLocaleString()}`
    if (t.type === 'expense' || t.type === 'payment') return `残高 −¥${t.amount.toLocaleString()}`
    if (t.type === 'credit' || t.type === 'deferred') return t.is_paid ? '支払い済み' : '支払い時に残高へ反映'
    if (isTransfer(t.type)) return '振替元・振替先に反映'
    return '口座残高への反映なし'
  }

  function getTypeBadge(t) {
    const types = {
      income: ['収入', dm ? '#4ade80' : '#15803d'],
      expense: ['支出', dm ? '#f87171' : '#b42318'],
      saving: ['貯金', accent],
      credit: ['クレカ', dm ? '#fb923c' : '#ea580c'],
      deferred: ['後払い', dm ? '#c084fc' : '#9333ea'],
      payment: ['引き落とし', dm ? '#4ade80' : '#15803d'],
      adjustment: ['残高調整', muted],
      transfer_out: ['振替', muted],
      transfer_in: ['振替', muted],
    }
    return types[t.type] || [t.type, muted]
  }

  const toolButton = active => ({ padding: '5px 12px', borderRadius: '999px', border: `1px solid ${active ? accent : border}`, background: active ? accent : surface, color: active ? '#fff' : ink, fontSize: '13px', fontWeight: '700', cursor: 'pointer' })
  const filtersActive = filterType !== 'all' || !!filterCategory || !!dateFrom || !!dateTo
  const activeFilterLabel = LIST_FILTERS.find(item => item.key === filterType)?.label || ''
  const filterChipStyle = { padding: '4px 11px', borderRadius: '999px', fontSize: '15px', cursor: 'pointer', border: `1px solid ${accent}`, background: accentLight, color: accent }


  // 一覧の2行目
  function rowSummary(t) {
    const [typeLabel] = getTypeBadge(t)
    if (isTransfer(t.type)) return '振替'
    if (t.type === 'payment' || t.type === 'saving' || t.type === 'adjustment') return [typeLabel, getBalanceImpact(t)].join(' · ')
    const isCard = t.is_credit || t.type === 'credit' || t.type === 'deferred'
    const method = isCard ? t.credit_card : assets.find(a => a.id === t.asset_id)?.name
    const title = t.memo || t.category
    return [
      title === t.category ? '' : t.category,
      method,
      t.advance_amount > 0 ? `立替 ¥${t.advance_amount.toLocaleString()}` : '',
    ].filter(Boolean).join(' · ')
  }

  const pageColors = { accent, accentLight, surface, border, ink, muted, danger }
  const subPageContent = (() => {
    if (listSub === 'filter') {
      const dateInput = { flex: 1, minWidth: 0, padding: '10px 8px', border: `1px solid ${border}`, borderRadius: '12px', fontSize: '15px', background: inputBg, color: ink, boxSizing: 'border-box' }
      return (
        <SubPage title="絞り込み" onBack={closeListSub} colors={pageColors}>
          <div style={{ fontSize: '15px', color: muted, margin: '0 2px 8px' }}>種類</div>
          <OptionList options={LIST_FILTERS} value={filterType} onSelect={setFilterType} colors={pageColors} />
          <div style={{ fontSize: '15px', color: muted, margin: '18px 2px 8px' }}>期間</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <input type="date" aria-label="いつから" value={dateFrom} onChange={e => setDateFrom(e.target.value)} style={dateInput} />
            <span style={{ fontSize: '15px', color: muted }}>〜</span>
            <input type="date" aria-label="いつまで" value={dateTo} onChange={e => setDateTo(e.target.value)} style={dateInput} />
          </div>
          <button onClick={exportCSV} style={{ width: '100%', marginTop: '18px', padding: '12px', background: surface, border: `1px solid ${border}`, borderRadius: '12px', color: ink, fontSize: '15px', cursor: 'pointer' }}>
            今の表示（{filtered.length}件）をCSVで書き出す
          </button>
          {filtersActive && (
            <button onClick={() => { setFilterType('all'); setFilterCategory(''); setDateFrom(''); setDateTo('') }} style={{ width: '100%', marginTop: '8px', padding: '12px', background: 'none', border: 'none', color: muted, fontSize: '15px', cursor: 'pointer' }}>
              絞り込みを解除
            </button>
          )}
          <button onClick={closeListSub} style={{ width: '100%', marginTop: '8px', padding: '13px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}>完了</button>
        </SubPage>
      )
    }
    if (listSub === 'tx') {
      const t = transactions.find(item => item.id === location.state?.listTxId)
      if (!t) return null
      const [typeLabel] = getTypeBadge(t)
      const isDiscount = isDiscountTx(t)
      const goal = goals.find(g => g.id === t.goal_id)
      const isCard = t.is_credit || t.type === 'credit' || t.type === 'deferred'
      const canEdit = !isTransfer(t.type) && t.type !== 'payment' && t.type !== 'adjustment' && !(t.type === 'saving' && t.saving_mode)
      const fields = [
        ['日付', t.date],
        ['記録した日時', fmtJST(t.created_at, t.updated_at)],
        ['種類', isDiscount ? `${typeLabel}（減額・返金）` : typeLabel],
        ['カテゴリ', t.category],
        ['目標', goal?.label],
        ['カード', isCard ? t.credit_card : ''],
        ['請求月', isCard && t.billing_month ? `${t.billing_month.replace('-', '年')}月` : ''],
        ['口座', !isCard && t.asset_id ? assets.find(a => a.id === t.asset_id)?.name : ''],
        ['残高への影響', getBalanceImpact(t)],
        ['立替', t.advance_amount > 0 ? `¥${t.advance_amount.toLocaleString()}${t.advance_person ? `（${t.advance_person}）` : ''}` : ''],
        ['定期', t.is_recurring ? '自動記録' : ''],
      ].filter(([, value]) => value)
      const actionStyle = { flex: 1, padding: '12px', borderRadius: '12px', fontSize: '15px', cursor: 'pointer', background: surface, border: `1px solid ${border}`, color: ink }
      return (
        <SubPage title="明細の詳細" onBack={closeListSub} colors={pageColors}>
          <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '14px', marginBottom: '12px' }}>
            <div style={{ fontSize: '15px', fontWeight: '700', color: ink, overflowWrap: 'anywhere' }}>{t.memo || t.category}</div>
            <div style={{ fontSize: '28px', fontWeight: '700', color: isDiscount ? (dm ? '#4ade80' : '#15803d') : ink, marginTop: '4px' }}>
              {isDiscount ? '+' : ''}¥{Math.abs(t.amount).toLocaleString()}
            </div>
          </div>
          <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '4px 14px', marginBottom: '12px' }}>
            {fields.map(([label, value], index) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '10px 0', borderTop: index ? `1px solid ${border}` : 'none' }}>
                <span style={{ fontSize: '15px', color: muted, flexShrink: 0 }}>{label}</span>
                <span style={{ fontSize: '15px', color: ink, textAlign: 'right', overflowWrap: 'anywhere' }}>{value}</span>
              </div>
            ))}
          </div>
          {isCard && (t.amount > 0 || t.is_paid) && (
            <button onClick={() => handleTogglePaid(t)} style={{ ...actionStyle, width: '100%', marginBottom: '8px', fontWeight: '700' }}>
              {t.is_paid ? '支払い済みを取り消す' : '支払い済みにする'}
            </button>
          )}
          {canEdit && !isDiscount && ['expense', 'income', 'credit', 'deferred'].includes(t.type) && (
            <button onClick={() => copyTransaction(t)} style={{ ...actionStyle, width: '100%', marginBottom: '8px', fontWeight: '700' }}>同じ内容で追加</button>
          )}
          <div style={{ display: 'flex', gap: '8px' }}>
            {canEdit && <button onClick={() => openEdit(t)} style={actionStyle}>編集</button>}
            <button onClick={() => { closeListSub(); handleDelete(t.id) }} style={{ ...actionStyle, color: danger }}>削除</button>
          </div>
        </SubPage>
      )
    }
    return null
  })()

  const isSideNav = navStyle === 'side'

  return (
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : 'calc(110px + env(safe-area-inset-bottom, 0px))', paddingLeft: 0, maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh' }}>

      {/* 引き落とし先未設定モーダル */}
      {paymentAlertModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)' }} onClick={() => setPaymentAlertModal(null)} />
          <div style={{ position: 'relative', background: dm ? '#1a1d2e' : '#fff', borderRadius: '16px', width: '100%', maxWidth: '380px', padding: '24px', zIndex: 1, boxShadow: '0 8px 28px rgba(0,0,0,0.22)' }}>
            <div style={{ fontSize: '15px', fontWeight: '700', color: ink, marginBottom: '12px' }}>引き落とし先が設定されていません</div>
            <div style={{ fontSize: '15px', color: muted, lineHeight: '1.7', marginBottom: '20px' }}>
              クレカ・後払いを使った月の明細で編集して引き落とし先を設定してください。<br /><br />
              口座・財布などが未登録の場合は先に資産管理ページで登録してください。
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button onClick={() => { setPaymentAlertModal(null); navigate('/assets') }}
                style={{ padding: '11px', background: 'transparent', border: `1px solid ${border}`, borderRadius: '12px', fontSize: '15px', color: muted, cursor: 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <AssetIcon type="bank" size={14} color={muted} /> 資産管理ページへ →
              </button>
              <button onClick={() => {
                const month = paymentAlertModal.date?.slice(0, 7)
                setPaymentAlertModal(null)
                if (month) { const [y, m] = month.split('-').map(Number); setCurrentDate(new Date(y, m - 1, 1)); window.scrollTo(0, 0) }
              }} style={{ padding: '11px', background: 'transparent', border: `1px solid ${border}`, borderRadius: '12px', fontSize: '15px', color: muted, cursor: 'pointer', textAlign: 'left' }}>
                この取引の明細画面へ（{paymentAlertModal.date?.slice(0, 7).replace('-', '年')}月）→
              </button>
              <button onClick={() => setPaymentAlertModal(null)}
                style={{ padding: '11px', background: 'transparent', border: 'none', fontSize: '15px', color: muted, cursor: 'pointer' }}>閉じる</button>
            </div>
          </div>
        </div>
      )}

      {/* 取引編集モーダル */}
      {editTx && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'calc(env(safe-area-inset-top, 0px) + 12px) 16px calc(env(safe-area-inset-bottom, 0px) + 12px)' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} onClick={() => setEditTx(null)} />
          <div className="modal-in" style={{ position: 'relative', background: surface, borderRadius: '16px', width: '100%', maxWidth: '440px', padding: editPicker ? '0' : '20px 20px 0', zIndex: 1, maxHeight: 'calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 24px)', overflowY: 'auto', overscrollBehavior: 'contain' }}>
          {editPicker ? (
            <>
              <div style={{ position: 'sticky', top: 0, zIndex: 1, background: surface, borderBottom: `1px solid ${border}`, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                <button type="button" aria-label="戻る" onClick={() => setEditPicker(null)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '2px', marginTop: '2px', display: 'flex', flexShrink: 0 }}>
                  <BackIcon color={accent} />
                </button>
                <div style={{ fontSize: '17px', fontWeight: '700', color: ink }}>
                  {editPicker === 'category' ? 'カテゴリ' : editPicker === 'card' ? 'カード・後払いサービス' : editPicker === 'payment' ? '支払い方法' : editPicker === 'billingAsset' ? '引き落とし先' : (editMode === 'income' && CASH_AND_CARD_TYPES.includes(editTx.type) ? '入金先' : ['credit', 'deferred'].includes(editForm.type) ? '引き落とし先' : '資産')}
                </div>
              </div>
              <div style={{ padding: '14px 16px 20px' }}>
                <OptionList
                  options={editPickerOptions(editPicker)}
                  value={editPicker === 'category' ? editForm.category : editPicker === 'card' ? editForm.credit_card : editPicker === 'payment' ? (editPaymentKey || 'a:') : editForm.asset_id}
                  onSelect={key => editPickerSelect(editPicker, key)}
                  emptyText="選択肢がありません"
                  colors={pickerColors}
                />
              </div>
            </>
          ) : (
          <>
            <div style={{ fontSize: '15px', fontWeight: '700', color: ink, marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '7px' }}><ListIcn type="pencil" size={15} color={ink} /> 取引を編集</div>
            {CASH_AND_CARD_TYPES.includes(editTx.type) ? (
              <>
                {/* 追加画面と同じ並び：支出・収入 → 金額 → カテゴリ → 支払い方法 → 日付 → メモ */}
                <div role="tablist" style={{ display: 'flex', gap: '2px', background: surface, border: `1px solid ${border}`, borderRadius: '999px', padding: '3px', marginBottom: '14px' }}>
                  {EDIT_MODES.map(item => {
                    const active = editMode === item.key
                    const color = item.key === 'income' ? (dm ? '#4ade80' : '#15803d') : (dm ? '#f87171' : '#b42318')
                    return (
                      <button key={item.key} role="tab" aria-selected={active} className="compact" onClick={() => changeEditMode(item.key)} style={{
                        flex: 1, padding: '9px 4px', borderRadius: '999px', fontSize: '15px', cursor: 'pointer', border: 'none',
                        background: active ? color : 'transparent', color: active ? '#fff' : muted, fontWeight: active ? '800' : '500',
                      }}>{item.label}</button>
                    )
                  })}
                </div>
                <div style={{ marginBottom: '14px' }}>
                  <label style={{ fontSize: '15px', color: muted, marginBottom: '5px', display: 'block' }}>{editIsCard && editForm.isDiscount ? '減額・返金額' : '金額'}</label>
                  <input type="number" inputMode="numeric" value={editForm.amount} onChange={e => setEditForm(f => ({ ...f, amount: e.target.value }))} style={inputStyle} />
                </div>
                {chipRow('カテゴリ', getEditCats().map(c => {
                  const iconId = resolveCategoryIcon(c.name, c.icon)
                  return (
                    <button key={c.id} className="compact" data-selected={editForm.category === c.name}
                      onClick={() => setEditForm(f => ({ ...f, category: c.name }))} style={chipStyle(editForm.category === c.name, c.color || accent)}>
                      {iconId
                        ? <CatIcon id={iconId} size={14} color={editForm.category === c.name ? '#fff' : (c.color || accent)} />
                        : <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: editForm.category === c.name ? '#fff' : c.color, flexShrink: 0 }} />}
                      {c.name}
                    </button>
                  )
                }), () => setEditPicker('category'))}
                {chipRow(editMode === 'income' ? '入金先' : '支払い方法', editPaymentItems().map(item => {
                  const active = item.key === editPaymentKey
                  return (
                    <button key={item.key} className="compact" data-selected={active} onClick={() => choosePayment(item.key)} style={chipStyle(active, item.color || accent)}>
                      {item.asset
                        ? <SelectedBadge active={active}><AssetBadge asset={item.asset} size={18} /></SelectedBadge>
                        : <AddIcn type={item.service.kind === 'credit_card' ? 'card' : 'box'} size={14} color={active ? '#fff' : (item.service.color || accent)} />}
                      {item.label}
                    </button>
                  )
                }), () => setEditPicker(editMode === 'income' ? 'asset' : 'payment'))}
                {editIsCard && (
                  <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px 12px', margin: '2px 2px 22px', fontSize: '13px', color: muted }}>
                    {/* 請求月は追加画面と同じく小さな1行。押すと月を選べる（透明な入力欄を上に重ねている） */}
                    <label style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap', cursor: 'pointer', padding: '10px 4px', margin: '-10px -4px' }}>
                      請求月 <b style={{ color: ink }}>{editForm.billing_month ? `${editForm.billing_month.slice(0, 4)}年${Number(editForm.billing_month.slice(5, 7))}月` : '未設定'}</b> ›
                      <input type="month" aria-label="請求月" value={editForm.billing_month} onChange={e => e.target.value && setEditForm(f => ({ ...f, billing_month: e.target.value }))}
                        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', minHeight: 0, opacity: 0, border: 'none', padding: 0, margin: 0, cursor: 'pointer' }} />
                    </label>
                    {editForm.asset_id && (
                      <button type="button" className="compact" onClick={() => setEditPicker('billingAsset')} style={{ whiteSpace: 'nowrap', border: 'none', background: 'none', padding: '0 4px', minHeight: 0, height: '36px', margin: '-10px 0', fontSize: '13px', color: muted, cursor: 'pointer' }}>
                        引き落とし <b style={{ color: ink }}>{assets.find(a => a.id === editForm.asset_id)?.name || ''}</b> ›
                      </button>
                    )}
                    <button type="button" className="compact" onClick={() => setEditForm(f => {
                      const next = !f.isDiscount
                      const list = editCatsFor(editMode)
                      const nextCategory = !next && f.category === POINT_DISCOUNT_CATEGORY && !list.some(c => c.name === POINT_DISCOUNT_CATEGORY)
                        ? (list[0]?.name || '')
                        : f.category
                      return { ...f, isDiscount: next, category: nextCategory }
                    })} style={{ marginLeft: 'auto', padding: '3px 10px', borderRadius: '999px', fontSize: '13px', cursor: 'pointer', border: `1px solid ${editForm.isDiscount ? accent : border}`, background: editForm.isDiscount ? accentLight : 'none', color: editForm.isDiscount ? accent : muted }}>
                      減額・返金{editForm.isDiscount ? ' ✓' : ''}
                    </button>
                  </div>
                )}
                {editIsCard && !editForm.asset_id && (
                  <button type="button" onClick={() => setEditPicker('billingAsset')} style={{
                    width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px',
                    padding: '10px 12px', border: `1px solid ${border}`, borderRadius: '12px', background: inputBg, color: ink, fontSize: '15px', cursor: 'pointer',
                  }}>
                    <span style={{ color: muted }}>引き落とし先</span>
                    <span style={{ color: accent, fontWeight: '700' }}>選んでください ›</span>
                  </button>
                )}
                <div style={{ marginBottom: '14px' }}>
                  <label style={{ fontSize: '15px', color: muted, marginBottom: '5px', display: 'block' }}>日付</label>
                  <input type="date" value={editForm.date} onChange={e => setEditForm(f => ({ ...f, date: e.target.value }))} style={inputStyle} />
                </div>
                <div style={{ marginBottom: '14px' }}>
                  <label style={{ fontSize: '15px', color: muted, marginBottom: '5px', display: 'block' }}>メモ</label>
                  <input type="text" value={editForm.memo} onChange={e => setEditForm(f => ({ ...f, memo: e.target.value }))} placeholder="メモ（任意）" style={inputStyle} />
                </div>
              </>
            ) : (
            <>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '15px', color: muted, marginBottom: '5px', display: 'block' }}>種別</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {getEditableTypeOptions(editTx.type).map(({ key, label, color }) => (
                  <button key={key} onClick={() => setEditForm(f => ({ ...f, type: key, category: '' }))} style={{
                    padding: '5px 14px', borderRadius: '16px', fontSize: '15px', cursor: 'pointer',
                    border: `1px solid ${editForm.type === key ? color : border}`,
                    background: editForm.type === key ? color : surface,
                    color: editForm.type === key ? '#fff' : ink,
                    fontWeight: editForm.type === key ? '600' : '400',
                  }}>{label}</button>
                ))}
              </div>
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '15px', color: muted, marginBottom: '5px', display: 'block' }}>金額</label>
              <input type="number" value={editForm.amount} onChange={e => setEditForm(f => ({ ...f, amount: e.target.value }))} style={inputStyle} />
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '15px', color: muted, marginBottom: '5px', display: 'block' }}>日付</label>
              <input type="date" value={editForm.date} onChange={e => setEditForm(f => ({ ...f, date: e.target.value }))} style={inputStyle} />
            </div>
            {chipRow('カテゴリ', getEditCats().map(c => (
              <button key={c.id} className="compact" data-selected={editForm.category === c.name}
                onClick={() => setEditForm(f => ({ ...f, category: c.name }))} style={chipStyle(editForm.category === c.name, c.color || accent)}>
                <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: editForm.category === c.name ? '#fff' : c.color, flexShrink: 0 }} />
                {c.name}
              </button>
            )), () => setEditPicker('category'))}
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '15px', color: muted, marginBottom: '5px', display: 'block' }}>メモ</label>
              <input type="text" value={editForm.memo} onChange={e => setEditForm(f => ({ ...f, memo: e.target.value }))} placeholder="メモ（任意）" style={inputStyle} />
            </div>
            {['credit', 'deferred'].includes(editForm.type) && (
              paymentServices.length === 0 ? (
                <div style={{ marginBottom: '14px' }}>
                  <label style={{ fontSize: '15px', color: muted, marginBottom: '5px', display: 'block' }}>カード・後払いサービス</label>
                  <div style={{ fontSize: '13px', color: muted }}>登録されていません（設定の「給料日・カード」で追加できます）</div>
                </div>
              ) : chipRow('カード・後払いサービス', paymentServices.map(service => (
                <button key={service.id} className="compact" data-selected={editForm.credit_card === service.name}
                  onClick={() => setEditForm(f => ({ ...f, credit_card: service.name, type: service.kind === 'credit_card' ? 'credit' : 'deferred' }))}
                  style={chipStyle(editForm.credit_card === service.name, service.color || accent)}>{service.name}</button>
              )), () => setEditPicker('card'))
            )}
            {['credit', 'deferred'].includes(editForm.type) && (
              <div style={{ marginBottom: '14px' }}>
                <label style={{ fontSize: '15px', color: muted, marginBottom: '5px', display: 'block' }}>請求月</label>
                <input type="month" value={editForm.billing_month} onChange={e => setEditForm(f => ({ ...f, billing_month: e.target.value }))} style={inputStyle} />
              </div>
            )}
            {!isTransfer(editTx.type) && (
              <>
                {['credit', 'deferred'].includes(editForm.type) && (
                  <div style={{ fontSize: '13px', color: muted, margin: '-6px 0 6px' }}>支払い時に残高が自動で減ります</div>
                )}
                {chipRow(['credit', 'deferred'].includes(editForm.type) ? '引き落とし先' : '資産', [
                  <button key="none" className="compact" data-selected={editForm.asset_id === ''}
                    onClick={() => setEditForm(f => ({ ...f, asset_id: '' }))} style={chipStyle(editForm.asset_id === '', ink)}>未設定</button>,
                  ...(['credit', 'deferred'].includes(editForm.type) ? assets.filter(a => a.type !== 'credit') : assets).map(a => (
                    <button key={a.id} className="compact" data-selected={editForm.asset_id === a.id}
                      onClick={() => setEditForm(f => ({ ...f, asset_id: a.id }))} style={chipStyle(editForm.asset_id === a.id, a.color || accent)}>
                      <AssetIcon type={a.type} size={13} color={editForm.asset_id === a.id ? '#fff' : ink} /> {a.name}
                    </button>
                  )),
                ], () => setEditPicker('asset'))}
              </>
            )}
            </>
            )}
            <div style={{ display: 'flex', gap: '8px', position: 'sticky', bottom: 0, background: surface, padding: '12px 0 20px', marginTop: '4px', borderTop: `1px solid ${border}` }}>
              <button onClick={() => setEditTx(null)} style={{
                flex: 1, padding: '12px', background: surface, border: `1px solid ${border}`,
                borderRadius: '12px', color: muted, cursor: 'pointer', fontSize: '15px',
              }}>キャンセル</button>
              <button onClick={handleEditSave} disabled={editSaving || !isOnline} style={{
                flex: 2, padding: '12px', background: accent, border: 'none',
                borderRadius: '12px', color: '#fff', cursor: (editSaving || !isOnline) ? 'not-allowed' : 'pointer',
                fontSize: '15px', fontWeight: '700', opacity: (editSaving || !isOnline) ? 0.65 : 1,
              }}>{editSaving ? '保存中...' : !isOnline ? 'オフラインでは利用できません' : '保存する'}</button>
            </div>
          </>
          )}
          </div>
        </div>
      )}

      {subPageContent}

      {!subPageContent && <>
      {/* ヘッダー：月の切り替え・検索・リスト／カレンダーを1行に（切り替えは一番右） */}
      <div className="page-header" style={{ background: accentLight, borderBottom: `1px solid ${border}`, '--header-border': border, padding: '10px 16px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button className="compact" aria-label="前の月" onClick={() => setCurrentDate(d => subMonths(d, 1))} style={{ width: '36px', height: '36px', borderRadius: '50%', background: surface, border: `1px solid ${border}`, color: accent, fontSize: '18px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, padding: 0 }}>‹</button>
          <div style={{ fontSize: '18px', fontWeight: '700', color: ink, minWidth: '3.2em', textAlign: 'center' }}>{format(currentDate, currentDate.getFullYear() === new Date().getFullYear() ? 'M月' : 'yyyy年M月', { locale: ja })}</div>
          <button className="compact" aria-label="次の月" onClick={() => setCurrentDate(d => addMonths(d, 1))} style={{ width: '36px', height: '36px', borderRadius: '50%', background: surface, border: `1px solid ${border}`, color: accent, fontSize: '18px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, padding: 0 }}>›</button>
          {monthKey !== format(new Date(), 'yyyy-MM') && (
            <button className="compact" onClick={() => setCurrentDate(new Date())} style={{ height: '30px', padding: '0 10px', marginLeft: '2px', borderRadius: '999px', border: `1px solid ${accent}55`, background: surface, color: accent, fontSize: '12px', fontWeight: '700', cursor: 'pointer', flexShrink: 0 }}>
              今月
            </button>
          )}
          <div style={{ flex: 1 }} />
          <button className="compact" aria-label="検索" onClick={() => {
            // もう一度押したら、検索していなかった元の状態に戻す（入力した検索語も消す）
            setShowSearch(v => { const next = !v; if (!next) setSearch(''); return next })
          }} style={{ ...{ width: '36px', height: '36px', borderRadius: '50%', background: surface, border: `1px solid ${border}`, color: accent, fontSize: '18px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, padding: 0 }, background: showSearch ? accent : surface, color: showSearch ? '#fff' : muted }}>
            <ListIcn type="search" size={16} color={showSearch ? '#fff' : muted} />
          </button>
          <ViewSwitch value="list" colors={{ accent, surface, border, muted }} onChange={() => navigate('/calendar', { state: { month: monthKey } })} />
        </div>
        <div className="card-elevated" style={{ display: 'flex', background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '10px 0', marginTop: '10px' }}>
          {[['収入', monthIncome, dm ? '#4ade80' : '#15803d'], ['支出', monthExpense, danger], ['貯金', monthSaving, accent]].map(([label, value, color], index) => (
            <div key={label} style={{ flex: 1, minWidth: 0, textAlign: 'center', borderLeft: index > 0 ? `1px solid ${border}` : 'none' }}>
              <div style={{ fontSize: '12px', color: muted, marginBottom: '2px' }}>{label}</div>
              <div style={{ fontSize: '16px', fontWeight: '800', color, whiteSpace: 'nowrap' }}>¥{value.toLocaleString()}</div>
            </div>
          ))}
        </div>
      </div>

      {/* 検索・絞り込み（虫めがねを押したとき／絞り込み中だけ出す） */}
      {(showSearch || filtersActive || search) && (
      <div style={{ background: surface, padding: '10px 16px', borderBottom: `1px solid ${border}` }}>
        <div style={{ display: 'flex', gap: '8px' }}>
          <input type="text" value={search} onChange={e => setSearch(e.target.value)} autoFocus={showSearch && !search}
            placeholder="店名・メモ・金額で検索"
            style={{ flex: 1, minWidth: 0, padding: '9px 12px', border: `1px solid ${border}`, borderRadius: '16px', fontSize: '15px', background: inputBg, color: ink, outline: 'none', boxSizing: 'border-box' }} />
          <button onClick={() => openListSub('filter')} style={{ flexShrink: 0, padding: '8px 14px', borderRadius: '16px', fontSize: '15px', cursor: 'pointer', border: `1px solid ${filtersActive ? accent : border}`, background: filtersActive ? accentLight : surface, color: filtersActive ? accent : ink, fontWeight: filtersActive ? '700' : '400' }}>絞り込み</button>
        </div>
        {filtersActive && (
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
            {filterCategory && <button onClick={() => setFilterCategory('')} style={filterChipStyle}>{filterCategory} ×</button>}
            {filterType !== 'all' && <button onClick={() => setFilterType('all')} style={filterChipStyle}>{activeFilterLabel} ×</button>}
            {(dateFrom || dateTo) && <button onClick={() => { setDateFrom(''); setDateTo('') }} style={filterChipStyle}>{dateFrom || '最初'} 〜 {dateTo || '最後'} ×</button>}
            <span style={{ fontSize: '15px', color: muted }}>{filtered.length}件</span>
          </div>
        )}
      </div>
      )}

      {/* 取引一覧 */}
      <div style={{ padding: '10px 16px 12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
          <div>
            {plannedMonthOnly.length > 0 && monthOnlyCollapsed && (
              <button className="compact" onClick={() => setMonthOnlyCollapsedPersist(false)} style={{
                display: 'flex', alignItems: 'center', gap: '5px', padding: '7px 12px', borderRadius: '999px',
                border: `1px dashed ${accent}66`, background: accentLight, color: accent, fontSize: '13px', fontWeight: '700', cursor: 'pointer',
              }}>
                <ListIcn type="clock" size={13} color={accent} />支払い予定（{plannedMonthOnly.length}）
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button className="compact" onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))} style={toolButton(selectMode)}>{selectMode ? '完了' : '選択'}</button>
            <button className="compact" aria-label="並び順を切り替える" onClick={() => changeSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')} style={toolButton(false)}>
              {sortOrder === 'asc' ? '↑ 古い順' : '↓ 新しい順'}
            </button>
          </div>
        </div>
        {plannedMonthOnly.length > 0 && !monthOnlyCollapsed && (
          <div style={{ marginBottom: '16px' }}>
            <button onClick={() => setMonthOnlyCollapsedPersist(true)} style={{
              width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              background: 'none', border: 'none', padding: '6px 4px', marginBottom: '6px', cursor: 'pointer',
            }}>
              <span style={{ fontSize: '15px', fontWeight: '700', color: ink }}>今月中の支払い予定（日付未定）</span>
              <span style={{ fontSize: '13px', color: accent, fontWeight: '700' }}>閉じる</span>
            </button>
            <div style={{ borderRadius: '16px', overflow: 'hidden', border: `1px dashed ${accent}66` }}>
              {plannedMonthOnly.map((p, index) => (
                <div key={p.id} style={{ background: accentLight, borderTop: index > 0 ? `1px dashed ${accent}66` : 'none', padding: '11px 14px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <ListIcn type="clock" size={18} color={accent} />
                  <div className="pressable" onClick={() => navigate('/planned-payments')} style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}>
                    <div style={{ fontSize: '15px', fontWeight: '500', color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.memo}</div>
                    <div style={{ fontSize: '13px', color: accent, fontWeight: '700', marginTop: '2px' }}>{['支払い予定・要記録', p.category].filter(Boolean).join(' · ')}</div>
                  </div>
                  <div style={{ fontSize: '15px', fontWeight: '700', color: dm ? '#f87171' : '#b42318', flexShrink: 0 }}>
                    -¥{Math.abs(p.amount).toLocaleString()}
                  </div>
                  <button className="compact" onClick={() => recordPlanned(p)} style={{ flexShrink: 0, padding: '6px 10px', borderRadius: '8px', border: `1px solid ${accent}`, background: 'none', color: accent, fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}>記録する</button>
                </div>
              ))}
            </div>
          </div>
        )}
        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {[...Array(6)].map((_, i) => (
              <div key={i} className={dm ? 'sk-dark' : 'sk'} style={{ height: '64px', borderRadius: '12px' }} />
            ))}
          </div>
        ) : sortedDates.length === 0 ? (
          <div style={{ textAlign: 'center', color: muted, fontSize: '15px', padding: '40px' }}>
            {search || filtersActive ? '該当する取引がありません' : 'まだ記録がありません'}
          </div>
        ) : sortedDates.map(date => (
          <div key={date} style={{ marginBottom: '16px' }}>
            <div style={{ position: 'sticky', top: 'env(safe-area-inset-top, 0px)', zIndex: 4, background: bg, fontSize: '15px', fontWeight: '700', color: ink, marginBottom: '6px', padding: '6px 4px', display: 'flex', alignItems: 'baseline', gap: '8px' }}>
              <span style={{ flex: 1 }}>
                {format(new Date(date + 'T00:00:00'), 'd日', { locale: ja })}
                <span style={{ fontSize: '13px', fontWeight: '400', marginLeft: '2px', color: (() => { const w = new Date(date + 'T00:00:00').getDay(); return w === 0 ? danger : w === 6 ? (dm ? '#8fb0d0' : '#4f6d8c') : muted })() }}>
                  （{format(new Date(date + 'T00:00:00'), 'EEE', { locale: ja })}）
                </span>
              </span>
              {(() => {
                const dayExp = (grouped[date] || []).filter(t => ['expense','credit','deferred'].includes(t.type)).reduce((s, t) => s + spendAmount(t), 0)
                const dayInc = (grouped[date] || []).filter(t => t.type === 'income').reduce((s,t) => s + t.amount, 0)
                return (
                  <>
                    {dayInc > 0 && <span style={{ fontSize: '13px', fontWeight: '400', color: dm ? '#4ade80' : '#15803d' }}>+¥{dayInc.toLocaleString()}</span>}
                    {dayExp > 0 && <span style={{ fontSize: '13px', fontWeight: '400', color: dm ? '#f87171' : '#b42318' }}>-¥{dayExp.toLocaleString()}</span>}
                  </>
                )
              })()}
            </div>
            <div className="card-subtle" style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', overflow: 'hidden' }}>
            {(grouped[date] || []).map((t, index) => {
              const isIncome = t.type === 'income' || (t.type === 'adjustment' && t.amount > 0)
              const isSaving = t.type === 'saving'
              const isTransferTx = isTransfer(t.type)
              const isDiscount = isDiscountTx(t)
              const amtColor = isTransferTx ? muted : (isIncome || isDiscount) ? (dm ? '#4ade80' : '#15803d') : isSaving ? accent : (dm ? '#f87171' : '#b42318')
              const sign = isTransferTx ? '⇄ ' : isSaving ? (t.amount < 0 ? '↙ ' : '↗ ') : (isIncome || isDiscount) ? '+' : '-'
              const catColor = isDiscount && t.category === POINT_DISCOUNT_CATEGORY ? (dm ? '#4ade80' : '#15803d') : getCatColor(t.category)
              const catIcon = getCatIcon(t.category)
              const goal = goals.find(g => g.id === t.goal_id)
              const title = isSaving && goal ? (t.amount < 0 ? `${goal.label}（引き出し）` : goal.label) : (t.memo || t.category)
              return (
                <LongPressRow key={t.id} ref={el => { rowRefs.current[t.id] = el }} id={`tx-${t.id}`} hint={deleteGuide && !selectMode && date === sortedDates[0] && index === 0} disabled={selectMode} onDelete={() => handleDelete(t.id)}>
                <div onClick={() => (selectMode ? toggleSelected(t.id) : openListSub('tx', t.id))} style={{
                  cursor: 'pointer',
                  background: (showHighlight && t.id === highlightId) ? (dm ? '#1e3a5f' : '#eff6ff') : surface,
                  transition: 'background 0.8s ease',
                  borderTop: index > 0 ? `1px solid ${border}` : 'none',
                  padding: '11px 14px',
                  display: 'flex', alignItems: 'center', gap: '12px',
                }}>
                  {selectMode && (
                    <span aria-hidden="true" style={{ width: '24px', height: '24px', borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '13px', fontWeight: '800', color: '#fff', border: `2px solid ${selectedIds.has(t.id) ? danger : border}`, background: selectedIds.has(t.id) ? danger : 'transparent', transition: 'background 0.15s' }}>{selectedIds.has(t.id) ? '✓' : ''}</span>
                  )}
                  <span aria-hidden="true" style={{ width: '34px', height: '34px', borderRadius: '50%', background: `${catColor}1c`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    {catIcon
                      ? <CatIcon id={catIcon} size={17} color={catColor} />
                      : <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: catColor }} />}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '15px', fontWeight: '500', color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</div>
                    {rowSummary(t) && <div style={{ fontSize: '13px', color: muted, marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{rowSummary(t)}</div>}
                  </div>
                  <div style={{ fontSize: '15px', fontWeight: '700', color: amtColor, flexShrink: 0 }}>
                    {sign}¥{Math.abs(t.amount).toLocaleString()}
                  </div>
                </div>
                </LongPressRow>
              )
            })}
            {(plannedByDate[date] || []).map((p, index) => (
              <div key={p.id} className={date < today ? 'glow-hint-inset' : undefined} style={{
                background: accentLight,
                borderTop: (index > 0 || (grouped[date] || []).length > 0) ? `1px dashed ${accent}66` : 'none',
                padding: '11px 14px', display: 'flex', alignItems: 'center', gap: '12px',
                ...(date < today ? { '--glow': dm ? 'rgba(248,113,113,0.3)' : 'rgba(180,35,24,0.18)' } : {}),
              }}>
                <ListIcn type="clock" size={18} color={accent} />
                <div className="pressable" onClick={() => navigate('/planned-payments')} style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}>
                  <div style={{ fontSize: '15px', fontWeight: '500', color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.memo}</div>
                  <div style={{ fontSize: '13px', color: accent, fontWeight: '700', marginTop: '2px' }}>{['支払い予定・要記録', p.category].filter(Boolean).join(' · ')}</div>
                </div>
                <div style={{ fontSize: '15px', fontWeight: '700', color: dm ? '#f87171' : '#b42318', flexShrink: 0 }}>
                  -¥{Math.abs(p.amount).toLocaleString()}
                </div>
                <button className="compact" onClick={() => recordPlanned(p)} style={{ flexShrink: 0, padding: '6px 10px', borderRadius: '8px', border: `1px solid ${accent}`, background: 'none', color: accent, fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}>記録する</button>
              </div>
            ))}
            </div>
          </div>
        ))}
      </div>
      </>}

      {selectMode && (
        <div className="toast-in" style={{ position: 'fixed', left: '50%', bottom: navStyle === 'bottom' ? 'calc(74px + env(safe-area-inset-bottom, 0px))' : '20px', transform: 'translateX(-50%)', zIndex: 1000, width: 'calc(100% - 32px)', maxWidth: '440px', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', borderRadius: '16px', background: surface, border: `1px solid ${border}`, boxShadow: '0 8px 28px rgba(0,0,0,0.22)' }}>
          <span style={{ flex: 1, fontSize: '15px', fontWeight: '700' }}>{selectedIds.size}件を選択</span>
          <button className="compact" onClick={() => setSelectedIds(selectedIds.size === filtered.length ? new Set() : new Set(filtered.map(t => t.id)))} style={{ padding: '7px 12px', borderRadius: '999px', border: `1px solid ${border}`, background: surface, color: ink, fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}>{selectedIds.size === filtered.length && filtered.length > 0 ? '選択を外す' : 'すべて選ぶ'}</button>
          <button className="compact" onClick={confirmBulkDelete} disabled={selectedIds.size === 0} style={{ padding: '7px 14px', borderRadius: '999px', border: 'none', background: selectedIds.size === 0 ? border : danger, color: '#fff', fontSize: '13px', fontWeight: '800', cursor: selectedIds.size === 0 ? 'default' : 'pointer' }}>削除</button>
        </div>
      )}

      {pendingDelete && (
        <div className="toast-in" style={{
          position: 'fixed', left: '50%', bottom: navStyle === 'bottom' ? '78px' : '20px',
          transform: 'translateX(-50%)', zIndex: 1000,
          width: 'calc(100% - 32px)', maxWidth: '440px',
          background: '#292524', color: '#fff',
          borderRadius: '12px', padding: '11px 14px',
          boxShadow: '0 8px 28px rgba(0,0,0,0.22)',
          display: 'flex', alignItems: 'center', gap: '12px',
          boxSizing: 'border-box',
        }}>
          <span style={{ flex: 1, fontSize: '15px', lineHeight: 1.4 }}>
            「{pendingDelete.tx.memo || goals.find(g => g.id === pendingDelete.tx.goal_id)?.label || pendingDelete.tx.category || '取引'}」を削除します
            {pendingDelete.tx.asset_id && <span style={{ display: 'block', fontSize: '13px', opacity: 0.78 }}>口座残高も自動で元に戻ります</span>}
          </span>
          <button onClick={undoDelete} style={{
            border: 'none', background: 'transparent', color: '#fbbf24',
            fontSize: '15px', fontWeight: '700', cursor: 'pointer',
            padding: '5px 2px', whiteSpace: 'nowrap',
          }}>元に戻す</button>
        </div>
      )}
      <ActionNotice notice={notice} darkMode={darkMode} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => {
        setDialog(null)
        rowRefs.current[confirmTargetIdRef.current]?.reset()
        confirmTargetIdRef.current = null
      }} />
    </div>
  )
}
