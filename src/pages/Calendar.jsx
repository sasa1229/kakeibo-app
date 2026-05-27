import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseOffline'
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
  const [gcalLoaded, setGcalLoaded] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [gcalMsg, setGcalMsg] = useState('')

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
  useEffect(() => {
    if (!import.meta.env.VITE_GOOGLE_CLIENT_ID) return
    if (document.querySelector('script[src*="accounts.google.com/gsi/client"]')) { setGcalLoaded(true); return }
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => setGcalLoaded(true)
    document.head.appendChild(s)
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

  function exportToGoogleCalendar() {
    if (!gcalLoaded || !window.google) { setGcalMsg('⚠️ Google APIの読み込みに失敗しました'); return }
    if (recurringSchedules.length === 0) { setGcalMsg('📅 エクスポートする定期スケジュールがありません'); return }
    setExporting(true)
    setGcalMsg('')
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
      scope: 'https://www.googleapis.com/auth/calendar.events',
      callback: async (res) => {
        if (res.error) { setGcalMsg('❌ 認証に失敗しました'); setExporting(false); return }
        const headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${res.access_token}` }
        const now = new Date()
        let created = 0
        for (const s of recurringSchedules) {
          const day = String(s.payment_day).padStart(2, '0')
          const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${day}`
          const event = {
            summary: `💳 ${s.name}`,
            description: `定期支払い: ¥${s.amount.toLocaleString()} (${s.category || ''})`,
            start: { date: dateStr },
            end: { date: dateStr },
            recurrence: [s.payment_months > 1 ? `RRULE:FREQ=MONTHLY;INTERVAL=${s.payment_months}` : 'RRULE:FREQ=MONTHLY'],
            colorId: '11',
          }
          const r = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', { method: 'POST', headers, body: JSON.stringify(event) })
          if (r.ok) created++
        }
        setGcalMsg(created > 0 ? `✅ ${created}件のスケジュールをGoogleカレンダーに書き出しました` : '⚠️ 書き出しに失敗しました')
        setExporting(false)
      },
    })
    tokenClient.requestAccessToken()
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
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : '70px', paddingLeft: isSideNav ? '62px' : '0', maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>

      {/* ヘッダー */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '16px 20px 14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
          <div>
            <div style={{ fontSize: '10px', color: muted, ...MONO, letterSpacing: '0.1em' }}>CALENDAR</div>
            <div style={{ fontSize: '18px', fontWeight: '700', color: ink }}>カレンダー</div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
            {import.meta.env.VITE_GOOGLE_CLIENT_ID ? (
              <button onClick={exportToGoogleCalendar} disabled={!gcalLoaded || exporting}
                style={{ padding: '7px 12px', background: gcalLoaded ? accent : border, color: gcalLoaded ? '#fff' : muted, border: 'none', borderRadius: '8px', fontSize: '11px', cursor: gcalLoaded ? 'pointer' : 'default', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '5px', opacity: exporting ? 0.7 : 1 }}>
                📅 {exporting ? '書き出し中...' : 'GCal 連携'}
              </button>
            ) : (
              <div style={{ fontSize: '9px', color: muted, textAlign: 'right', lineHeight: '1.5' }}>Google連携: .envに<br />VITE_GOOGLE_CLIENT_IDを設定</div>
            )}
            {gcalMsg && <div style={{ fontSize: '11px', color: gcalMsg.startsWith('✅') ? (dm ? '#4ade80' : '#16a34a') : (dm ? '#f87171' : '#c8553d') }}>{gcalMsg}</div>}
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

            return (
              <div key={key} onClick={() => setSelectedDate(isSelected ? null : day)} style={{
                borderRadius: '10px', padding: '6px 2px 6px', cursor: 'pointer', minHeight: '86px',
                background: isSelected ? accent : today ? accentLight : 'transparent',
                border: today && !isSelected ? `1.5px solid ${accent}66` : '1px solid transparent',
                display: 'flex', flexDirection: 'column', alignItems: 'center',
              }}>
                {/* 日付数字 */}
                <div style={{
                  fontSize: '16px', fontWeight: today ? '800' : '500', lineHeight: 1,
                  color: isSelected ? '#fff' : dow === 0 ? '#c8553d' : dow === 6 ? '#5a7898' : ink,
                  marginBottom: '4px',
                }}>
                  {format(day, 'd')}
                </div>

                {/* 金額表示（フル数字・大きめ） */}
                {(incAmt > 0 || expAmt > 0) && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', width: '100%', alignItems: 'center' }}>
                    {incAmt > 0 && (
                      <div style={{
                        fontSize: '10px', ...MONO, lineHeight: 1.3,
                        color: isSelected ? 'rgba(255,255,255,0.95)' : (dm ? '#4ade80' : '#15803d'),
                        background: isSelected ? 'rgba(255,255,255,0.18)' : (dm ? 'rgba(74,222,128,0.12)' : 'rgba(21,128,61,0.08)'),
                        borderRadius: '4px', padding: '1px 2px', width: '94%', textAlign: 'center',
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}>
                        +{incAmt.toLocaleString()}
                      </div>
                    )}
                    {expAmt > 0 && (
                      <div style={{
                        fontSize: '10px', ...MONO, lineHeight: 1.3,
                        color: isSelected ? 'rgba(255,210,210,1)' : (dm ? '#f87171' : '#dc2626'),
                        background: isSelected ? 'rgba(255,255,255,0.18)' : (dm ? 'rgba(248,113,113,0.12)' : 'rgba(220,38,38,0.07)'),
                        borderRadius: '4px', padding: '1px 2px', width: '94%', textAlign: 'center',
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}>
                        -{expAmt.toLocaleString()}
                      </div>
                    )}
                  </div>
                )}

                {/* カテゴリドット */}
                {data && data.items.length > 0 && (
                  <div style={{ display: 'flex', gap: '2px', justifyContent: 'center', marginTop: '4px' }}>
                    {data.items.slice(0, 4).map(t => (
                      <div key={t.id} style={{ width: '4px', height: '4px', borderRadius: '50%', background: isSelected ? 'rgba(255,255,255,0.7)' : getCatColor(t.category), flexShrink: 0 }} />
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* 取引一覧（日付選択 or 月全体） */}
      {(() => {
        // 表示するアイテム群を決定
        const isFiltered = !!selectedDate
        // 月全体：日付降順でグループ化
        const groupedDates = Object.entries(dayMap)
          .filter(([, d]) => d.items.length > 0)
          .sort(([a], [b]) => b.localeCompare(a))

        // 表示用データ
        const displayGroups = isFiltered
          ? (selectedItems.length > 0 ? [[selectedKey, dayMap[selectedKey]]] : [])
          : groupedDates

        // 1件カードのレンダラー
        const TxCard = ({ t }) => {
          const isIncome = t.type === 'income'
          const isSaving = t.type === 'saving'
          const color = isIncome
            ? (dm ? '#4ade80' : '#16a34a')
            : isSaving ? accent
            : (dm ? '#f87171' : '#dc2626')
          const sign = isIncome ? '+' : isSaving ? '→' : '-'
          return (
            <div style={{
              background: surface, border: `1px solid ${border}`, borderRadius: '12px',
              padding: '11px 14px', marginBottom: '6px',
              display: 'flex', alignItems: 'center', gap: '10px',
            }}>
              <div style={{ width: '9px', height: '9px', borderRadius: '50%', background: getCatColor(t.category), flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '13px', fontWeight: '500', color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {t.memo || t.category}
                </div>
                <div style={{ fontSize: '10px', color: muted, marginTop: '2px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <span>{t.category}</span>
                  {t.is_credit && <span style={{ color: accent }}>クレカ</span>}
                  {t.type === 'deferred' && <span style={{ color: accent }}>後払い</span>}
                  {t.is_scheduled && <span style={{ color: muted, background: border, padding: '1px 5px', borderRadius: '4px' }}>予定</span>}
                  {t.is_recurring && !t.is_scheduled && <span style={{ color: muted }}>定期</span>}
                </div>
              </div>
              <div style={{ fontSize: '14px', fontWeight: '700', ...MONO, color, flexShrink: 0 }}>
                {sign}¥{t.amount.toLocaleString()}
              </div>
            </div>
          )
        }

        return (
          <div style={{ padding: '14px 16px' }}>
            {/* ヘッダー行 */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
              <div style={{ fontSize: '13px', fontWeight: '700', color: ink }}>
                {isFiltered
                  ? format(selectedDate, 'M月d日（EEE）の取引', { locale: ja })
                  : `${format(currentDate, 'M月', { locale: ja })}の取引`}
              </div>
              {isFiltered && (
                <button onClick={() => setSelectedDate(null)} style={{
                  background: 'none', border: `1px solid ${border}`, borderRadius: '12px',
                  padding: '4px 12px', fontSize: '11px', color: muted, cursor: 'pointer',
                }}>
                  月全体を見る
                </button>
              )}
            </div>

            {displayGroups.length === 0 ? (
              <div style={{ textAlign: 'center', color: muted, fontSize: '13px', padding: '32px', background: surface, border: `1px solid ${border}`, borderRadius: '12px' }}>
                {isFiltered ? 'この日の取引はありません' : 'この月の取引はありません'}
              </div>
            ) : (
              displayGroups.map(([dateKey, data]) => (
                <div key={dateKey}>
                  {/* 日付ヘッダー（月全体表示のみ） */}
                  {!isFiltered && (
                    <div style={{
                      fontSize: '11px', color: muted, fontWeight: '600', ...MONO,
                      marginBottom: '6px', marginTop: '4px',
                      display: 'flex', alignItems: 'center', gap: '8px',
                    }}>
                      <span style={{
                        background: accent, color: '#fff', borderRadius: '6px',
                        padding: '2px 8px', fontSize: '11px', fontWeight: '700',
                      }}>
                        {format(new Date(dateKey), 'M/d（EEE）', { locale: ja })}
                      </span>
                      <span style={{ color: dm ? '#f87171' : '#dc2626' }}>
                        -{data.expense.toLocaleString()}
                      </span>
                      {data.income > 0 && (
                        <span style={{ color: dm ? '#4ade80' : '#15803d' }}>
                          +{data.income.toLocaleString()}
                        </span>
                      )}
                    </div>
                  )}

                  {data.items.map(t => <TxCard key={t.id} t={t} />)}

                  {/* 日付ごとの小計（フィルター時のみ） */}
                  {isFiltered && (data.expense > 0 || data.income > 0) && (
                    <div style={{ background: accentLight, borderRadius: '10px', padding: '10px 14px', marginTop: '6px', marginBottom: '4px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        {data.income > 0 && (
                          <span style={{ fontSize: '12px', color: dm ? '#4ade80' : '#15803d', fontWeight: '600', ...MONO }}>
                            +¥{data.income.toLocaleString()}
                          </span>
                        )}
                        <span style={{ fontSize: '12px', color: dm ? '#f87171' : '#dc2626', fontWeight: '600', ...MONO, marginLeft: 'auto' }}>
                          -¥{data.expense.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  )}

                  {!isFiltered && <div style={{ marginBottom: '12px' }} />}
                </div>
              ))
            )}
          </div>
        )
      })()}
    </div>
  )
}
