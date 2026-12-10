import { useEffect, useRef, useState } from 'react'
import { findCategory } from '../lib/categoryLookup'
import { useLocation, useNavigate } from 'react-router-dom'
import ViewSwitch from '../components/ViewSwitch'
import { supabase } from '../lib/supabaseOffline'
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay, addMonths, subMonths, isToday } from 'date-fns'
import { ja } from 'date-fns/locale'
import { CatIcon } from '../lib/catIcons'
import ListIcn from '../components/ListIcn'
import { getReadableColors, getTheme } from '../lib/theme'
import { isDiscountTx } from '../lib/transactionDisplay'
import { currentMonthKey, isScheduleDueInMonth } from '../lib/recurring'
import { spendAmount } from '../lib/advances'
import { monthSavings } from '../lib/goalSavings'

export default function Calendar({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const location = useLocation()
  // 明細（リスト）から来たときは、同じ月を出す
  const [currentDate, setCurrentDate] = useState(() => {
    const month = location.state?.month
    if (month) {
      const [y, m] = month.split('-').map(Number)
      return new Date(y, m - 1, 1)
    }
    return new Date()
  })
  const [transactions, setTransactions] = useState([])
  const [recurringSchedules, setRecurringSchedules] = useState([])
  const [plannedPayments, setPlannedPayments] = useState([])
  // 「今月中の支払い予定（日付未定）」を畳んでいるか。閉じた状態はこの端末に保存する
  const [monthOnlyCollapsed, setMonthOnlyCollapsed] = useState(() => {
    try { return localStorage.getItem('calendarPlannedMonthOnlyCollapsed') === '1' } catch { return false }
  })
  function setMonthOnlyCollapsedPersist(collapsed) {
    setMonthOnlyCollapsed(collapsed)
    try { localStorage.setItem('calendarPlannedMonthOnlyCollapsed', collapsed ? '1' : '0') } catch { /* 保存できなくても動く */ }
  }
  const [categories, setCategories] = useState([])
  const [goals, setGoals] = useState([])
  const [assets, setAssets] = useState([])
  // 日付を押したら、その日の明細までスクロールする
  const dayListRef = useRef(null)
  const [selectedDate, setSelectedDate] = useState(null)
  const [loading, setLoading] = useState(true)
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [sortOrder, setSortOrder] = useState('desc')

  const { dm, accentLight, bg, surface, ink, border } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)

  const monthKey = format(currentDate, 'yyyy-MM')
  const today = format(new Date(), 'yyyy-MM-dd')

  useEffect(() => { fetchData() }, [currentDate])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])
  async function fetchData() {
    setLoading(true)
    const [{ data: txData }, { data: catData }, { data: rsData }, { data: goalData }, { data: assetData }, { data: plannedData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id).order('date', { ascending: false }),
      supabase.from('categories').select('*').eq('user_id', session.user.id),
      supabase.from('recurring_schedules').select('*').eq('user_id', session.user.id).eq('is_active', true),
      supabase.from('goals').select('*').eq('user_id', session.user.id),
      supabase.from('assets').select('*').eq('user_id', session.user.id),
      supabase.from('planned_payments').select('*').eq('user_id', session.user.id).eq('is_done', false),
    ])
    if (txData) setTransactions(txData.filter(t => t.date?.startsWith(monthKey)))
    if (catData) setCategories(catData)
    if (rsData) setRecurringSchedules(rsData)
    if (goalData) setGoals(goalData)
    if (assetData) setAssets(assetData)
    if (plannedData) setPlannedPayments(plannedData.filter(p => p.due_date?.startsWith(monthKey) || p.due_month === monthKey))
    setLoading(false)
  }

  function getCatColor(name) {
    return findCategory(categories, name)?.color || '#9a918a'
  }
  function getCatIcon(name) {
    return findCategory(categories, name)?.icon || null
  }

  const dayMap = {}
  transactions.forEach(t => {
    // 振替は1回で「出」「入」の2件が記録されるので、明細画面と同じく「出」だけ出す
    if (t.type === 'transfer_in') return
    if (!dayMap[t.date]) dayMap[t.date] = { income: 0, expense: 0, items: [] }
    if (t.type === 'income') dayMap[t.date].income += t.amount
    else if (['expense', 'credit', 'deferred'].includes(t.type)) dayMap[t.date].expense += spendAmount(t)
    dayMap[t.date].items.push(t)
  })

  // 今月以降は、対象のサブスク・定期支出を1日の予定として表示する（記録済みなら明細側に出る）
  if (monthKey >= currentMonthKey()) {
    recurringSchedules.forEach(s => {
      if (!isScheduleDueInMonth(s, monthKey)) return
      const dateStr = `${monthKey}-01`
      // 自動記録・手入力のどちらでも、今月同じ名前の記録があれば予定は出さない（二重に見えないように）
      // 名前が同じか、名前の一部が重なっていて金額も同じなら、記録済みとみなす
      const name = (s.name || '').trim()
      const alreadyPaid = transactions.some(t => {
        const memo = (t.memo || '').trim()
        if (!memo || !name) return false
        if (memo === name) return t.is_recurring || Number(t.amount) === Number(s.amount)
        return (memo.includes(name) || name.includes(memo)) && Number(t.amount) === Number(s.amount)
      })
      if (alreadyPaid) return
      if (!dayMap[dateStr]) dayMap[dateStr] = { income: 0, expense: 0, items: [] }
      // まだ記録されていない予定なので、日の支出合計（実際の金額）には含めない
      dayMap[dateStr].items.push({
        id: `recurring-${s.id}`, type: 'expense', amount: s.amount,
        category: s.category, memo: s.name, date: dateStr,
        is_recurring: true, is_scheduled: true,
      })
    })
  }

  // 「今後の支払い予定」で日付を決めているものも、その日の予定として薄く表示する（月だけ指定は別枠）
  const plannedMonthOnly = plannedPayments.filter(p => !p.due_date && p.due_month === monthKey)
  plannedPayments.forEach(p => {
    if (!p.due_date) return
    const dateStr = p.due_date
    if (!dayMap[dateStr]) dayMap[dateStr] = { income: 0, expense: 0, items: [] }
    // まだ記録されていない予定なので、日の支出合計（実際の金額）には含めない
    dayMap[dateStr].items.push({
      id: `planned-${p.id}`, type: 'expense', amount: p.amount,
      category: p.category, memo: p.memo, date: dateStr,
      is_planned: true, plannedId: p.id,
    })
  })

  const firstDay = startOfMonth(currentDate)
  const lastDay = endOfMonth(currentDate)
  const days = eachDayOfInterval({ start: firstDay, end: lastDay })
  const startPad = getDay(firstDay)
  const blanks = Array(startPad).fill(null)

  const totalIncome = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const totalExpense = transactions.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + spendAmount(t), 0)
  // 貯金：ホームと同じ数え方（貯金目標の口座への振替 ＋ 以前の貯金記録）
  const totalSaving = monthSavings(transactions, goals)

  const selectedKey = selectedDate ? format(selectedDate, 'yyyy-MM-dd') : null
  const selectedItems = selectedKey ? (dayMap[selectedKey]?.items || []) : []

  const isSideNav = navStyle === 'side'
  const incomeColor = dm ? '#4ade80' : '#15803d'

  // 2行目：カテゴリ・支払い方法・立替（明細画面と同じ）。振替は「振替 · 反映」、予定は「予定」
  function txSummary(t) {
    if (t.type === 'transfer_in' || t.type === 'transfer_out') return '振替'
    const title = t.memo || t.category
    const isCard = t.is_credit || t.type === 'credit' || t.type === 'deferred'
    const method = isCard ? t.credit_card : assets.find(a => a.id === t.asset_id)?.name
    return [
      title === t.category ? '' : t.category,
      method,
      t.advance_amount > 0 ? `立替 ¥${t.advance_amount.toLocaleString()}` : '',
      t.is_scheduled ? '予定・自動記録' : '',
      t.is_planned ? '支払い予定・要記録' : '',
    ].filter(Boolean).join(' · ')
  }

  // 支払い予定の「記録する」から、内容を埋めた追加画面に移動する（保存できたら向こうを済みにする）
  function recordPlanned(t) {
    navigate('/add', {
      state: {
        month: t.date, plannedPaymentId: t.plannedId,
        prefillMemo: t.memo, prefillAmount: t.amount, prefillCategory: t.category,
      },
    })
  }

  // 押したら明細画面のその明細を開く（予定・支払い予定はまだ記録がないので開かない）
  function openTx(t) {
    if (t.is_planned) { navigate('/planned-payments'); return }
    if (t.is_scheduled) return
    sessionStorage.setItem('listMonth', t.date.slice(0, 7))
    navigate('/list', { state: { listSub: 'tx', listTxId: t.id } })
  }

  function dayHeader(dateKey, day) {
    const date = new Date(dateKey + 'T00:00:00')
    const w = date.getDay()
    return (
      <div style={{ fontSize: '15px', fontWeight: '700', color: ink, marginBottom: '6px', padding: '0 4px', display: 'flex', alignItems: 'baseline', gap: '8px' }}>
        <span style={{ flex: 1 }}>
          {format(date, 'd日', { locale: ja })}
          <span style={{ fontSize: '13px', fontWeight: '400', marginLeft: '2px', color: w === 0 ? danger : w === 6 ? (dm ? '#8fb0d0' : '#4f6d8c') : muted }}>
            （{format(date, 'EEE', { locale: ja })}）
          </span>
        </span>
        {day.income > 0 && <span style={{ fontSize: '13px', fontWeight: '400', color: incomeColor }}>+¥{day.income.toLocaleString()}</span>}
        {day.expense > 0 && <span style={{ fontSize: '13px', fontWeight: '400', color: danger }}>-¥{day.expense.toLocaleString()}</span>}
      </div>
    )
  }

  function dayCard(items) {
    return (
      <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', overflow: 'hidden' }}>
        {items.map((t, index) => {
          const isIncome = t.type === 'income'
          const isTransferTx = t.type === 'transfer_in' || t.type === 'transfer_out'
          const isSaving = t.type === 'saving'
          const isDiscount = isDiscountTx(t)
          const color = isTransferTx ? muted : (isIncome || isDiscount) ? incomeColor : isSaving ? accent : danger
          const sign = isTransferTx ? '⇄ ' : (isIncome || isDiscount) ? '+' : '-'
          const catColor = getCatColor(t.category)
          const catIcon = getCatIcon(t.category)
          const summary = txSummary(t)
          const preview = t.is_scheduled || t.is_planned
          const clickable = !t.is_scheduled
          const overdue = t.is_planned && t.date < today
          return (
            <div key={t.id} onClick={() => openTx(t)} className={[clickable && 'pressable', overdue && 'glow-hint-inset'].filter(Boolean).join(' ') || undefined} style={{
              cursor: clickable ? 'pointer' : 'default',
              borderTop: index > 0 ? `1px ${preview ? 'dashed ' + accent + '66' : 'solid ' + border}` : 'none',
              padding: '11px 14px', display: 'flex', alignItems: 'center', gap: '12px',
              background: preview ? accentLight : 'transparent',
              ...(overdue ? { '--glow': dm ? 'rgba(248,113,113,0.3)' : 'rgba(180,35,24,0.18)' } : {}),
            }}>
              {preview ? <ListIcn type="clock" size={16} color={accent} /> : (
                <>
                  <div aria-hidden="true" style={{ width: '4px', alignSelf: 'stretch', minHeight: '30px', borderRadius: '2px', background: catColor, flexShrink: 0 }} />
                  {catIcon && !catIcon.startsWith('ti-') && <CatIcon id={catIcon} size={16} color={catColor} />}
                </>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '15px', fontWeight: '500', color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.memo || t.category}</div>
                {summary && <div style={{ fontSize: '13px', color: preview ? accent : muted, fontWeight: preview ? '700' : '400', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{summary}</div>}
              </div>
              <div style={{ fontSize: '15px', fontWeight: '700', color, flexShrink: 0 }}>{sign}¥{Math.abs(t.amount).toLocaleString()}</div>
              {t.is_planned && (
                <button className="compact" onClick={e => { e.stopPropagation(); recordPlanned(t) }} style={{ flexShrink: 0, padding: '6px 10px', borderRadius: '8px', border: `1px solid ${accent}`, background: 'none', color: accent, fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}>記録する</button>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : 'calc(110px + env(safe-area-inset-bottom, 0px))', maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>

      {/* ヘッダー */}
      <div className="page-header" style={{ background: accentLight, borderBottom: `1px solid ${border}`, '--header-border': border, padding: '10px 16px 10px' }}>
        {/* 月の切り替え・リスト／カレンダーを1行に */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '12px' }}>
          <button className="compact" aria-label="前の月" onClick={() => { setCurrentDate(d => subMonths(d, 1)); setSelectedDate(null) }} style={{ width: '36px', height: '36px', borderRadius: '50%', background: surface, border: `1px solid ${border}`, color: accent, fontSize: '18px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, padding: 0 }}>‹</button>
          <div style={{ fontSize: '18px', fontWeight: '700', color: ink, minWidth: '3.2em', textAlign: 'center', whiteSpace: 'nowrap', flexShrink: 0 }}>{format(currentDate, currentDate.getFullYear() === new Date().getFullYear() ? 'M月' : 'yyyy年M月', { locale: ja })}</div>
          <button className="compact" aria-label="次の月" onClick={() => { setCurrentDate(d => addMonths(d, 1)); setSelectedDate(null) }} style={{ width: '36px', height: '36px', borderRadius: '50%', background: surface, border: `1px solid ${border}`, color: accent, fontSize: '18px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, padding: 0 }}>›</button>
          {monthKey !== format(new Date(), 'yyyy-MM') && (
            <button className="compact" onClick={() => { setCurrentDate(new Date()); setSelectedDate(null) }} style={{ padding: '5px 10px', borderRadius: '999px', border: `1px solid ${accent}`, background: surface, color: accent, fontSize: '13px', fontWeight: '700', cursor: 'pointer', flexShrink: 0 }}>今日</button>
          )}
          <div style={{ flex: 1 }} />
          <ViewSwitch value="calendar" colors={{ accent, surface, border, muted }} onChange={() => { sessionStorage.setItem('listMonth', monthKey); navigate('/list') }} />
        </div>

        {/* 収入・支出・貯金（ホームと同じ形） */}
        <div className="card-elevated" style={{ display: 'flex', background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '10px 0' }}>
          {[['収入', totalIncome, dm ? '#4ade80' : '#15803d'], ['支出', totalExpense, danger], ['貯金', totalSaving, accent]].map(([label, value, color], index) => (
            <div key={label} style={{ flex: 1, minWidth: 0, textAlign: 'center', borderLeft: index > 0 ? `1px solid ${border}` : 'none' }}>
              <div style={{ fontSize: '13px', color: muted }}>{label}</div>
              <div style={{ fontSize: '15px', fontWeight: '800', color, whiteSpace: 'nowrap' }}>¥{value.toLocaleString()}</div>
            </div>
          ))}
        </div>
      </div>

      {/* カレンダー本体（金額が入るよう、横の余白は少なめ） */}
      <div style={{ padding: '12px 6px', background: surface, borderBottom: `1px solid ${border}` }}>
        {/* 曜日ヘッダー */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', marginBottom: '6px' }}>
          {['日', '月', '火', '水', '木', '金', '土'].map((d, i) => (
            <div key={d} style={{
              textAlign: 'center', fontSize: '13px',
              color: i === 0 ? danger : i === 6 ? (dm ? '#8fb0d0' : '#4f6d8c') : muted,
              padding: '4px 0',
            }}>{d}</div>
          ))}
        </div>

        {/* 日付グリッド */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '2px' }}>
          {blanks.map((_, i) => <div key={`b${i}`} />)}
          {days.map(day => {
            const key = format(day, 'yyyy-MM-dd')
            const data = dayMap[key]
            const dow = getDay(day)
            const isSelected = selectedKey === key
            const today = isToday(day)

            const expAmt = data?.expense || 0
            const incAmt = data?.income || 0
            const amountStyle = v => ({ fontSize: v.toLocaleString().length >= 9 ? '9px' : v.toLocaleString().length >= 7 ? '10px' : '11px', letterSpacing: '-0.02em', textAlign: 'center', lineHeight: 1.4, whiteSpace: 'nowrap' })

            return (
              <div key={key} onClick={() => {
                setSelectedDate(isSelected ? null : day)
                if (!isSelected) setTimeout(() => dayListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
              }} style={{
                borderRadius: '8px', padding: '5px 0 4px', cursor: 'pointer', minHeight: '80px', minWidth: 0,
                background: isSelected ? accent : today ? accentLight : 'transparent',
                border: today && !isSelected ? `1px solid ${accent}55` : '1px solid transparent',
              }}>
                <div style={{
                  textAlign: 'center', fontSize: '15px', fontWeight: today ? '700' : '500',
                  color: isSelected ? '#fff' : dow === 0 ? danger : dow === 6 ? (dm ? '#8fb0d0' : '#4f6d8c') : ink,
                  marginBottom: '3px', lineHeight: 1,
                }}>
                  {format(day, 'd')}
                </div>

                {data && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
                    {incAmt > 0 && (
                      <div style={{ ...amountStyle(incAmt), color: isSelected ? '#b7ffd8' : (dm ? '#4ade80' : '#15803d') }}>
                        {incAmt.toLocaleString()}
                      </div>
                    )}
                    {expAmt > 0 && (
                      <div style={{ ...amountStyle(expAmt), color: isSelected ? '#ffd0d0' : danger }}>
                        {expAmt.toLocaleString()}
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
      <div ref={dayListRef} style={{ padding: '12px 16px', scrollMarginTop: '12px' }}>
        {selectedDate ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <div style={{ fontSize: '15px', fontWeight: '700', color: ink }}>
                {format(selectedDate, 'M月d日（EEE）の取引', { locale: ja })}
              </div>
              <button
                onClick={() => setSelectedDate(null)}
                style={{
                  fontSize: '13px', color: accent, background: accentLight,
                  border: `1px solid ${accent}44`, borderRadius: '8px',
                  padding: '4px 10px', cursor: 'pointer', fontWeight: '500',
                  display: 'flex', alignItems: 'center', gap: '4px',
                }}
              >
                ← 月全体へ
              </button>
            </div>
            <button onClick={() => navigate('/add', { state: { month: format(selectedDate, 'yyyy-MM-dd') } })}
              style={{ width: '100%', padding: '10px', marginBottom: '10px', borderRadius: '12px', border: `1.5px dashed ${accent}`, background: surface, color: accent, fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}>
              ＋ {format(selectedDate, 'M月d日')}に追加
            </button>
            {selectedItems.length === 0 ? (
              <div style={{ textAlign: 'center', color: muted, fontSize: '15px', padding: '20px', background: surface, border: `1px solid ${border}`, borderRadius: '16px' }}>
                この日の取引はありません
              </div>
            ) : (
              <>
                {dayCard(selectedItems)}
                <div style={{ background: accentLight, borderRadius: '12px', padding: '10px 14px', marginTop: '6px', display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '15px', color: muted }}>この日の支出合計</span>
                  <span style={{ fontSize: '15px', fontWeight: '700', color: danger }}>
                    -¥{(dayMap[selectedKey]?.expense || 0).toLocaleString()}
                  </span>
                </div>
              </>
            )}
          </>
        ) : (
          <>
            {plannedMonthOnly.length > 0 && (
              <div style={{ marginBottom: '16px' }}>
                <button onClick={() => setMonthOnlyCollapsedPersist(!monthOnlyCollapsed)} style={{
                  width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  background: 'none', border: 'none', padding: '6px 2px', marginBottom: '6px', cursor: 'pointer',
                }}>
                  <span style={{ fontSize: '15px', fontWeight: '700', color: ink }}>支払い予定（日付未定）{monthOnlyCollapsed ? `（${plannedMonthOnly.length}件）` : ''}</span>
                  <span style={{ fontSize: '13px', color: accent, fontWeight: '700' }}>{monthOnlyCollapsed ? '表示' : '閉じる'}</span>
                </button>
                {!monthOnlyCollapsed && (
                  <div style={{ borderRadius: '16px', overflow: 'hidden', border: `1px dashed ${accent}66` }}>
                    {plannedMonthOnly.map((p, index) => (
                      <div key={p.id} style={{ background: accentLight, borderTop: index > 0 ? `1px dashed ${accent}66` : 'none', padding: '11px 14px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <ListIcn type="clock" size={16} color={accent} />
                        <div className="pressable" onClick={() => navigate('/planned-payments')} style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}>
                          <div style={{ fontSize: '15px', fontWeight: '500', color: ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.memo}</div>
                          <div style={{ fontSize: '13px', color: accent, fontWeight: '700', marginTop: '2px' }}>{['支払い予定・要記録', p.category].filter(Boolean).join(' · ')}</div>
                        </div>
                        <div style={{ fontSize: '15px', fontWeight: '700', color: danger, flexShrink: 0 }}>-¥{Math.abs(p.amount).toLocaleString()}</div>
                        <button className="compact" onClick={e => {
                          e.stopPropagation()
                          const fallbackDate = today.startsWith(monthKey) ? today : `${monthKey}-01`
                          navigate('/add', {
                            state: { month: fallbackDate, plannedPaymentId: p.id, prefillMemo: p.memo, prefillAmount: p.amount, prefillCategory: p.category },
                          })
                        }} style={{ flexShrink: 0, padding: '6px 10px', borderRadius: '8px', border: `1px solid ${accent}`, background: 'none', color: accent, fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}>記録する</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <div style={{ fontSize: '15px', fontWeight: '700', color: ink }}>
                {format(firstDay, 'M月の全取引', { locale: ja })}
              </div>
              <select
                value={sortOrder}
                onChange={e => setSortOrder(e.target.value)}
                style={{
                  fontSize: '13px', color: ink, background: surface,
                  border: `1px solid ${border}`, borderRadius: '8px',
                  padding: '4px 8px', cursor: 'pointer', outline: 'none',
                }}
              >
                <option value="desc">新しい順</option>
                <option value="asc">古い順</option>
              </select>
            </div>
            {Object.keys(dayMap).length === 0 ? (
              <div style={{ textAlign: 'center', color: muted, fontSize: '15px', padding: '20px', background: surface, border: `1px solid ${border}`, borderRadius: '16px' }}>
                この月の取引はありません
              </div>
            ) : (
              Object.entries(dayMap)
                .sort((a, b) => sortOrder === 'desc' ? b[0].localeCompare(a[0]) : a[0].localeCompare(b[0]))
                .map(([dateKey, day]) => (
                day.items.length > 0 ? (
                  <div key={dateKey} style={{ marginBottom: '16px' }}>
                    {dayHeader(dateKey, day)}
                    {dayCard(day.items)}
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
