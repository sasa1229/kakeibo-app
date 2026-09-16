import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabaseOffline'
import { CatIcon, CAT_ICON_LIST } from '../lib/catIcons'
import { getTheme } from '../lib/theme'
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
      <div style={{ fontSize: '11px', color: muted, marginBottom: '6px' }}>アイコン</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
        <button
          onClick={() => onChange('')}
          style={{
            width: '36px', height: '36px', borderRadius: '8px', cursor: 'pointer',
            border: `1.5px solid ${value === '' ? (dm ? '#fff' : '#1c1816') : border}`,
            background: value === '' ? (dm ? '#fff' : '#1c1816') : surface,
            color: value === '' ? (dm ? '#1c1816' : '#fff') : muted,
            fontSize: '9px', fontFamily: 'monospace', flexShrink: 0,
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

function getBillingMap() {
  try { return JSON.parse(localStorage.getItem('psBilling') || '{}') } catch { return {} }
}
function saveBillingEntry(id, assetId) {
  const map = getBillingMap()
  if (assetId) map[String(id)] = assetId
  else delete map[String(id)]
  localStorage.setItem('psBilling', JSON.stringify(map))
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
  const [editId, setEditId] = useState(null)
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

  const { dm, accent: _a, bg, surface, ink, muted, border, inputBg } = getTheme(darkMode, accentColor)
  const accent = dm ? _a + 'cc' : _a
  const listRef = useRef(null)

  useEffect(() => {
    if (adding && listRef.current) listRef.current.scrollTo({ top: 0, behavior: 'smooth' })
  }, [adding])

  function notify(message) {
    setNotice({ type: 'error', title: '入力を確認してください', message })
  }

  const inputStyle = {
    width: '100%', padding: '11px 13px', border: `1px solid ${border}`,
    borderRadius: '12px', fontSize: '14px', background: inputBg,
    outline: 'none', color: ink, boxSizing: 'border-box',
  }

  useEffect(() => { fetchAll() }, [])

  async function fetchAll() {
    setLoading(true)
    const [{ data: catData }, { data: psData }, { data: aData }, { data: budgetData }] = await Promise.all([
      supabase.from('categories').select('*').eq('user_id', session.user.id).order('sort_order'),
      supabase.from('payment_services').select('*').eq('user_id', session.user.id).order('sort_order'),
      supabase.from('assets').select('*').eq('user_id', session.user.id).order('sort_order'),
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
        const { data: psData2 } = await supabase.from('payment_services').select('*').eq('user_id', session.user.id).order('sort_order')
        if (psData2) setPaymentServices(psData2)
      } else {
        setPaymentServices(psData)
      }
    }
    setLoading(false)
  }

  const isPaymentTab = activeType === 'credit_card' || activeType === 'deferred'

  async function handleAdd() {
    const trimmedName = newName.trim()
    if (!trimmedName) return notify('名前を入力してください')
    const isDuplicate = isPaymentTab
      ? paymentServices.some(p => p.kind === activeType && p.name === trimmedName)
      : categories.some(c => c.type === activeType && c.name === trimmedName)
    if (isDuplicate) return notify('同じ名前がすでに登録されています')
    if (isPaymentTab) {
      const maxOrder = paymentServices.filter(p => p.kind === activeType).length + 1
      const { data: inserted } = await supabase.from('payment_services').insert({
        user_id: session.user.id, name: newName.trim(), kind: activeType, color: newColor, sort_order: maxOrder,
      }).select().single()
      if (inserted) saveBillingEntry(inserted.id, newBillingAssetId)
    } else {
      const maxOrder = categories.filter(c => c.type === activeType).length + 1
      await supabase.from('categories').insert({
        user_id: session.user.id, name: newName.trim(), type: activeType, color: newColor, sort_order: maxOrder,
        budget: activeType === 'expense' ? (newBudget || null) : null,
        icon: newIcon || null,
      })
    }
    setNewName(''); setNewColor('#3b82f6'); setNewBillingAssetId(''); setAdding(false); setNewIcon('')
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
      await supabase.from('payment_services').update({ name: editName.trim(), color: editColor }).eq('id', item.id)
      saveBillingEntry(item.id, editBillingAssetId)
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

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 200, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '16px', overflowY: 'auto' }}>
      <div style={{ background: bg, borderRadius: '16px', width: '100%', maxWidth: '480px', maxHeight: 'calc(100vh - 32px)', display: 'flex', flexDirection: 'column', position: 'relative' }}>

        <div style={{ padding: '16px 20px', borderBottom: `1px solid ${border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
          <div>
            <div style={{ fontSize: '11px', fontFamily: 'monospace', color: muted, letterSpacing: '0.1em' }}>CATEGORY</div>
            <div style={{ fontSize: '16px', fontWeight: '700', color: ink }}>カテゴリ管理</div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: muted, padding: '4px 8px' }}>×</button>
        </div>

        <div style={{ display: 'flex', borderBottom: `1px solid ${border}`, background: surface, flexShrink: 0 }}>
          {Object.entries(TYPE_LABELS).map(([key, label]) => (
            <button key={key} onClick={() => { setActiveType(key); setAdding(false); setEditId(null) }} style={{
              flex: 1, padding: '10px 4px', background: 'none', border: 'none',
              borderBottom: activeType === key ? `2px solid ${accent}` : '2px solid transparent',
              fontSize: '12px', cursor: 'pointer',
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
              <div style={{ fontSize: '11px', color: muted, marginBottom: '6px' }}>色を選択</div>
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
                  <div style={{ fontSize: '11px', color: muted, marginBottom: '6px' }}>引き落とし口座（任意）</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    <button onClick={() => setNewBillingAssetId('')} style={{ padding: '5px 10px', borderRadius: '16px', fontSize: '12px', cursor: 'pointer', border: `1px solid ${newBillingAssetId === '' ? ink : border}`, background: newBillingAssetId === '' ? ink : surface, color: newBillingAssetId === '' ? bg : ink }}>未設定</button>
                    {assets.filter(a => ['bank', 'savings', 'debit', 'cash', 'ewallet'].includes(a.type)).map(a => (
                      <button key={a.id} onClick={() => setNewBillingAssetId(a.id)} style={{ padding: '5px 10px', borderRadius: '16px', fontSize: '12px', cursor: 'pointer', border: `1px solid ${newBillingAssetId === a.id ? a.color : border}`, background: newBillingAssetId === a.id ? a.color : surface, color: newBillingAssetId === a.id ? '#fff' : ink }}>{a.name}</button>
                    ))}
                  </div>
                </div>
              )}
              {activeType === 'expense' && (
                <div style={{ marginBottom: '10px' }}>
                  <div style={{ fontSize: '11px', color: muted, marginBottom: '4px' }}>月の予算（任意）</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '12px', color: muted }}>¥</span>
                    <input type="number" value={newBudget ?? ''} onChange={e => setNewBudget(e.target.value ? parseInt(e.target.value) : null)}
                      placeholder="未設定" style={{ ...inputStyle, flex: 1 }} />
                  </div>
                </div>
              )}
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={handleAdd} style={{ flex: 1, padding: '10px', background: accent, color: '#fff', border: 'none', borderRadius: '10px', fontSize: '14px', fontWeight: '600', cursor: 'pointer' }}>追加する</button>
                <button onClick={() => { setAdding(false); setNewName(''); setNewBudget(null); setNewIcon('') }} style={{ flex: 1, padding: '10px', background: dm ? '#252a3a' : '#f5f2ee', color: muted, border: 'none', borderRadius: '10px', fontSize: '14px', cursor: 'pointer' }}>キャンセル</button>
              </div>
            </div>
          )}
          {loading ? (
            <div style={{ textAlign: 'center', color: muted, fontSize: '12px', padding: '20px' }}>読み込み中...</div>
          ) : filtered.length === 0 ? (
            !adding && <div style={{ textAlign: 'center', color: muted, fontSize: '12px', padding: '20px' }}>まだ登録がありません</div>
          ) : filtered.map(item => (
            <div key={item.id} style={{ background: surface, border: `1px solid ${border}`, borderRadius: '14px', padding: '14px', marginBottom: '10px' }}>
              {editId === item.id ? (
                <div>
                  <div style={{ fontSize: '11px', color: muted, marginBottom: '6px' }}>色を選択</div>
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
                      <div style={{ fontSize: '11px', color: muted, marginBottom: '6px' }}>引き落とし口座（任意）</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        <button onClick={() => setEditBillingAssetId('')} style={{ padding: '5px 10px', borderRadius: '16px', fontSize: '12px', cursor: 'pointer', border: `1px solid ${editBillingAssetId === '' ? ink : border}`, background: editBillingAssetId === '' ? ink : surface, color: editBillingAssetId === '' ? bg : ink }}>未設定</button>
                        {assets.filter(a => ['bank', 'savings', 'debit', 'cash', 'ewallet'].includes(a.type)).map(a => (
                          <button key={a.id} onClick={() => setEditBillingAssetId(a.id)} style={{ padding: '5px 10px', borderRadius: '16px', fontSize: '12px', cursor: 'pointer', border: `1px solid ${editBillingAssetId === a.id ? a.color : border}`, background: editBillingAssetId === a.id ? a.color : surface, color: editBillingAssetId === a.id ? '#fff' : ink }}>{a.name}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button onClick={() => handleEdit(item)} style={{ flex: 1, padding: '10px', background: accent, color: '#fff', border: 'none', borderRadius: '10px', fontSize: '14px', fontWeight: '600', cursor: 'pointer' }}>保存</button>
                    <button onClick={() => setEditId(null)} style={{ flex: 1, padding: '10px', background: dm ? '#252a3a' : '#f5f2ee', color: muted, border: 'none', borderRadius: '10px', fontSize: '14px', cursor: 'pointer' }}>キャンセル</button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: item.color + '20', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    {item.icon && !item.icon.startsWith('ti-')
                      ? <CatIcon id={item.icon} size={17} color={item.color} />
                      : <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: item.color }} />}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '13px', color: ink }}>{item.name}</div>
                    {isPaymentTab && (() => {
                      const billedAsset = assets.find(a => a.id === getBillingMap()[String(item.id)])
                      return billedAsset ? <div style={{ fontSize: '10px', color: muted, marginTop: '2px' }}>→ {billedAsset.name}</div> : null
                    })()}
                  </div>
                  {isPaymentTab && (
                    <span style={{ fontSize: '10px', color: item.kind === 'credit_card' ? '#c8553d' : '#8b5cf6', background: item.kind === 'credit_card' ? '#fdf5f3' : '#f5f0ff', padding: '2px 6px', borderRadius: '4px', marginRight: '4px' }}>
                      {item.kind === 'credit_card' ? 'クレカ' : '後払い'}
                    </span>
                  )}
                  <button onClick={() => { setEditId(item.id); setEditName(item.name); setEditColor(item.color); setEditBudget(item.budget ?? null); setEditIcon(item.icon || ''); setEditBillingAssetId(getBillingMap()[String(item.id)] || '') }}
                    style={{ background: 'none', border: 'none', fontSize: '12px', color: muted, cursor: 'pointer', padding: '4px 8px' }}>編集</button>
                  <button onClick={() => handleDelete(item)}
                    style={{ background: 'none', border: 'none', fontSize: '12px', color: '#c8553d', cursor: 'pointer', padding: '4px 8px' }}>削除</button>
                </div>
              )}
            </div>
          ))}
        </div>

        <div style={{ padding: '12px 16px', borderTop: `1px solid ${border}`, flexShrink: 0 }}>
          <button onClick={() => { setAdding(true); setEditId(null) }} style={{ width: '100%', padding: '13px', background: surface, border: `1.5px dashed ${accent}`, borderRadius: '12px', fontSize: '14px', cursor: 'pointer', color: accent, fontWeight: '500' }}>
            ＋ {isPaymentTab ? (activeType === 'credit_card' ? 'クレカを追加する' : '後払いサービスを追加する') : 'カテゴリを追加する'}
          </button>
        </div>

      </div>
      <ActionNotice notice={notice} darkMode={dm} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
    </div>
  )
}
