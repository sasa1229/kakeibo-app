import { useEffect, useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { CatIcon } from '../lib/catIcons'
import { supabase } from '../lib/supabaseOffline'
import { format, subMonths, addMonths } from 'date-fns'
import { ja } from 'date-fns/locale'
import { getTheme } from '../lib/theme'
import AssetIcon from '../components/AssetIcon'
import { fmtJST } from '../lib/utils'

function SwipeRow({ children, onDelete }) {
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
    <div style={{ position: 'relative', marginBottom: '6px', overflow: 'hidden', borderRadius: '12px' }}>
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

function ListIcn({ type, size = 14, color = 'currentColor' }) {
  const p = { width: size, height: size, fill: 'none', stroke: color, strokeWidth: '1.8', strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24', display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }
  switch (type) {
    case 'calendar': return <svg {...p}><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
    case 'chart':    return <svg {...p}><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
    case 'download': return <svg {...p}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
    case 'repeat':   return <svg {...p}><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
    case 'card':     return <svg {...p}><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/><line x1="6" y1="15" x2="10" y2="15"/></svg>
    case 'camera':   return <svg {...p}><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
    case 'search':   return <svg {...p}><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
    case 'check':    return <svg {...p}><polyline points="20 6 9 17 4 12"/></svg>
    case 'pencil':   return <svg {...p}><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
    case 'trash':    return <svg {...p}><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
    default:         return <svg {...p}><circle cx="12" cy="12" r="4"/></svg>
  }
}


export default function List({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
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
  const [filterType, setFilterType] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [showDateFilter, setShowDateFilter] = useState(false)
  const [categories, setCategories] = useState([])
  const [assets, setAssets] = useState([])
  const [recurringSchedules, setRecurringSchedules] = useState([])
  const [showRecurringList, setShowRecurringList] = useState(false)
  const [editTx, setEditTx] = useState(null)
  const [editForm, setEditForm] = useState({})
  const [paymentAlertModal, setPaymentAlertModal] = useState(null)
  const [receiptPreview, setReceiptPreview] = useState(null)
  const [receiptFile, setReceiptFile] = useState(null)
  const [receiptDeleted, setReceiptDeleted] = useState(false)

  const { dm, accent: _a, accentLight, bg, surface, ink, muted, border, inputBg } = getTheme(darkMode, accentColor)
  const accent = dm ? _a + 'cc' : _a

  const monthKey = format(currentDate, 'yyyy-MM')

  useEffect(() => {
    sessionStorage.setItem('listMonth', monthKey)
    return () => sessionStorage.removeItem('listMonth')
  }, [monthKey])

  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  useEffect(() => { fetchData() }, [currentDate])

  async function fetchData() {
    setLoading(true)
    const [{ data: txData }, { data: catData }, { data: assetData }, { data: rsData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id).order('date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('categories').select('*').eq('user_id', session.user.id),
      supabase.from('assets').select('*').eq('user_id', session.user.id),
      supabase.from('recurring_schedules').select('*').eq('user_id', session.user.id).order('created_at'),
    ])
    if (txData) setTransactions(txData.filter(t => t.date?.startsWith(monthKey)))
    if (catData) setCategories(catData)
    if (assetData) setAssets(assetData)
    if (rsData) setRecurringSchedules(rsData)
    setLoading(false)
  }

  async function handleDelete(id) {
    if (!confirm('この取引を削除しますか？')) return
    const tx = transactions.find(t => t.id === id)
    if (tx && tx.asset_id) {
      const isPaymentType = (type) => type === 'credit' || type === 'deferred' || type === 'payment'
      if (!isPaymentType(tx.type)) {
        const { data: latestAsset } = await supabase.from('assets').select('balance').eq('id', tx.asset_id).single()
        if (latestAsset) {
          const sign = tx.type === 'income' ? -1 : 1
          await supabase.from('assets').update({ balance: latestAsset.balance + sign * tx.amount }).eq('id', tx.asset_id)
        }
      }
      if (tx.type === 'transfer_out') {
        const { data: pairedTx } = await supabase.from('transactions')
          .select('*')
          .eq('user_id', session.user.id)
          .eq('type', 'transfer_in')
          .eq('date', tx.date)
          .eq('amount', tx.amount)
          .eq('memo', tx.memo)
          .limit(1)
          .single()
        if (pairedTx?.asset_id) {
          const { data: toAsset } = await supabase.from('assets').select('balance').eq('id', pairedTx.asset_id).single()
          if (toAsset) {
            await supabase.from('assets').update({ balance: toAsset.balance - pairedTx.amount }).eq('id', pairedTx.asset_id)
          }
          await supabase.from('transactions').delete().eq('id', pairedTx.id)
        }
      }
      if (tx.type === 'payment') {
        const { data: latestAsset } = await supabase.from('assets').select('balance').eq('id', tx.asset_id).single()
        if (latestAsset) await supabase.from('assets').update({ balance: latestAsset.balance + tx.amount }).eq('id', tx.asset_id)
        if (tx.payment_ref_ids && tx.payment_ref_ids.length > 0) {
          await supabase.from('transactions').update({ is_paid: false }).in('id', tx.payment_ref_ids)
        }
      }
    }
    await supabase.from('transactions').delete().eq('id', id).eq('user_id', session.user.id)
    fetchData()
  }

  async function handleTogglePaid(t) {
    if (!t.is_paid) {
      const { data: cards } = await supabase.from('credit_cards').select('*').eq('user_id', session.user.id)
      const { data: allAssets } = await supabase.from('assets').select('*').eq('user_id', session.user.id)
      const todayStr = new Date().toISOString().slice(0, 10)
      const card = (cards || []).find(c => c.name === t.credit_card)
      const billingAssetId = card?.billing_asset_id || t.asset_id || null
      const billingAsset = billingAssetId ? allAssets?.find(a => a.id === billingAssetId) : null
      if (!billingAsset) {
        setPaymentAlertModal({ memo: t.memo || t.category, date: t.date })
        return
      }
      const assetBalance = billingAsset.balance || 0
      const deduct = Math.min(assetBalance, t.amount)
      await supabase.from('assets').update({ balance: assetBalance - deduct }).eq('id', billingAsset.id)
      await supabase.from('transactions').insert({
        user_id: session.user.id, type: 'payment', amount: t.amount, date: todayStr,
        category: 'クレカ支払い', memo: `${billingAsset.name}から¥${t.amount.toLocaleString()}引き落とし`,
        asset_id: billingAsset.id, payment_ref_ids: [t.id], is_paid: true,
      })
      await supabase.from('transactions').update({ is_paid: true }).eq('id', t.id)
    } else {
      const { data: payTxs } = await supabase.from('transactions')
        .select('*').eq('user_id', session.user.id).eq('type', 'payment')
        .contains('payment_ref_ids', [t.id])
      if (payTxs && payTxs.length > 0) {
        for (const payTx of payTxs) {
          if (payTx.asset_id) {
            const { data: asset } = await supabase.from('assets').select('balance').eq('id', payTx.asset_id).single()
            if (asset) await supabase.from('assets').update({ balance: asset.balance + payTx.amount }).eq('id', payTx.asset_id)
          }
          await supabase.from('transactions').delete().eq('id', payTx.id)
        }
      }
      await supabase.from('transactions').update({ is_paid: false }).eq('id', t.id)
    }
    fetchData()
  }

  async function handleBulkPay(payType) {
    const unpaid = transactions.filter(t =>
      (payType === 'credit' ? t.is_credit : t.type === 'deferred') && !t.is_paid
    )
    if (unpaid.length === 0) return
    const total = unpaid.reduce((s, t) => s + t.amount, 0)
    const label = payType === 'credit' ? 'クレカ' : '後払い'
    if (!confirm(`${label}の未払い ${unpaid.length}件・合計¥${total.toLocaleString()} を一括で支払済にしますか？`)) return

    const { data: cards } = await supabase.from('credit_cards').select('*').eq('user_id', session.user.id)
    const { data: allAssets } = await supabase.from('assets').select('*').eq('user_id', session.user.id)
    const todayStr = new Date().toISOString().slice(0, 10)

    const groups = {}
    const skipped = []
    for (const t of unpaid) {
      const card = (cards || []).find(c => c.name === t.credit_card)
      const billingAssetId = card?.billing_asset_id || t.asset_id || null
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

    for (const { asset, txs, total: groupTotal } of Object.values(groups)) {
      const { data: latestAsset } = await supabase.from('assets').select('balance').eq('id', asset.id).single()
      const currentBalance = latestAsset?.balance || 0
      await supabase.from('assets').update({ balance: currentBalance - groupTotal }).eq('id', asset.id)
      await supabase.from('transactions').insert({
        user_id: session.user.id, type: 'payment', amount: groupTotal, date: todayStr,
        category: 'クレカ支払い',
        memo: `${asset.name}から¥${groupTotal.toLocaleString()}引き落とし（${txs.length}件）`,
        asset_id: asset.id, payment_ref_ids: txs.map(t => t.id), is_paid: true,
      })
      await supabase.from('transactions').update({ is_paid: true }).in('id', txs.map(t => t.id))
    }

    if (skipped.length > 0) alert(`${skipped.length}件は引き落とし先が未設定のためスキップされました`)
    fetchData()
  }

  function openEdit(t) {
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
    if (!editForm.amount || parseInt(editForm.amount) <= 0) return alert('金額を入力してください')
    const newAmount = parseInt(editForm.amount)
    const oldAmount = editTx.amount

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

    await supabase.from('transactions').update({
      type: editForm.type, amount: newAmount, date: editForm.date,
      memo: editForm.memo, category: editForm.category,
      asset_id: editForm.asset_id || null, updated_at: new Date().toISOString(),
      receipt_url: receiptUrl,
    }).eq('id', editTx.id)
    const oldAssetId = editTx.asset_id
    const newAssetId = editForm.asset_id || null
    const isPaymentType = (type) => type === 'credit' || type === 'deferred' || type === 'payment'
    if (!isPaymentType(editTx.type) && !isPaymentType(editForm.type)) {
      const oldSign = editTx.type === 'income' ? 1 : -1
      const newSign = editForm.type === 'income' ? 1 : -1
      if (oldAssetId && oldAssetId !== newAssetId) {
        const oldAsset = assets.find(a => a.id === oldAssetId)
        if (oldAsset) await supabase.from('assets').update({ balance: oldAsset.balance - oldSign * oldAmount }).eq('id', oldAssetId)
      }
      if (newAssetId && newAssetId !== oldAssetId) {
        const newAsset = assets.find(a => a.id === newAssetId)
        if (newAsset) await supabase.from('assets').update({ balance: newAsset.balance + newSign * newAmount }).eq('id', newAssetId)
      }
      if (oldAssetId && oldAssetId === newAssetId) {
        const asset = assets.find(a => a.id === oldAssetId)
        if (asset) await supabase.from('assets').update({ balance: asset.balance - oldSign * oldAmount + newSign * newAmount }).eq('id', oldAssetId)
      }
    }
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
    const matchSearch = search === '' || (t.memo || '').includes(search) || (t.category || '').includes(search)
    const matchType = filterType === 'all' ? true : filterType === 'payment' ? t.type === 'payment' : t.type === filterType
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
  const expense = transactions.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + t.amount, 0)
  const saving = transactions.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)

  const inputStyle = {
    width: '100%', padding: '9px 12px', border: `1px solid ${border}`,
    borderRadius: '10px', fontSize: '14px', background: inputBg, color: ink,
    outline: 'none', boxSizing: 'border-box',
  }

  function getCatIcon(name) {
    return categories.find(c => c.name === name)?.icon || null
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
                {[
                  { key: 'income', label: '収入', color: '#34d399' },
                  { key: 'expense', label: '支出', color: '#f87171' },
                  { key: 'saving', label: '貯金', color: '#60a5fa' },
                  { key: 'credit', label: 'クレカ', color: '#fb923c' },
                  { key: 'deferred', label: '後払い', color: '#c084fc' },
                ].map(({ key, label, color }) => (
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
              <button onClick={handleEditSave} style={{
                flex: 2, padding: '12px', background: accent, border: 'none',
                borderRadius: '10px', color: '#fff', cursor: 'pointer', fontSize: '14px', fontWeight: 'bold',
              }}>保存する</button>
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
                        {s.payment_months > 1 ? `${s.payment_months}ヶ月ごと${s.payment_day}日` : `毎月${s.payment_day}日`} ¥{s.amount.toLocaleString()} · {s.category}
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
                      <button onClick={async () => { if (!confirm('削除しますか？')) return; await supabase.from('recurring_schedules').delete().eq('id', s.id); fetchData() }}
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
          placeholder="メモ・カテゴリで検索..."
          style={{ width: '100%', padding: '8px 12px', border: `1px solid ${border}`, borderRadius: '20px', fontSize: '13px', background: inputBg, outline: 'none', color: ink, marginBottom: '8px', boxSizing: 'border-box' }}
        />
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {[
            { key: 'all', label: 'すべて' },
            { key: 'income', label: '収入' },
            { key: 'expense', label: '支出' },
            { key: 'saving', label: '貯金' },
            { key: 'credit', label: 'クレカ' },
            { key: 'deferred', label: '後払い' },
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
          <button onClick={() => setShowRecurringList(true)} style={{
            padding: '5px 13px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
            border: `1px solid ${accent}`, background: accentLight, color: accent, fontWeight: '600',
            display: 'inline-flex', alignItems: 'center', gap: '4px',
          }}><ListIcn type="repeat" size={11} color={accent} /> 定期</button>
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

      {/* 一括支払いバー */}
      {(() => {
        const unpaidCredit = transactions.filter(t => t.is_credit && !t.is_paid)
        const unpaidDeferred = transactions.filter(t => t.type === 'deferred' && !t.is_paid)
        if (unpaidCredit.length === 0 && unpaidDeferred.length === 0) return null
        return (
          <div style={{ padding: '10px 16px', background: surface, borderBottom: `1px solid ${border}` }}>
            <div style={{ fontSize: '11px', color: muted, marginBottom: '7px', fontWeight: '600' }}>一括支払い</div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {unpaidCredit.length > 0 && (
                <button onClick={() => handleBulkPay('credit')} style={{
                  padding: '8px 14px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                  background: accent, border: 'none', color: '#fff', fontWeight: '600',
                  display: 'flex', alignItems: 'center', gap: '5px',
                }}>
                  <ListIcn type="card" size={12} color="#fff" />
                  クレカ {unpaidCredit.length}件 ¥{unpaidCredit.reduce((s, t) => s + t.amount, 0).toLocaleString()}
                </button>
              )}
              {unpaidDeferred.length > 0 && (
                <button onClick={() => handleBulkPay('deferred')} style={{
                  padding: '8px 14px', borderRadius: '20px', fontSize: '12px', cursor: 'pointer',
                  background: dm ? '#c084fc' : '#9333ea', border: 'none', color: '#fff', fontWeight: '600',
                  display: 'flex', alignItems: 'center', gap: '5px',
                }}>
                  <ListIcn type="repeat" size={12} color="#fff" />
                  後払い {unpaidDeferred.length}件 ¥{unpaidDeferred.reduce((s, t) => s + t.amount, 0).toLocaleString()}
                </button>
              )}
            </div>
          </div>
        )
      })()}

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
                const dayExp = grouped[date].filter(t => ['expense','credit','deferred'].includes(t.type)).reduce((s,t) => s + t.amount, 0)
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
              const amtColor = isTransferTx ? muted : isIncome ? (dm ? '#4ade80' : '#16a34a') : isSaving ? accent : (dm ? '#f87171' : '#dc2626')
              const sign = isTransferTx ? '⇄ ' : isPaymentTx ? '-' : isIncome ? '+' : '-'
              const catColor = getCatColor(t.category)
              const catIcon = getCatIcon(t.category)
              const hasReceipt = !!t.receipt_url
              const barColor = isIncome || isPaymentTx ? (dm ? '#4ade80' : '#16a34a') : t.type === 'saving' ? accent : isTransferTx ? muted : (dm ? '#f87171' : '#dc2626')
              return (
                <SwipeRow key={t.id} onDelete={() => handleDelete(t.id)}>
                <div style={{
                  background: surface, border: `1px solid ${border}`, borderLeft: `3px solid ${barColor}`, borderRadius: '12px',
                  padding: '11px 14px',
                  display: 'flex', alignItems: 'center', gap: '10px',
                  opacity: t.is_paid ? 0.55 : 1,
                }}>
                  <div style={{ width: '22px', textAlign: 'center', flexShrink: 0 }}>
                    {catIcon && !catIcon.startsWith('ti-')
                      ? <CatIcon id={catIcon} size={16} color={catColor} />
                      : <div style={{ width: '9px', height: '9px', borderRadius: '50%', background: catColor, margin: '0 auto' }} />
                    }
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '14px', fontWeight: '500', color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {t.memo || t.category}
                    </div>
                    <div style={{ fontSize: '12px', color: muted, marginTop: '3px', display: 'flex', gap: '5px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <span>{fmtJST(t.created_at, t.updated_at)}</span>
                      {t.category && (
                        <span style={{ background: catColor + '22', color: catColor, padding: '1px 7px', borderRadius: '4px', fontWeight: '500' }}>{t.category}</span>
                      )}
                      {t.asset_id && (() => {
                        const a = assets.find(x => x.id === t.asset_id)
                        return a ? <span style={{ color: a.color, background: a.color + '22', padding: '1px 5px', borderRadius: '4px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}><AssetIcon type={a.type} size={11} color={a.color} />{a.name}</span> : null
                      })()}
                      {t.is_credit && <span style={{ color: accent, background: accentLight, padding: '1px 5px', borderRadius: '4px' }}>クレカ · {t.billing_month?.replace('-', '年')}月請求</span>}
                      {t.type === 'deferred' && <span style={{ color: accent, background: accentLight, padding: '1px 5px', borderRadius: '4px' }}>{t.credit_card} · {t.billing_month?.replace('-', '年')}月請求</span>}
                      {t.is_recurring && <span style={{ color: muted, background: border, padding: '1px 5px', borderRadius: '4px' }}>定期</span>}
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
                    {sign}¥{t.amount.toLocaleString()}
                  </div>
                  {!isTransferTx && (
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
    </div>
  )
}
