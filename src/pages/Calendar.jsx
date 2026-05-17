import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay, addMonths, subMonths, isToday } from 'date-fns'
import { ja } from 'date-fns/locale'

const MONO = { fontFamily: 'monospace' }

const PALETTE = {
  rose:   { a: '#c47880', al: '#fdf0f2' },
  sky:    { a: '#5a7898', al: '#eef4fa' },
  green:  { a: '#5a8a78', al: '#eef6f2' },
  yellow: { a: '#a89a30', al: '#faf8e8' },
  orchid: { a: '#8878a8', al: '#f4f0f8' },
  blue:   { a: '#6888a8', al: '#eef4fa' },
  violet: { a: '#987878', al: '#f8f0f0' },
}

export default function Calendar({ session, darkMode, accentColor = 'rose' }) {
  const [currentDate, setCurrentDate] = useState(new Date())
  const [transactions, setTransactions] = useState([])
  const [recurringSchedules, setRecurringSchedules] = useState([])
  const [categories, setCategories] = useState([])
  const [selectedDate, setSelectedDate] = useState(null)
  const [loading, setLoading] = useState(true)
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')

  const dm = darkMode
  const P = PALETTE[accentColor] || PALETTE.rose
  const accent = P.a
  const accentLight = dm ? P.a + '20' : P.al
  const bg = dm ? '#0d0f14' : '#faf8f5'
  const surface = dm ? '#141720' : '#ffffff'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const muted = dm ? '#8892a4' : '#9a918a'
  const border = dm ? '#252a3a' : '#e8e2da'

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
    <div style={{ paddingBottom: isSideNav ? '20px' : '70px', paddingLeft: isSideNav ? '70px' : '0', maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>

      {/* ヘッダー */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '16px 20px 14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
          <div>
            <div style={{ fontSize: '10px', color: muted, ...MONO, letterSpacing: '0.1em' }}>CALENDAR</div>
            <div style={{ fontSize: '18px', fontWeight: '700', color: ink }}>カレンダー</div>
          </div>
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
              <div style={{ fontSize: '9px', color: muted, marginBottom: '3px' }}>{item.label}</div>
              <div style={{ fontSize: '13px', fontWeight: '600', color: item.color }}>¥{item.val.toLocaleString()}</div>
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
              textAlign: 'center', fontSize: '11px', ...MONO,
              color: i === 0 ? '#c8553d' : i === 6 ? '#5a7898' : muted,
              padding: '4px 0',
            }}>{d}</div>
          ))}
        </div>

        {/* 日付グリッド */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px' }}>
          {blanks.map((_, i) => <div key={`b${i}`} />)}
          {days.map(day => {
            const key = format(day, 'yyyy-MM-dd')
            const data = dayMap[key]
            const dow = getDay(day)
            const isSelected = selectedKey === key
            const today = isToday(day)

            // 支出金額を表示用にフォーマット（円表示）
            const expAmt = data?.expense || 0
            const expDisplay = expAmt > 0 ? `-¥${expAmt.toLocaleString()}` : null
            const incAmt = data?.income || 0
            const incDisplay = incAmt > 0 ? `+¥${incAmt.toLocaleString()}` : null

            return (
              <div key={key} onClick={() => setSelectedDate(isSelected ? null : day)} style={{
                borderRadius: '8px', padding: '4px 2px', cursor: 'pointer', minHeight: '70px',
                background: isSelected ? accent : today ? accentLight : 'transparent',
                border: today && !isSelected ? `1px solid ${accent}55` : '1px solid transparent',
              }}>
                <div style={{
                  textAlign: 'center', fontSize: '12px', fontWeight: today ? '700' : '400',
                  color: isSelected ? '#fff' : dow === 0 ? '#c8553d' : dow === 6 ? '#5a7898' : ink,
                  marginBottom: '2px',
                }}>
                  {format(day, 'd')}
                </div>

                {data && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', padding: '0 1px' }}>
                    {incDisplay && (
                      <div style={{ fontSize: '8px', ...MONO, color: isSelected ? '#fff' : (dm ? '#4ade80' : '#16a34a'), textAlign: 'center', lineHeight: 1.3, wordBreak: 'break-all' }}>
                        {incDisplay}
                      </div>
                    )}
                    {expDisplay && (
                      <div style={{ fontSize: '8px', ...MONO, color: isSelected ? '#ffe0e0' : (dm ? '#f87171' : '#dc2626'), textAlign: 'center', lineHeight: 1.3, wordBreak: 'break-all' }}>
                        {expDisplay}
                      </div>
                    )}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1px', justifyContent: 'center', marginTop: '2px' }}>
                      {data.items.slice(0, 3).map(t => (
                        <div key={t.id} style={{ width: '4px', height: '4px', borderRadius: '50%', background: isSelected ? '#fff' : getCatColor(t.category) }} />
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
            <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '8px', letterSpacing: '0.06em' }}>
              {format(selectedDate, 'M月d日（EEE）の取引', { locale: ja })}
            </div>
            {selectedItems.length === 0 ? (
              <div style={{ textAlign: 'center', color: muted, fontSize: '13px', padding: '20px', background: surface, border: `1px solid ${border}`, borderRadius: '12px' }}>
                この日の取引はありません
              </div>
            ) : (
              <>
                {selectedItems.map(t => {
                  const isIncome = t.type === 'income'
                  const color = isIncome ? (dm ? '#4ade80' : '#16a34a') : (dm ? '#f87171' : '#dc2626')
                  const sign = isIncome ? '+' : '-'
                  return (
                    <div key={t.id} style={{
                      background: surface, border: `1px solid ${border}`, borderRadius: '12px',
                      padding: '11px 14px', marginBottom: '6px',
                      display: 'flex', alignItems: 'center', gap: '10px',
                    }}>
                      <div style={{ width: '9px', height: '9px', borderRadius: '50%', background: getCatColor(t.category), flexShrink: 0 }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '13px', fontWeight: '500', color: ink }}>{t.memo || t.category}</div>
                        <div style={{ fontSize: '10px', color: muted, marginTop: '2px', display: 'flex', gap: '6px' }}>
                          <span>{t.category}</span>
                          {t.is_credit && <span style={{ color: accent }}>クレカ</span>}
                          {t.type === 'deferred' && <span style={{ color: accent }}>後払い</span>}
                          {t.is_scheduled && <span style={{ color: muted, background: border, padding: '1px 5px', borderRadius: '4px' }}>予定</span>}
                          {t.is_recurring && !t.is_scheduled && <span style={{ color: muted }}>定期</span>}
                        </div>
                      </div>
                      <div style={{ fontSize: '14px', fontWeight: '700', ...MONO, color }}>{sign}¥{t.amount.toLocaleString()}</div>
                    </div>
                  )
                })}
                <div style={{ background: accentLight, borderRadius: '10px', padding: '10px 14px', marginTop: '6px', display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '12px', color: muted }}>この日の支出合計</span>
                  <span style={{ fontSize: '14px', fontWeight: '700', ...MONO, color: dm ? '#f87171' : '#dc2626' }}>
                    -¥{(dayMap[selectedKey]?.expense || 0).toLocaleString()}
                  </span>
                </div>
              </>
            )}
          </>
        ) : (
          <div style={{ textAlign: 'center', color: muted, fontSize: '13px', padding: '32px', background: surface, borderRadius: '12px', border: `1px solid ${border}` }}>
            日付を選択すると取引が表示されます
          </div>
        )}
      </div>
    </div>
  )
}
