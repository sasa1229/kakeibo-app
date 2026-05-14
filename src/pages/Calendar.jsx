import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay, addMonths, subMonths, isToday } from 'date-fns'
import { ja } from 'date-fns/locale'

const MONO = { fontFamily: 'monospace' }

export default function Calendar({ session, darkMode }) {
  const [currentDate, setCurrentDate] = useState(new Date())
  const [transactions, setTransactions] = useState([])
  const [recurringSchedules, setRecurringSchedules] = useState([])
  const [categories, setCategories] = useState([])
  const [selectedDate, setSelectedDate] = useState(null)
  const [loading, setLoading] = useState(true)

  const dm = darkMode
  const bg = dm ? '#0d0f14' : '#faf8f5'
  const surface = dm ? '#141720' : '#ffffff'
  const surface2 = dm ? '#1c2030' : '#f5f2ee'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const muted = dm ? '#8892a4' : '#9a918a'
  const border = dm ? '#252a3a' : '#e8e2da'

  const monthKey = format(currentDate, 'yyyy-MM')

  useEffect(() => { fetchData() }, [currentDate])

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

  // 定期スケジュールの予定をdayMapに追加
  const daysInMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0).getDate()
  recurringSchedules.forEach(s => {
    if (s.payment_day > daysInMonth) return
    const dateStr = `${monthKey}-${String(s.payment_day).padStart(2, '0')}`
    // 支払済みの場合はスキップ
    const alreadyPaid = transactions.some(t => t.is_recurring && t.memo === s.name && t.date === dateStr)
    if (alreadyPaid) return
    // payment_monthsが2以上の場合、対象月かチェック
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

  return (
    <div style={{ paddingBottom: '70px', maxWidth: '960px', margin: '0 auto', background: bg, minHeight: '100vh' }}>
      <style>{`
        @media (min-width: 768px) {
          .cal-grid { display: grid !important; grid-template-columns: 1fr 1fr; gap: 0; align-items: start; }
          .cal-left { position: sticky; top: 0; border-right: 1px solid ${border}; }
        }
      `}</style>

      {/* ヘッダー */}
      <div style={{ background: '#1c1816', color: '#faf8f5', padding: '20px 20px 16px' }}>
        <div style={{ fontSize: '11px', ...MONO, letterSpacing: '0.1em', color: '#888', marginBottom: '4px' }}>CALENDAR</div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: '18px', fontWeight: '700' }}>{format(currentDate, 'yyyy年M月', { locale: ja })}</div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={() => { setCurrentDate(d => subMonths(d, 1)); setSelectedDate(null) }}
              style={{ background: '#333', border: 'none', color: '#faf8f5', width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>‹</button>
            <button onClick={() => { setCurrentDate(d => addMonths(d, 1)); setSelectedDate(null) }}
              style={{ background: '#333', border: 'none', color: '#faf8f5', width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>›</button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginTop: '14px' }}>
          {[
            { label: '収入', val: totalIncome, color: '#34d399' },
            { label: '支出', val: totalExpense, color: '#f87171' },
            { label: '貯金', val: totalSaving, color: '#60a5fa' },
          ].map(item => (
            <div key={item.label} style={{ background: '#2a2725', borderRadius: '6px', padding: '8px 10px' }}>
              <div style={{ fontSize: '9px', ...MONO, color: '#888', marginBottom: '2px' }}>{item.label}</div>
              <div style={{ fontSize: '13px', fontWeight: '700', color: item.color, ...MONO }}>¥{item.val.toLocaleString()}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="cal-grid" style={{ display: 'block' }}>

        {/* 左：カレンダー */}
        <div className="cal-left">
          {/* カレンダー */}
          <div style={{ padding: '16px', background: surface, borderBottom: `1px solid ${border}` }}>
        {/* 曜日ヘッダー */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', marginBottom: '6px' }}>
          {['日', '月', '火', '水', '木', '金', '土'].map((d, i) => (
            <div key={d} style={{
              textAlign: 'center', fontSize: '11px', ...MONO,
              color: i === 0 ? '#c8553d' : i === 6 ? '#60a5fa' : muted,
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

            return (
              <div key={key} onClick={() => setSelectedDate(isSelected ? null : day)}
                style={{
                  borderRadius: '6px', padding: '4px 2px', cursor: 'pointer', minHeight: '52px',
                  background: isSelected ? '#1c1816' : today ? surface2 : 'transparent',
                  border: today && !isSelected ? `1px solid ${border}` : '1px solid transparent',
                }}>
                <div style={{
                  textAlign: 'center', fontSize: '12px', fontWeight: today ? '700' : '400',
                  color: isSelected ? '#faf8f5' : dow === 0 ? '#c8553d' : dow === 6 ? '#60a5fa' : ink,
                  marginBottom: '3px',
                }}>
                  {format(day, 'd')}
                </div>

                {data && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', padding: '0 2px' }}>
                    {data.income > 0 && (
                      <div style={{ fontSize: '8px', ...MONO, color: isSelected ? '#34d399' : '#2d6a4f', textAlign: 'center', lineHeight: 1 }}>
                        +{(data.income / 1000).toFixed(0)}k
                      </div>
                    )}
                    {data.expense > 0 && (
                      <div style={{ fontSize: '8px', ...MONO, color: isSelected ? '#f87171' : '#c8553d', textAlign: 'center', lineHeight: 1 }}>
                        -{(data.expense / 1000).toFixed(0)}k
                      </div>
                    )}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px', justifyContent: 'center', marginTop: '2px' }}>
                      {data.items.slice(0, 4).map(t => (
                        <div key={t.id} style={{ width: '4px', height: '4px', borderRadius: '50%', background: getCatColor(t.category) }} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>


        </div>{/* 左カラム end */}

        {/* 右：取引一覧 */}
        <div>
          {/* 選択した日の取引 */}
          {selectedDate ? (
            <div style={{ padding: '14px 16px' }}>
              <div style={{ fontSize: '12px', ...MONO, color: muted, marginBottom: '10px', letterSpacing: '0.08em' }}>
                {format(selectedDate, 'M月d日（EEE）の取引', { locale: ja })}
              </div>
              {selectedItems.length === 0 ? (
                <div style={{ textAlign: 'center', color: muted, fontSize: '12px', padding: '20px', background: surface, border: `1px solid ${border}`, borderRadius: '6px' }}>
                  この日の取引はありません
                </div>
              ) : selectedItems.map(t => {
                const isIncome = t.type === 'income'
                const color = isIncome ? '#2d6a4f' : t.type === 'saving' ? '#1d4e8f' : '#c8553d'
                const sign = isIncome ? '+' : '-'
                return (
                  <div key={t.id} style={{
                    background: surface, border: `1px solid ${border}`, borderRadius: '6px',
                    padding: '10px 12px', marginBottom: '6px',
                    display: 'flex', alignItems: 'center', gap: '10px',
                  }}>
                    <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: getCatColor(t.category), flexShrink: 0 }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '13px', fontWeight: '500', color: ink }}>{t.memo || t.category}</div>
                      <div style={{ fontSize: '10px', color: muted, marginTop: '2px', display: 'flex', gap: '6px' }}>
                        <span>{t.category}</span>
                        {t.is_credit && <span style={{ color: '#c8553d' }}>クレカ</span>}
                        {t.type === 'deferred' && <span style={{ color: '#c8553d' }}>後払い</span>}
                        {t.is_recurring && !t.is_scheduled && <span style={{ color: '#b8860b' }}>定期</span>}
                        {t.is_scheduled && <span style={{ color: '#8892a4', background: 'rgba(136,146,164,0.15)', padding: '1px 5px', borderRadius: '3px', fontSize: '10px' }}>予定</span>}
                      </div>
                    </div>
                    <div style={{ fontSize: '14px', fontWeight: '700', ...MONO, color }}>
                      {sign}¥{t.amount.toLocaleString()}
                    </div>
                  </div>
                )
              })}
              {selectedItems.length > 0 && (
                <div style={{ background: surface2, borderRadius: '6px', padding: '10px 12px', marginTop: '8px', display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '12px', color: muted }}>この日の支出合計</span>
                  <span style={{ fontSize: '14px', fontWeight: '700', ...MONO, color: '#c8553d' }}>
                    -¥{(dayMap[selectedKey]?.expense || 0).toLocaleString()}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div style={{ padding: '40px 16px', textAlign: 'center', color: muted, fontSize: '13px' }}>
              日付を選択すると取引が表示されます
            </div>
          )}
        </div>{/* 右カラム end */}

      </div>{/* cal-grid end */}
    </div>
  )
}
