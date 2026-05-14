import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { format, subMonths, addMonths } from 'date-fns'
import { ja } from 'date-fns/locale'
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'

const MONO = { fontFamily: 'monospace' }

export default function Analysis({ session, darkMode }) {
  const [currentDate, setCurrentDate] = useState(new Date())
  const [transactions, setTransactions] = useState([])
  const [allTransactions, setAllTransactions] = useState([])
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [aiResult, setAiResult] = useState('')
  const [activeTab, setActiveTab] = useState('category')

  const dm = darkMode
  const bg = dm ? '#0d0f14' : '#faf8f5'
  const surface = dm ? '#141720' : '#ffffff'
  const ink = dm ? '#e8eaf0' : '#1c1816'
  const muted = dm ? '#8892a4' : '#9a918a'
  const border = dm ? '#252a3a' : '#e8e2da'

  const monthKey = format(currentDate, 'yyyy-MM')
  const lastMonthKey = format(subMonths(currentDate, 1), 'yyyy-MM')

  useEffect(() => { fetchData() }, [currentDate])

  async function fetchData() {
    setLoading(true)
    const [{ data: txData }, { data: catData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id),
      supabase.from('categories').select('*').eq('user_id', session.user.id),
    ])
    if (txData) {
      setAllTransactions(txData)
      setTransactions(txData.filter(t => t.date?.startsWith(monthKey)))
    }
    if (catData) setCategories(catData)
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
  const lastMonthExpense = lastMonthTx.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + t.amount, 0)
  const lastMonthCatMap = {}
  lastMonthTx.filter(t => ['expense', 'credit', 'deferred'].includes(t.type))
    .forEach(t => { lastMonthCatMap[t.category] = (lastMonthCatMap[t.category] || 0) + t.amount })

  const expenseDiff = totalExpense - lastMonthExpense

  const income = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const saving = transactions.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
  const savingRate = income > 0 ? Math.round(saving / income * 100) : 0

  function handleAiAnalysis() {
    const top3 = catData.slice(0, 3)
    setAiResult(`【今月の分析】

支出合計：¥${totalExpense.toLocaleString()}
先月比：${expenseDiff > 0 ? '+' : ''}¥${expenseDiff.toLocaleString()}（${expenseDiff > 0 ? '増加' : '減少'}）
貯金率：${savingRate}%

【カテゴリ別トップ3】
${top3.map((c, i) => `${i + 1}. ${c.name}：¥${c.value.toLocaleString()}（${Math.round(c.value / totalExpense * 100)}%）`).join('\n')}

【節約ポイント】
${top3[0] ? `・${top3[0].name}が最も多く¥${top3[0].value.toLocaleString()}。意識して減らすと効果的です。` : ''}
${top3[1] ? `・${top3[1].name}は¥${top3[1].value.toLocaleString()}。先月と比べて見直してみましょう。` : ''}`)
  }

  // 年間データ�指定年の12ヶ月
  const currentYear = currentDate.getFullYear()
  const yearlyData = Array.from({ length: 12 }, (_, i) => {
    const key = `${currentYear}-${String(i + 1).padStart(2, '0')}`
    const monthTx = allTransactions.filter(t => t.date?.startsWith(key))
    return {
      month: `${i + 1}月`,
      '厎入': monthTx.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0),
      '支出': monthTx.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + t.amount, 0),
      '貯金': monthTx.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0),
    }
  })
  const yearIncome = yearlyData.reduce((s, d) => s + d['厎入'], 0)
  const yearExpense = yearlyData.reduce((s, d) => s + d['支出'], 0)
  const yearSaving = yearlyData.reduce((s, d) => s + d['貯金'], 0)

  const tooltipStyle = { background: dm ? '#1c2030' : '#fff', border: `1px solid ${border}`, color: ink, fontSize: '12px' }

  return (
    <div style={{ paddingBottom: '70px', maxWidth: '960px', margin: '0 auto', background: bg, minHeight: '100vh' }}>
      <style>{`
        @media (min-width: 768px) {
          .analysis-grid { display: grid !important; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
        }
      `}</style>

      {/* ヘッダー */}
      <div style={{ background: '#1c1816', color: '#faf8f5', padding: '20px 20px 16px' }}>
        <div style={{ fontSize: '11px', ...MONO, letterSpacing: '0.1em', color: '#888', marginBottom: '4px' }}>ANALYSIS</div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: '18px', fontWeight: '700' }}>{format(currentDate, 'yyyy年M月', { locale: ja })}の分析</div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={() => setCurrentDate(d => subMonths(d, 1))}
              style={{ background: '#333', border: 'none', color: '#faf8f5', width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>‹</button>
            <button onClick={() => setCurrentDate(d => addMonths(d, 1))}
              style={{ background: '#333', border: 'none', color: '#faf8f5', width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>›</button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginTop: '14px' }}>
          {[
            { label: '支出合計', val: `¥${totalExpense.toLocaleString()}`, color: '#f87171' },
            { label: '貯金率', val: `${savingRate}%`, color: '#60a5fa' },
            { label: '先月比', val: `${expenseDiff > 0 ? '+' : ''}¥${Math.abs(expenseDiff).toLocaleString()}`, color: expenseDiff > 0 ? '#f87171' : '#34d399' },
          ].map(item => (
            <div key={item.label} style={{ background: '#2a2725', borderRadius: '6px', padding: '8px 10px' }}>
              <div style={{ fontSize: '9px', ...MONO, color: '#888', marginBottom: '2px' }}>{item.label}</div>
              <div style={{ fontSize: '13px', fontWeight: '700', color: item.color, ...MONO }}>{item.val}</div>
            </div>
          ))}
        </div>
      </div>

      {/* タブ */}
      <div style={{ display: 'flex', background: surface, borderBottom: `1px solid ${border}` }}>
        {[
          { key: 'category', label: 'カテゴリ' },
          { key: 'trend', label: '推移' },
          { key: 'yearly', label: '年間' },
          { key: 'ai', label: 'AI分析' },
        ].map(t => (
          <button key={t.key} onClick={() => setActiveTab(t.key)} style={{
            flex: 1, padding: '10px', background: 'none', border: 'none',
            borderBottom: activeTab === t.key ? `2px solid ${ink}` : '2px solid transparent',
            fontSize: '12px', cursor: 'pointer',
            color: activeTab === t.key ? ink : muted,
            fontWeight: activeTab === t.key ? '700' : '400',
          }}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="analysis-grid" style={{ display: 'block', padding: '16px' }}>

        {/* 左：カテゴリ・AI分析 */}
        <div>

        {/* カテゴリタブ */}
        {activeTab === 'category' && (
          <>
            {catData.length === 0 ? (
              <div style={{ textAlign: 'center', color: muted, fontSize: '12px', padding: '40px' }}>支出データがありません</div>
            ) : (
              <>
                {/* ドーナツグラフ */}
                <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '6px', padding: '16px', marginBottom: '12px' }}>
                  <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '12px' }}>支出の内訳</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                    <PieChart width={130} height={130}>
                      <Pie data={catData} cx={60} cy={60} innerRadius={35} outerRadius={60} dataKey="value" paddingAngle={2}>
                        {catData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                      </Pie>
                    </PieChart>
                    <div style={{ flex: 1 }}>
                      {catData.slice(0, 5).map(c => (
                        <div key={c.name} style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                          <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: c.color, flexShrink: 0 }} />
                          <span style={{ fontSize: '12px', flex: 1, color: ink }}>{c.name}</span>
                          <span style={{ fontSize: '11px', ...MONO, color: '#c8553d' }}>{Math.round(c.value / totalExpense * 100)}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* カテゴリ別一覧 */}
                <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '6px', padding: '14px', marginBottom: '12px' }}>
                  <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '12px' }}>カテゴリ別支出</div>
                  {catData.map(c => {
                    const lastAmt = lastMonthCatMap[c.name] || 0
                    const diff = c.value - lastAmt
                    return (
                      <div key={c.name} style={{ marginBottom: '12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: c.color }} />
                            <span style={{ fontSize: '13px', color: ink }}>{c.name}</span>
                            {diff !== 0 && (
                              <span style={{ fontSize: '11px', ...MONO, color: diff > 0 ? '#c8553d' : '#2d6a4f' }}>
                                {diff > 0 ? '▲' : '▼'}¥{Math.abs(diff).toLocaleString()}
                              </span>
                            )}
                          </div>
                          <span style={{ fontSize: '13px', ...MONO, color: '#c8553d' }}>¥{c.value.toLocaleString()}</span>
                        </div>
                        <div style={{ height: '4px', background: dm ? '#252a3a' : '#f5f2ee', borderRadius: '2px', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${Math.round(c.value / totalExpense * 100)}%`, background: c.color, borderRadius: '2px' }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </>
            )}
          </>
        )}

        {/* 年間タブ */}
        {activeTab === 'yearly' && (
          <div>
            {/* 年間サマリー */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '16px' }}>
              {[
                { label: `${currentYear}年厎入`, val: yearIncome, color: '#34d399' },
                { label: `${currentYear}年支出`, val: yearExpense, color: '#f87171' },
                { label: `${currentYear}年貯金`, val: yearSaving, color: '#60a5fa' },
              ].map(item => (
                <div key={item.label} style={{ background: surface, border: `1px solid ${border}`, borderRadius: '8px', padding: '12px' }}>
                  <div style={{ fontSize: '10px', color: muted, ...MONO, marginBottom: '4px' }}>{item.label}</div>
                  <div style={{ fontSize: '15px', fontWeight: 'bold', color: item.color, ...MONO }}>¥{item.val.toLocaleString()}</div>
                </div>
              ))}
            </div>
            {/* 年間棒グラフ */}
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '8px', padding: '16px', marginBottom: '16px' }}>
              <div style={{ fontSize: '11px', color: muted, ...MONO, marginBottom: '12px' }}>{currentYear}年の月別厎支推移</div>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={yearlyData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                  <XAxis dataKey="month" tick={{ fontSize: 10, fill: muted }} />
                  <YAxis tick={{ fontSize: 10, fill: muted }} tickFormatter={v => v >= 10000 ? `${Math.round(v/10000)}万` : v} />
                  <Tooltip contentStyle={tooltipStyle} formatter={v => `¥${v.toLocaleString()}`} />
                  <Bar dataKey="厎入" fill="#34d399" radius={[3,3,0,0]} />
                  <Bar dataKey="支出" fill="#f87171" radius={[3,3,0,0]} />
                  <Bar dataKey="貯金" fill="#60a5fa" radius={[3,3,0,0]} />
                </BarChart>
              </ResponsiveContainer>
              <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', marginTop: '8px' }}>
                {[{c:'#34d399',l:'厎入'},{c:'#f87171',l:'支出'},{c:'#60a5fa',l:'貯金'}].map(item => (
                  <div key={item.l} style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: muted }}>
                    <div style={{ width: '10px', height: '10px', borderRadius: '2px', background: item.c }} />{item.l}
                  </div>
                ))}
              </div>
            </div>
            {/* 年間貯金率 */}
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '8px', padding: '16px' }}>
              <div style={{ fontSize: '11px', color: muted, ...MONO, marginBottom: '12px' }}>月別貯金率</div>
              {yearlyData.map((d, i) => {
                const rate = d['厎入'] > 0 ? Math.round(d['貯金'] / d['厎入'] * 100) : 0
                return (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                    <div style={{ fontSize: '11px', color: muted, width: '28px', ...MONO }}>{d.month}</div>
                    <div style={{ flex: 1, background: border, borderRadius: '4px', height: '8px', overflow: 'hidden' }}>
                      <div style={{ width: `${Math.min(100, rate)}%`, height: '100%', background: rate >= 30 ? '#34d399' : rate >= 10 ? '#60a5fa' : '#f87171', borderRadius: '4px' }} />
                    </div>
                    <div style={{ fontSize: '11px', color: rate >= 30 ? '#34d399' : rate >= 10 ? '#60a5fa' : '#f87171', width: '32px', textAlign: 'right', ...MONO }}>{rate}%</div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* AI分析タブ */}
        {activeTab === 'ai' && (
          <div>
            <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '6px', padding: '14px', marginBottom: '12px' }}>
              <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '8px' }}>AI分析について</div>
              <div style={{ fontSize: '13px', color: ink, lineHeight: '1.7' }}>
                今月の支出データを分析して、節約のアドバイスを表示します。
              </div>
            </div>
            <button onClick={handleAiAnalysis} disabled={catData.length === 0} style={{
              width: '100%', padding: '14px',
              background: catData.length === 0 ? (dm ? '#1c2030' : '#f5f2ee') : '#1c1816',
              color: catData.length === 0 ? muted : '#faf8f5',
              border: 'none', borderRadius: '6px', fontSize: '14px',
              cursor: catData.length === 0 ? 'not-allowed' : 'pointer',
              marginBottom: '12px', fontWeight: '700',
            }}>
              {catData.length === 0 ? '支出データがありません' : '🤖 分析する'}
            </button>
            {aiResult && (
              <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '6px', padding: '16px' }}>
                <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '10px', letterSpacing: '0.1em' }}>分析結果</div>
                <div style={{ fontSize: '13px', color: ink, lineHeight: '1.8', whiteSpace: 'pre-wrap' }}>{aiResult}</div>
              </div>
            )}
          </div>
        )}

        </div>{/* 左カラム end */}

        {/* 右：推移グラフ（常に表示） */}
        <div>
          <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: '6px', padding: '16px' }}>
            <div style={{ fontSize: '11px', ...MONO, color: muted, marginBottom: '16px' }}>過去6ヶ月の推移</div>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={monthlyData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: muted }} />
                <YAxis tick={{ fontSize: 10, fill: muted }} tickFormatter={v => `${(v/1000).toFixed(0)}k`} />
                <Tooltip formatter={v => `¥${v.toLocaleString()}`} contentStyle={tooltipStyle} />
                <Bar dataKey="収入" fill="#34d399" radius={[2, 2, 0, 0]} />
                <Bar dataKey="支出" fill="#f87171" radius={[2, 2, 0, 0]} />
                <Bar dataKey="貯金" fill="#60a5fa" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', marginTop: '8px' }}>
              {[['収入', '#34d399'], ['支出', '#f87171'], ['貯金', '#60a5fa']].map(([label, color]) => (
                <div key={label} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <div style={{ width: '10px', height: '10px', borderRadius: '2px', background: color }} />
                  <span style={{ fontSize: '11px', color: muted }}>{label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* 推移タブ（スマホ用・PC右には常にグラフ表示済みなので非表示） */}
          {activeTab === 'trend' && (
            <style>{`.trend-sp { display: none; }`}</style>
          )}
        </div>{/* 右カラム end */}

      </div>{/* analysis-grid end */}
    </div>
  )
}
