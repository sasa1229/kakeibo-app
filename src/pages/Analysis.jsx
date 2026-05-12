import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { format, subMonths, addMonths, startOfMonth } from 'date-fns'
import { ja } from 'date-fns/locale'
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'

const MONO = { fontFamily: 'monospace' }

export default function Analysis({ session }) {
  const [currentDate, setCurrentDate] = useState(new Date())
  const [transactions, setTransactions] = useState([])
  const [allTransactions, setAllTransactions] = useState([])
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiResult, setAiResult] = useState('')
  const [activeTab, setActiveTab] = useState('category')

  const monthKey = format(currentDate, 'yyyy-MM')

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

  // カテゴリ別支出
  const catMap = {}
  transactions.filter(t => ['expense', 'credit', 'deferred'].includes(t.type))
    .forEach(t => { catMap[t.category] = (catMap[t.category] || 0) + t.amount })
  const catData = Object.entries(catMap)
    .sort((a, b) => b[1] - a[1])
    .map(([name, value]) => ({ name, value, color: getCatColor(name) }))
  const totalExpense = catData.reduce((s, c) => s + c.value, 0)

  // 過去6ヶ月の推移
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

  // 先月比較
  const lastMonthKey = format(subMonths(currentDate, 1), 'yyyy-MM')
  const lastMonthTx = allTransactions.filter(t => t.date?.startsWith(lastMonthKey))
  const lastMonthExpense = lastMonthTx.filter(t => ['expense', 'credit', 'deferred'].includes(t.type)).reduce((s, t) => s + t.amount, 0)
  const lastMonthCatMap = {}
  lastMonthTx.filter(t => ['expense', 'credit', 'deferred'].includes(t.type))
    .forEach(t => { lastMonthCatMap[t.category] = (lastMonthCatMap[t.category] || 0) + t.amount })

  // AI分析
