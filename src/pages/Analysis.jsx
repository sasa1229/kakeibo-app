import { useEffect, useState } from 'react'
import { findCategory } from '../lib/categoryLookup'
import { supabase } from '../lib/supabaseOffline'
import { format, subMonths, addMonths } from 'date-fns'
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { CatIcon, resolveCategoryIcon } from '../lib/catIcons'
import { getReadableColors, getTheme } from '../lib/theme'
import { spendAmount } from '../lib/advances'
import { monthSavings } from '../lib/goalSavings'
import { useCountUp } from '../hooks/useCountUp'
import { getUserErrorMessage } from '../lib/userError'
import ActionNotice from '../components/ActionNotice'
import ConfirmDialog from '../components/ConfirmDialog'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { offlineNotice } from '../lib/offlinePolicy'

const EXPENSE_TYPES = ['expense', 'credit', 'deferred']
const GRAY = '#9a918a'

// 明細をカテゴリごとに合計する
function sumByCategory(rows) {
  const totals = {}
  rows.filter(t => EXPENSE_TYPES.includes(t.type) && t.category)
    .forEach(t => { totals[t.category] = (totals[t.category] || 0) + spendAmount(t) })
  return totals
}

export default function Analysis({ session, darkMode, accentColor = 'rose' }) {
  const [currentDate, setCurrentDate] = useState(new Date())
  const [allTransactions, setAllTransactions] = useState([])
  const [categories, setCategories] = useState([])
  const [goals, setGoals] = useState([])
  const [loading, setLoading] = useState(true)
  const [navStyle, setNavStyle] = useState(() => localStorage.getItem('navStyle') || 'bottom')
  const [tab, setTab] = useState('breakdown')
  const [trendMonths, setTrendMonths] = useState(6)
  // カテゴリ管理にない名前の明細を、付け替える先を選んでいるところ
  const [fixing, setFixing] = useState(null)
  const [notice, setNotice] = useState(null)
  const isOnline = useOnlineStatus()
  const [dialog, setDialog] = useState(null)

  const { dm, accentLight, bg, surface, ink, border } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)
  const incColor = dm ? '#4ade80' : '#15803d'

  const monthKey = format(currentDate, 'yyyy-MM')
  const lastMonthKey = format(subMonths(currentDate, 1), 'yyyy-MM')

  useEffect(() => { fetchData() }, [])
  useEffect(() => {
    const handler = () => setNavStyle(localStorage.getItem('navStyle') || 'bottom')
    window.addEventListener('navStyleChange', handler)
    return () => window.removeEventListener('navStyleChange', handler)
  }, [])
  // 下に引っ張って更新
  useEffect(() => {
    const handler = () => fetchData()
    window.addEventListener('app-refresh', handler)
    return () => window.removeEventListener('app-refresh', handler)
  }, [])

  async function fetchData() {
    const [{ data: txData }, { data: catData }, { data: goalData }] = await Promise.all([
      supabase.from('transactions').select('*').eq('user_id', session.user.id),
      supabase.from('categories').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at'),
      supabase.from('goals').select('*').eq('user_id', session.user.id),
    ])
    if (txData) setAllTransactions(txData)
    if (catData) setCategories(catData)
    if (goalData) setGoals(goalData)
    setLoading(false)
  }

  const transactions = allTransactions.filter(t => t.date?.startsWith(monthKey))
  const isThisMonth = monthKey === format(new Date(), 'yyyy-MM')
  const compareDay = isThisMonth ? new Date().getDate() : 31
  const lastMonthTx = allTransactions.filter(t => t.date?.startsWith(lastMonthKey) && Number(t.date.slice(8, 10)) <= compareDay)
  const compareLabel = isThisMonth ? `先月の${compareDay}日までより` : '先月より'
  const catMap = sumByCategory(transactions)
  const lastCatMap = sumByCategory(lastMonthTx)
  const catData = Object.entries(catMap).sort((a, b) => b[1] - a[1]).map(([name, value]) => {
    const category = findCategory(categories, name)
    return { name, value, found: !!category, color: category?.color || GRAY, icon: resolveCategoryIcon(name, category?.icon), diff: value - (lastCatMap[name] || 0) }
  })
  const totalExpense = catData.reduce((sum, item) => sum + item.value, 0)
  const lastExpense = Object.values(lastCatMap).reduce((sum, value) => sum + value, 0)
  const expenseDiff = totalExpense - lastExpense
  const income = transactions.filter(t => t.type === 'income').reduce((sum, t) => sum + t.amount, 0)
  const saving = monthSavings(transactions, goals)
  const shownExpense = useCountUp(totalExpense)
  const top = catData[0]

  // 推移：今の月までの6か月または1年
  const trendData = Array.from({ length: trendMonths }, (_, i) => {
    const date = subMonths(currentDate, trendMonths - 1 - i)
    const key = format(date, 'yyyy-MM')
    const rows = allTransactions.filter(t => t.date?.startsWith(key))
    return {
      key,
      label: `${date.getMonth() + 1}月`,
      支出: rows.filter(t => EXPENSE_TYPES.includes(t.type)).reduce((sum, t) => sum + spendAmount(t), 0),
      収入: rows.filter(t => t.type === 'income').reduce((sum, t) => sum + t.amount, 0),
    }
  })
  const recorded = trendData.filter(item => item.支出 > 0)
  const averageExpense = recorded.length > 0 ? Math.round(recorded.reduce((sum, item) => sum + item.支出, 0) / recorded.length) : 0

  // レポート：先月から増えた・減ったカテゴリ
  const names = [...new Set([...Object.keys(catMap), ...Object.keys(lastCatMap)])]
  const changes = names.map(name => ({ name, diff: (catMap[name] || 0) - (lastCatMap[name] || 0), color: findCategory(categories, name)?.color || GRAY }))
  const increased = changes.filter(item => item.diff > 0).sort((a, b) => b.diff - a.diff).slice(0, 3)
  const decreased = changes.filter(item => item.diff < 0).sort((a, b) => a.diff - b.diff).slice(0, 3)

  // ひとことアドバイス（明細から自動で作る）
  const advice = []
  if (top && totalExpense > 0) advice.push(`いちばん多いのは「${top.name}」で、支出の${Math.round(top.value / totalExpense * 100)}%です。`)
  if (increased[0]) advice.push(`「${increased[0].name}」が先月より¥${increased[0].diff.toLocaleString()}増えています。`)
  if (averageExpense > 0 && totalExpense > averageExpense) advice.push(`ふだん（平均¥${averageExpense.toLocaleString()}）より¥${(totalExpense - averageExpense).toLocaleString()}多めです。`)
  if (averageExpense > 0 && totalExpense > 0 && totalExpense <= averageExpense) advice.push(`ふだん（平均¥${averageExpense.toLocaleString()}）より控えめです。この調子！`)

  const expenseCategories = categories.filter(category => category.type === 'expense')

  function confirmFix(fromName, toName) {
    // 明細の付け替えはオフライン同期の対象外。一部だけ変わるのを防ぐため、押す前に止める
    if (!isOnline) { setFixing(null); setNotice(offlineNotice('付け替えできません')); return }
    const count = allTransactions.filter(t => EXPENSE_TYPES.includes(t.type) && t.category === fromName).length
    setFixing(null)
    setDialog({
      title: `「${fromName}」を「${toName}」に付け替えますか？`,
      message: `この名前の明細 ${count}件（とサブスク・自動分類ルール）を「${toName}」にします。金額や残高は変わりません。`,
      confirmLabel: '付け替える',
      onConfirm: async () => {
        // 明細だけでなく、サブスク・自動分類ルールの古い名前も一緒に付け替える（名前を変えただけのときも、全部そろう）
        const [txResult, scheduleResult, ruleResult] = await Promise.all([
          supabase.from('transactions').update({ category: toName }).eq('user_id', session.user.id).eq('category', fromName).in('type', EXPENSE_TYPES),
          supabase.from('recurring_schedules').update({ category: toName }).eq('user_id', session.user.id).eq('category', fromName),
          supabase.from('categorization_rules').update({ category: toName }).eq('user_id', session.user.id).eq('category', fromName).eq('type', 'expense'),
        ])
        const error = txResult.error || scheduleResult.error || ruleResult.error
        if (error) return setNotice({ type: 'error', title: '付け替えできませんでした', message: getUserErrorMessage(error) })
        setNotice({ type: 'success', title: `${count}件を「${toName}」にしました` })
        fetchData()
      },
    })
  }

  const isSideNav = navStyle === 'side'
  const card = { background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '14px 16px', marginBottom: '12px', boxShadow: 'var(--card-shadow)' }
  const monthButton = { width: '36px', height: '36px', borderRadius: '50%', background: surface, border: `1px solid ${border}`, color: accent, fontSize: '18px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, padding: 0 }
  const diffChip = (diff, { withWord = false } = {}) => {
    if (diff === 0) return <span style={{ fontSize: '13px', color: muted }}>{withWord ? `${compareLabel.replace('より', '')}と同じ` : '±0'}</span>
    const up = diff > 0
    return (
      <span style={{ fontSize: '13px', fontWeight: '700', padding: '2px 8px', borderRadius: '999px', whiteSpace: 'nowrap', color: up ? danger : muted, background: up ? (dm ? '#3a1a1a' : '#fdecea') : (dm ? '#252a3a' : '#efebe6') }}>
        {up ? '▲' : '▼'} {withWord ? `${compareLabel} ¥${Math.abs(diff).toLocaleString()} ${up ? '多い' : '少ない'}` : Math.abs(diff).toLocaleString()}
      </span>
    )
  }
  const tooltipStyle = { background: surface, border: `1px solid ${border}`, borderRadius: '8px', color: ink, fontSize: '13px' }

  return (
    <div className="page-root" style={{ paddingBottom: isSideNav ? '20px' : 'calc(110px + env(safe-area-inset-bottom, 0px))', maxWidth: '860px', margin: '0 auto', background: bg, minHeight: '100vh', boxSizing: 'border-box' }}>
      <ActionNotice notice={notice} darkMode={darkMode} accent={accent} onClose={() => setNotice(null)} />
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />

      {/* 月の切り替え */}
      <div className="page-header" style={{ background: accentLight, borderBottom: `1px solid ${border}`, '--header-border': border, padding: '10px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button className="compact" aria-label="前の月" onClick={() => setCurrentDate(d => subMonths(d, 1))} style={monthButton}>‹</button>
          <div style={{ fontSize: '18px', fontWeight: '700', color: ink, minWidth: '3.2em', textAlign: 'center' }}>{format(currentDate, currentDate.getFullYear() === new Date().getFullYear() ? 'M月' : 'yyyy年M月')}</div>
          <button className="compact" aria-label="次の月" onClick={() => setCurrentDate(d => addMonths(d, 1))} style={monthButton}>›</button>
          {!isThisMonth && (
            <button className="compact" onClick={() => setCurrentDate(new Date())} style={{ height: '30px', padding: '0 10px', borderRadius: '999px', border: `1px solid ${accent}55`, background: surface, color: accent, fontSize: '12px', fontWeight: '700', cursor: 'pointer', flexShrink: 0 }}>
              今月
            </button>
          )}
          <div style={{ flex: 1 }} />
          <span style={{ fontSize: '15px', fontWeight: '700', color: ink }}>分析</span>
        </div>
      </div>

      <div style={{ padding: '12px 16px' }}>
        {/* 今月の支出と先月比 */}
        <div style={{ ...card, textAlign: 'center' }}>
          <div style={{ fontSize: '13px', color: muted }}>今月の支出</div>
          <div style={{ fontSize: '32px', fontWeight: '800', color: ink, lineHeight: 1.3 }}>¥{shownExpense.toLocaleString()}</div>
          {lastExpense > 0 && <div style={{ margin: '4px 0 6px' }}>{diffChip(expenseDiff, { withWord: true })}</div>}
          <div style={{ fontSize: '13px', color: muted }}>収入 <b style={{ color: incColor }}>¥{income.toLocaleString()}</b> · 貯金 <b style={{ color: accent }}>¥{saving.toLocaleString()}</b></div>
        </div>

        {/* タブ（3つ） */}
        <div role="tablist" style={{ display: 'flex', background: surface, border: `1px solid ${border}`, borderRadius: '999px', padding: '3px', marginBottom: '12px' }}>
          {[['breakdown', '内訳'], ['trend', '推移'], ['report', 'レポート']].map(([key, label]) => (
            <button key={key} role="tab" aria-selected={tab === key} className="compact" onClick={() => setTab(key)} style={{
              flex: 1, padding: '8px', border: 'none', borderRadius: '999px', cursor: 'pointer', fontSize: '15px',
              background: tab === key ? accent : 'transparent', color: tab === key ? '#fff' : muted, fontWeight: tab === key ? '700' : '400',
            }}>{label}</button>
          ))}
        </div>

        {loading ? (
          <div className={dm ? 'sk-dark' : 'sk'} style={{ height: '220px', borderRadius: '16px' }} />
        ) : tab === 'breakdown' ? (
          <>
            {catData.length === 0 ? (
              <div style={{ ...card, textAlign: 'center', color: muted, padding: '32px 16px' }}>この月の支出はまだありません</div>
            ) : (
              <>
                {/* ドーナツ：開くとぐるっと描かれる */}
                {catData.some(item => item.value > 0) && (
                <div style={{ ...card, display: 'flex', alignItems: 'center', gap: '14px' }}>
                  <div style={{ position: 'relative', width: '132px', height: '132px', flexShrink: 0 }}>
                    <PieChart width={132} height={132}>
                      <Pie data={catData.filter(item => item.value > 0)} dataKey="value" cx={62} cy={62} innerRadius={42} outerRadius={62} paddingAngle={1.5} startAngle={90} endAngle={-270}
                        stroke="none" isAnimationActive animationDuration={900}>
                        {catData.filter(item => item.value > 0).map(item => <Cell key={item.name} fill={item.color} />)}
                      </Pie>
                    </PieChart>
                    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                      <span style={{ fontSize: '11px', color: muted }}>合計</span>
                      <span style={{ fontSize: '13px', fontWeight: '800', color: ink }}>{totalExpense < 0 ? '-' : ''}¥{Math.abs(totalExpense).toLocaleString()}</span>
                    </div>
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '13px', color: muted }}>いちばん多いのは</div>
                    <div style={{ fontSize: '18px', fontWeight: '800', color: top.found ? top.color : ink, overflowWrap: 'anywhere' }}>{top.name}</div>
                    <div style={{ fontSize: '15px', fontWeight: '700', color: ink }}>{totalExpense > 0 ? Math.round(top.value / totalExpense * 100) : 0}%</div>
                  </div>
                </div>
                )}

                {/* カテゴリごと */}
                <div style={{ ...card, padding: '4px 16px' }}>
                  {catData.map((item, index) => (
                    <div key={item.name} style={{ padding: '11px 0', borderTop: index > 0 ? `1px solid ${border}` : 'none' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ width: '18px', display: 'flex', justifyContent: 'center', flexShrink: 0 }}>
                          {item.icon && !item.icon.startsWith('ti-')
                            ? <CatIcon id={item.icon} size={16} color={item.color} />
                            : <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: item.color }} />}
                        </span>
                        <span style={{ flex: 1, minWidth: 0, fontSize: '15px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</span>
                        {lastExpense > 0 && diffChip(item.diff)}
                        <b style={{ fontSize: '15px', flexShrink: 0 }}>{item.value < 0 ? '-' : ''}¥{Math.abs(item.value).toLocaleString()}</b>
                      </div>
                      <div style={{ height: '6px', background: border, borderRadius: '3px', overflow: 'hidden', marginTop: '7px' }}>
                        <div className="bar-grow" style={{ height: '100%', width: `${item.value > 0 && catData[0].value > 0 ? Math.round(item.value / catData[0].value * 100) : 0}%`, background: item.color, borderRadius: '3px' }} />
                      </div>
                      {!item.found && (
                        <button className="compact" onClick={() => setFixing(item.name)} style={{ marginTop: '8px', padding: '5px 12px', borderRadius: '999px', border: `1px solid ${accent}`, background: accentLight, color: accent, fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}>
                          カテゴリを選び直す
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}

            {advice.length > 0 && (
              <div style={{ ...card, background: accentLight, borderColor: `${accent}44` }}>
                <div style={{ fontSize: '15px', fontWeight: '800', marginBottom: '6px' }}>ひとことアドバイス</div>
                {advice.map(text => <div key={text} style={{ fontSize: '15px', lineHeight: 1.7, color: ink }}>・{text}</div>)}
              </div>
            )}
          </>
        ) : tab === 'trend' ? (
          <div style={card}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
              <span style={{ fontSize: '15px', fontWeight: '800' }}>支出の推移</span>
              <div style={{ display: 'flex', background: bg, borderRadius: '999px', padding: '3px' }}>
                {[[6, '6か月'], [12, '1年']].map(([months, label]) => (
                  <button key={months} className="compact" onClick={() => setTrendMonths(months)} style={{ padding: '5px 12px', border: 'none', borderRadius: '999px', fontSize: '13px', cursor: 'pointer', background: trendMonths === months ? accent : 'transparent', color: trendMonths === months ? '#fff' : muted, fontWeight: trendMonths === months ? '700' : '400' }}>{label}</button>
                ))}
              </div>
            </div>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={trendData} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: muted }} axisLine={false} tickLine={false} interval={0} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: `${accent}14` }} formatter={value => `¥${Number(value).toLocaleString()}`} />
                <Bar dataKey="支出" radius={[6, 6, 0, 0]} isAnimationActive animationDuration={800}>
                  {trendData.map(item => <Cell key={item.key} fill={item.key === monthKey ? accent : `${accent}55`} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: muted, marginTop: '8px' }}>
              <span>平均 <b style={{ color: ink }}>¥{averageExpense.toLocaleString()}</b> / 月</span>
              <span>今月 <b style={{ color: accent }}>¥{totalExpense.toLocaleString()}</b></span>
            </div>
          </div>
        ) : (
          <>
            <div style={card}>
              <div style={{ fontSize: '15px', fontWeight: '800', marginBottom: '8px' }}>{isThisMonth ? `先月の${compareDay}日までと比べて` : '先月と比べて'}</div>
              {[['収入', income, lastMonthTx.filter(t => t.type === 'income').reduce((sum, t) => sum + t.amount, 0), incColor], ['支出', totalExpense, lastExpense, danger], ['貯金', saving, monthSavings(lastMonthTx, goals), accent]].map(([label, now, before, color]) => {
                const max = Math.max(now, before, 1)
                return (
                  <div key={label} style={{ padding: '8px 0', borderTop: `1px solid ${border}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '15px', marginBottom: '6px' }}>
                      <span>{label}</span><b>¥{now.toLocaleString()}</b>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '3em 1fr', alignItems: 'center', gap: '4px 8px', fontSize: '13px', color: muted }}>
                      <span>今月</span><div style={{ height: '8px', borderRadius: '4px', background: border, overflow: 'hidden' }}><div className="bar-grow" style={{ height: '100%', width: `${now / max * 100}%`, background: color, borderRadius: '4px' }} /></div>
                      <span>先月</span><div style={{ height: '8px', borderRadius: '4px', background: border, overflow: 'hidden' }}><div className="bar-grow" style={{ height: '100%', width: `${before / max * 100}%`, background: `${color}66`, borderRadius: '4px' }} /></div>
                    </div>
                  </div>
                )
              })}
            </div>
            {[['増えたカテゴリ', increased, danger, '▲'], ['減ったカテゴリ', decreased, muted, '▼']].map(([title, list, color, mark]) => (
              <div key={title} style={card}>
                <div style={{ fontSize: '15px', fontWeight: '800', color, marginBottom: '4px' }}>{mark} {title}</div>
                {list.length === 0 ? (
                  <div style={{ fontSize: '13px', color: muted, padding: '6px 0' }}>ありません</div>
                ) : list.map(item => (
                  <div key={item.name} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 0', borderTop: `1px solid ${border}` }}>
                    <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: item.color, flexShrink: 0 }} />
                    <span style={{ flex: 1, minWidth: 0, fontSize: '15px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</span>
                    <b style={{ fontSize: '15px', color }}>{mark} ¥{Math.abs(item.diff).toLocaleString()}</b>
                  </div>
                ))}
              </div>
            ))}
          </>
        )}
      </div>

      {/* 付け替える先のカテゴリを選ぶ */}
      {fixing && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div onClick={() => setFixing(null)} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)' }} />
          <div className="modal-in" style={{ position: 'relative', width: '100%', maxWidth: '400px', maxHeight: 'calc(100dvh - 64px)', overflowY: 'auto', overscrollBehavior: 'contain', background: surface, borderRadius: '20px', padding: '18px', boxShadow: '0 12px 32px rgba(0,0,0,0.22)' }}>
            <div style={{ fontSize: '17px', fontWeight: '800', marginBottom: '4px' }}>「{fixing}」をどのカテゴリに？</div>
            <div style={{ fontSize: '13px', color: muted, marginBottom: '12px' }}>カテゴリ管理にない名前です</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '14px' }}>
              {expenseCategories.map(category => (
                <button key={category.id || category.name} className="compact" onClick={() => confirmFix(fixing, category.name)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '7px 12px', borderRadius: '999px', border: `1px solid ${border}`, background: surface, color: ink, fontSize: '15px', cursor: 'pointer' }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: category.color || accent }} />{category.name}
                </button>
              ))}
            </div>
            <button onClick={() => setFixing(null)} style={{ width: '100%', padding: '12px', border: `1px solid ${border}`, borderRadius: '12px', background: surface, color: muted, fontSize: '15px', cursor: 'pointer' }}>やめる</button>
          </div>
        </div>
      )}
    </div>
  )
}
