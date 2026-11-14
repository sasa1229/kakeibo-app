import { useEffect, useRef, useState } from 'react'
import { getUserErrorMessage } from '../lib/userError'
import { clearLocalBilling, moveLocalBilling } from '../lib/paymentServices'
import { moveItem, sortOrderChanges } from '../lib/sortOrder'
import { supabase } from '../lib/supabaseOffline'
import { CatIcon, CAT_ICON_LIST } from '../lib/catIcons'
import { getReadableColors, getTheme } from '../lib/theme'
import ActionNotice from './ActionNotice'
import ConfirmDialog from './ConfirmDialog'

const PRESET_COLORS = [
  '#ef4444', '#f97316', '#f59e0b', '#84cc16',
  '#10b981', '#2d6a4f', '#06b6d4', '#3b82f6',
  '#1d4e8f', '#8b5cf6', '#c2185b', '#5e35b1',
  '#6b7280', '#1c1816',
]

const TYPE_LABELS = {
  income: '収入',
  expense: '支出',
  saving: '貯金',
  credit_card: 'クレカ',
  deferred: '後払い',
}

const DEFAULT_CARDS = [
  { name: '楽天カード', kind: 'credit_card', color: '#ef4444' },
  { name: '三井住友カード', kind: 'credit_card', color: '#3b82f6' },
  { name: 'ペイディ', kind: 'deferred', color: '#8b5cf6' },
]

