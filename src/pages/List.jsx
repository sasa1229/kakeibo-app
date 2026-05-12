import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { format, subMonths, addMonths } from 'date-fns'
import { ja } from 'date-fns/locale'

const MONO = { fontFamily: 'monospace' }

const TYPE_LABELS = {
  income: '収入', expense: '支出', saving: '貯金',
  credit: 'クレカ', deferred: '後払い',
}
const TYPE_COLORS = {
  income: '#2d6a4f', expense: '#c8553d', saving: '#1d4e8f',
  credit: '#c8553d', deferred: '#c8553d',
}

export default function List({ session }) {
  const [currentDate, setCurrentDate] = useState(new Date())
  const [transactions, setTransactions] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filterType, setFilterType] = useState('all')
  const [categories, setCategories] = useState([])

  const monthKey = format(currentDate, 'yyyy-MM')

  useEffect(() => { fetchData() }, [currentDate])

  async function fetchData() {
    setLoading(true)
    const [{ data: txData }, { data: catData }] = await Promise.all([
      supabase.from('transactions').select('*')
        .eq('user_id', session.user.id)
        .order('date', { ascending: false }),
      supabase.from('categories').select('*')
        .eq('user_id', session.user.id),
    ])
    if (txData) setTransactions(txData.filter(t => t.date?.startsWith(monthKey)))
    if (catData) setCategories(catData)
    setLoading(false)
  }

  async function handleDelete(id) {
    if (!confirm('この取引を削除しますか？')) return
    await supabase.from('transactions').delete().eq('id', id)
    fetchData()
  }

  async function handleTogglePaid(t) {
    await supabase.from('transactions').update({ is_paid: !t.is_paid }).eq('id', t.id)
    fetchData()
  }

  function getCatColor(name) {
    return categories.find(c => c.name === name)?.color || '#9a918a'
  }

  const filtered = transactions.filter(t => {
    const matchSearch = search === '' ||
      (t.memo || '').includes(search) ||
      t.category.includes(search)
    const matchType = filterType === 'all' || t.type === filterType
    return matchSearch && matchType
  })

  // 日付ごとにグループ化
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

  return (
    <div style={{ paddingBottom: '80px', maxWidth: '480px', margin: '0 auto' }}>

      {/* ヘッダー */}
      <div style={{ background: '#1c1816', color: '#faf8f5', padding: '20px 20px 16px' }}>
        <div style={{ fontSize: '11px', ...MONO, letterSpacing: '0.1em', color: '#888', marginBottom: '4px' }}>TRANSACTIONS</div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: '18px', fontWeight: '700' }}>
            {format(currentDate, 'yyyy年M月', { locale: ja })}
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={() => setCurrentDate(d => subMonths(d, 1))}
              style={{ background: '#333', border: 'none', color: '#faf8f5', width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>‹</button>
            <button onClick={() => setCurrentDate(d => addMonths(d, 1))}
              style={{ background: '#333', border: 'none', color: '#faf8f5', width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>›</button>
          </div>
        </div>

        {/* 月次サマリー */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginTop: '14px' }}>
          {[
            { label: '収入', val: income, color: '#34d399' },
            { label: '支出', val: expense, color: '#f87171' },
            { label: '貯金', val: saving, color: '#60a5fa' },
          ].map(item => (
            <div key={item.label} style={{ background: '#2a2725', borderRadius: '6px', padding: '8px 10px' }}>
              <div style={{ fontSize: '9px', ...MONO, color: '#888', marginBottom: '2px' }}>{item.label}</div>
              <div style={{ fontSize: '13px', fontWeight: '700', color: item.color, ...MONO }}>¥{item.val.toLocaleString()}</div>
            </div>
          ))}
        </div>
      </div>

      {/* 検索・フィルター */}
      <div style={{ padding: '12px 16px', background: '#fff', borderBottom: '1px solid #e8e2da' }}>
        <input
          type="text" value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="🔍 メモ・カテゴリで検索..."
          style={{ width: '100%', padding: '8px 12px', border: '1px solid #e8e2da', borderRadius: '20px', fontSize: '13px', background: '#faf8f5', outline: 'none', marginBottom: '8px' }}
        />
        <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
          {[
            { key: 'all', label: 'すべて' },
            { key: 'income', label: '収入' },
            { key: 'expense', label: '支出' },
            { key: 'saving', label: '貯金' },
            { key: 'credit', label: 'クレカ' },
            { key: 'deferred', label: '後払い' },
          ].map(f => (
            <button key={f.key} onClick={() => setFilterType(f.key)} style={{
              padding: '4px 12px', borderRadius: '20px', fontSize: '11px', cursor: 'pointer',
              border: `1px solid ${filterType === f.key ? '#1c1816' : '#e8e2da'}`,
              background: filterType === f.key ? '#1c1816' : '#faf8f5',
              color: filterType === f.key ? '#fff' : '#9a918a',
              whiteSpace: 'nowrap', flexShrink: 0,
            }}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* 取引一覧 */}
      <div style={{ padding: '12px 16px' }}>
        {loading ? (
          <div style={{ textAlign: 'center', color: '#9a918a', fontSize: '12px', padding: '40px' }}>読み込み中...</div>
        ) : sortedDates.length === 0 ? (
          <div style={{ textAlign: 'center', color: '#9a918a', fontSize: '12px', padding: '40px' }}>
            {search || filterType !== 'all' ? '該当する取引がありません' : 'まだ記録がありません'}
          </div>
        ) : sortedDates.map(date => (
          <div key={date} style={{ marginBottom: '16px' }}>
            {/* 日付ヘッダー */}
            <div style={{ fontSize: '11px', ...MONO, color: '#9a918a', marginBottom: '6px', letterSpacing: '0.08em' }}>
              {format(new Date(date), 'M月d日（EEE）', { locale: ja })}
            </div>

            {/* その日の取引 */}
            {grouped[date].map(t => {
              const isIncome = t.type === 'income'
              const isSaving = t.type === 'saving'
              const color = TYPE_COLORS[t.type] || '#9a918a'
              const sign = isIncome ? '+' : '-'
              const catColor = getCatColor(t.category)

              return (
                <div key={t.id} style={{
                  background: '#fff', border: '1px solid #e8e2da', borderRadius: '6px',
                  padding: '10px 12px', marginBottom: '6px',
                  display: 'flex', alignItems: 'center', gap: '10px',
                  opacity: t.is_paid ? 0.5 : 1,
                }}>
                  <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: catColor, flexShrink: 0 }} />

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '13px', fontWeight: '500', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {t.memo || t.category}
                    </div>
                    <div style={{ fontSize: '10px', color: '#9a918a', marginTop: '2px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <span>{t.category}</span>
                      {t.is_credit && <span style={{ color: '#c8553d', background: '#fdf5f3', padding: '1px 5px', borderRadius: '3px' }}>クレカ · {t.billing_month?.replace('-', '年')}月請求</span>}
                      {t.type === 'deferred' && <span style={{ color: '#c8553d', background: '#fdf5f3', padding: '1px 5px', borderRadius: '3px' }}>{t.credit_card} · {t.billing_month?.replace('-', '年')}月請求</span>}
                      {t.is_recurring && <span style={{ color: '#b8860b', background: '#fdf9ed', padding: '1px 5px', borderRadius: '3px' }}>定期</span>}
                      {(t.is_credit || t.type === 'deferred') && (
                        <button onClick={() => handleTogglePaid(t)} style={{
                          fontSize: '10px', padding: '1px 6px', borderRadius: '3px', cursor: 'pointer', border: 'none',
                          background: t.is_paid ? '#f2f9f5' : '#fdf5f3',
                          color: t.is_paid ? '#2d6a4f' : '#c8553d',
                        }}>
                          {t.is_paid ? '✅ 支払済' : '未払い'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div style={{ fontSize: '14px', fontWeight: '700', ...MONO, color, flexShrink: 0 }}>
                    {sign}¥{t.amount.toLocaleString()}
                  </div>

                  <button onClick={() => handleDelete(t.id)} style={{
                    background: 'none', border: 'none', color: '#d0cac4', cursor: 'pointer',
                    fontSize: '16px', padding: '2px 4px', flexShrink: 0,
                    transition: 'color 0.15s',
                  }}
                    onMouseEnter={e => e.target.style.color = '#c8553d'}
                    onMouseLeave={e => e.target.style.color = '#d0cac4'}
                  >×</button>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}