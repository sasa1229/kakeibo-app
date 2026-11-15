import { useEffect, useMemo, useState } from 'react'
import { findCategory } from '../lib/categoryLookup'
import { supabase } from '../lib/supabaseOffline'
import { addDays, endOfMonth, format, startOfMonth, subMonths, addMonths } from 'date-fns'
import { ja } from 'date-fns/locale'
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { CatIcon } from '../lib/catIcons'
import { getReadableColors, getTheme } from '../lib/theme'
import { calculateCashBudgetSpending, resolveBudgetPeriod } from '../lib/budgetPeriods'
import { spendAmount } from '../lib/advances'

export default function Analysis({ session, darkMode, accentColor = 'rose' }) {
  const [currentDate, setCurrentDate] = useState(new Date())
  const [transactions, setTransactions] = useState([])
  const [allTransactions, setAllTransactions] = useState([])
  const [categories, setCategories] = useState([])
  const [allBudgets, setAllBudgets] = useState({})
  const [payday, setPayday] = useState(25)
  const [budgetMode, setBudgetMode] = useState(() => localStorage.getItem('homeBudgetMode') || 'calendar')
  const [loading, setLoading] = useState(true)
  const [aiResult, setAiResult] = useState('')
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [activeTab, setActiveTab] = useState('category')

  const { dm, accentLight, bg, surface, ink, border } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)

  const monthKey = format(currentDate, 'yyyy-MM')
  const safePayday = Math.min(28, Math.max(1, Number(payday) || 25))
  const cycleAnchor = new Date(currentDate.getFullYear(), currentDate.getMonth(), safePayday)
  const cycleStart = currentDate < cycleAnchor ? subMonths(cycleAnchor, 1) : cycleAnchor
  const budgetPeriodStart = budgetMode === 'cycle' ? cycleStart : startOfMonth(currentDate)
  const budgetPeriodEnd = budgetMode === 'cycle' ? addDays(addMonths(cycleStart, 1), -1) : endOfMonth(currentDate)
  const budgetPeriodStartKey = format(budgetPeriodStart, 'yyyy-MM-dd')
  const budgetPeriodEndKey = format(budgetPeriodEnd, 'yyyy-MM-dd')
  const budgetPeriodId = budgetMode === 'cycle' ? budgetPeriodStartKey : monthKey
  const budgets = useMemo(
    () => resolveBudgetPeriod(allBudgets, budgetMode, budgetPeriodId),
    [allBudgets, budgetMode, budgetPeriodId],
  )
  const lastMonthKey = format(subMonths(currentDate, 1), 'yyyy-MM')

  useEffect(() => { fetchData() }, [currentDate])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])
  useEffect(() => {
    const handler = () => setBudgetMode(localStorage.getItem('homeBudgetMode') || 'calendar')
    window.addEventListener('homeBudgetModeChange', handler)
    return () => window.removeEventListener('homeBudgetModeChange', handler)
  }, [])

  async function fetchData() {
    setLoading(true)
    const [{ data: txData }, { data: catData }, { data: budgetData }, { data: profileData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id),
      supabase.from('categories').select('*').eq('user_id', session.user.id),
      supabase.from('budgets').select('*').eq('user_id', session.user.id),
      supabase.from('profiles').select('payday').eq('id', session.user.id).single(),
    ])
    if (txData) {
      setAllTransactions(txData)
      setTransactions(txData.filter(t => t.date?.startsWith(monthKey)))
    }
    if (catData) setCategories(catData)
    if (budgetData) { const m = {}; budgetData.forEach(b => { m[b.category] = b.amount }); setAllBudgets(m) }
    if (profileData?.payday) setPayday(profileData.payday)
    setLoading(false)
  }

  function getCatColor(name) {
    return findCategory(categories, name)?.color || '#9a918a'
  }
  function getCatIconId(name) {
    return findCategory(categories, name)?.icon || null
  }

  const catMap = {}
  transactions.filter(t => ['expense', 'credit', 'deferred'].includes(t.type))
    .forEach(t => { if (!t.category) return; catMap[t.category] = (catMap[t.category] || 0) + spendAmount(t) })
  const catData = Object.entries(catMap).sort((a, b) => b[1] - a[1])
    .map(([name, value]) => ({ name, value, color: getCatColor(name) }))
  const totalExpense = catData.reduce((s, c) => s + c.value, 0)
  const budgetTransactions = allTransactions.filter(t =>
    t.date && t.date >= budgetPeriodStartKey && t.date <= budgetPeriodEndKey
  )
  const { categorySpending: budgetCategorySpending, totalSpent: budgetTotalExpense } = calculateCashBudgetSpending(
    budgetTransactions,
    categories.filter(category => category.type === 'expense'),
    {},
    true,
  )

  const monthlyData = Array.from({ length: 6 }, (_, i) => {
    const d = subMonths(currentDate, 5 - i)
    const key = format(d, 'yyyy-MM')
    const monthTx = allTransactions.filter(t => t.date?.startsWith(key))
    return {
      month: format(d, 'M月', { locale: ja }),
      収入: monthTx.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0),
      支出: monthTx.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + spendAmount(t), 0),
      貯金: monthTx.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0),
    }
  })

  const lastMonthTx = allTransactions.filter(t => t.date?.startsWith(lastMonthKey))
  const lastMonthIncome = lastMonthTx.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const lastMonthSaving = lastMonthTx.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
  const currentIncome = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const currentSaving = transactions.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
  const lastMonthExpense = lastMonthTx.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + spendAmount(t), 0)
  const lastMonthCatMap = {}
  lastMonthTx.filter(t => ['expense', 'credit', 'deferred'].includes(t.type))
    .forEach(t => { if (!t.category) return; lastMonthCatMap[t.category] = (lastMonthCatMap[t.category] || 0) + spendAmount(t) })

  const expenseDiff = totalExpense - lastMonthExpense
  const income = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const saving = transactions.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
  const savingRate = income > 0 ? Math.round(saving / income * 100) : 0

  const currentYear = currentDate.getFullYear()
  const yearlyData = Array.from({ length: 12 }, (_, i) => {
    const key = `${currentYear}-${String(i + 1).padStart(2, '0')}`
    const monthTx = allTransactions.filter(t => t.date?.startsWith(key))
    return {
      month: `${i + 1}月`,
      収入: monthTx.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0),
      支出: monthTx.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + spendAmount(t), 0),
      貯金: monthTx.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0),
    }
  })
  const yearIncome = yearlyData.reduce((s, d) => s + d.収入, 0)
  const yearExpense = yearlyData.reduce((s, d) => s + d.支出, 0)
  const yearSaving = yearlyData.reduce((s, d) => s + d.貯金, 0)

  function handleAiAnalysis() {
    const top3 = catData.slice(0, 3)
    setAiResult(`【今月の分析】\n\n支出合計：¥${totalExpense.toLocaleString()}\n先月比：${expenseDiff > 0 ? '+' : ''}¥${expenseDiff.toLocaleString()}（${expenseDiff > 0 ? '増加' : '減少'}）\n貯金率：${savingRate}%\n\n【カテゴリ別トップ3】\n${top3.map((c, i) => `${i + 1}. ${c.name}：¥${c.value.toLocaleString()}（${Math.round(c.value / totalExpense * 100)}%）`).join('\n')}\n\n【節約ポイント】\n${top3[0] ? `・${top3[0].name}が最も多く¥${top3[0].value.toLocaleString()}。意識して減らすと効果的です。` : ''}\n${top3[1] ? `・${top3[1].name}は¥${top3[1].value.toLocaleString()}。先月と比べて見直してみましょう。` : ''}`)
  }

  const tooltipStyle = { background: dm ? '#1c2030' : '#fff', border: `1px solid ${border}`, color: ink, fontSize: '15px' }
  const incColor = dm ? '#4ade80' : '#15803d'
  const expColor = danger

  const tabs = [
    { key: 'category', label: 'カテゴリ' },
    { key: 'budget',   label: '予算' },
    { key: 'report',   label: 'レポート' },
    { key: 'trend',    label: '推移' },
    { key: 'yearly',   label: '年間' },
    { key: 'ai',       label: 'AI分析' },
  ]

  const isSideNav = navStyle === 'side'

  return (
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : 'calc(110px + env(safe-area-inset-bottom, 0px))', maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>

      {/* ヘッダー */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '10px 16px 10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
          <div>
            <div style={{ fontSize: '18px', fontWeight: '700', color: ink }}>分析</div>
          </div>
        </div>

        {/* 月ナビ */}
        <div style={{ background: surface, borderRadius: '12px', padding: '10px 16px', border: `1px solid ${border}`, marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <button onClick={() => setCurrentDate(d => subMonths(d, 1))} style={{
              width: '44px', height: '44px', borderRadius: '50%', background: accentLight,
              border: `1px solid ${border}`, color: accent, fontSize: '18px',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>‹</button>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '18px', fontWeight: '700', color: ink }}>{format(currentDate, 'yyyy年M月', { locale: ja })}</div>
            </div>
            <button onClick={() => setCurrentDate(d => addMonths(d, 1))} style={{
              width: '44px', height: '44px', borderRadius: '50%', background: accentLight,
              border: `1px solid ${border}`, color: accent, fontSize: '18px',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>›</button>
          </div>
        </div>

        {/* サマリー */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
          {[
            { label: '支出合計', val: `¥${totalExpense.toLocaleString()}`, color: expColor },
            { label: '貯金率', val: `${savingRate}%`, color: accent },
            { label: '先月比', val: `${expenseDiff > 0 ? '+' : ''}¥${Math.abs(expenseDiff).toLocaleString()}`, color: expenseDiff > 0 ? expColor : incColor },
          ].map(item => (
            <div key={item.label} style={{ background: surface, borderRadius: '12px', padding: '8px 10px', border: `1px solid ${border}` }}>
              <div style={{ fontSize: '13px', color: muted, marginBottom: '3px' }}>{item.label}</div>
              <div style={{ fontSize: '15px', fontWeight: '700', color: item.color }}>{item.val}</div>
            </div>
          ))}
        </div>
      </div>

      {/* タブ */}
      <div style={{ display: 'flex', background: surface, borderBottom: `1px solid ${border}` }}>
        {tabs.map(t => (
          <button key={t.key} onClick={() => setActiveTab(t.key)} style={{
            flex: 1, padding: '11px 4px', background: 'none', border: 'none',
            borderBottom: activeTab === t.key ? `2px solid ${accent}` : '2px solid transparent',
            fontSize: '13px', cursor: 'pointer', textAlign: 'center',
            color: activeTab === t.key ? accent : muted,
            fontWeight: activeTab === t.key ? '700' : '400',
          }}>{t.label}</button>
        ))}
      </div>

      <div style={{ padding: '16px' }}>

        {/* カテゴリタブ */}
        {activeTab === 'category' && (
          catData.length === 0 ? (
            <div style={{ textAlign: 'center', color: muted, fontSize: '15px', padding: '40px', background: surface, borderRadius: '12px', border: `1px solid ${border}` }}>支出データがありません</div>
          ) : (
            <>
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '16px', marginBottom: '12px' }}>
                <div style={{ fontSize: '15px', fontWeight: '700', color: ink, marginBottom: '12px' }}>支出の内訳</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                  <PieChart width={120} height={120}>
                    <Pie data={catData} cx={55} cy={55} innerRadius={32} outerRadius={55} dataKey="value" paddingAngle={2}>
                      {catData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                    </Pie>
                  </PieChart>
                  <div style={{ flex: 1 }}>
                    {catData.slice(0, 5).map(c => (
                      <div key={c.name} style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                        <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: c.color, flexShrink: 0 }} />
                        <span style={{ fontSize: '15px', flex: 1, color: ink }}>{c.name}</span>
                        <span style={{ fontSize: '15px', color: expColor }}>{Math.round(c.value / totalExpense * 100)}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '16px' }}>
                <div style={{ fontSize: '15px', fontWeight: '700', color: ink, marginBottom: '12px' }}>カテゴリ別支出</div>
                {catData.map(c => {
                  const lastAmt = lastMonthCatMap[c.name] || 0
                  const diff = c.value - lastAmt
                  return (
                    <div key={c.name} style={{ marginBottom: '14px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: c.color }} />
                          <span style={{ fontSize: '15px', color: ink }}>{c.name}</span>
                          {diff !== 0 && (
                            <span style={{ fontSize: '13px', color: diff > 0 ? expColor : incColor }}>
                              先月比 {diff > 0 ? '+' : '-'}¥{Math.abs(diff).toLocaleString()}
                            </span>
                          )}
                        </div>
                        <span style={{ fontSize: '15px', fontWeight: '700', color: expColor }}>¥{c.value.toLocaleString()}</span>
                      </div>
                      <div style={{ height: '6px', background: dm ? '#252a3a' : '#f5f2ee', borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${Math.round(c.value / totalExpense * 100)}%`, background: c.color, borderRadius: '3px' }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          )
        )}

        {/* 推移タブ */}
        {activeTab === 'trend' && (
          <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '16px' }}>
            <div style={{ fontSize: '15px', fontWeight: '700', color: ink, marginBottom: '16px' }}>過去6ヶ月の推移</div>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={monthlyData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <XAxis dataKey="month" tick={{ fontSize: 13, fill: muted }} />
                <YAxis tick={{ fontSize: 12, fill: muted }} tickFormatter={v => `${(v/1000).toFixed(0)}k`} />
                <Tooltip formatter={v => `¥${v.toLocaleString()}`} contentStyle={tooltipStyle} />
                <Bar dataKey="収入" fill={incColor} radius={[3, 3, 0, 0]} />
                <Bar dataKey="支出" fill={expColor} radius={[3, 3, 0, 0]} />
                <Bar dataKey="貯金" fill={accent} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', marginTop: '10px' }}>
              {[['収入', incColor], ['支出', expColor], ['貯金', accent]].map(([label, color]) => (
                <div key={label} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <div style={{ width: '10px', height: '10px', borderRadius: '2px', background: color }} />
                  <span style={{ fontSize: '13px', color: muted }}>{label}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 年間タブ */}
        {activeTab === 'yearly' && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '12px' }}>
              {[
                { label: `${currentYear}年収入`, val: yearIncome, color: incColor },
                { label: `${currentYear}年支出`, val: yearExpense, color: expColor },
                { label: `${currentYear}年貯金`, val: yearSaving, color: accent },
              ].map(item => (
                <div key={item.label} style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '10px' }}>
                  <div style={{ fontSize: '13px', color: muted, marginBottom: '3px' }}>{item.label}</div>
                  <div style={{ fontSize: '15px', fontWeight: '700', color: item.color }}>¥{item.val.toLocaleString()}</div>
                </div>
              ))}
            </div>
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '16px', marginBottom: '12px' }}>
              <div style={{ fontSize: '15px', fontWeight: '700', color: ink, marginBottom: '12px' }}>{currentYear}年の月別収支推移</div>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={yearlyData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: muted }} />
                  <YAxis tick={{ fontSize: 12, fill: muted }} tickFormatter={v => v >= 10000 ? `${Math.round(v/10000)}万` : v} />
                  <Tooltip contentStyle={tooltipStyle} formatter={v => `¥${v.toLocaleString()}`} />
                  <Bar dataKey="収入" fill={incColor} radius={[3,3,0,0]} />
                  <Bar dataKey="支出" fill={expColor} radius={[3,3,0,0]} />
                  <Bar dataKey="貯金" fill={accent} radius={[3,3,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '16px' }}>
              <div style={{ fontSize: '15px', fontWeight: '700', color: ink, marginBottom: '12px' }}>月別貯金率</div>
              {yearlyData.map((d, i) => {
                const rate = d.収入 > 0 ? Math.round(d.貯金 / d.収入 * 100) : 0
                return (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                    <div style={{ fontSize: '13px', color: muted, width: '34px' }}>{d.month}</div>
                    <div style={{ flex: 1, background: border, borderRadius: '4px', height: '8px', overflow: 'hidden' }}>
                      <div style={{ width: `${Math.min(100, rate)}%`, height: '100%', background: rate >= 30 ? incColor : rate >= 10 ? accent : expColor, borderRadius: '4px' }} />
                    </div>
                    <div style={{ fontSize: '13px', color: rate >= 30 ? incColor : rate >= 10 ? accent : expColor, width: '38px', textAlign: 'right' }}>{rate}%</div>
                  </div>
                )
              })}
            </div>
          </>
        )}

        {/* 予算タブ */}
        {activeTab === 'budget' && (
          <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '16px' }}>
            <div style={{ fontSize: '15px', fontWeight: '700', color: ink, marginBottom: '3px' }}>カテゴリ別 予算の使用状況</div>
            <div style={{ fontSize: '13px', color: muted, marginBottom: '12px' }}>
              {budgetMode === 'cycle'
                ? `${format(budgetPeriodStart, 'M/d')}〜${format(budgetPeriodEnd, 'M/d')}（給料日サイクル）`
                : `${format(currentDate, 'M月')}（カレンダー月）`}
            </div>
            {(() => {
              const catBudgets = categories
                .filter(category => category.type === 'expense')
                .map(category => {
                  const key = budgetMode === 'cycle' ? `__cyc:${category.name}` : category.name
                  return [category.name, budgets[key] || 0]
                })
                .filter(([, limit]) => limit > 0)
              const catBudgetTotal = catBudgets.reduce((s, [, v]) => s + v, 0)
              if (catBudgets.length === 0) return (
                <div style={{ textAlign: 'center', color: muted, fontSize: '15px', padding: '24px' }}>
                  予算ページの「予算を決める」でカテゴリ予算を設定してください
                </div>
              )
              return (
                <>
                  {catBudgets.map(([cat, limit]) => {
                    const spent = budgetCategorySpending[cat] || 0
                    const pct = Math.min(100, Math.round(spent / limit * 100))
                    const isOver = spent > limit
                    const catColor = getCatColor(cat)
                    return (
                      <div key={cat} style={{ marginBottom: '16px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                          <span style={{ fontSize: '15px', color: ink, display: 'flex', alignItems: 'center', gap: '6px' }}>
                            {getCatIconId(cat) && <CatIcon id={getCatIconId(cat)} size={14} color={isOver ? expColor : catColor} />}
                            {cat}
                          </span>
                          <span style={{ fontSize: '15px', fontWeight: '700', color: isOver ? expColor : ink }}>
                            ¥{spent.toLocaleString()} / ¥{limit.toLocaleString()}
                          </span>
                        </div>
                        <div style={{ height: '8px', background: border, borderRadius: '4px', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${pct}%`, background: isOver ? expColor : catColor, borderRadius: '4px', transition: 'width 0.5s' }} />
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '3px' }}>
                          <span style={{ fontSize: '13px', color: isOver ? expColor : muted }}>
                            {isOver ? `¥${(spent - limit).toLocaleString()} 超過` : `残 ¥${(limit - spent).toLocaleString()}`}
                          </span>
                          <span style={{ fontSize: '13px', color: isOver ? expColor : muted }}>{pct}%</span>
                        </div>
                      </div>
                    )
                  })}
                  <div style={{ background: accentLight, borderRadius: '12px', padding: '12px', marginTop: '8px' }}>
                    <div style={{ fontSize: '15px', color: muted, marginBottom: '4px' }}>今月の予算合計 vs 実際の支出</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '15px', color: ink }}>¥{catBudgetTotal.toLocaleString()}</span>
                      <span style={{ fontSize: '15px', color: budgetTotalExpense > catBudgetTotal ? expColor : incColor }}>
                        実績 ¥{budgetTotalExpense.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </>
              )
            })()}
          </div>
        )}

        {/* 月次レポートタブ */}
        {activeTab === 'report' && (() => {
          const incomeDiff = currentIncome - lastMonthIncome
          const expenseDiff2 = totalExpense - lastMonthExpense
          const savingDiff = currentSaving - lastMonthSaving
          const lastMonthLabel = format(subMonths(currentDate, 1), 'M月', { locale: ja })
          const curMonthLabel = format(currentDate, 'M月', { locale: ja })

          function pctChange(cur, prev) {
            if (prev === 0) return cur > 0 ? null : 0
            return Math.round((cur - prev) / prev * 100)
          }
          function diffBadge(diff, label) {
            if (diff === 0) return <span style={{ fontSize: '13px', color: muted }}>変化なし</span>
            const isGood = label === '支出' ? diff < 0 : diff > 0
            return (
              <span style={{ fontSize: '13px', fontWeight: '700', color: isGood ? incColor : expColor }}>
                {diff > 0 ? '▲' : '▼'} ¥{Math.abs(diff).toLocaleString()}
              </span>
            )
          }

          const summaryItems = [
            { label: '収入', cur: currentIncome, prev: lastMonthIncome, diff: incomeDiff, color: incColor },
            { label: '支出', cur: totalExpense,   prev: lastMonthExpense, diff: expenseDiff2, color: expColor },
            { label: '貯金', cur: currentSaving,  prev: lastMonthSaving,  diff: savingDiff,  color: accent },
          ]

          const allCats = categories.filter(c => c.type === 'expense')
          const maxCatVal = Math.max(...allCats.map(c => Math.max(catMap[c.name] || 0, lastMonthCatMap[c.name] || 0)), 1)

          return (
            <>
              {/* ヘッダー行 */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
                <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '10px 12px', textAlign: 'center' }}>
                  <div style={{ fontSize: '13px', color: muted, marginBottom: '2px' }}>{lastMonthLabel}（先月）</div>
                  <div style={{ fontSize: '15px', fontWeight: '700', color: expColor }}>支出 ¥{lastMonthExpense.toLocaleString()}</div>
                </div>
                <div style={{ background: accentLight, border: `1px solid ${accent}40`, borderRadius: '12px', padding: '10px 12px', textAlign: 'center' }}>
                  <div style={{ fontSize: '13px', color: muted, marginBottom: '2px' }}>{curMonthLabel}（今月）</div>
                  <div style={{ fontSize: '15px', fontWeight: '700', color: expColor }}>支出 ¥{totalExpense.toLocaleString()}</div>
                </div>
              </div>

              {/* 収入・支出・貯金の比較 */}
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '16px', marginBottom: '12px' }}>
                <div style={{ fontSize: '15px', fontWeight: '700', color: ink, marginBottom: '14px' }}>収支の先月比較</div>
                {summaryItems.map(item => {
                  const pct = pctChange(item.cur, item.prev)
                  return (
                    <div key={item.label} style={{ marginBottom: '14px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                        <span style={{ fontSize: '15px', color: muted }}>{item.label}</span>
                        {diffBadge(item.diff, item.label)}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                        {/* 先月バー */}
                        <div>
                          <div style={{ fontSize: '13px', color: muted, marginBottom: '3px' }}>{lastMonthLabel} ¥{item.prev.toLocaleString()}</div>
                          <div style={{ height: '8px', background: dm ? '#252a3a' : '#f5f2ee', borderRadius: '4px', overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${item.prev > 0 || item.cur > 0 ? Math.round(item.prev / Math.max(item.prev, item.cur) * 100) : 0}%`, background: item.color + '70', borderRadius: '4px' }} />
                          </div>
                        </div>
                        {/* 今月バー */}
                        <div>
                          <div style={{ fontSize: '13px', color: ink, fontWeight: '700', marginBottom: '3px' }}>{curMonthLabel} ¥{item.cur.toLocaleString()}{pct !== null && pct !== 0 ? <span style={{ fontWeight: '400', color: muted, marginLeft: '4px' }}>({pct > 0 ? '+' : ''}{pct}%)</span> : ''}</div>
                          <div style={{ height: '8px', background: dm ? '#252a3a' : '#f5f2ee', borderRadius: '4px', overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${item.prev > 0 || item.cur > 0 ? Math.round(item.cur / Math.max(item.prev, item.cur) * 100) : 0}%`, background: item.color, borderRadius: '4px' }} />
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* カテゴリ別先月比 */}
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '16px' }}>
                <div style={{ fontSize: '15px', fontWeight: '700', color: ink, marginBottom: '4px' }}>カテゴリ別 先月比較</div>
                <div style={{ display: 'flex', gap: '16px', marginBottom: '12px' }}>
                  {[['■ 先月', muted], ['■ 今月', ink]].map(([label, color]) => (
                    <span key={label} style={{ fontSize: '13px', color }}>{label}</span>
                  ))}
                </div>
                {allCats.map(c => {
                  const cur = catMap[c.name] || 0
                  const prev = lastMonthCatMap[c.name] || 0
                  const diff = cur - prev
                  if (cur === 0 && prev === 0) return null
                  const catColor = getCatColor(c.name)
                  const pct = pctChange(cur, prev)
                  return (
                    <div key={c.name} style={{ marginBottom: '12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                          {getCatIconId(c.name)
                            ? <CatIcon id={getCatIconId(c.name)} size={12} color={catColor} />
                            : <div style={{ width: '7px', height: '7px', borderRadius: '50%', background: catColor }} />}
                          <span style={{ fontSize: '15px', color: ink }}>{c.name}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {diff !== 0 && pct !== null && (
                            <span style={{ fontSize: '13px', color: diff > 0 ? expColor : incColor, fontWeight: '700' }}>
                              {diff > 0 ? '▲' : '▼'}{Math.abs(pct)}%
                            </span>
                          )}
                          <span style={{ fontSize: '15px', fontWeight: '700', color: expColor }}>¥{cur.toLocaleString()}</span>
                        </div>
                      </div>
                      {/* 先月バー */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '3px' }}>
                        <span style={{ fontSize: '13px', color: muted, width: '32px', flexShrink: 0 }}>{lastMonthLabel}</span>
                        <div style={{ flex: 1, height: '5px', background: dm ? '#252a3a' : '#f5f2ee', borderRadius: '3px', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${Math.round(prev / maxCatVal * 100)}%`, background: catColor + '60', borderRadius: '3px' }} />
                        </div>
                        <span style={{ fontSize: '13px', color: muted, width: '60px', textAlign: 'right', flexShrink: 0 }}>¥{prev.toLocaleString()}</span>
                      </div>
                      {/* 今月バー */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '13px', color: ink, fontWeight: '700', width: '32px', flexShrink: 0 }}>{curMonthLabel}</span>
                        <div style={{ flex: 1, height: '5px', background: dm ? '#252a3a' : '#f5f2ee', borderRadius: '3px', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${Math.round(cur / maxCatVal * 100)}%`, background: catColor, borderRadius: '3px' }} />
                        </div>
                        <span style={{ fontSize: '13px', color: expColor, fontWeight: '700', width: '60px', textAlign: 'right', flexShrink: 0 }}>¥{cur.toLocaleString()}</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          )
        })()}

        {/* AI分析タブ */}
        {activeTab === 'ai' && (
          <>
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '14px', marginBottom: '12px' }}>
              <div style={{ fontSize: '15px', fontWeight: '700', color: ink, marginBottom: '8px' }}>AI分析について</div>
              <div style={{ fontSize: '15px', color: ink, lineHeight: '1.7' }}>今月の支出から節約のヒントを出します</div>
            </div>
            <button onClick={handleAiAnalysis} disabled={catData.length === 0} style={{
              width: '100%', padding: '14px',
              background: catData.length === 0 ? (dm ? '#1c2030' : '#f5f2ee') : accent,
              color: catData.length === 0 ? muted : '#fff',
              border: 'none', borderRadius: '12px', fontSize: '15px',
              cursor: catData.length === 0 ? 'not-allowed' : 'pointer',
              marginBottom: '12px', fontWeight: '700',
            }}>
              {catData.length === 0 ? '支出データがありません' : (
                <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px' }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block', flexShrink: 0 }}>
                    <path d="M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5z"/>
                    <path d="M19 15l.75 2.25L22 18l-2.25.75L19 21l-.75-2.25L16 18l2.25-.75z"/>
                    <path d="M5 3l.5 1.5L7 5l-1.5.5L5 7l-.5-1.5L3 5l1.5-.5z"/>
                  </svg>
                  分析する
                </span>
              )}
            </button>
            {aiResult && (
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '16px' }}>
                <div style={{ fontSize: '15px', fontWeight: '700', color: ink, marginBottom: '10px' }}>分析結果</div>
                <div style={{ fontSize: '15px', color: ink, lineHeight: '1.8', whiteSpace: 'pre-wrap' }}>{aiResult}</div>
              </div>
            )}
          </>
        )}

      </div>
    </div>
  )
}
