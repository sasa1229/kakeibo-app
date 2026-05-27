import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseOffline'

const MONO = { fontFamily: 'monospace' }

const CAT_ICONS = ['🍜','🍱','🍕','☕','🛒','👗','👟','💄','🎮','🎬','🎵','📚',
  '🚃','✈️','🚗','⛽','📱','💡','🏠','🏥','💊','💰','🎁','🤝','🎓','🐾','🌸','⭐']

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

// デフォルトのカード・後払いサービス
const DEFAULT_CARDS = [
  { name: '楽天カード', kind: 'credit_card', color: '#ef4444' },
  { name: '三井住友カード', kind: 'credit_card', color: '#3b82f6' },
  { name: 'ペイディ', kind: 'deferred', color: '#8b5cf6' },
]

export default function CategoryManager({ session, onClose, darkMode, accentColor = 'rose', initialTab }) {
  const [categories, setCategories] = useState([])
  const [paymentServices, setPaymentServices] = useState([]) // credit_card/deferredカテゴリ
  const [loading, setLoading] = useState(true)
  const [activeType, setActiveType] = useState(initialTab || 'expense')
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState('#3b82f6')
  const [editId, setEditId] = useState(null)
  const [editName, setEditName] = useState('')
  const [editColor, setEditColor] = useState('')
  const [editBudget, setEditBudget] = useState(null)
  const [newBudget, setNewBudget] = useState(null)
  const [editIcon, setEditIcon] = useState('')
  const [newIcon, setNewIcon] = useState('')

  const dm = darkMode
  const bg = dm ? '#0d0f14' : '#faf8f5'
  const surface = dm ? '#141720' : '#ffffff'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const muted = dm ? '#8892a4' : '#9a918a'
  const border = dm ? '#252a3a' : '#e8e2da'
  const inputBg = dm ? '#1c2030' : '#faf8f5'
  const PALETTE = {
    rose: { a: '#c47880', al: '#fdf0f2' }, sky: { a: '#5a7898', al: '#eef4fa' },
    green: { a: '#5a8a78', al: '#eef6f2' }, yellow: { a: '#a89a30', al: '#faf8e8' },
    orchid: { a: '#8878a8', al: '#f4f0f8' }, blue: { a: '#6888a8', al: '#eef4fa' },
    violet: { a: '#987878', al: '#f8f0f0' },
  }
  const P = PALETTE[accentColor] || PALETTE.rose
  const accent = dm ? P.a + 'cc' : P.a
  const accentLight = dm ? P.a + '20' : P.al

  const inputStyle = {
    width: '100%', padding: '11px 13px', border: `1px solid ${border}`,
    borderRadius: '12px', fontSize: '14px', background: inputBg,
    outline: 'none', color: ink, boxSizing: 'border-box',
  }

  useEffect(() => { fetchAll() }, [])

  async function fetchAll() {
    setLoading(true)
    const [{ data: catData }, { data: psData }] = await Promise.all([
      supabase.from('categories').select('*').eq('user_id', session.user.id).order('sort_order'),
      supabase.from('payment_services').select('*').eq('user_id', session.user.id).order('sort_order'),
    ])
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
        // デフォルトのカード・後払いを挿入（初回のみ）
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
    if (!newName.trim()) return alert('名前を入力してください')
    if (isPaymentTab) {
      const maxOrder = paymentServices.filter(p => p.kind === activeType).length + 1
      await supabase.from('payment_services').insert({
        user_id: session.user.id, name: newName.trim(), kind: activeType, color: newColor, sort_order: maxOrder,
      })
    } else {
      const maxOrder = categories.filter(c => c.type === activeType).length + 1
      await supabase.from('categories').insert({
        user_id: session.user.id, name: newName.trim(), type: activeType, color: newColor, sort_order: maxOrder,
        budget: activeType === 'expense' ? (newBudget || null) : null,
        icon: newIcon || null,
      })
    }
    setNewName(''); setNewColor('#3b82f6'); setAdding(false)
    fetchAll()
  }

  async function handleEdit(item) {
    if (!editName.trim()) return alert('名前を入力してください')
    if (isPaymentTab) {
      await supabase.from('payment_services').update({ name: editName.trim(), color: editColor }).eq('id', item.id)
    } else {
      await supabase.from('categories').update({ name: editName.trim(), color: editColor, icon: editIcon || null }).eq('id', item.id)
      // 支出カテゴリで名前が変わった場合はbudgetsも更新
      if (item.type === 'expense' && editName.trim() !== item.name) {
        await supabase.from('budgets').update({ category: editName.trim() })
          .eq('user_id', session.user.id).eq('category', item.name)
      }
    }
    setEditId(null)
    fetchAll()
  }

  async function handleDelete(item) {
    if (!confirm('削除しますか？')) return
    if (isPaymentTab) {
      await supabase.from('payment_services').delete().eq('id', item.id)
    } else {
      await supabase.from('categories').delete().eq('id', item.id).eq('user_id', session.user.id)
      // 支出カテゴリ削除時はbudgetsも削除
      if (item.type === 'expense') {
        await supabase.from('budgets').delete()
          .eq('user_id', session.user.id).eq('category', item.name)
      }
    }
    fetchAll()
  }

  const filtered = isPaymentTab
    ? paymentServices.filter(p => p.kind === activeType)
    : categories.filter(c => c.type === activeType)

  // 編集中アイテムを取得
  const editingItem = editId ? filtered.find(item => item.id === editId) : null

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 200, display: 'flex', alignItems: 'flex-end' }}>
      <div style={{
        background: bg, borderRadius: '20px 20px 0 0',
        width: '100%', maxWidth: '480px', margin: '0 auto',
        height: '85vh', display: 'flex', flexDirection: 'column',
      }}>

        {/* ヘッダー */}
        <div style={{ padding: '16px 20px', borderBottom: `1px solid ${border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
          <div>
            <div style={{ fontSize: '11px', ...MONO, color: muted, letterSpacing: '0.1em' }}>CATEGORY</div>
            <div style={{ fontSize: '16px', fontWeight: '700', color: ink }}>カテゴリ管理</div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: muted, padding: '4px 8px' }}>×</button>
        </div>

        {/* タイプタブ */}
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

        {/* ── 編集パネル（タブ直下・固定表示） ── */}
        {editingItem && (
          <div style={{
            flexShrink: 0, borderBottom: `1px solid ${border}`,
            padding: '14px 16px', background: accentLight,
          }}>
            <div style={{ fontSize: '11px', color: accent, marginBottom: '10px', fontWeight: '700', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>✏️ 「{editingItem.name}」を編集</span>
              <button onClick={() => setEditId(null)} style={{ background: 'none', border: 'none', fontSize: '16px', color: muted, cursor: 'pointer', padding: '0 4px' }}>×</button>
            </div>
            <div style={{ fontSize: '11px', color: muted, marginBottom: '6px', ...MONO }}>色を選択</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
              {PRESET_COLORS.map(c => (
                <div key={c} onClick={() => setEditColor(c)} style={{
                  width: '24px', height: '24px', borderRadius: '50%', background: c, cursor: 'pointer',
                  border: editColor === c ? `3px solid ${ink}` : '2px solid transparent', flexShrink: 0,
                  boxShadow: editColor === c ? '0 0 0 1px ' + c : 'none',
                }} />
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
              <div style={{ width: '14px', height: '14px', borderRadius: '50%', background: editColor, flexShrink: 0 }} />
              <input value={editName} onChange={e => setEditName(e.target.value)} style={{ ...inputStyle, flex: 1 }} autoFocus />
            </div>
            {!isPaymentTab && (
              <div style={{ marginBottom: '10px' }}>
                <div style={{ fontSize: '11px', color: muted, marginBottom: '6px', ...MONO }}>アイコン（任意）</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  <button onClick={() => setEditIcon('')} style={{ padding: '4px 8px', borderRadius: '8px', border: `1px solid ${editIcon === '' ? ink : border}`, background: editIcon === '' ? ink : surface, color: editIcon === '' ? bg : ink, fontSize: '11px', cursor: 'pointer' }}>なし</button>
                  {CAT_ICONS.map(ic => (
                    <button key={ic} onClick={() => setEditIcon(ic)} style={{ padding: '4px 8px', borderRadius: '8px', border: `1px solid ${editIcon === ic ? accent : border}`, background: editIcon === ic ? accentLight : surface, fontSize: '16px', cursor: 'pointer' }}>{ic}</button>
                  ))}
                </div>
              </div>
            )}
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => handleEdit(editingItem)} style={{ flex: 2, padding: '10px', background: accent, color: '#fff', border: 'none', borderRadius: '10px', fontSize: '14px', fontWeight: '600', cursor: 'pointer' }}>保存</button>
              <button onClick={() => setEditId(null)} style={{ flex: 1, padding: '10px', background: dm ? '#252a3a' : '#f0ede9', color: muted, border: 'none', borderRadius: '10px', fontSize: '14px', cursor: 'pointer' }}>キャンセル</button>
            </div>
          </div>
        )}

        {/* カテゴリ一覧（スクロール） */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px' }}>
          {loading ? (
            <div style={{ textAlign: 'center', color: muted, fontSize: '12px', padding: '20px' }}>読み込み中...</div>
          ) : filtered.length === 0 ? (
            <div style={{ textAlign: 'center', color: muted, fontSize: '12px', padding: '20px' }}>まだ登録がありません</div>
          ) : filtered.map(item => (
            <div key={item.id} style={{
              background: editId === item.id ? accentLight : surface,
              border: `1px solid ${editId === item.id ? accent + '55' : border}`,
              borderRadius: '14px', padding: '13px 14px', marginBottom: '8px',
              transition: 'background 0.15s',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '14px', height: '14px', borderRadius: '50%', background: item.color, flexShrink: 0 }} />
                <span style={{ flex: 1, fontSize: '13px', color: ink }}>{item.icon && <span style={{ marginRight: '4px' }}>{item.icon}</span>}{item.name}</span>
                {isPaymentTab && (
                  <span style={{ fontSize: '10px', color: item.kind === 'credit_card' ? '#c8553d' : '#8b5cf6', background: item.kind === 'credit_card' ? '#fdf5f3' : '#f5f0ff', padding: '2px 6px', borderRadius: '4px', marginRight: '4px' }}>
                    {item.kind === 'credit_card' ? '💳クレカ' : '📦後払い'}
                  </span>
                )}
                <button onClick={() => { setEditId(item.id); setEditName(item.name); setEditColor(item.color); setEditBudget(item.budget ?? null); setEditIcon(item.icon || '') }}
                  style={{ background: 'none', border: `1px solid ${border}`, borderRadius: '8px', fontSize: '12px', color: muted, cursor: 'pointer', padding: '4px 10px' }}>編集</button>
                <button onClick={() => handleDelete(item)}
                  style={{ background: 'none', border: 'none', fontSize: '12px', color: '#c8553d', cursor: 'pointer', padding: '4px 8px' }}>削除</button>
              </div>
            </div>
          ))}

          {/* 新規追加フォーム */}
          {adding && (
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '14px', padding: '14px', marginBottom: '10px' }}>
              <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '6px' }}>色を選択</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                {PRESET_COLORS.map(c => (
                  <div key={c} onClick={() => setNewColor(c)} style={{
                    width: '24px', height: '24px', borderRadius: '50%', background: c, cursor: 'pointer',
                    border: newColor === c ? '3px solid #fff' : '2px solid transparent', flexShrink: 0,
                  }} />
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                <div style={{ width: '14px', height: '14px', borderRadius: '50%', background: newColor, flexShrink: 0 }} />
                <input value={newName} onChange={e => setNewName(e.target.value)} placeholder={isPaymentTab ? 'カード名・サービス名を入力...' : 'カテゴリ名を入力...'} style={{ ...inputStyle, flex: 1 }} autoFocus />
              </div>
              {!isPaymentTab && (
                <div style={{ marginBottom: '10px' }}>
                  <div style={{ fontSize: '11px', color: muted, marginBottom: '6px', ...MONO }}>アイコン（任意）</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '6px' }}>
                    <button onClick={() => setNewIcon('')} style={{ padding: '4px 8px', borderRadius: '8px', border: `1px solid ${newIcon === '' ? ink : border}`, background: newIcon === '' ? ink : surface, color: newIcon === '' ? bg : ink, fontSize: '11px', cursor: 'pointer' }}>なし</button>
                    {CAT_ICONS.map(ic => (
                      <button key={ic} onClick={() => setNewIcon(ic)} style={{ padding: '4px 8px', borderRadius: '8px', border: `1px solid ${newIcon === ic ? accent : border}`, background: newIcon === ic ? accentLight : surface, fontSize: '16px', cursor: 'pointer' }}>{ic}</button>
                    ))}
                  </div>
                </div>
              )}
              {activeType === 'expense' && (
                <div style={{ marginBottom: '10px' }}>
                  <div style={{ fontSize: '11px', color: muted, marginBottom: '4px', ...MONO }}>月の予算（任意）</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '12px', color: muted }}>¥</span>
                    <input type="number" value={newBudget ?? ''} onChange={e => setNewBudget(e.target.value ? parseInt(e.target.value) : null)}
                      placeholder="未設定" style={{ ...inputStyle, flex: 1 }} />
                  </div>
                </div>
              )}
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={handleAdd} style={{ flex: 1, padding: '8px', background: '#1c1816', color: '#fff', border: 'none', borderRadius: '4px', fontSize: '13px', cursor: 'pointer' }}>追加する</button>
                <button onClick={() => { setAdding(false); setNewName(''); setNewBudget(null); setNewIcon('') }} style={{ flex: 1, padding: '10px', background: dm ? '#252a3a' : '#f5f2ee', color: muted, border: 'none', borderRadius: '10px', fontSize: '14px', cursor: 'pointer' }}>キャンセル</button>
              </div>
            </div>
          )}
        </div>

        {/* 追加ボタン */}
        <div style={{ padding: '12px 16px', borderTop: `1px solid ${border}`, flexShrink: 0 }}>
          <button onClick={() => { setAdding(true); setEditId(null) }} style={{
            width: '100%', padding: '13px', background: surface,
            border: `1.5px dashed ${accent}`, borderRadius: '12px',
            fontSize: '14px', cursor: 'pointer', color: accent, fontWeight: '500',
          }}>
            ＋ {isPaymentTab ? (activeType === 'credit_card' ? 'クレカを追加する' : '後払いサービスを追加する') : 'カテゴリを追加する'}
          </button>
        </div>

      </div>
    </div>
  )
}
