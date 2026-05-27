import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseOffline'
import { format, subMonths, addMonths } from 'date-fns'
import { ja } from 'date-fns/locale'
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'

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

export default function Analysis({ session, darkMode, accentColor = 'rose' }) {
  const [currentDate, setCurrentDate] = useState(new Date())
  const [transactions, setTransactions] = useState([])
  const [allTransactions, setAllTransactions] = useState([])
  const [categories, setCategories] = useState([])
  const [budgets, setBudgets] = useState({})
  const [loading, setLoading] = useState(true)
  const [aiResult, setAiResult] = useState('')
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [activeTab, setActiveTab] = useState('category')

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
  const lastMonthKey = format(subMonths(currentDate, 1), 'yyyy-MM')

  useEffect(() => { fetchData() }, [currentDate])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])

  async function fetchData() {
    setLoading(true)
    const [{ data: txData }, { data: catData }, { data: budgetData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id),
      supabase.from('categories').select('*').eq('user_id', session.user.id),
      supabase.from('budgets').select('*').eq('user_id', session.user.id),
    ])
    if (txData) {
      setAllTransactions(txData)
      setTransactions(txData.filter(t => t.date?.startsWith(monthKey)))
    }
    if (catData) setCategories(catData)
    if (budgetData) { const m = {}; budgetData.forEach(b => { m[b.category] = b.amount }); setBudgets(m) }
    setLoading(false)
  }

  function getCatColor(name) {
    return categories.find(c => c.name === name)?.color || '#9a918a'
  }

  const catMap = {}
  transactions.filter(t => ['expense', 'credit', 'deferred'].includes(t.type))
    .forEach(t => { catMap[t.category] = (catMap[t.category] || 0) + t.amount })
  const catData = Object.entries(catMap).sort((a, b) => b[1] - a[1])
    .map(([name, value]) => ({ name, value, color: getCatColor(name) }))
  const totalExpense = catData.reduce((s, c) => s + c.value, 0)

  const monthlyData = Array.from({ length: 6 }, (_, i) => {
    const d = subMonths(currentDate, 5 - i)
    const key = format(d, 'yyyy-MM')
    const monthTx = allTransactions.filter(t => t.date?.startsWith(key))
    return {
      month: format(d, 'M月', { locale: ja }),
      収入: monthTx.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0),
      支出: monthTx.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + t.amount, 0),
      貯金: monthTx.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0),
    }
  })

  const lastMonthTx = allTransactions.filter(t => t.date?.startsWith(lastMonthKey))
  const lastMonthIncome = lastMonthTx.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const lastMonthSaving = lastMonthTx.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
  const currentIncome = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const currentSaving = transactions.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
  const lastMonthExpense = lastMonthTx.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + t.amount, 0)
  const lastMonthCatMap = {}
  lastMonthTx.filter(t => ['expense', 'credit', 'deferred'].includes(t.type))
    .forEach(t => { lastMonthCatMap[t.category] = (lastMonthCatMap[t.category] || 0) + t.amount })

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
      支出: monthTx.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + t.amount, 0),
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

  const tooltipStyle = { background: dm ? '#1c2030' : '#fff', border: `1px solid ${border}`, color: ink, fontSize: '12px' }
  const incColor = dm ? '#4ade80' : '#16a34a'
  const expColor = dm ? '#f87171' : '#dc2626'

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
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : '70px', paddingLeft: isSideNav ? '62px' : '0', maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>

      {/* ヘッダー */}
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '16px 20px 14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
          <div>
            <div style={{ fontSize: '10px', color: muted, ...MONO, letterSpacing: '0.1em' }}>ANALYSIS</div>
            <div style={{ fontSize: '18px', fontWeight: '700', color: ink }}>分析</div>
          </div>
        </div>

        {/* 月ナビ */}
        <div style={{ background: surface, borderRadius: '14px', padding: '10px 16px', border: `1px solid ${border}`, marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <button onClick={() => setCurrentDate(d => subMonths(d, 1))} style={{
              width: '34px', height: '34px', borderRadius: '50%', background: accentLight,
              border: `1px solid ${border}`, color: accent, fontSize: '18px',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>‹</button>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '18px', fontWeight: '700', color: ink }}>{format(currentDate, 'yyyy年M月', { locale: ja })}</div>
            </div>
            <button onClick={() => setCurrentDate(d => addMonths(d, 1))} style={{
              width: '34px', height: '34px', borderRadius: '50%', background: accentLight,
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
            <div key={item.label} style={{ background: surface, borderRadius: '10px', padding: '8px 10px', border: `1px solid ${border}` }}>
              <div style={{ fontSize: '9px', color: muted, marginBottom: '3px' }}>{item.label}</div>
              <div style={{ fontSize: '12px', fontWeight: '600', color: item.color }}>{item.val}</div>
            </div>
          ))}
        </div>
      </div>

      {/* タブ */}
      <div style={{ display: 'flex', background: surface, borderBottom: `1px solid ${border}`, overflowX: 'auto', WebkitOverflowScrolling: 'touch', scrollbarWidth: 'none' }}>
        {tabs.map(t => (
          <button key={t.key} onClick={() => setActiveTab(t.key)} style={{
            flexShrink: 0, padding: '10px 14px', background: 'none', border: 'none',
            borderBottom: activeTab === t.key ? `2px solid ${accent}` : '2px solid transparent',
            fontSize: '13px', cursor: 'pointer', whiteSpace: 'nowrap',
            color: activeTab === t.key ? accent : muted,
            fontWeight: activeTab === t.key ? '700' : '400',
          }}>{t.label}</button>
        ))}
      </div>

      <div style={{ padding: '16px' }}>

        {/* カテゴリタブ */}
        {activeTab === 'category' && (
          catData.length === 0 ? (
            <div style={{ textAlign: 'center', color: muted, fontSize: '13px', padding: '40px', background: surface, borderRadius: '12px', border: `1px solid ${border}` }}>支出データがありません</div>
          ) : (
            <>
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '16px', marginBottom: '12px' }}>
                <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '12px' }}>支出の内訳</div>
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
                        <span style={{ fontSize: '12px', flex: 1, color: ink }}>{c.name}</span>
                        <span style={{ fontSize: '11px', ...MONO, color: expColor }}>{Math.round(c.value / totalExpense * 100)}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '16px' }}>
                <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '12px' }}>カテゴリ別支出</div>
                {catData.map(c => {
                  const lastAmt = lastMonthCatMap[c.name] || 0
                  const diff = c.value - lastAmt
                  return (
                    <div key={c.name} style={{ marginBottom: '14px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: c.color }} />
                          <span style={{ fontSize: '13px', color: ink }}>{c.name}</span>
                          {diff !== 0 && (
                            <span style={{ fontSize: '11px', color: diff > 0 ? expColor : incColor }}>
                              先月比 {diff > 0 ? '+' : '-'}¥{Math.abs(diff).toLocaleString()}
                            </span>
                          )}
                        </div>
                        <span style={{ fontSize: '13px', ...MONO, color: expColor }}>¥{c.value.toLocaleString()}</span>
                      </div>
                      <div style={{ height: '4px', background: dm ? '#252a3a' : '#f5f2ee', borderRadius: '2px', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${Math.round(c.value / totalExpense * 100)}%`, background: c.color, borderRadius: '2px' }} />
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
          <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '16px' }}>
            <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '16px' }}>過去6ヶ月の推移</div>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={monthlyData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: muted }} />
                <YAxis tick={{ fontSize: 10, fill: muted }} tickFormatter={v => `${(v/1000).toFixed(0)}k`} />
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
                  <span style={{ fontSize: '11px', color: muted }}>{label}</span>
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
                <div key={item.label} style={{ background: surface, border: `1px solid ${border}`, borderRadius: '10px', padding: '10px' }}>
                  <div style={{ fontSize: '9px', color: muted, marginBottom: '3px' }}>{item.label}</div>
                  <div style={{ fontSize: '13px', fontWeight: '600', color: item.color }}>¥{item.val.toLocaleString()}</div>
                </div>
              ))}
            </div>
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '16px', marginBottom: '12px' }}>
              <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '12px' }}>{currentYear}年の月別収支推移</div>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={yearlyData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                  <XAxis dataKey="month" tick={{ fontSize: 10, fill: muted }} />
                  <YAxis tick={{ fontSize: 10, fill: muted }} tickFormatter={v => v >= 10000 ? `${Math.round(v/10000)}万` : v} />
                  <Tooltip contentStyle={tooltipStyle} formatter={v => `¥${v.toLocaleString()}`} />
                  <Bar dataKey="収入" fill={incColor} radius={[3,3,0,0]} />
                  <Bar dataKey="支出" fill={expColor} radius={[3,3,0,0]} />
                  <Bar dataKey="貯金" fill={accent} radius={[3,3,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '16px' }}>
              <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '12px' }}>月別貯金率</div>
              {yearlyData.map((d, i) => {
                const rate = d.収入 > 0 ? Math.round(d.貯金 / d.収入 * 100) : 0
                return (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                    <div style={{ fontSize: '11px', color: muted, width: '28px', ...MONO }}>{d.month}</div>
                    <div style={{ flex: 1, background: border, borderRadius: '4px', height: '8px', overflow: 'hidden' }}>
                      <div style={{ width: `${Math.min(100, rate)}%`, height: '100%', background: rate >= 30 ? incColor : rate >= 10 ? accent : expColor, borderRadius: '4px' }} />
                    </div>
                    <div style={{ fontSize: '11px', color: rate >= 30 ? incColor : rate >= 10 ? accent : expColor, width: '32px', textAlign: 'right', ...MONO }}>{rate}%</div>
                  </div>
                )
              })}
            </div>
          </>
        )}

        {/* 予算タブ */}
        {activeTab === 'budget' && (
          <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '16px' }}>
            <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '12px' }}>カテゴリ別 今月の使用状況（バーが満杯＝予算ぴったり、赤＝超過）</div>
            {Object.keys(budgets).length === 0 ? (
              <div style={{ textAlign: 'center', color: muted, fontSize: '13px', padding: '24px' }}>
                目標ページの「予算」タブで予算を設定してください
              </div>
            ) : (
              <>
                {Object.entries(budgets).map(([cat, limit]) => {
                  const spent = catMap[cat] || 0
                  const pct = Math.min(100, Math.round(spent / limit * 100))
                  const isOver = spent > limit
                  const catColor = getCatColor(cat)
                  return (
                    <div key={cat} style={{ marginBottom: '16px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <span style={{ fontSize: '13px', color: ink }}>{cat}</span>
                        <span style={{ fontSize: '12px', ...MONO, color: isOver ? expColor : ink }}>
                          ¥{spent.toLocaleString()} / ¥{limit.toLocaleString()}
                        </span>
                      </div>
                      <div style={{ height: '8px', background: border, borderRadius: '4px', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${pct}%`, background: isOver ? expColor : catColor, borderRadius: '4px', transition: 'width 0.5s' }} />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '3px' }}>
                        <span style={{ fontSize: '10px', color: isOver ? expColor : muted }}>
                          {isOver ? `¥${(spent - limit).toLocaleString()} 超過` : `残 ¥${(limit - spent).toLocaleString()}`}
                        </span>
                        <span style={{ fontSize: '10px', color: isOver ? expColor : muted }}>{pct}%</span>
                      </div>
                    </div>
                  )
                })}
                <div style={{ background: accentLight, borderRadius: '10px', padding: '12px', marginTop: '8px' }}>
                  <div style={{ fontSize: '12px', color: muted, marginBottom: '4px' }}>今月の予算合計 vs 実際の支出</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '13px', color: ink }}>¥{Object.values(budgets).reduce((s, v) => s + v, 0).toLocaleString()}</span>
                    <span style={{ fontSize: '13px', color: totalExpense > Object.values(budgets).reduce((s, v) => s + v, 0) ? expColor : incColor }}>
                      実績 ¥{totalExpense.toLocaleString()}
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* 月次レポートタブ */}
        {activeTab === 'report' && (() => {
          const incomeDiff = currentIncome - lastMonthIncome
          const expenseDiff2 = totalExpense - lastMonthExpense
          const savingDiff = currentSaving - lastMonthSaving
          return (
            <>
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '16px', marginBottom: '12px' }}>
                <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '12px' }}>先月との比較</div>
                {[
                  { label: '収入', cur: currentIncome, diff: incomeDiff, color: incColor },
                  { label: '支出', cur: totalExpense, diff: expenseDiff2, color: expColor },
                  { label: '貯金', cur: currentSaving, diff: savingDiff, color: accent },
                ].map(item => (
                  <div key={item.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${border}` }}>
                    <span style={{ fontSize: '13px', color: ink }}>{item.label}</span>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '14px', fontWeight: '700', color: item.color }}>¥{item.cur.toLocaleString()}</div>
                      <div style={{ fontSize: '10px', color: item.diff === 0 ? muted : item.diff > 0 ? (item.label === '支出' ? expColor : incColor) : (item.label === '支出' ? incColor : expColor) }}>
                        {item.diff === 0 ? '先月と同じ' : `先月比 ${item.diff > 0 ? '+' : '-'}¥${Math.abs(item.diff).toLocaleString()}`}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '16px', marginBottom: '12px' }}>
                <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '12px' }}>カテゴリ別 先月比</div>
                {categories.filter(c => c.type === 'expense').slice(0, 6).map(c => {
                  const cur = catMap[c.name] || 0
                  const prev = lastMonthCatMap[c.name] || 0
                  const diff = cur - prev
                  return (
                    <div key={c.name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: `1px solid ${border}` }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: getCatColor(c.name) }} />
                        <span style={{ fontSize: '12px', color: ink }}>{c.name}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {diff !== 0 && (
                          <span style={{ fontSize: '10px', color: diff > 0 ? expColor : incColor }}>
                            先月比 {diff > 0 ? '+' : '-'}¥{Math.abs(diff).toLocaleString()}
                          </span>
                        )}
                        <span style={{ fontSize: '12px', ...MONO, color: cur > 0 ? expColor : muted }}>¥{cur.toLocaleString()}</span>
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
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '14px', marginBottom: '12px' }}>
              <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '8px' }}>AI分析について</div>
              <div style={{ fontSize: '13px', color: ink, lineHeight: '1.7' }}>今月の支出データを分析して、節約のアドバイスを表示します。</div>
            </div>
            <button onClick={handleAiAnalysis} disabled={catData.length === 0} style={{
              width: '100%', padding: '14px',
              background: catData.length === 0 ? (dm ? '#1c2030' : '#f5f2ee') : accent,
              color: catData.length === 0 ? muted : '#fff',
              border: 'none', borderRadius: '12px', fontSize: '14px',
              cursor: catData.length === 0 ? 'not-allowed' : 'pointer',
              marginBottom: '12px', fontWeight: '700',
            }}>
              {catData.length === 0 ? '支出データがありません' : '🤖 分析する'}
            </button>
            {aiResult && (
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '16px' }}>
                <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '10px' }}>分析結果</div>
                <div style={{ fontSize: '13px', color: ink, lineHeight: '1.8', whiteSpace: 'pre-wrap' }}>{aiResult}</div>
              </div>
            )}
          </>
        )}

      </div>
    </div>
  )
}
