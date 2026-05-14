import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { format, subMonths, addMonths } from 'date-fns'
import { ja } from 'date-fns/locale'

const MONO = { fontFamily: 'monospace' }

export default function List({ session, darkMode }) {
  const navigate = useNavigate()
  const [currentDate, setCurrentDate] = useState(new Date())
  const [transactions, setTransactions] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filterType, setFilterType] = useState('all')
  const [categories, setCategories] = useState([])
  const [assets, setAssets] = useState([])
  const [recurringSchedules, setRecurringSchedules] = useState([])
  const [showRecurringList, setShowRecurringList] = useState(false)

  const dm = darkMode
  const bg = dm ? '#0d0f14' : '#faf8f5'
  const surface = dm ? '#141720' : '#ffffff'
  const surface2 = dm ? '#1c2030' : '#f5f2ee'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const ink2 = dm ? '#c8d0e0' : '#4a4540'
  const muted = dm ? '#8892a4' : '#9a918a'
  const border = dm ? '#252a3a' : '#e8e2da'
  const inputBg = dm ? '#1c2030' : '#faf8f5'

  const monthKey = format(currentDate, 'yyyy-MM')

  useEffect(() => { fetchData() }, [currentDate])

  async function fetchData() {
    setLoading(true)
    const [{ data: txData }, { data: catData }, { data: assetData }, { data: rsData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id).order('date', { ascending: false }),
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
    await supabase.from('transactions').delete().eq('id', id).eq('user_id', session.user.id)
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
    const matchSearch = search === '' || (t.memo || '').includes(search) || t.category.includes(search)
    const matchType = filterType === 'all' || t.type === filterType
    return matchSearch && matchType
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

  return (
    <div style={{ paddingBottom: '70px', maxWidth: '960px', margin: '0 auto', background: bg, minHeight: '100vh' }}>
      <style>{`
        @media (min-width: 768px) {
          .list-grid { display: grid !important; grid-template-columns: 300px 1fr; gap: 0; align-items: start; }
          .list-sidebar { position: sticky; top: 0; }
        }
      `}</style>

      {/* 定期払い一覧モーダル */}
      {showRecurringList && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} onClick={() => setShowRecurringList(false)} />
          <div style={{ position: 'relative', background: surface, borderRadius: '20px', width: '100%', maxWidth: '480px', maxHeight: '80vh', overflow: 'hidden', zIndex: 1, display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '16px 20px', borderBottom: `1px solid ${border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '15px', fontWeight: 'bold', color: ink }}>🔄 定期払い一覧</div>
              <button onClick={() => setShowRecurringList(false)} style={{ background: 'none', border: 'none', color: muted, cursor: 'pointer', fontSize: '20px' }}>×</button>
            </div>
            <div style={{ overflowY: 'auto', padding: '8px 16px' }}>
              {recurringSchedules.length === 0 ? (
                <div style={{ textAlign: 'center', color: muted, padding: '40px', fontSize: '13px' }}>定期払いがまだありませんせん</div>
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
                        {asset && <span style={{ color: asset.color, marginLeft: '6px' }}>{asset.icon} {asset.name}</span>}
                        {s.credit_card && <span style={{ color: '#c8553d', marginLeft: '6px' }}>💳 {s.credit_card}</span>}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <span style={{ fontSize: '15px', fontWeight: 'bold', color: '#c8553d', fontFamily: 'monospace' }}>-¥{s.amount.toLocaleString()}</span>
                      <button onClick={async () => {
                        await supabase.from('recurring_schedules').update({ is_active: !s.is_active }).eq('id', s.id)
                        fetchData()
                      }} style={{ fontSize: '11px', padding: '4px 8px', borderRadius: '6px', cursor: 'pointer', border: `1px solid ${border}`, background: 'none', color: s.is_active ? '#f87171' : '#34d399' }}>
                        {s.is_active ? '停止' : '再開'}
                      </button>
                      <button onClick={async () => {
                        if (!confirm('この定期支払いを削除しますか？')) return
                        await supabase.from('recurring_schedules').delete().eq('id', s.id)
                        fetchData()
                      }} style={{ fontSize: '11px', padding: '4px 8px', borderRadius: '6px', cursor: 'pointer', border: 'none', background: 'none', color: '#ef4444' }}>
                        削除
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* ヘッダー */}
      <div style={{ background: '#1c1816', color: '#faf8f5', padding: '20px 20px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
          <div style={{ fontSize: '11px', ...MONO, letterSpacing: '0.1em', color: '#888' }}>TRANSACTIONS</div>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button onClick={() => navigate('/calendar')} style={{
              background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)', color: '#faf8f5', cursor: 'pointer',
              fontSize: '12px', fontWeight: '600', padding: '7px 14px', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '5px',
            }}>📅 カレンダー</button>
            <button onClick={() => navigate('/analysis')} style={{
              background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)', color: '#faf8f5', cursor: 'pointer',
              fontSize: '12px', fontWeight: '600', padding: '7px 14px', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '5px',
            }}>📊 分析</button>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: '18px', fontWeight: '700' }}>{format(currentDate, 'yyyy年M月', { locale: ja })}</div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={() => setCurrentDate(d => subMonths(d, 1))}
              style={{ background: '#333', border: 'none', color: '#faf8f5', width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>‹</button>
            <button onClick={() => setCurrentDate(d => addMonths(d, 1))}
              style={{ background: '#333', border: 'none', color: '#faf8f5', width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>›</button>
          </div>
        </div>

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

      {/* PC: サイドバー(検索+サマリー) + メイン(取引一覧) */}
      <div className="list-grid" style={{ display: 'block' }}>

        {/* サイドバー：検索・フィルター */}
        <div className="list-sidebar">
          {/* 検索・フィルター */}
          <div style={{ padding: '12px 16px', background: surface, borderBottom: `1px solid ${border}`, borderRight: `1px solid ${border}` }}>
            <input type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="🔍 メモ・カテゴリで検索..."
              style={{ width: '100%', padding: '8px 12px', border: `1px solid ${border}`, borderRadius: '20px', fontSize: '13px', background: inputBg, outline: 'none', color: ink, marginBottom: '8px', boxSizing: 'border-box' }}
            />
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', paddingBottom: '2px' }}>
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
                  border: `1px solid ${filterType === f.key ? ink : border}`,
                  background: filterType === f.key ? ink : surface,
                  color: filterType === f.key ? (dm ? '#0d0f14' : '#fff') : muted,
                  whiteSpace: 'nowrap',
                }}>
                  {f.label}
                </button>
              ))}
            </div>
            <button onClick={() => setShowRecurringList(true)} style={{
              marginTop: '8px', padding: '6px 14px', borderRadius: '20px', fontSize: '11px', cursor: 'pointer',
              border: `1px solid #b8860b`, background: 'transparent', color: '#b8860b', whiteSpace: 'nowrap',
            }}>🔄 定期払い一覧</button>
          </div>
        </div>

        {/* メイン：取引一覧 */}
        <div>
          {/* 取引一覧 */}
          <div style={{ padding: '12px 16px' }}>
            {loading ? (
              <div style={{ textAlign: 'center', color: muted, fontSize: '12px', padding: '40px' }}>読み込み中...</div>
            ) : sortedDates.length === 0 ? (
              <div style={{ textAlign: 'center', color: muted, fontSize: '12px', padding: '40px' }}>
                {search || filterType !== 'all' ? '該当する取引がありません' : 'まだ記録がありません'}
              </div>
            ) : sortedDates.map(date => (
              <div key={date} style={{ marginBottom: '16px' }}>
                <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '6px', letterSpacing: '0.08em' }}>
                  {format(new Date(date), 'M月d日（EEE）', { locale: ja })}
                </div>

                {grouped[date].map(t => {
                  const isIncome = t.type === 'income'
                  const isSaving = t.type === 'saving'
                  const color = isIncome ? '#2d6a4f' : isSaving ? '#1d4e8f' : '#c8553d'
                  const sign = isIncome ? '+' : '-'
                  const catColor = getCatColor(t.category)

                  return (
                    <div key={t.id} style={{
                      background: surface, border: `1px solid ${border}`, borderRadius: '6px',
                      padding: '10px 12px', marginBottom: '6px',
                      display: 'flex', alignItems: 'center', gap: '10px',
                      opacity: t.is_paid ? 0.5 : 1,
                    }}>
                      <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: catColor, flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '13px', fontWeight: '500', color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {t.memo || t.category}
                        </div>
                        <div style={{ fontSize: '10px', color: muted, marginTop: '2px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <span>{t.category}</span>
                          {t.asset_id && (() => {
                            const asset = assets.find(a => a.id === t.asset_id)
                            return asset ? (
                              <span style={{ color: asset.color, background: asset.color + '22', padding: '1px 5px', borderRadius: '3px' }}>
                                {asset.icon} {asset.name}
                              </span>
                            ) : null
                          })()}
                          {t.is_credit && (
                            <span style={{ color: '#c8553d', background: dm ? 'rgba(200,85,61,0.15)' : '#fdf5f3', padding: '1px 5px', borderRadius: '3px' }}>
                              クレカ · {t.billing_month?.replace('-', '年')}月請求
                            </span>
                          )}
                          {t.type === 'deferred' && (
                            <span style={{ color: '#c8553d', background: dm ? 'rgba(200,85,61,0.15)' : '#fdf5f3', padding: '1px 5px', borderRadius: '3px' }}>
                              {t.credit_card} · {t.billing_month?.replace('-', '年')}月請求
                            </span>
                          )}
                          {t.is_recurring && (
                            <span style={{ color: '#b8860b', background: dm ? 'rgba(184,134,11,0.15)' : '#fdf9ed', padding: '1px 5px', borderRadius: '3px' }}>定期</span>
                          )}
                          {(t.is_credit || t.type === 'deferred') && (
                            <button onClick={() => handleTogglePaid(t)} style={{
                              fontSize: '10px', padding: '1px 6px', borderRadius: '3px', cursor: 'pointer', border: 'none',
                              background: t.is_paid ? (dm ? 'rgba(45,106,79,0.2)' : '#f2f9f5') : (dm ? 'rgba(200,85,61,0.15)' : '#fdf5f3'),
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
                        background: 'none', border: 'none', color: muted, cursor: 'pointer',
                        fontSize: '16px', padding: '2px 4px', flexShrink: 0,
                      }}
                        onMouseEnter={e => e.target.style.color = '#c8553d'}
                        onMouseLeave={e => e.target.style.color = muted}
                      >×</button>
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  )
}
