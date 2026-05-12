import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const MONO = { fontFamily: 'monospace' }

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
}

const inputStyle = {
  width: '100%', padding: '8px 10px', border: '1px solid #e8e2da',
  borderRadius: '4px', fontSize: '13px', background: '#faf8f5', outline: 'none',
}

export default function CategoryManager({ session, onClose }) {
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeType, setActiveType] = useState('expense')
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState('#3b82f6')
  const [editId, setEditId] = useState(null)
  const [editName, setEditName] = useState('')
  const [editColor, setEditColor] = useState('')

  useEffect(() => { fetchCategories() }, [])

  async function fetchCategories() {
    setLoading(true)
    const { data } = await supabase
      .from('categories')
      .select('*')
      .eq('user_id', session.user.id)
      .order('sort_order')
    if (data) {
      if (data.length === 0) {
        await supabase.rpc('insert_default_categories', { uid: session.user.id })
        fetchCategories()
        return
      }
      setCategories(data)
    }
    setLoading(false)
  }

  async function handleAdd() {
    if (!newName.trim()) return alert('カテゴリ名を入力してください')
    const maxOrder = categories.filter(c => c.type === activeType).length + 1
    await supabase.from('categories').insert({
      user_id: session.user.id,
      name: newName.trim(),
      type: activeType,
      color: newColor,
      sort_order: maxOrder,
    })
    setNewName('')
    setNewColor('#3b82f6')
    setAdding(false)
    fetchCategories()
  }

  async function handleEdit(cat) {
    if (!editName.trim()) return alert('カテゴリ名を入力してください')
    await supabase.from('categories').update({
      name: editName.trim(),
      color: editColor,
    }).eq('id', cat.id)
    setEditId(null)
    fetchCategories()
  }

  async function handleDelete(id) {
    if (!confirm('このカテゴリを削除しますか？')) return
    await supabase.from('categories').delete().eq('id', id)
    fetchCategories()
  }

  const filtered = categories.filter(c => c.type === activeType)

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
      zIndex: 200, display: 'flex', alignItems: 'flex-end',
    }}>
      <div style={{
        background: '#faf8f5', borderRadius: '12px 12px 0 0',
        width: '100%', maxWidth: '480px', margin: '0 auto',
        maxHeight: '85vh', display: 'flex', flexDirection: 'column',
      }}>

        {/* ヘッダー */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #e8e2da', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
          <div>
            <div style={{ fontSize: '11px', ...MONO, color: '#9a918a', letterSpacing: '0.1em' }}>CATEGORY</div>
            <div style={{ fontSize: '16px', fontWeight: '700' }}>カテゴリ管理</div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: '#9a918a', padding: '4px 8px' }}>×</button>
        </div>

        {/* タイプタブ */}
        <div style={{ display: 'flex', borderBottom: '1px solid #e8e2da', background: '#fff', flexShrink: 0 }}>
          {Object.entries(TYPE_LABELS).map(([key, label]) => (
            <button key={key} onClick={() => { setActiveType(key); setAdding(false); setEditId(null) }} style={{
              flex: 1, padding: '10px', background: 'none', border: 'none',
              borderBottom: activeType === key ? '2px solid #1c1816' : '2px solid transparent',
              fontSize: '12px', cursor: 'pointer',
              color: activeType === key ? '#1c1816' : '#9a918a',
              fontWeight: activeType === key ? '700' : '400',
            }}>
              {label}
            </button>
          ))}
        </div>

        {/* カテゴリ一覧 */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px' }}>
          {loading ? (
            <div style={{ textAlign: 'center', color: '#9a918a', fontSize: '12px', padding: '20px' }}>読み込み中...</div>
          ) : filtered.map(cat => (
            <div key={cat.id} style={{
              background: '#fff', border: '1px solid #e8e2da', borderRadius: '6px',
              padding: '12px', marginBottom: '8px',
            }}>
              {editId === cat.id ? (
                /* 編集モード */
                <div>
                  {/* 色選択 */}
                  <div style={{ fontSize: '10px', color: '#9a918a', marginBottom: '6px', ...MONO }}>色を選択</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                    {PRESET_COLORS.map(c => (
                      <div key={c} onClick={() => setEditColor(c)} style={{
                        width: '24px', height: '24px', borderRadius: '50%', background: c, cursor: 'pointer',
                        border: editColor === c ? '3px solid #1c1816' : '2px solid transparent',
                        flexShrink: 0,
                      }} />
                    ))}
                  </div>

                  {/* 名前入力 */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                    <div style={{ width: '14px', height: '14px', borderRadius: '50%', background: editColor, flexShrink: 0 }} />
                    <input
                      value={editName}
                      onChange={e => setEditName(e.target.value)}
                      style={{ ...inputStyle, flex: 1 }}
                      autoFocus
                    />
                  </div>

                  {/* ボタン */}
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button onClick={() => handleEdit(cat)} style={{
                      flex: 1, padding: '8px', background: '#2d6a4f', color: '#fff',
                      border: 'none', borderRadius: '4px', fontSize: '12px', cursor: 'pointer',
                    }}>保存</button>
                    <button onClick={() => setEditId(null)} style={{
                      flex: 1, padding: '8px', background: '#f5f2ee', color: '#9a918a',
                      border: 'none', borderRadius: '4px', fontSize: '12px', cursor: 'pointer',
                    }}>キャンセル</button>
                  </div>
                </div>
              ) : (
                /* 表示モード */
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '14px', height: '14px', borderRadius: '50%', background: cat.color, flexShrink: 0 }} />
                  <span style={{ flex: 1, fontSize: '13px' }}>{cat.name}</span>
                  <button onClick={() => { setEditId(cat.id); setEditName(cat.name); setEditColor(cat.color) }} style={{
                    background: 'none', border: 'none', fontSize: '12px', color: '#9a918a', cursor: 'pointer', padding: '4px 8px',
                  }}>編集</button>
                  <button onClick={() => handleDelete(cat.id)} style={{
                    background: 'none', border: 'none', fontSize: '12px', color: '#c8553d', cursor: 'pointer', padding: '4px 8px',
                  }}>削除</button>
                </div>
              )}
            </div>
          ))}

          {/* 新規追加フォーム */}
          {adding && (
            <div style={{ background: '#fff', border: '1px solid #e8e2da', borderRadius: '6px', padding: '12px', marginBottom: '8px' }}>
              <div style={{ fontSize: '10px', ...MONO, color: '#9a918a', marginBottom: '6px' }}>色を選択</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                {PRESET_COLORS.map(c => (
                  <div key={c} onClick={() => setNewColor(c)} style={{
                    width: '24px', height: '24px', borderRadius: '50%', background: c, cursor: 'pointer',
                    border: newColor === c ? '3px solid #1c1816' : '2px solid transparent',
                    flexShrink: 0,
                  }} />
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                <div style={{ width: '14px', height: '14px', borderRadius: '50%', background: newColor, flexShrink: 0 }} />
                <input
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  placeholder="カテゴリ名を入力..."
                  style={{ ...inputStyle, flex: 1 }}
                  autoFocus
                />
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={handleAdd} style={{
                  flex: 1, padding: '8px', background: '#1c1816', color: '#fff',
                  border: 'none', borderRadius: '4px', fontSize: '13px', cursor: 'pointer',
                }}>追加する</button>
                <button onClick={() => { setAdding(false); setNewName('') }} style={{
                  flex: 1, padding: '8px', background: '#f5f2ee', color: '#9a918a',
                  border: 'none', borderRadius: '4px', fontSize: '13px', cursor: 'pointer',
                }}>キャンセル</button>
              </div>
            </div>
          )}
        </div>

        {/* 追加ボタン */}
        <div style={{ padding: '12px 16px', borderTop: '1px solid #e8e2da', flexShrink: 0 }}>
          <button onClick={() => { setAdding(true); setEditId(null) }} style={{
            width: '100%', padding: '12px', background: '#faf8f5',
            border: '1px dashed #9a918a', borderRadius: '6px',
            fontSize: '13px', cursor: 'pointer', color: '#9a918a',
          }}>
            ＋ カテゴリを追加する
          </button>
        </div>

      </div>
    </div>
  )
}
