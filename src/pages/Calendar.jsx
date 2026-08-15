import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseOffline'
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay, addMonths, subMonths, isToday } from 'date-fns'
import { ja } from 'date-fns/locale'
import { CatIcon } from '../lib/catIcons'
import { getTheme } from '../lib/theme'

export default function Calendar({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const [currentDate, setCurrentDate] = useState(new Date())
  const [transactions, setTransactions] = useState([])
  const [recurringSchedules, setRecurringSchedules] = useState([])
  const [categories, setCategories] = useState([])
  const [selectedDate, setSelectedDate] = useState(null)
  const [loading, setLoading] = useState(true)
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [sortOrder, setSortOrder] = useState('desc')

  const { dm, accent, accentLight, bg, surface, ink, muted, border } = getTheme(darkMode, accentColor)

  const monthKey = format(currentDate, 'yyyy-MM')

  useEffect(() => { fetchData() }, [currentDate])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])
  async function fetchData() {
    setLoading(true)
    const [{ data: txData }, { data: catData }, { data: rsData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id).order('date', { ascending: false }),
      supabase.from('categories').select('*').eq('user_id', session.user.id),
      supabase.from('recurring_schedules').select('*').eq('user_id', session.user.id).eq('is_active', true),
    ])
    if (txData) setTransactions(txData.filter(t => t.date?.startsWith(monthKey)))
    if (catData) setCategories(catData)
    if (rsData) setRecurringSchedules(rsData)
    setLoading(false)
  }

  function getCatColor(name) {
    return categories.find(c => c.name === name)?.color || '#9a918a'
  }
  function getCatIcon(name) {
    return categories.find(c => c.name === name)?.icon || null
  }

  const dayMap = {}
  transactions.forEach(t => {
    if (!dayMap[t.date]) dayMap[t.date] = { income: 0, expense: 0, items: [] }
    if (t.type === 'income') dayMap[t.date].income += t.amount
    else if (['expense', 'credit', 'deferred'].includes(t.type)) dayMap[t.date].expense += t.amount
    dayMap[t.date].items.push(t)
  })

  const daysInMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0).getDate()
  recurringSchedules.forEach(s => {
    if (s.payment_day > daysInMonth) return
    const dateStr = `${monthKey}-${String(s.payment_day).padStart(2, '0')}`
    const alreadyPaid = transactions.some(t => t.is_recurring && t.memo === s.name && t.date === dateStr)
    if (alreadyPaid) return
    if (s.payment_months > 1) {
      const createdMonth = new Date(s.created_at)
      const monthDiff = (currentDate.getFullYear() - createdMonth.getFullYear()) * 12 + (currentDate.getMonth() - createdMonth.getMonth())
      if (monthDiff % s.payment_months !== 0) return
    }
    if (!dayMap[dateStr]) dayMap[dateStr] = { income: 0, expense: 0, items: [] }
    dayMap[dateStr].expense += s.amount
    dayMap[dateStr].items.push({
      id: `recurring-${s.id}`, type: 'expense', amount: s.amount,
      category: s.category, memo: s.name, date: dateStr,
      is_recurring: true, is_scheduled: true,
    })
  })

  const firstDay = startOfMonth(currentDate)
  const lastDay = endOfMonth(currentDate)
  const days = eachDayOfInterval({ start: firstDay, end: lastDay })
  const startPad = getDay(firstDay)
  const blanks = Array(startPad).fill(null)

  const totalIncome = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const totalExpense = transactions.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + t.amount, 0)
  const totalSaving = transactions.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)

  const selectedKey = selectedDate ? format(selectedDate, 'yyyy-MM-dd') : null
  const selectedItems = selectedKey ? (dayMap[selectedKey]?.items || []) : []

  const isSideNav = navStyle === 'side'

  return (
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : '70px', maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>

      {/* ヘッダー */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '10px 16px 10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
          <div style={{ fontSize: '18px', fontWeight: '700', color: ink }}>カレンダー</div>
          <button
            onClick={() => navigate('/list')}
            style={{
              fontSize: '12px', fontWeight: '600', color: accent,
              background: accentLight, border: `1px solid ${accent}44`,
              borderRadius: '8px', padding: '6px 14px', cursor: 'pointer',
            }}
          >
            明細へ →
          </button>
        </div>

        {/* 月ナビ */}
        <div style={{ background: surface, borderRadius: '14px', padding: '10px 16px', border: `1px solid ${border}`, marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <button onClick={() => { setCurrentDate(d => subMonths(d, 1)); setSelectedDate(null) }} style={{
              width: '34px', height: '34px', borderRadius: '50%', background: accentLight,
              border: `1px solid ${border}`, color: accent, fontSize: '18px',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>‹</button>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '20px', fontWeight: '700', color: ink }}>
                {format(currentDate, 'yyyy年M月', { locale: ja })}
              </div>
            </div>
            <button onClick={() => { setCurrentDate(d => addMonths(d, 1)); setSelectedDate(null) }} style={{
              width: '34px', height: '34px', borderRadius: '50%', background: accentLight,
              border: `1px solid ${border}`, color: accent, fontSize: '18px',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>›</button>
          </div>
        </div>

        {/* サマリー */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
          {[
            { label: '収入', val: totalIncome, color: dm ? '#4ade80' : '#16a34a' },
            { label: '支出', val: totalExpense, color: dm ? '#f87171' : '#dc2626' },
            { label: '貯金', val: totalSaving, color: accent },
          ].map(item => (
            <div key={item.label} style={{ background: surface, borderRadius: '10px', padding: '8px 10px', border: `1px solid ${border}` }}>
              <div style={{ fontSize: '11px', color: muted, marginBottom: '3px' }}>{item.label}</div>
              <div style={{ fontSize: '15px', fontWeight: '600', color: item.color }}>¥{item.val.toLocaleString()}</div>
            </div>
          ))}
        </div>
      </div>

      {/* カレンダー本体 */}
      <div style={{ padding: '14px 16px', background: surface, borderBottom: `1px solid ${border}` }}>
        {/* 曜日ヘッダー */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', marginBottom: '6px' }}>
          {['日', '月', '火', '水', '木', '金', '土'].map((d, i) => (
            <div key={d} style={{
              textAlign: 'center', fontSize: '11px',
              color: i === 0 ? '#c8553d' : i === 6 ? '#5a7898' : muted,
              padding: '4px 0',
            }}>{d}</div>
          ))}
        </div>

        {/* 日付グリッド */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '3px' }}>
          {blanks.map((_, i) => <div key={`b${i}`} />)}
          {days.map(day => {
            const key = format(day, 'yyyy-MM-dd')
            const data = dayMap[key]
            const dow = getDay(day)
            const isSelected = selectedKey === key
            const today = isToday(day)

            const expAmt = data?.expense || 0
            const incAmt = data?.income || 0
            const fmtK = (v) => isSideNav
              ? v.toLocaleString()
              : v >= 10000 ? `${Math.round(v/1000)}k` : v >= 1000 ? `${(v/1000).toFixed(1)}k` : String(v)

            return (
              <div key={key} onClick={() => setSelectedDate(isSelected ? null : day)} style={{
                borderRadius: '8px', padding: '5px 2px 4px', cursor: 'pointer', minHeight: '80px',
                background: isSelected ? accent : today ? accentLight : 'transparent',
                border: today && !isSelected ? `1px solid ${accent}55` : '1px solid transparent',
              }}>
                <div style={{
                  textAlign: 'center', fontSize: '15px', fontWeight: today ? '700' : '500',
                  color: isSelected ? '#fff' : dow === 0 ? '#c8553d' : dow === 6 ? '#5a7898' : ink,
                  marginBottom: '3px', lineHeight: 1,
                }}>
                  {format(day, 'd')}
                </div>

                {data && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', padding: '0 1px' }}>
                    {incAmt > 0 && (
                      <div style={{ fontSize: '9px', color: isSelected ? '#b7ffd8' : (dm ? '#4ade80' : '#16a34a'), textAlign: 'center', lineHeight: 1.4 }}>
                        +{fmtK(incAmt)}
                      </div>
                    )}
                    {expAmt > 0 && (
                      <div style={{ fontSize: '9px', color: isSelected ? '#ffd0d0' : (dm ? '#f87171' : '#dc2626'), textAlign: 'center', lineHeight: 1.4 }}>
                        -{fmtK(expAmt)}
                      </div>
                    )}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px', justifyContent: 'center', marginTop: '2px' }}>
                      {data.items.slice(0, 4).map(t => (
                        <div key={t.id} style={{ width: '5px', height: '5px', borderRadius: '50%', background: isSelected ? 'rgba(255,255,255,0.7)' : getCatColor(t.category) }} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* 選択した日の取引 */}
      <div style={{ padding: '12px 16px' }}>
        {selectedDate ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <div style={{ fontSize: '12px', fontWeight: '600', color: ink }}>
                {format(selectedDate, 'M月d日（EEE）の取引', { locale: ja })}
              </div>
              <button
                onClick={() => setSelectedDate(null)}
                style={{
                  fontSize: '11px', color: accent, background: accentLight,
                  border: `1px solid ${accent}44`, borderRadius: '6px',
                  padding: '4px 10px', cursor: 'pointer', fontWeight: '500',
                  display: 'flex', alignItems: 'center', gap: '4px',
                }}
              >
                ← 月全体へ
              </button>
            </div>
            {selectedItems.length === 0 ? (
              <div style={{ textAlign: 'center', color: muted, fontSize: '13px', padding: '20px', background: surface, border: `1px solid ${border}`, borderRadius: '12px' }}>
                この日の取引はありません
              </div>
            ) : (
              <>
                {selectedItems.map(t => {
                  const isIncome = t.type === 'income'
                  const isDiscount = (t.type === 'credit' || t.type === 'deferred') && t.amount < 0
                  const color = (isIncome || isDiscount) ? (dm ? '#4ade80' : '#16a34a') : (dm ? '#f87171' : '#dc2626')
                  const sign = (isIncome || isDiscount) ? '+' : '-'
                  return (
                    <div key={t.id} style={{
                      background: surface, border: `1px solid ${border}`, borderRadius: '12px',
                      padding: '11px 14px', marginBottom: '6px',
                      display: 'flex', alignItems: 'center', gap: '10px',
                    }}>
                      <div style={{ width: '22px', textAlign: 'center', flexShrink: 0 }}>
                        {getCatIcon(t.category) && !getCatIcon(t.category).startsWith('ti-')
                          ? <CatIcon id={getCatIcon(t.category)} size={18} color={getCatColor(t.category)} />
                          : <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: getCatColor(t.category), margin: '0 auto' }} />
                        }
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '13px', fontWeight: '500', color: ink }}>{t.memo || t.category}</div>
                        <div style={{ fontSize: '10px', color: muted, marginTop: '2px', display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' }}>
                          {t.category && (
                            <span style={{ background: getCatColor(t.category) + '22', color: getCatColor(t.category), padding: '1px 7px', borderRadius: '4px', fontWeight: '500' }}>{t.category}</span>
                          )}
                          {t.is_credit && <span style={{ color: accent }}>クレカ</span>}
                          {t.type === 'deferred' && <span style={{ color: accent }}>後払い</span>}
                          {t.is_scheduled && <span style={{ color: muted, background: border, padding: '1px 5px', borderRadius: '4px' }}>予定</span>}
                          {t.is_recurring && !t.is_scheduled && <span style={{ color: muted }}>定期</span>}
                        </div>
                      </div>
                      <div style={{ fontSize: '14px', fontWeight: '700', color }}>{sign}¥{Math.abs(t.amount).toLocaleString()}</div>
                    </div>
                  )
                })}
                <div style={{ background: accentLight, borderRadius: '10px', padding: '10px 14px', marginTop: '6px', display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '12px', color: muted }}>この日の支出合計</span>
                  <span style={{ fontSize: '14px', fontWeight: '700', color: dm ? '#f87171' : '#dc2626' }}>
                    -¥{(dayMap[selectedKey]?.expense || 0).toLocaleString()}
                  </span>
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <div style={{ fontSize: '13px', fontWeight: '600', color: ink }}>
                {format(firstDay, 'M月の全取引', { locale: ja })}
              </div>
              <select
                value={sortOrder}
                onChange={e => setSortOrder(e.target.value)}
                style={{
                  fontSize: '11px', color: ink, background: surface,
                  border: `1px solid ${border}`, borderRadius: '6px',
                  padding: '4px 8px', cursor: 'pointer', outline: 'none',
                }}
              >
                <option value="desc">新しい順</option>
                <option value="asc">古い順</option>
              </select>
            </div>
            {Object.keys(dayMap).length === 0 ? (
              <div style={{ textAlign: 'center', color: muted, fontSize: '13px', padding: '20px', background: surface, border: `1px solid ${border}`, borderRadius: '12px' }}>
                この月の取引はありません
              </div>
            ) : (
              Object.entries(dayMap)
                .sort((a, b) => sortOrder === 'desc' ? b[0].localeCompare(a[0]) : a[0].localeCompare(b[0]))
                .map(([dateKey, day]) => (
                day.items.length > 0 ? (
                  <div key={dateKey} style={{ marginBottom: '12px' }}>
                    <div style={{ fontSize: '12px', fontWeight: '600', color: ink, marginBottom: '5px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>{format(new Date(dateKey + 'T00:00:00'), 'M月d日（EEE）', { locale: ja })}</span>
                      <span style={{ fontSize: '11px', fontWeight: '400', color: muted }}>-¥{day.expense.toLocaleString()}</span>
                    </div>
                    {day.items.map(t => {
                      const isIncome = t.type === 'income'
                      const isDiscount = (t.type === 'credit' || t.type === 'deferred') && t.amount < 0
                      const color = (isIncome || isDiscount) ? (dm ? '#4ade80' : '#16a34a') : (dm ? '#f87171' : '#dc2626')
                      const sign = (isIncome || isDiscount) ? '+' : '-'
                      return (
                        <div key={t.id} style={{
                          background: surface, border: `1px solid ${border}`, borderRadius: '12px',
                          padding: '11px 14px', marginBottom: '4px',
                          display: 'flex', alignItems: 'center', gap: '10px',
                        }}>
                          <div style={{ width: '22px', textAlign: 'center', flexShrink: 0 }}>
                            {getCatIcon(t.category) && !getCatIcon(t.category).startsWith('ti-')
                              ? <CatIcon id={getCatIcon(t.category)} size={18} color={getCatColor(t.category)} />
                              : <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: getCatColor(t.category), margin: '0 auto' }} />
                            }
                          </div>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: '13px', fontWeight: '500', color: ink }}>{t.memo || t.category}</div>
                            <div style={{ fontSize: '10px', color: muted, marginTop: '2px', display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' }}>
                              {t.category && (
                                <span style={{ background: getCatColor(t.category) + '22', color: getCatColor(t.category), padding: '1px 7px', borderRadius: '4px', fontWeight: '500' }}>{t.category}</span>
                              )}
                              {t.is_credit && <span style={{ color: accent }}>クレカ</span>}
                              {t.type === 'deferred' && <span style={{ color: accent }}>後払い</span>}
                              {t.is_scheduled && <span style={{ color: muted, background: border, padding: '1px 5px', borderRadius: '4px' }}>予定</span>}
                              {t.is_recurring && !t.is_scheduled && <span style={{ color: muted }}>定期</span>}
                            </div>
                          </div>
                          <div style={{ fontSize: '14px', fontWeight: '700', color }}>{sign}¥{Math.abs(t.amount).toLocaleString()}</div>
                        </div>
                      )
                    })}
                  </div>
                ) : null
              ))
            )}
          </>
        )}
      </div>
    </div>
  )
}