async function handleAiAnalysis() {
  setAiResult(`【今月の分析】
  
支出合計：¥${totalExpense.toLocaleString()}
先月比：${totalExpense > lastMonthExpense ? '+' : ''}¥${(totalExpense - lastMonthExpense).toLocaleString()}

【カテゴリ別トップ3】
${catData.slice(0, 3).map((c, i) => `${i + 1}. ${c.name}：¥${c.value.toLocaleString()}（${Math.round(c.value / totalExpense * 100)}%）`).join('\n')}

【節約ポイント】
${catData[0] ? `・${catData[0].name}が最も多く¥${catData[0].value.toLocaleString()}。意識して減らせると効果的です。` : ''}
${catData[1] ? `・${catData[1].name}は¥${catData[1].value.toLocaleString()}。先月と比べて見直してみましょう。` : ''}

※ AI分析機能は就職後にサーバー設定して本格稼働予定`)
}

  const income = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const saving = transactions.filter(t => t.type === 'saving').reduce((s, t) => s + t.amount, 0)
  const savingRate = income > 0 ? Math.round(saving / income * 100) : 0

  return (
    <div style={{ paddingBottom: '80px', maxWidth: '480px', margin: '0 auto' }}>

      {/* ヘッダー */}
      <div style={{ background: '#1c1816', color: '#faf8f5', padding: '20px 20px 16px' }}>
        <div style={{ fontSize: '11px', ...MONO, letterSpacing: '0.1em', color: '#888', marginBottom: '4px' }}>ANALYSIS</div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: '18px', fontWeight: '700' }}>
            {format(currentDate, 'yyyy年M月', { locale: ja })}の分析
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={() => setCurrentDate(d => subMonths(d, 1))}
              style={{ background: '#333', border: 'none', color: '#faf8f5', width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>‹</button>
            <button onClick={() => setCurrentDate(d => addMonths(d, 1))}
              style={{ background: '#333', border: 'none', color: '#faf8f5', width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', fontSize: '16px' }}>›</button>
          </div>
        </div>

        {/* サマリー */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginTop: '14px' }}>
          {[
            { label: '支出合計', val: totalExpense, color: '#f87171' },
            { label: '貯金率', val: `${savingRate}%`, color: '#60a5fa', raw: true },
            { label: '先月比', val: totalExpense - lastMonthExpense, color: totalExpense > lastMonthExpense ? '#f87171' : '#34d399', prefix: totalExpense > lastMonthExpense ? '+' : '' },
          ].map(item => (
            <div key={item.label} style={{ background: '#2a2725', borderRadius: '6px', padding: '8px 10px' }}>
              <div style={{ fontSize: '9px', ...MONO, color: '#888', marginBottom: '2px' }}>{item.label}</div>
              <div style={{ fontSize: '13px', fontWeight: '700', color: item.color, ...MONO }}>
                {item.raw ? item.val : `${item.prefix || ''}¥${Math.abs(item.val).toLocaleString()}`}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* タブ */}
      <div style={{ display: 'flex', background: '#fff', borderBottom: '1px solid #e8e2da' }}>
        {[
          { key: 'category', label: 'カテゴリ' },
          { key: 'trend', label: '推移' },
          { key: 'ai', label: 'AI分析' },
        ].map(t => (
          <button key={t.key} onClick={() => setActiveTab(t.key)} style={{
            flex: 1, padding: '10px', background: 'none', border: 'none',
            borderBottom: activeTab === t.key ? '2px solid #1c1816' : '2px solid transparent',
            fontSize: '12px', cursor: 'pointer',
            color: activeTab === t.key ? '#1c1816' : '#9a918a',
            fontWeight: activeTab === t.key ? '700' : '400',
          }}>
            {t.label}
          </button>
        ))}
      </div>

      <div style={{ padding: '16px' }}>

        {/* カテゴリタブ */}
        {activeTab === 'category' && (
          <>
            {catData.length === 0 ? (
              <div style={{ textAlign: 'center', color: '#9a918a', fontSize: '12px', padding: '40px' }}>支出データがありません</div>
            ) : (
              <>
                {/* ドーナツグラフ */}
                <div style={{ background: '#fff', border: '1px solid #e8e2da', borderRadius: '6px', padding: '16px', marginBottom: '12px' }}>
                  <div style={{ fontSize: '10px', ...MONO, color: '#9a918a', marginBottom: '12px' }}>支出の内訳</div>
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
                          <span style={{ fontSize: '11px', flex: 1 }}>{c.name}</span>
                          <span style={{ fontSize: '11px', ...MONO, color: '#c8553d' }}>{Math.round(c.value / totalExpense * 100)}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* カテゴリ別一覧 */}
                <div style={{ background: '#fff', border: '1px solid #e8e2da', borderRadius: '6px', padding: '14px', marginBottom: '12px' }}>
                  <div style={{ fontSize: '10px', ...MONO, color: '#9a918a', marginBottom: '12px' }}>カテゴリ別支出</div>
                  {catData.map(c => {
                    const lastAmt = lastMonthCatMap[c.name] || 0
                    const diff = c.value - lastAmt
                    return (
                      <div key={c.name} style={{ marginBottom: '12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: c.color }} />
                            <span style={{ fontSize: '12px' }}>{c.name}</span>
                            {diff !== 0 && (
                              <span style={{ fontSize: '10px', ...MONO, color: diff > 0 ? '#c8553d' : '#2d6a4f' }}>
                                {diff > 0 ? '▲' : '▼'}¥{Math.abs(diff).toLocaleString()}
                              </span>
                            )}
                          </div>
                          <span style={{ fontSize: '12px', ...MONO, color: '#c8553d' }}>¥{c.value.toLocaleString()}</span>
                        </div>
                        <div style={{ height: '4px', background: '#f5f2ee', borderRadius: '2px', overflow: 'hidden' }}>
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

        {/* 推移タブ */}
        {activeTab === 'trend' && (
          <div style={{ background: '#fff', border: '1px solid #e8e2da', borderRadius: '6px', padding: '16px' }}>
            <div style={{ fontSize: '10px', ...MONO, color: '#9a918a', marginBottom: '16px' }}>過去6ヶ月の推移</div>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={monthlyData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 10 }} tickFormatter={v => `${(v/1000).toFixed(0)}k`} />
                <Tooltip formatter={v => `¥${v.toLocaleString()}`} />
                <Bar dataKey="収入" fill="#34d399" radius={[2, 2, 0, 0]} />
                <Bar dataKey="支出" fill="#f87171" radius={[2, 2, 0, 0]} />
                <Bar dataKey="貯金" fill="#60a5fa" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', marginTop: '8px' }}>
              {[['収入', '#34d399'], ['支出', '#f87171'], ['貯金', '#60a5fa']].map(([label, color]) => (
                <div key={label} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <div style={{ width: '10px', height: '10px', borderRadius: '2px', background: color }} />
                  <span style={{ fontSize: '11px', color: '#9a918a' }}>{label}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* AI分析タブ */}
        {activeTab === 'ai' && (
          <div>
            <div style={{ background: '#fff', border: '1px solid #e8e2da', borderRadius: '6px', padding: '14px', marginBottom: '12px' }}>
              <div style={{ fontSize: '10px', ...MONO, color: '#9a918a', marginBottom: '8px' }}>AI分析について</div>
              <div style={{ fontSize: '12px', color: '#4a4540', lineHeight: '1.7' }}>
                今月の支出データをAIが分析して、節約のアドバイスをしてくれます。
              </div>
            </div>

            <button onClick={handleAiAnalysis} disabled={aiLoading || catData.length === 0} style={{
              width: '100%', padding: '14px', background: catData.length === 0 ? '#f5f2ee' : '#1c1816',
              color: catData.length === 0 ? '#9a918a' : '#faf8f5',
              border: 'none', borderRadius: '6px', fontSize: '14px', cursor: catData.length === 0 ? 'not-allowed' : 'pointer',
              marginBottom: '12px', letterSpacing: '0.05em',
            }}>
              {aiLoading ? '🤖 分析中...' : catData.length === 0 ? '支出データがありません' : '🤖 AIに分析してもらう'}
            </button>

            {aiResult && (
              <div style={{ background: '#fff', border: '1px solid #e8e2da', borderRadius: '6px', padding: '16px' }}>
                <div style={{ fontSize: '10px', ...MONO, color: '#9a918a', marginBottom: '10px', letterSpacing: '0.1em' }}>AI分析結果</div>
                <div style={{ fontSize: '13px', color: '#1c1816', lineHeight: '1.8', whiteSpace: 'pre-wrap' }}>
                  {aiResult}
                </div>
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  )
}