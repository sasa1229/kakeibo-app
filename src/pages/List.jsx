import { useEffect, useState, useRef } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { CatIcon } from '../lib/catIcons'
import { supabase } from '../lib/supabaseOffline'
import { supabase as rawSupabase } from '../lib/supabase'
import { format, subMonths, addMonths } from 'date-fns'
import { ja } from 'date-fns/locale'
import { getTheme } from '../lib/theme'
import AssetIcon from '../components/AssetIcon'
import ListIcn from '../components/ListIcn'
import { fmtJST } from '../lib/utils'
import { scheduleIntervalLabel } from '../lib/recurring'
import { spendAmount } from '../lib/advances'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'
import { getUserErrorMessage } from '../lib/userError'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { isDiscountTx } from '../lib/transactionDisplay'
import { offlineWriteError } from '../lib/offlinePolicy'

function SwipeRow({ children, onDelete, id }) {
  const rowRef = useRef(null)
  const startX = useRef(null)
  const isDragging = useRef(false)

  function onTouchStart(e) {
    startX.current = e.touches[0].clientX
    isDragging.current = true
  }
  function onTouchMove(e) {
    if (!isDragging.current || startX.current === null) return
    const dx = Math.max(-90, Math.min(0, e.touches[0].clientX - startX.current))
    if (rowRef.current) {
      rowRef.current.style.transform = `translateX(${dx}px)`
      rowRef.current.style.transition = 'none'
    }
  }
  function onTouchEnd() {
    isDragging.current = false
    if (!rowRef.current) return
    const cur = parseFloat(rowRef.current.style.transform.replace(/[^-\d.]/g, '') || '0')
    if (cur < -45) {
      rowRef.current.style.transform = 'translateX(-80px)'
      rowRef.current.style.transition = 'transform 0.2s ease'
    } else {
      rowRef.current.style.transform = 'translateX(0)'
      rowRef.current.style.transition = 'transform 0.2s ease'
    }
    startX.current = null
  }
  function execDelete(e) {
    e.stopPropagation()
    if (rowRef.current) {
      rowRef.current.style.transform = 'translateX(-110%)'
      rowRef.current.style.transition = 'transform 0.25s ease'
    }
    setTimeout(onDelete, 250)
  }
  function resetSwipe() {
    if (rowRef.current) {
      rowRef.current.style.transform = 'translateX(0)'
      rowRef.current.style.transition = 'transform 0.2s ease'
    }
  }

  return (
    <div id={id} style={{ position: 'relative', marginBottom: '6px', overflow: 'hidden', borderRadius: '12px' }}>
      <div style={{ position: 'absolute', inset: 0, background: '#dc2626', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', paddingRight: '16px', borderRadius: '12px' }}>
        <button onClick={execDelete} style={{ background: 'none', border: 'none', color: '#fff', fontSize: '13px', fontWeight: '700', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
          <ListIcn type="trash" size={18} color="#fff" />
          <span>削除</span>
        </button>
      </div>
      <div ref={rowRef} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onClick={resetSwipe}
        style={{ position: 'relative', zIndex: 1, willChange: 'transform' }}>
        {children}
      </div>
    </div>
  )
}

const TYPE_OPTIONS = {
  income:   { key: 'income',   label: '収入',     color: '#34d399' },
  expense:  { key: 'expense',  label: '支出',     color: '#f87171' },
  saving:   { key: 'saving',   label: '貯金',     color: '#60a5fa' },
  credit:   { key: 'credit',   label: 'クレカ',   color: '#fb923c' },
  deferred: { key: 'deferred', label: '後払い',   color: '#c084fc' },
}

// update_transaction_with_balance は収入/支出の残高増減しか計算しないため、
// 「即時に残高が動く種別(収入/支出)」と「精算時に残高が動く種別(クレカ/後払い)」を
// またぐ変更を許すと残高がずれる。同じグループ内でのみ切り替えられるようにする。
function getEditableTypeOptions(originalType) {
  if (originalType === 'income' || originalType === 'expense') {
    return [TYPE_OPTIONS.income, TYPE_OPTIONS.expense]
  }
  if (originalType === 'credit' || originalType === 'deferred') {
    return [TYPE_OPTIONS.credit, TYPE_OPTIONS.deferred]
  }
  return [TYPE_OPTIONS[originalType] || TYPE_OPTIONS.expense]
}

export default function List({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const location = useLocation()
  const highlightId = location.state?.highlightId || null
  const isOnline = useOnlineStatus()
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [currentDate, setCurrentDate] = useState(() => {
    const saved = sessionStorage.getItem('listMonth')
    if (saved) {
      const [y, m] = saved.split('-').map(Number)
      return new Date(y, m - 1, 1)
    }
    return new Date()
  })
  const [transactions, setTransactions] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filterType, setFilterType] = useState(() => sessionStorage.getItem('listFilterType') || 'all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [showDateFilter, setShowDateFilter] = useState(false)
  const [categories, setCategories] = useState([])
  const [assets, setAssets] = useState([])
  const [goals, setGoals] = useState([])
  const [recurringSchedules] = useState([])
  const [showRecurringList, setShowRecurringList] = useState(false)
  const [editTx, setEditTx] = useState(null)
  const [editForm, setEditForm] = useState({})
  const [paymentAlertModal, setPaymentAlertModal] = useState(null)
  const [receiptPreview, setReceiptPreview] = useState(null)
  const [receiptFile, setReceiptFile] = useState(null)
  const [receiptDeleted, setReceiptDeleted] = useState(false)
  const [showHighlight, setShowHighlight] = useState(!!highlightId)
  const [pendingDelete, setPendingDelete] = useState(null)
  const [notice, setNotice] = useState(null)
  const [dialog, setDialog] = useState(null)

  function notify(message) {
    setNotice({ type: 'error', title: '入力を確認してください', message })
  }
  const [editSaving, setEditSaving] = useState(false)
  const pendingDeleteRef = useRef(null)
  const scrolledRef = useRef(false)

  const { dm, accent: _a, accentLight, bg, surface, ink, muted, border, inputBg } = getTheme(darkMode, accentColor)
  const accent = dm ? _a + 'cc' : _a

  const monthKey = format(currentDate, 'yyyy-MM')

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

  useEffect(() => {
    if (!highlightId || loading || scrolledRef.current) return
    const el = document.getElementById(`tx-${highlightId}`)
    if (!el) return
    scrolledRef.current = true
    setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150)
    setTimeout(() => setShowHighlight(false), 2200)
  }, [loading, highlightId])

  async function fetchData() {
    setLoading(true)
    const [{ data: txData }, { data: catData }, { data: assetData }, { data: goalData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id).order('date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('categories').select('*').eq('user_id', session.user.id),
      supabase.from('assets').select('*').eq('user_id', session.user.id),
      supabase.from('goals').select('id,label').eq('user_id', session.user.id),
    ])
    if (txData) setTransactions(txData.filter(t => t.date?.startsWith(monthKey)))
    if (catData) setCategories(catData)
    if (assetData) setAssets(assetData)
    if (goalData) setGoals(goalData)
    setLoading(false)
  }

  async function commitDelete(item) {
    if (!item) return
    clearTimeout(item.timer)
    pendingDeleteRef.current = null
    setPendingDelete(null)
    const { error } = await supabase.rpc('delete_transaction_with_advance', { p_transaction_id: item.tx.id })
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

  async function handleDelete(id) {
    const tx = transactions.find(t => t.id === id)
    if (!tx) return
    if (!isOnline) {
      const { message } = offlineWriteError('transactions')
      setNotice({ type: 'error', title: '削除できませんでした', message })
      return
    }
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
    await startDelete(tx)
  }

  async function startDelete(tx) {
    const id = tx.id
    if (pendingDeleteRef.current) await commitDelete(pendingDeleteRef.current)
    setTransactions(prev => prev.filter(t => t.id !== id))
    const item = { tx, timer: null }
    item.timer = setTimeout(() => commitDelete(item), 5000)
    pendingDeleteRef.current = item
    setPendingDelete(item)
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
        setNotice({ type: 'error', title: '単独では支払えません', message: 'ポイント利用の明細は、同じカードの他の未払い明細とまとめて（一括支払いで）精算してください。' })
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
        message: '口座残高と目標を正しく保つため編集できません。変更する場合は削除して、もう一度貯金してください。',
      })
      return
    }
    setEditTx(t)
    setEditForm({ type: t.type, amount: t.amount, date: t.date, memo: t.memo || '', category: t.category || '', asset_id: t.asset_id || '' })
    setReceiptPreview(t.receipt_url || null)
    setReceiptFile(null)
    setReceiptDeleted(false)
  }

  function handleReceiptCapture(e) {
    const file = e.target.files[0]
    if (!file) return
    setReceiptFile(file)
    const reader = new FileReader()
    reader.onload = (ev) => setReceiptPreview(ev.target.result)
    reader.readAsDataURL(file)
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
        t.type === 'income' ? t.amount : -t.amount,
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
    if (!editForm.amount || parseInt(editForm.amount) <= 0) return notify('金額を入力してください')
    if (!isOnline) {
      const { message } = offlineWriteError('transactions')
      setNotice({ type: 'error', title: '変更を保存できませんでした', message })
      return
    }
    setEditSaving(true)
    const newAmount = parseInt(editForm.amount)

    let receiptUrl = editTx.receipt_url || null
    if (receiptFile) {
      const ext = receiptFile.name.split('.').pop() || 'jpg'
      const path = `${session.user.id}/${editTx.id}.${ext}`
      const { error } = await supabase.storage.from('receipts').upload(path, receiptFile, { upsert: true })
      if (!error) {
        const { data } = supabase.storage.from('receipts').getPublicUrl(path)
        receiptUrl = data.publicUrl
      }
    } else if (receiptDeleted && editTx.receipt_url) {
      const path = editTx.receipt_url.split('/object/public/receipts/')[1]
      if (path) await supabase.storage.from('receipts').remove([path])
      receiptUrl = null
    }

    const { error } = await supabase.rpc('update_transaction_with_balance', {
      p_transaction_id: editTx.id, p_type: editForm.type, p_amount: newAmount,
      p_date: editForm.date, p_memo: editForm.memo, p_category: editForm.category,
      p_asset_id: editForm.asset_id || null, p_receipt_url: receiptUrl,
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
    return categories.find(c => c.name === name)?.color || '#9a918a'
  }

  function getEditCats() {
    if (!editTx) return []
    const typeMap = { income: 'income', expense: 'expense', saving: 'saving', credit: 'expense', deferred: 'expense' }
    return categories.filter(c => c.type === (typeMap[editForm.type] || 'expense'))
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
    const matchDateFrom = !dateFrom || t.date >= dateFrom
    const matchDateTo = !dateTo || t.date <= dateTo
    return matchSearch && matchType && matchDateFrom && matchDateTo
  })

  const grouped = filtered.reduce((acc, t) => {
    const key = t.date
    if (!acc[key]) acc[key] = []
    acc[key].push(t)
    return acc
  }, {})
  const sortedDates = Object.keys(grouped).sort((a, b) => b.localeCompare(a))

  const income = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const expense = transactions.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + spendAmount(t), 0)
  const saving = transactions.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)

  const inputStyle = {
    width: '100%', padding: '9px 12px', border: `1px solid ${border}`,
    borderRadius: '10px', fontSize: '14px', background: inputBg, color: ink,
    outline: 'none', boxSizing: 'border-box',
  }

  function getCatIcon(name) {
    return categories.find(c => c.name === name)?.icon || null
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
    if (t.type === 'income') return `残高 ＋¥${t.amount.toLocaleString()}`
    if (t.type === 'expense' || t.type === 'payment') return `残高 −¥${t.amount.toLocaleString()}`
    if (t.type === 'credit' || t.type === 'deferred') return t.is_paid ? '支払い済み' : '支払い時に残高へ反映'
    if (isTransfer(t.type)) return '振替元・振替先に反映'
    return '口座残高への反映なし'
  }

  function getTypeBadge(t) {
    const types = {
      income: ['収入', dm ? '#4ade80' : '#16a34a'],
      expense: ['支出', dm ? '#f87171' : '#dc2626'],
      saving: ['貯金', accent],
      credit: ['クレカ', dm ? '#fb923c' : '#ea580c'],
      deferred: ['後払い', dm ? '#c084fc' : '#9333ea'],
      payment: ['引き落とし', dm ? '#4ade80' : '#15803d'],
      transfer_out: ['振替', muted],
      transfer_in: ['振替', muted],
    }
    return types[t.type] || [t.type, muted]
  }

  const isSideNav = navStyle === 'side'

  return (
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : '70px', paddingLeft: 0, maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh' }}>

      {/* 引き落とし先未設定モーダル */}
      {paymentAlertModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)' }} onClick={() => setPaymentAlertModal(null)} />
          <div style={{ position: 'relative', background: dm ? '#1a1d2e' : '#fff', borderRadius: '16px', width: '100%', maxWidth: '380px', padding: '24px', zIndex: 1, boxShadow: '0 8px 32px rgba(0,0,0,0.3)' }}>
            <div style={{ fontSize: '15px', fontWeight: '600', color: ink, marginBottom: '12px' }}>引き落とし先が設定されていません</div>
            <div style={{ fontSize: '13px', color: muted, lineHeight: '1.7', marginBottom: '20px' }}>
              クレカ・後払いを使った月の明細で編集して引き落とし先を設定してください。<br /><br />
              口座・財布などが未登録の場合は先に資産管理ページで登録してください。
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button onClick={() => { setPaymentAlertModal(null); navigate('/assets') }}
                style={{ padding: '11px', background: 'transparent', border: `1px solid ${border}`, borderRadius: '10px', fontSize: '13px', color: muted, cursor: 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <AssetIcon type="bank" size={14} color={muted} /> 資産管理ページへ →
              </button>
              <button onClick={() => {
                const month = paymentAlertModal.date?.slice(0, 7)
                setPaymentAlertModal(null)
                if (month) { const [y, m] = month.split('-').map(Number); setCurrentDate(new Date(y, m - 1, 1)); window.scrollTo(0, 0) }
              }} style={{ padding: '11px', background: 'transparent', border: `1px solid ${border}`, borderRadius: '10px', fontSize: '13px', color: muted, cursor: 'pointer', textAlign: 'left' }}>
                この取引の明細画面へ（{paymentAlertModal.date?.slice(0, 7).replace('-', '年')}月）→
              </button>
              <button onClick={() => setPaymentAlertModal(null)}
                style={{ padding: '11px', background: 'transparent', border: 'none', fontSize: '13px', color: muted, cursor: 'pointer' }}>閉じる</button>
            </div>
          </div>
        </div>
      )}

      {/* 取引編集モーダル */}
      {editTx && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '20px 16px', overflowY: 'auto' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} onClick={() => setEditTx(null)} />
          <div style={{ position: 'relative', background: surface, borderRadius: '20px', width: '100%', maxWidth: '440px', padding: '24px', zIndex: 1, maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ fontSize: '15px', fontWeight: 'bold', color: ink, marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '7px' }}><ListIcn type="pencil" size={15} color={ink} /> 取引を編集</div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '12px', color: muted, marginBottom: '5px', display: 'block' }}>種別</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {getEditableTypeOptions(editTx.type).map(({ key, label, color }) => (
                  <button key={key} onClick={() => setEditForm(f => ({ ...f, type: key, category: '' }))} style={{
                    padding: '5px 14px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${editForm.type === key ? color : border}`,
                    background: editForm.type === key ? color : surface,
                    color: editForm.type === key ? '#fff' : ink,
                    fontWeight: editForm.type === key ? '600' : '400',
                  }}>{label}</button>
                ))}
              </div>
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '12px', color: muted, marginBottom: '5px', display: 'block' }}>金額</label>
              <input type="number" value={editForm.amount} onChange={e => setEditForm(f => ({ ...f, amount: e.target.value }))} style={inputStyle} />
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '12px', color: muted, marginBottom: '5px', display: 'block' }}>日付</label>
              <input type="date" value={editForm.date} onChange={e => setEditForm(f => ({ ...f, date: e.target.value }))} style={inputStyle} />
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '12px', color: muted, marginBottom: '5px', display: 'block' }}>カテゴリ</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {getEditCats().map(c => (
                  <button key={c.id} onClick={() => setEditForm(f => ({ ...f, category: c.name }))} style={{
                    padding: '5px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${editForm.category === c.name ? c.color : border}`,
                    background: editForm.category === c.name ? c.color : surface,
                    color: editForm.category === c.name ? '#fff' : ink,
                  }}>{c.name}</button>
                ))}
              </div>
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '12px', color: muted, marginBottom: '5px', display: 'block' }}>メモ</label>
              <input type="text" value={editForm.memo} onChange={e => setEditForm(f => ({ ...f, memo: e.target.value }))} placeholder="メモ（任意）" style={inputStyle} />
            </div>
            {!isTransfer(editTx.type) && (
              <div style={{ marginBottom: '20px' }}>
                <label style={{ fontSize: '12px', color: muted, marginBottom: '5px', display: 'block' }}>
                  {['credit', 'deferred'].includes(editTx.type) ? '引き落とし先' : '資産'}
                </label>
                {['credit', 'deferred'].includes(editTx.type) && (
                  <div style={{ fontSize: '11px', color: muted, marginBottom: '6px' }}>支払い時に残高が自動で減ります</div>
                )}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  <button onClick={() => setEditForm(f => ({ ...f, asset_id: '' }))} style={{
                    padding: '5px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                    border: `1px solid ${editForm.asset_id === '' ? ink : border}`,
                    background: editForm.asset_id === '' ? ink : surface,
                    color: editForm.asset_id === '' ? bg : ink,
                  }}>未設定</button>
                  {(['credit', 'deferred'].includes(editTx.type) ? assets.filter(a => a.type !== 'credit') : assets).map(a => (
                    <button key={a.id} onClick={() => setEditForm(f => ({ ...f, asset_id: a.id }))} style={{
                      padding: '5px 12px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                      border: `1px solid ${editForm.asset_id === a.id ? a.color : border}`,
                      background: editForm.asset_id === a.id ? a.color : surface,
                      color: editForm.asset_id === a.id ? '#fff' : ink,
                    }}><AssetIcon type={a.type} size={13} color={editForm.asset_id === a.id ? '#fff' : ink} /> {a.name}</button>
                  ))}
                </div>
              </div>
            )}
            <div style={{ marginBottom: '20px' }}>
              <label style={{ fontSize: '12px', color: muted, marginBottom: '6px', display: 'block' }}>レシート写真</label>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                {receiptPreview && (
                  <img src={receiptPreview} alt="レシート" style={{ width: '64px', height: '64px', objectFit: 'cover', borderRadius: '8px', border: `1px solid ${border}`, flexShrink: 0 }} />
                )}
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 14px', border: `1px solid ${border}`, borderRadius: '8px', fontSize: '12px', color: muted, cursor: 'pointer', background: inputBg }}>
                  <ListIcn type="camera" size={13} color={muted} /> {receiptPreview ? '撮り直す' : '撮影 / 選択'}
                  <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={handleReceiptCapture} />
                </label>
                {receiptPreview && (
                  <button onClick={() => { setReceiptPreview(null); setReceiptFile(null); setReceiptDeleted(true) }}
                    style={{ fontSize: '11px', color: dm ? '#f87171' : '#dc2626', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>削除</button>
                )}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => setEditTx(null)} style={{
                flex: 1, padding: '12px', background: surface, border: `1px solid ${border}`,
                borderRadius: '10px', color: muted, cursor: 'pointer', fontSize: '14px',
              }}>キャンセル</button>
              <button onClick={handleEditSave} disabled={editSaving || !isOnline} style={{
                flex: 2, padding: '12px', background: accent, border: 'none',
                borderRadius: '10px', color: '#fff', cursor: (editSaving || !isOnline) ? 'not-allowed' : 'pointer',
                fontSize: '14px', fontWeight: 'bold', opacity: (editSaving || !isOnline) ? 0.65 : 1,
              }}>{editSaving ? '保存中...' : !isOnline ? 'オフラインでは利用できません' : '保存する'}</button>
            </div>
          </div>
        </div>
      )}

      {/* 定期払い一覧モーダル */}
      {showRecurringList && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} onClick={() => setShowRecurringList(false)} />
          <div style={{ position: 'relative', background: surface, borderRadius: '20px', width: '100%', maxWidth: '480px', maxHeight: '80vh', overflow: 'hidden', zIndex: 1, display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '16px 20px', borderBottom: `1px solid ${border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '15px', fontWeight: 'bold', color: ink, display: 'flex', alignItems: 'center', gap: '6px' }}><ListIcn type="repeat" size={15} color={ink} /> 定期払い一覧</div>
              <button onClick={() => setShowRecurringList(false)} style={{ background: 'none', border: 'none', color: muted, cursor: 'pointer', fontSize: '20px' }}>×</button>
            </div>
            <div style={{ overflowY: 'auto', padding: '8px 16px' }}>
              {recurringSchedules.length === 0 ? (
                <div style={{ textAlign: 'center', color: muted, padding: '40px', fontSize: '13px' }}>定期払いがまだありません</div>
              ) : recurringSchedules.map(s => {
                const asset = assets.find(a => a.id === s.asset_id)
                return (
                  <div key={s.id} style={{ padding: '12px 0', borderBottom: `1px solid ${border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                        <span style={{ fontSize: '14px', fontWeight: 'bold', color: ink }}>{s.name}</span>
                        {!s.is_active && <span style={{ fontSize: '10px', color: muted, background: border, padding: '1px 6px', borderRadius: '4px' }}>停止中</span>}
                      </div>
                      <div style={{ fontSize: '11px', color: muted }}>
                        {scheduleIntervalLabel(s)} ¥{s.amount.toLocaleString()} · {s.category}
                        {asset && <span style={{ color: asset.color, marginLeft: '6px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}><AssetIcon type={asset.type} size={11} color={asset.color} />{asset.name}</span>}
                        {s.credit_card && <span style={{ color: accent, marginLeft: '6px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}><ListIcn type="card" size={11} color={accent} />{s.credit_card}</span>}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <span style={{ fontSize: '15px', fontWeight: 'bold', color: dm ? '#f87171' : '#c8553d' }}>-¥{s.amount.toLocaleString()}</span>
                      <button onClick={async () => { await supabase.from('recurring_schedules').update({ is_active: !s.is_active }).eq('id', s.id); fetchData() }}
                        style={{ fontSize: '11px', padding: '4px 8px', borderRadius: '6px', cursor: 'pointer', border: `1px solid ${border}`, background: 'none', color: s.is_active ? '#f87171' : '#34d399' }}>
                        {s.is_active ? '停止' : '再開'}
                      </button>
                      <button onClick={() => setDialog({
                        title: 'この定期支払いを削除しますか？',
                        message: 'この操作は取り消せません。',
                        confirmLabel: '削除する', danger: true,
                        onConfirm: async () => { await supabase.from('recurring_schedules').delete().eq('id', s.id); fetchData() },
                      })}
                        style={{ fontSize: '11px', padding: '4px 8px', borderRadius: '6px', cursor: 'pointer', border: 'none', background: 'none', color: '#ef4444' }}>削除</button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* ヘッダー */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '10px 16px 10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
          <div>
            <div style={{ fontSize: '18px', fontWeight: '700', color: ink }}>明細</div>
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button onClick={exportCSV} title="CSVダウンロード" style={{ background: surface, border: `1px solid ${border}`, color: muted, fontSize: '12px', padding: '6px 12px', borderRadius: '20px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}><ListIcn type="download" size={13} color={muted} /> CSV</button>
            <button onClick={() => navigate('/calendar')} title="カレンダー" style={{ background: surface, border: `1px solid ${border}`, color: muted, fontSize: '12px', padding: '6px 10px', borderRadius: '20px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}><ListIcn type="calendar" size={14} color={muted} /></button>
            <button onClick={() => navigate('/analysis')} title="分析" style={{ background: surface, border: `1px solid ${border}`, color: muted, fontSize: '12px', padding: '6px 10px', borderRadius: '20px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}><ListIcn type="chart" size={14} color={muted} /></button>
            <button onClick={() => navigate('/add', { state: { month: monthKey } })} style={{ background: accent, border: 'none', color: '#fff', fontSize: '12px', fontWeight: '700', padding: '6px 14px', borderRadius: '20px', cursor: 'pointer' }}>＋ 追加</button>
          </div>
        </div>

        <div style={{ background: surface, borderRadius: '14px', padding: '12px 16px', border: `1px solid ${border}`, marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <button onClick={() => setCurrentDate(d => subMonths(d, 1))} style={{ background: accentLight, border: `1px solid ${border}`, color: accent, width: '36px', height: '36px', borderRadius: '50%', cursor: 'pointer', fontSize: '18px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>‹</button>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '22px', fontWeight: '700', color: ink }}>{format(currentDate, 'yyyy年M月', { locale: ja })}</div>
              <div style={{ fontSize: '11px', color: muted, marginTop: '2px' }}>{filtered.length}件の取引</div>
            </div>
            <button onClick={() => setCurrentDate(d => addMonths(d, 1))} style={{ background: accentLight, border: `1px solid ${border}`, color: accent, width: '36px', height: '36px', borderRadius: '50%', cursor: 'pointer', fontSize: '18px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>›</button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
          {[
            { label: '収入', val: income, color: dm ? '#4ade80' : '#16a34a' },
            { label: '支出', val: expense, color: dm ? '#f87171' : '#dc2626' },
            { label: '貯金', val: saving, color: accent },
          ].map(item => (
            <div key={item.label} style={{ background: surface, borderRadius: '10px', padding: '8px 10px', border: `1px solid ${border}` }}>
              <div style={{ fontSize: '11px', color: muted, marginBottom: '3px' }}>{item.label}</div>
              <div style={{ fontSize: '15px', fontWeight: '600', color: item.color }}>¥{item.val.toLocaleString()}</div>
            </div>
          ))}
        </div>
      </div>

      {/* 検索・フィルター */}
      <div style={{ background: surface, padding: '10px 16px', borderBottom: `1px solid ${border}` }}>
        <input type="text" value={search} onChange={e => setSearch(e.target.value)}
          placeholder="店名・メモ・カテゴリ・口座・金額で検索..."
          style={{ width: '100%', padding: '8px 12px', border: `1px solid ${border}`, borderRadius: '20px', fontSize: '13px', background: inputBg, outline: 'none', color: ink, marginBottom: '8px', boxSizing: 'border-box' }}
        />
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {[
            { key: 'all', label: 'すべて' },
            { key: 'income', label: '収入' },
            { key: 'expense_group', label: '支出' },
            { key: 'saving', label: '貯金' },
            { key: 'credit_only', label: 'クレカ' },
            { key: 'card_group', label: 'カード・後払い' },
            { key: 'transfer', label: '振替' },
          ].map(f => (
            <button key={f.key} onClick={() => setFilterType(f.key)} style={{
              padding: '5px 13px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
              border: `1px solid ${filterType === f.key ? accent : border}`,
              background: filterType === f.key ? accent : surface,
              color: filterType === f.key ? '#fff' : muted,
            }}>{f.label}</button>
          ))}
          <button onClick={() => setShowDateFilter(v => !v)} style={{
            padding: '5px 13px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
            border: `1px solid ${(dateFrom || dateTo) ? accent : border}`,
            background: (dateFrom || dateTo) ? accentLight : surface,
            color: (dateFrom || dateTo) ? accent : muted,
            fontWeight: (dateFrom || dateTo) ? '600' : '400',
            display: 'inline-flex', alignItems: 'center', gap: '4px',
          }}><ListIcn type="calendar" size={11} color={(dateFrom || dateTo) ? accent : muted} /> 日付</button>
          <button onClick={() => navigate('/recurring')} style={{
            padding: '5px 13px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
            border: `1px solid ${accent}`, background: accentLight, color: accent, fontWeight: '600',
            display: 'inline-flex', alignItems: 'center', gap: '4px',
          }}><ListIcn type="repeat" size={11} color={accent} /> 固定費管理</button>
        </div>

        {/* 日付範囲フィルター */}
        {showDateFilter && (
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginTop: '8px', paddingTop: '8px', borderTop: `1px solid ${border}` }}>
            <span style={{ fontSize: '11px', color: muted }}>期間</span>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              style={{ padding: '5px 8px', border: `1px solid ${border}`, borderRadius: '8px', fontSize: '12px', background: surface, color: ink, outline: 'none' }} />
            <span style={{ fontSize: '11px', color: muted }}>〜</span>
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              style={{ padding: '5px 8px', border: `1px solid ${border}`, borderRadius: '8px', fontSize: '12px', background: surface, color: ink, outline: 'none' }} />
            {(dateFrom || dateTo) && (
              <button onClick={() => { setDateFrom(''); setDateTo('') }} style={{ padding: '4px 10px', borderRadius: '8px', border: 'none', background: border, color: muted, fontSize: '11px', cursor: 'pointer' }}>クリア</button>
            )}
          </div>
        )}
      </div>

      {/* 取引一覧 */}
      <div style={{ padding: '12px 16px' }}>
        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {[...Array(6)].map((_, i) => (
              <div key={i} className={dm ? 'sk-dark' : 'sk'} style={{ height: '64px', borderRadius: '12px' }} />
            ))}
          </div>
        ) : sortedDates.length === 0 ? (
          <div style={{ textAlign: 'center', color: muted, fontSize: '13px', padding: '40px' }}>
            {search || filterType !== 'all' || dateFrom || dateTo ? '該当する取引がありません' : 'まだ記録がありません'}
          </div>
        ) : sortedDates.map(date => (
          <div key={date} style={{ marginBottom: '16px' }}>
            <div style={{ fontSize: '12px', fontWeight: '600', color: ink, marginBottom: '6px', paddingLeft: '4px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>{format(new Date(date + 'T00:00:00'), 'M月d日（EEE）', { locale: ja })}</span>
              {(() => {
                const dayExp = grouped[date].filter(t => ['expense','credit','deferred'].includes(t.type)).reduce((s, t) => s + spendAmount(t), 0)
                const dayInc = grouped[date].filter(t => t.type === 'income').reduce((s,t) => s + t.amount, 0)
                return (
                  <>
                    {dayExp > 0 && <span style={{ fontSize: '12px', fontWeight: '400', color: muted }}>-¥{dayExp.toLocaleString()}</span>}
                    {dayInc > 0 && <span style={{ fontSize: '12px', fontWeight: '400', color: dm ? '#4ade80' : '#16a34a' }}>+¥{dayInc.toLocaleString()}</span>}
                  </>
                )
              })()}
            </div>
            {grouped[date].map(t => {
              const isIncome = t.type === 'income'
              const isSaving = t.type === 'saving'
              const isTransferTx = isTransfer(t.type)
              const isPaymentTx = t.type === 'payment'
              const isDiscount = isDiscountTx(t)
              const amtColor = isTransferTx ? muted : (isIncome || isDiscount) ? (dm ? '#4ade80' : '#16a34a') : isSaving ? accent : (dm ? '#f87171' : '#dc2626')
              const sign = isTransferTx ? '⇄ ' : isSaving ? (t.amount < 0 ? '↙ ' : '↗ ') : isPaymentTx ? '-' : (isIncome || isDiscount) ? '+' : '-'
              const catColor = getCatColor(t.category)
              const catIcon = getCatIcon(t.category)
              const hasReceipt = !!t.receipt_url
              const barColor = isIncome || isPaymentTx ? (dm ? '#4ade80' : '#16a34a') : t.type === 'saving' ? accent : isTransferTx ? muted : (dm ? '#f87171' : '#dc2626')
              const goal = goals.find(g => g.id === t.goal_id)
              const sourceAsset = assets.find(a => a.id === t.source_asset_id)
              const destinationAsset = assets.find(a => a.id === t.asset_id)
              const [typeLabel, typeColor] = getTypeBadge(t)
              const title = isSaving && goal ? (t.amount < 0 ? `${goal.label}（引き出し）` : goal.label) : (t.memo || t.category)
              return (
                <SwipeRow key={t.id} id={`tx-${t.id}`} onDelete={() => handleDelete(t.id)}>
                <div style={{
                  background: (showHighlight && t.id === highlightId) ? (dm ? '#1e3a5f' : '#eff6ff') : surface,
                  transition: 'background 0.8s ease',
                  border: `1px solid ${(showHighlight && t.id === highlightId) ? (dm ? '#3b6fd4' : '#93c5fd') : border}`,
                  borderLeft: `3px solid ${barColor}`, borderRadius: '12px',
                  padding: '11px 14px',
                  display: 'flex', alignItems: 'center', gap: '10px',
                  opacity: t.is_paid ? 0.78 : 1,
                }}>
                  <div style={{ width: '22px', textAlign: 'center', flexShrink: 0 }}>
                    {catIcon && !catIcon.startsWith('ti-')
                      ? <CatIcon id={catIcon} size={16} color={catColor} />
                      : <div style={{ width: '9px', height: '9px', borderRadius: '50%', background: catColor, margin: '0 auto' }} />
                    }
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '14px', fontWeight: '500', color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {title}
                    </div>
                    <div style={{ fontSize: '12px', color: muted, marginTop: '3px', display: 'flex', gap: '5px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <span>{fmtJST(t.created_at, t.updated_at)}</span>
                      <span style={{ background: typeColor + '1f', color: typeColor, padding: '1px 7px', borderRadius: '4px', fontWeight: '700' }}>{typeLabel}</span>
                      {t.category && (
                        <span style={{ background: catColor + '22', color: catColor, padding: '1px 7px', borderRadius: '4px', fontWeight: '500' }}>{t.category}</span>
                      )}
                      {isSaving && goal && <span style={{ color: accent, background: accentLight, padding: '1px 6px', borderRadius: '4px' }}>目標：{goal.label}</span>}
                      {!isSaving && t.type === 'expense' && goal && <span style={{ color: accent, background: accentLight, padding: '1px 6px', borderRadius: '4px' }}>貯金から：{goal.label}</span>}
                      {isSaving && sourceAsset && <span style={{ color: sourceAsset.color, background: sourceAsset.color + '22', padding: '1px 5px', borderRadius: '4px' }}>{t.amount < 0 ? '入れる：' : '出す：'}{sourceAsset.name}</span>}
                      {destinationAsset && <span style={{ color: destinationAsset.color, background: destinationAsset.color + '22', padding: '1px 5px', borderRadius: '4px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}><AssetIcon type={destinationAsset.type} size={11} color={destinationAsset.color} />{isSaving ? (t.amount < 0 ? '出す：' : '入れる：') : ''}{destinationAsset.name}</span>}
                      <span style={{
                        color: muted, background: dm ? '#252a3a' : '#f5f2ee',
                        padding: '1px 6px', borderRadius: '4px',
                      }}>{getBalanceImpact(t)}</span>
                      {t.is_credit && <span style={{ color: accent, background: accentLight, padding: '1px 5px', borderRadius: '4px' }}>クレカ · {t.billing_month?.replace('-', '年')}月請求</span>}
                      {t.type === 'deferred' && <span style={{ color: accent, background: accentLight, padding: '1px 5px', borderRadius: '4px' }}>{t.credit_card} · {t.billing_month?.replace('-', '年')}月請求</span>}
                      {t.is_recurring && <span style={{ color: muted, background: border, padding: '1px 5px', borderRadius: '4px' }}>定期</span>}
                      {t.advance_amount > 0 && <span style={{ color: accent, background: accentLight, padding: '1px 6px', borderRadius: '4px' }}>立替 ¥{t.advance_amount.toLocaleString()}{t.advance_person ? `（${t.advance_person}）` : ''}</span>}
                      {isPaymentTx && <span style={{ color: dm ? '#4ade80' : '#16a34a', background: dm ? 'rgba(74,222,128,0.1)' : '#f0fdf4', padding: '1px 5px', borderRadius: '4px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}><ListIcn type="card" size={10} color={dm ? '#4ade80' : '#16a34a'} /> 引き落とし</span>}
                      {hasReceipt && <span style={{ color: muted, background: border, padding: '1px 5px', borderRadius: '4px', display: 'inline-flex', alignItems: 'center' }}><ListIcn type="camera" size={10} color={muted} /></span>}
                      {(t.is_credit || t.type === 'deferred') && (
                        <button onClick={() => handleTogglePaid(t)} style={{
                          fontSize: '10px', padding: '2px 7px', borderRadius: '4px', cursor: 'pointer', border: 'none',
                          background: t.is_paid ? (dm ? 'rgba(74,222,128,0.15)' : '#f0fdf4') : accentLight,
                          color: t.is_paid ? (dm ? '#4ade80' : '#16a34a') : accent,
                          fontWeight: '600',
                        }}>
                          {t.is_paid ? <><ListIcn type="check" size={10} color="currentColor" /> 支払済</> : '未払い'}
                        </button>
                      )}
                    </div>
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: '700', color: amtColor, flexShrink: 0 }}>
                    {sign}¥{Math.abs(t.amount).toLocaleString()}
                  </div>
                  {!isTransferTx && !isPaymentTx && !(isSaving && t.saving_mode) && (
                    <button onClick={() => openEdit(t)} style={{ background: 'none', border: 'none', color: muted, cursor: 'pointer', padding: '2px 4px', flexShrink: 0, display: 'flex', alignItems: 'center' }}><ListIcn type="pencil" size={14} color={muted} /></button>
                  )}
                  <button onClick={() => handleDelete(t.id)} style={{ background: 'none', border: 'none', color: muted, cursor: 'pointer', fontSize: '16px', padding: '2px 4px', flexShrink: 0 }}>×</button>
                </div>
                </SwipeRow>
              )
            })}
          </div>
        ))}
      </div>

      {pendingDelete && (
        <div style={{
          position: 'fixed', left: '50%', bottom: navStyle === 'bottom' ? '78px' : '20px',
          transform: 'translateX(-50%)', zIndex: 1000,
          width: 'calc(100% - 32px)', maxWidth: '440px',
          background: '#292524', color: '#fff',
          borderRadius: '12px', padding: '11px 14px',
          boxShadow: '0 8px 28px rgba(0,0,0,0.25)',
          display: 'flex', alignItems: 'center', gap: '12px',
          boxSizing: 'border-box',
        }}>
          <span style={{ flex: 1, fontSize: '13px', lineHeight: 1.4 }}>
            「{pendingDelete.tx.memo || goals.find(g => g.id === pendingDelete.tx.goal_id)?.label || pendingDelete.tx.category || '取引'}」を削除します
            {pendingDelete.tx.asset_id && <span style={{ display: 'block', fontSize: '11px', opacity: 0.78 }}>口座残高も自動で元に戻ります</span>}
          </span>
          <button onClick={undoDelete} style={{
            border: 'none', background: 'transparent', color: '#fbbf24',
            fontSize: '13px', fontWeight: '700', cursor: 'pointer',
            padding: '5px 2px', whiteSpace: 'nowrap',
          }}>元に戻す</button>
        </div>
      )}
      <ActionNotice notice={notice} darkMode={darkMode} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
    </div>
  )
}