function IconPicker({ value, onChange, selectedColor, dm, border, surface, muted, bg }) {
  return (
    <div style={{ marginBottom: '10px' }}>
      <div style={{ fontSize: '13px', color: muted, marginBottom: '6px' }}>アイコン</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
        <button
          onClick={() => onChange('')}
          style={{
            width: '36px', height: '36px', borderRadius: '8px', cursor: 'pointer',
            border: `1.5px solid ${value === '' ? (dm ? '#fff' : '#1c1816') : border}`,
            background: value === '' ? (dm ? '#fff' : '#1c1816') : surface,
            color: value === '' ? (dm ? '#1c1816' : '#fff') : muted,
            fontSize: '12px', fontFamily: 'monospace', flexShrink: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >なし</button>
        {CAT_ICON_LIST.map(iconId => {
          const sel = value === iconId
          return (
            <button
              key={iconId}
              onClick={() => onChange(iconId)}
              style={{
                width: '36px', height: '36px', borderRadius: '8px', cursor: 'pointer', flexShrink: 0,
                border: `1.5px solid ${sel ? selectedColor : border}`,
                background: sel ? selectedColor + '22' : surface,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <CatIcon id={iconId} size={18} color={sel ? selectedColor : muted} />
            </button>
          )
        })}
      </div>
    </div>
  )
}

// budgetsテーブルのcategory列は現在 __period:{mode}:{periodId}:{encodeURIComponent(baseKey)} という
// 期間プレフィックス付きキー(src/lib/budgetPeriods.js の makeBudgetPeriodKey)で保存される。
// カテゴリ名変更・削除時は、この形式のキーも含めて全期間分を探して更新/削除する必要がある。
function isBudgetKeyForCategory(key, name) {
  if (key === name || key === `__cyc:${name}`) return true
  const m = key.match(/^__period:[^:]+:[^:]+:(.+)$/)
  if (!m) return false
  const decoded = decodeURIComponent(m[1])
  return decoded === name || decoded === `__cyc:${name}`
}

function renameBudgetKey(key, oldName, newName) {
  if (key === oldName) return newName
  if (key === `__cyc:${oldName}`) return `__cyc:${newName}`
  const m = key.match(/^(__period:[^:]+:[^:]+:)(.+)$/)
  if (!m) return key
  const decoded = decodeURIComponent(m[2])
  if (decoded === oldName) return m[1] + encodeURIComponent(newName)
  if (decoded === `__cyc:${oldName}`) return m[1] + encodeURIComponent(`__cyc:${newName}`)
  return key
}

export default function CategoryManager({ session, onClose, darkMode, accentColor = 'rose', initialTab }) {
  const [categories, setCategories] = useState([])
  const [paymentServices, setPaymentServices] = useState([])
  const [assets, setAssets] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeType, setActiveType] = useState(initialTab || 'expense')
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState('#3b82f6')
  const [newBillingAssetId, setNewBillingAssetId] = useState('')
  const [newBillingDay, setNewBillingDay] = useState('')
  const [editBillingDay, setEditBillingDay] = useState('')
  const [editId, setEditId] = useState(null)
  // 並び替え中の順番
  const [orderDraft, setOrderDraft] = useState(null)
  const [orderSaving, setOrderSaving] = useState(false)
  const [editName, setEditName] = useState('')
  const [editColor, setEditColor] = useState('')
  const [editBillingAssetId, setEditBillingAssetId] = useState('')
  const [editBudget, setEditBudget] = useState(null)
  const [newBudget, setNewBudget] = useState(null)
  const [editIcon, setEditIcon] = useState('')
  const [newIcon, setNewIcon] = useState('')
  const [notice, setNotice] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [budgetKeys, setBudgetKeys] = useState([])

  const { dm, bg, surface, ink, border, inputBg } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)
  const listRef = useRef(null)

  useEffect(() => {
    if (adding && listRef.current) listRef.current.scrollTo({ top: 0, behavior: 'smooth' })
  }, [adding])

  function notify(message) {
    setNotice({ type: 'error', title: '入力を確認してください', message })
  }

  const inputStyle = {
    width: '100%', padding: '11px 13px', border: `1px solid ${border}`,
    borderRadius: '12px', fontSize: '16px', background: inputBg,
    outline: 'none', color: ink, boxSizing: 'border-box',
  }

  useEffect(() => { fetchAll() }, [])

  async function fetchAll() {
    setLoading(true)
    const [{ data: catData }, { data: psData }, { data: aData }, { data: budgetData }] = await Promise.all([
      supabase.from('categories').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at'),
      supabase.from('payment_services').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at'),
      supabase.from('assets').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at'),
      supabase.from('budgets').select('category').eq('user_id', session.user.id),
    ])
    if (aData) setAssets(aData)
    if (budgetData) setBudgetKeys(budgetData.map(b => b.category))
    if (catData) {
      if (catData.length === 0) {
        await supabase.rpc('insert_default_categories', { uid: session.user.id })
        fetchAll()
        return
      }
      setCategories(catData)
    }
    if (psData) {
      if (psData.length === 0) {
        const inserts = DEFAULT_CARDS.map((c, i) => ({
          user_id: session.user.id, name: c.name, kind: c.kind, color: c.color, sort_order: i + 1
        }))
        await supabase.from('payment_services').insert(inserts)
        const { data: psData2 } = await supabase.from('payment_services').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at')
        if (psData2) setPaymentServices(psData2)
      } else {
        await moveLocalBilling(supabase, psData, aData)
        setPaymentServices(psData)
      }
    }
    setLoading(false)
  }

  const isPaymentTab = activeType === 'credit_card' || activeType === 'deferred'

  // 空欄は null（設定のクレカ支払日を使う）、範囲外は false
  function parseBillingDay(value) {
    if (value === '' || value === null || value === undefined) return null
    const day = Number(value)
    return Number.isInteger(day) && day >= 1 && day <= 31 ? day : false
  }

  async function handleAdd() {
    const trimmedName = newName.trim()
    if (!trimmedName) return notify('名前を入力してください')
    const isDuplicate = isPaymentTab
      ? paymentServices.some(p => p.kind === activeType && p.name === trimmedName)
      : categories.some(c => c.type === activeType && c.name === trimmedName)
    if (isDuplicate) return notify('同じ名前がすでに登録されています')
    if (isPaymentTab) {
      const maxOrder = Math.max(0, ...paymentServices.filter(p => p.kind === activeType).map(p => p.sort_order ?? 0)) + 1
      const day = parseBillingDay(newBillingDay)
      if (day === false) return notify('引き落とし日は1〜31で入力してください')
      const { error } = await supabase.from('payment_services').insert({
        user_id: session.user.id, name: newName.trim(), kind: activeType, color: newColor, sort_order: maxOrder,
        billing_day: day, billing_asset_id: newBillingAssetId || null,
      })
      if (error) return setNotice({ type: 'error', title: '保存できませんでした', message: getUserErrorMessage(error, 'カードの保存に失敗しました') })
    } else {
      const maxOrder = Math.max(0, ...categories.filter(c => c.type === activeType).map(c => c.sort_order ?? 0)) + 1
      await supabase.from('categories').insert({
        user_id: session.user.id, name: newName.trim(), type: activeType, color: newColor, sort_order: maxOrder,
        budget: activeType === 'expense' ? (newBudget || null) : null,
        icon: newIcon || null,
      })
    }
    setNewName(''); setNewColor('#3b82f6'); setNewBillingAssetId(''); setNewBillingDay(''); setAdding(false); setNewIcon('')
    fetchAll()
  }

  async function handleEdit(item) {
    const trimmedEditName = editName.trim()
    if (!trimmedEditName) return notify('名前を入力してください')
    const isDuplicate = isPaymentTab
      ? paymentServices.some(p => p.kind === activeType && p.name === trimmedEditName && p.id !== item.id)
      : categories.some(c => c.type === activeType && c.name === trimmedEditName && c.id !== item.id)
    if (isDuplicate) return notify('同じ名前がすでに登録されています')
    if (isPaymentTab) {
      const day = parseBillingDay(editBillingDay)
      if (day === false) return notify('引き落とし日は1〜31で入力してください')
      const { error } = await supabase.from('payment_services').update({ name: editName.trim(), color: editColor, billing_day: day, billing_asset_id: editBillingAssetId || null }).eq('id', item.id)
      if (error) return setNotice({ type: 'error', title: '保存できませんでした', message: getUserErrorMessage(error, 'カードの保存に失敗しました') })
      clearLocalBilling(item.id)
      if (editBillingAssetId) {
        await supabase.from('transactions')
          .update({ asset_id: editBillingAssetId })
          .eq('user_id', session.user.id)
          .eq('credit_card', item.name)
          .neq('is_paid', true)
      }
    } else {
      await supabase.from('categories').update({ name: editName.trim(), color: editColor, icon: editIcon || null }).eq('id', item.id)
      if (item.type === 'expense' && editName.trim() !== item.name) {
        const newName = editName.trim()
        const matchingKeys = budgetKeys.filter(k => isBudgetKeyForCategory(k, item.name))
        await Promise.all(matchingKeys.map(k =>
          supabase.from('budgets').update({ category: renameBudgetKey(k, item.name, newName) })
            .eq('user_id', session.user.id).eq('category', k)
        ))
      }
    }
    setEditId(null)
    fetchAll()
  }

  function handleDelete(item) {
    setDialog({
      title: `「${item.name}」を削除しますか？`,
      message: 'この操作は取り消せません。',
      confirmLabel: '削除する', danger: true,
      onConfirm: () => doDelete(item),
    })
  }

  async function doDelete(item) {
    if (isPaymentTab) {
      await supabase.from('payment_services').delete().eq('id', item.id)
    } else {
      await supabase.from('categories').delete().eq('id', item.id).eq('user_id', session.user.id)
      if (item.type === 'expense') {
        const matchingKeys = budgetKeys.filter(k => isBudgetKeyForCategory(k, item.name))
        if (matchingKeys.length > 0) {
          await supabase.from('budgets').delete().eq('user_id', session.user.id).in('category', matchingKeys)
        }
      }
    }
    fetchAll()
  }

  const filtered = isPaymentTab
    ? paymentServices.filter(p => p.kind === activeType)
    : categories.filter(c => c.type === activeType)

  async function saveOrder() {
    setOrderSaving(true)
    const results = await Promise.all(sortOrderChanges(orderDraft).map(change =>
      supabase.from(isPaymentTab ? 'payment_services' : 'categories').update({ sort_order: change.sort_order }).eq('id', change.id).eq('user_id', session.user.id)))
    setOrderSaving(false)
    const failed = results.find(result => result.error)
    if (failed) {
      setNotice({ type: 'error', title: '並び順を保存できませんでした', message: getUserErrorMessage(failed.error, '並び順の保存に失敗しました'), onRetry: saveOrder })
      return
    }
    setOrderDraft(null)
    fetchAll()
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 200, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '16px 16px calc(16px + env(safe-area-inset-bottom, 0px))', overflowY: 'auto' }}>
      <div style={{ background: bg, borderRadius: '16px', width: '100%', maxWidth: '480px', maxHeight: 'calc(100dvh - 32px - env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column', position: 'relative' }}>

        <div style={{ padding: '16px 20px', borderBottom: `1px solid ${border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ fontSize: '17px', fontWeight: '700', color: ink }}>カテゴリ管理</div>
            {!loading && !adding && !orderDraft && filtered.length > 1 && (
              <button className="compact" onClick={() => { setEditId(null); setOrderDraft(filtered) }} style={{ padding: '4px 12px', borderRadius: '999px', fontSize: '14px', cursor: 'pointer', background: surface, border: `1px solid ${border}`, color: ink }}>並び替え</button>
            )}
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: muted, padding: '4px 8px' }}>×</button>
        </div>

        <div style={{ display: 'flex', borderBottom: `1px solid ${border}`, background: surface, flexShrink: 0 }}>
          {Object.entries(TYPE_LABELS).map(([key, label]) => (
            <button key={key} onClick={() => { setActiveType(key); setAdding(false); setEditId(null); setOrderDraft(null) }} style={{
              flex: 1, padding: '10px 4px', background: 'none', border: 'none',
              borderBottom: activeType === key ? `2px solid ${accent}` : '2px solid transparent',
              fontSize: '14px', cursor: 'pointer',
              color: activeType === key ? ink : muted,
              fontWeight: activeType === key ? '700' : '400',
            }}>
              {label}
            </button>
          ))}
        </div>

        <div ref={listRef} style={{ flex: 1, overflowY: 'auto', padding: '12px 16px' }}>
          {adding && (
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '14px', padding: '14px', marginBottom: '10px' }}>
              <div style={{ fontSize: '13px', color: muted, marginBottom: '6px' }}>色を選択</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                {PRESET_COLORS.map(c => (
                  <div key={c} onClick={() => setNewColor(c)} style={{ width: '24px', height: '24px', borderRadius: '50%', background: c, cursor: 'pointer', border: newColor === c ? '3px solid #fff' : '2px solid transparent', flexShrink: 0 }} />
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                <div style={{ width: '14px', height: '14px', borderRadius: '50%', background: newColor, flexShrink: 0 }} />
                <input value={newName} onChange={e => setNewName(e.target.value)} placeholder={isPaymentTab ? 'カード名・サービス名を入力...' : 'カテゴリ名を入力...'} style={{ ...inputStyle, flex: 1 }} autoFocus />
              </div>
              {!isPaymentTab && (
                <IconPicker value={newIcon} onChange={setNewIcon} selectedColor={newColor} dm={dm} border={border} surface={surface} muted={muted} bg={bg} />
              )}
              {isPaymentTab && (
                <div style={{ marginBottom: '10px' }}>
                  <div style={{ fontSize: '13px', color: muted, marginBottom: '6px' }}>引き落とし日（任意）</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                    <span style={{ fontSize: '14px', color: muted }}>毎月</span>
                    <input type="number" inputMode="numeric" min="1" max="31" value={newBillingDay} onChange={e => setNewBillingDay(e.target.value)} placeholder="26" style={{ ...inputStyle, width: '76px', textAlign: 'center' }} />
                    <span style={{ fontSize: '14px', color: muted }}>日</span>
                  </div>
                  <div style={{ fontSize: '12px', color: muted, marginBottom: '10px' }}>空欄のカードは、引き落とし日の通知が出ません</div>
                  <div style={{ fontSize: '13px', color: muted, marginBottom: '6px' }}>引き落とし口座（任意）</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    <button onClick={() => setNewBillingAssetId('')} style={{ padding: '5px 10px', borderRadius: '16px', fontSize: '14px', cursor: 'pointer', border: `1px solid ${newBillingAssetId === '' ? ink : border}`, background: newBillingAssetId === '' ? ink : surface, color: newBillingAssetId === '' ? bg : ink }}>未設定</button>
                    {assets.filter(a => ['bank', 'savings', 'debit', 'cash', 'ewallet'].includes(a.type)).map(a => (
                      <button key={a.id} onClick={() => setNewBillingAssetId(a.id)} style={{ padding: '5px 10px', borderRadius: '16px', fontSize: '14px', cursor: 'pointer', border: `1px solid ${newBillingAssetId === a.id ? a.color : border}`, background: newBillingAssetId === a.id ? a.color : surface, color: newBillingAssetId === a.id ? '#fff' : ink }}>{a.name}</button>
                    ))}
                  </div>
                </div>
              )}
              {activeType === 'expense' && (
                <div style={{ marginBottom: '10px' }}>
                  <div style={{ fontSize: '13px', color: muted, marginBottom: '4px' }}>月の予算（任意）</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '14px', color: muted }}>¥</span>
                    <input type="number" value={newBudget ?? ''} onChange={e => setNewBudget(e.target.value ? parseInt(e.target.value) : null)}
                      placeholder="未設定" style={{ ...inputStyle, flex: 1 }} />
                  </div>
                </div>
              )}
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={handleAdd} style={{ flex: 1, padding: '10px', background: accent, color: '#fff', border: 'none', borderRadius: '10px', fontSize: '16px', fontWeight: '600', cursor: 'pointer' }}>追加する</button>
                <button onClick={() => { setAdding(false); setNewName(''); setNewBudget(null); setNewIcon('') }} style={{ flex: 1, padding: '10px', background: dm ? '#252a3a' : '#f5f2ee', color: muted, border: 'none', borderRadius: '10px', fontSize: '16px', cursor: 'pointer' }}>キャンセル</button>
              </div>
            </div>
          )}
          {orderDraft ? orderDraft.map((item, index) => {
            const arrow = disabled => ({ width: '40px', height: '40px', borderRadius: '10px', fontSize: '17px', background: surface, border: `1px solid ${border}`, color: ink, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.35 : 1, flexShrink: 0 })
            return (
              <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', background: surface, border: `1px solid ${border}`, borderRadius: '14px', padding: '8px 12px', marginBottom: '8px' }}>
                <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: item.color + '20', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  {item.icon && !item.icon.startsWith('ti-')
                    ? <CatIcon id={item.icon} size={17} color={item.color} />
                    : <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: item.color }} />}
                </div>
                <div style={{ flex: 1, minWidth: 0, fontSize: '16px', color: ink, overflowWrap: 'anywhere' }}>{item.name}</div>
                <button aria-label={`${item.name}を上へ`} disabled={index === 0} onClick={() => setOrderDraft(moveItem(orderDraft, item.id, -1))} style={arrow(index === 0)}>↑</button>
                <button aria-label={`${item.name}を下へ`} disabled={index === orderDraft.length - 1} onClick={() => setOrderDraft(moveItem(orderDraft, item.id, 1))} style={arrow(index === orderDraft.length - 1)}>↓</button>
              </div>
            )
          }) : loading ? (
            <div style={{ textAlign: 'center', color: muted, fontSize: '14px', padding: '20px' }}>読み込み中...</div>
          ) : filtered.length === 0 ? (
            !adding && <div style={{ textAlign: 'center', color: muted, fontSize: '14px', padding: '20px' }}>まだ登録がありません</div>
          ) : filtered.map(item => (
            <div key={item.id} style={{ background: surface, border: `1px solid ${border}`, borderRadius: '14px', padding: '14px', marginBottom: '10px' }}>
              {editId === item.id ? (
                <div>
                  <div style={{ fontSize: '13px', color: muted, marginBottom: '6px' }}>色を選択</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                    {PRESET_COLORS.map(c => (
                      <div key={c} onClick={() => setEditColor(c)} style={{ width: '24px', height: '24px', borderRadius: '50%', background: c, cursor: 'pointer', border: editColor === c ? '3px solid #fff' : '2px solid transparent', flexShrink: 0 }} />
                    ))}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                    <div style={{ width: '14px', height: '14px', borderRadius: '50%', background: editColor, flexShrink: 0 }} />
                    <input value={editName} onChange={e => setEditName(e.target.value)} style={{ ...inputStyle, flex: 1 }} autoFocus />
                  </div>
                  {!isPaymentTab && (
                    <IconPicker value={editIcon} onChange={setEditIcon} selectedColor={editColor} dm={dm} border={border} surface={surface} muted={muted} bg={bg} />
                  )}
                  {isPaymentTab && (
                    <div style={{ marginBottom: '10px' }}>
                  <div style={{ fontSize: '13px', color: muted, marginBottom: '6px' }}>引き落とし日（任意）</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                    <span style={{ fontSize: '14px', color: muted }}>毎月</span>
                    <input type="number" inputMode="numeric" min="1" max="31" value={editBillingDay} onChange={e => setEditBillingDay(e.target.value)} placeholder="26" style={{ ...inputStyle, width: '76px', textAlign: 'center' }} />
                    <span style={{ fontSize: '14px', color: muted }}>日</span>
                  </div>
                  <div style={{ fontSize: '12px', color: muted, marginBottom: '10px' }}>空欄のカードは、引き落とし日の通知が出ません</div>
                      <div style={{ fontSize: '13px', color: muted, marginBottom: '6px' }}>引き落とし口座（任意）</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        <button onClick={() => setEditBillingAssetId('')} style={{ padding: '5px 10px', borderRadius: '16px', fontSize: '14px', cursor: 'pointer', border: `1px solid ${editBillingAssetId === '' ? ink : border}`, background: editBillingAssetId === '' ? ink : surface, color: editBillingAssetId === '' ? bg : ink }}>未設定</button>
                        {assets.filter(a => ['bank', 'savings', 'debit', 'cash', 'ewallet'].includes(a.type)).map(a => (
                          <button key={a.id} onClick={() => setEditBillingAssetId(a.id)} style={{ padding: '5px 10px', borderRadius: '16px', fontSize: '14px', cursor: 'pointer', border: `1px solid ${editBillingAssetId === a.id ? a.color : border}`, background: editBillingAssetId === a.id ? a.color : surface, color: editBillingAssetId === a.id ? '#fff' : ink }}>{a.name}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button onClick={() => handleEdit(item)} style={{ flex: 1, padding: '10px', background: accent, color: '#fff', border: 'none', borderRadius: '10px', fontSize: '16px', fontWeight: '600', cursor: 'pointer' }}>保存</button>
                    <button onClick={() => setEditId(null)} style={{ flex: 1, padding: '10px', background: dm ? '#252a3a' : '#f5f2ee', color: muted, border: 'none', borderRadius: '10px', fontSize: '16px', cursor: 'pointer' }}>キャンセル</button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: item.color + '20', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    {item.icon && !item.icon.startsWith('ti-')
                      ? <CatIcon id={item.icon} size={17} color={item.color} />
                      : <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: item.color }} />}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '15px', color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</div>
                    {isPaymentTab && (() => {
                      const billedAsset = assets.find(a => a.id === item.billing_asset_id)
                      const parts = [item.billing_day ? `毎月${item.billing_day}日` : '', billedAsset ? `→ ${billedAsset.name}` : ''].filter(Boolean)
                      const isCard = item.kind === 'credit_card'
                      return (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px', minWidth: 0 }}>
                          <span style={{ flexShrink: 0, fontSize: '12px', color: isCard ? danger : (dm ? '#c4b5fd' : '#6d28d9'), background: isCard ? (dm ? '#3a1a1a' : '#fdf5f3') : (dm ? '#2a2140' : '#f5f0ff'), padding: '1px 6px', borderRadius: '4px' }}>{isCard ? 'クレカ' : '後払い'}</span>
                          {parts.length > 0 && <span style={{ fontSize: '12px', color: muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{parts.join(' ')}</span>}
                        </div>
                      )
                    })()}
                  </div>
                  <button onClick={() => { setEditId(item.id); setEditName(item.name); setEditColor(item.color); setEditBudget(item.budget ?? null); setEditIcon(item.icon || ''); setEditBillingAssetId(item.billing_asset_id || ''); setEditBillingDay(item.billing_day ?? '') }}
                    className="compact" style={{ flexShrink: 0, background: 'none', border: 'none', fontSize: '14px', color: muted, cursor: 'pointer', padding: '4px 6px' }}>編集</button>
                  <button onClick={() => handleDelete(item)}
                    className="compact" style={{ flexShrink: 0, background: 'none', border: 'none', fontSize: '14px', color: danger, cursor: 'pointer', padding: '4px 6px' }}>削除</button>
                </div>
              )}
            </div>
          ))}
        </div>

        {orderDraft && (
          <div style={{ padding: '12px 16px', borderTop: `1px solid ${border}`, flexShrink: 0, display: 'flex', gap: '8px' }}>
            <button onClick={saveOrder} disabled={orderSaving} style={{ flex: 2, padding: '13px', border: 'none', borderRadius: '12px', background: accent, color: '#fff', fontSize: '15px', fontWeight: '700', cursor: orderSaving ? 'default' : 'pointer', opacity: orderSaving ? 0.6 : 1 }}>{orderSaving ? '保存中...' : '完了'}</button>
            <button onClick={() => setOrderDraft(null)} disabled={orderSaving} style={{ flex: 1, padding: '13px', border: `1px solid ${border}`, borderRadius: '12px', background: surface, color: muted, fontSize: '16px', cursor: 'pointer' }}>やめる</button>
          </div>
        )}
        {!orderDraft && <div style={{ padding: '12px 16px', borderTop: `1px solid ${border}`, flexShrink: 0 }}>
          <button onClick={() => { setAdding(true); setEditId(null) }} style={{ width: '100%', padding: '13px', background: surface, border: `1.5px dashed ${accent}`, borderRadius: '12px', fontSize: '16px', cursor: 'pointer', color: accent, fontWeight: '500' }}>
            ＋ {isPaymentTab ? (activeType === 'credit_card' ? 'クレカを追加する' : '後払いサービスを追加する') : 'カテゴリを追加する'}
          </button>
        </div>}

      </div>
      <ActionNotice notice={notice} darkMode={dm} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
    </div>
  )
}
