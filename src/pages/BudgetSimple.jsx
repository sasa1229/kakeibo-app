import { useEffect, useMemo, useState } from 'react'
import { addDays, addMonths, endOfMonth, format, startOfMonth, subMonths } from 'date-fns'
import { supabase } from '../lib/supabaseOffline'
import { CatIcon } from '../lib/catIcons'
import { getTheme } from '../lib/theme'
import {
  calculateCashBudgetSpending,
  calculateSimpleBudgetPlan,
  DEFERRED_BUDGET_KEY,
  makeBudgetPeriodKey,
  resolveBudgetPeriod,
  resolveDeferredBudgetMode,
} from '../lib/budgetPeriods'

function Progress({ value, max, color, track }) {
  const pct = max > 0 ? Math.min(100, Math.round(value / max * 100)) : 0
  return (
    <div style={{ height: '7px', borderRadius: '4px', background: track, overflow: 'hidden' }}>
      <div style={{ width: `${pct}%`, height: '100%', borderRadius: '4px', background: color, transition: 'width .25s ease' }} />
    </div>
  )
}

function MoneySetting({ label, description, value, accent, ink, muted, border, inputBg, surface2, onSave }) {
  const [editing, setEditing] = useState(false)
  const [input, setInput] = useState('')
  return (
    <div style={{ padding: '12px 0', borderBottom: `1px solid ${border}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '13px', fontWeight: '700', color: ink }}>{label}</div>
          <div style={{ fontSize: '10px', color: muted, marginTop: '2px' }}>{description}</div>
        </div>
        {editing ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ fontSize: '12px', color: muted }}>¥</span>
            <input
              type="number"
              min="0"
              value={input}
              onChange={event => setInput(event.target.value)}
              autoFocus
              style={{ width: '92px', padding: '6px 8px', border: `1px solid ${accent}`, borderRadius: '7px', background: inputBg, color: ink, textAlign: 'right', outline: 'none' }}
            />
            <button onClick={async () => { if (await onSave(input)) setEditing(false) }}
              style={{ padding: '6px 9px', border: 'none', borderRadius: '7px', background: accent, color: '#fff', cursor: 'pointer', fontSize: '11px', fontWeight: '700' }}>
              保存
            </button>
            <button onClick={() => setEditing(false)}
              style={{ padding: '6px 8px', border: 'none', borderRadius: '7px', background: surface2, color: muted, cursor: 'pointer' }}>
              ×
            </button>
          </div>
        ) : (
          <button onClick={() => { setInput(value > 0 ? String(value) : ''); setEditing(true) }}
            style={{ border: `1px solid ${border}`, borderRadius: '8px', background: surface2, color: value > 0 ? ink : accent, padding: '7px 10px', cursor: 'pointer', fontSize: '12px', fontWeight: '700' }}>
            {value > 0 ? `¥${value.toLocaleString()}` : '設定する'}
          </button>
        )}
      </div>
    </div>
  )
}

export default function BudgetSimple({ session, darkMode, accentColor = 'rose' }) {
  const [currentDate, setCurrentDate] = useState(new Date())
  const [mode, setMode] = useState(() => localStorage.getItem('budgetUseCycle') === 'true' ? 'cycle' : 'calendar')
  const [tab, setTab] = useState('status')
  const [transactions, setTransactions] = useState([])
  const [categories, setCategories] = useState([])
  const [allBudgets, setAllBudgets] = useState({})
  const [payday, setPayday] = useState(25)
  const [paydayInput, setPaydayInput] = useState('25')
  const [editingPayday, setEditingPayday] = useState(false)
  const [editingCategory, setEditingCategory] = useState(null)
  const [categoryInput, setCategoryInput] = useState('')
  const [showOnlyUnset, setShowOnlyUnset] = useState(false)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')

  const { dm, accent, accentLight, bg, surface, ink, muted, border, inputBg } = getTheme(darkMode, accentColor)
  const surface2 = dm ? '#1c2030' : '#f7f4f0'
  const safePayday = Math.min(28, Math.max(1, Number(payday) || 25))
  const calendarStart = startOfMonth(currentDate)
  const cycleAnchor = new Date(currentDate.getFullYear(), currentDate.getMonth(), safePayday)
  const cycleStart = currentDate < cycleAnchor ? subMonths(cycleAnchor, 1) : cycleAnchor
  const periodStart = mode === 'cycle' ? cycleStart : calendarStart
  const periodEnd = mode === 'cycle' ? addDays(addMonths(cycleStart, 1), -1) : endOfMonth(currentDate)
  const startKey = format(periodStart, 'yyyy-MM-dd')
  const endKey = format(periodEnd, 'yyyy-MM-dd')
  const periodId = mode === 'cycle' ? startKey : format(currentDate, 'yyyy-MM')
  const periodLabel = mode === 'cycle'
    ? `${format(periodStart, 'M/d')}〜${format(periodEnd, 'M/d')}`
    : format(currentDate, 'yyyy年M月')
  const budgets = useMemo(() => resolveBudgetPeriod(allBudgets, mode, periodId), [allBudgets, mode, periodId])
  const periodTransactions = useMemo(
    () => transactions.filter(item => item.date && item.date >= startKey && item.date <= endKey),
    [transactions, startKey, endKey],
  )
  const expenseCategories = categories.filter(category => category.type === 'expense')
  const categoryKey = name => mode === 'cycle' ? `__cyc:${name}` : name
  const incomeKey = mode === 'cycle' ? '__cyc_income' : '__income'
  const savingKey = mode === 'cycle' ? '__cyc_saving_target' : '__saving_target'
  const creditKey = mode === 'cycle' ? '__cyc_deferredtotal' : '__deferredtotal'
  const income = budgets[incomeKey] || 0
  const savingTarget = budgets[savingKey] || 0
  const creditLimit = budgets[creditKey] || 0
  const includeDeferred = resolveDeferredBudgetMode(budgets)

  const cashSpent = periodTransactions
    .filter(item => item.type === 'expense')
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  const creditSpent = periodTransactions
    .filter(item => ['credit', 'deferred'].includes(item.type))
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  const savedActual = periodTransactions
    .filter(item => item.type === 'saving')
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  const { totalSpent, usableMoney, dailyLifeMoney, remainingMoney, cashRate, reservedCredit } = calculateSimpleBudgetPlan({
    income,
    savingTarget,
    cashSpent,
    creditSpent,
    creditLimit,
  })
  const categoryBudgetTotal = expenseCategories.reduce((sum, category) => sum + (budgets[categoryKey(category.name)] || 0), 0)
  const { categorySpending } = calculateCashBudgetSpending(
    periodTransactions,
    expenseCategories,
    {},
    includeDeferred,
  )
  const configuredCount = expenseCategories.filter(category => (budgets[categoryKey(category.name)] || 0) > 0).length

  useEffect(() => {
    async function load() {
      setLoading(true)
      const [{ data: tx }, { data: cats }, { data: storedBudgets }, { data: profile }] = await Promise.all([
        supabase.from('transactions').select('*').eq('user_id', session.user.id),
        supabase.from('categories').select('*').eq('user_id', session.user.id).order('sort_order'),
        supabase.from('budgets').select('*').eq('user_id', session.user.id),
        supabase.from('profiles').select('payday').eq('id', session.user.id).single(),
      ])
      setTransactions(tx || [])
      setCategories(cats || [])
      const budgetMap = {}
      ;(storedBudgets || []).forEach(item => { budgetMap[item.category] = item.amount })
      setAllBudgets(budgetMap)
      if (profile?.payday) {
        setPayday(profile.payday)
        setPaydayInput(String(profile.payday))
      }
      setLoading(false)
    }
    load()
  }, [session.user.id])

  function changeMode(nextMode) {
    setMode(nextMode)
    const useCycle = nextMode === 'cycle'
    localStorage.setItem('budgetUseCycle', String(useCycle))
    localStorage.setItem('homeBudgetMode', nextMode)
    window.dispatchEvent(new Event('homeBudgetModeChange'))
    setCurrentDate(new Date())
  }

  async function saveBudget(baseKey, rawValue) {
    const amount = Math.max(0, parseInt(rawValue) || 0)
    const storageKey = makeBudgetPeriodKey(baseKey, mode, periodId)
    const { error } = await supabase.from('budgets').upsert(
      { user_id: session.user.id, category: storageKey, amount },
      { onConflict: 'user_id,category' },
    )
    if (error) {
      setMessage('保存できませんでした。通信状態を確認してください。')
      return false
    }
    setAllBudgets(previous => ({ ...previous, [storageKey]: amount }))
    setMessage('保存しました')
    setTimeout(() => setMessage(''), 1400)
    return true
  }

  async function savePayday() {
    const value = Math.min(28, Math.max(1, parseInt(paydayInput) || 25))
    const { error } = await supabase.from('profiles').update({ payday: value }).eq('id', session.user.id)
    if (error) {
      setMessage('給料日を保存できませんでした')
      return
    }
    setPayday(value)
    setPaydayInput(String(value))
    setEditingPayday(false)
  }

  async function copyPreviousBudgets() {
    const previousId = mode === 'cycle'
      ? format(subMonths(periodStart, 1), 'yyyy-MM-dd')
      : format(subMonths(currentDate, 1), 'yyyy-MM')
    const previous = resolveBudgetPeriod(allBudgets, mode, previousId)
    const rows = expenseCategories.flatMap(category => {
      const key = categoryKey(category.name)
      const amount = previous[key] || 0
      return amount > 0 ? [{
        user_id: session.user.id,
        category: makeBudgetPeriodKey(key, mode, periodId),
        amount,
      }] : []
    })
    if (rows.length === 0) {
      alert('前の期間にカテゴリ予算がありません')
      return
    }
    if (configuredCount > 0 && !confirm('現在のカテゴリ予算を前の期間の内容で上書きしますか？')) return
    const { error } = await supabase.from('budgets').upsert(rows, { onConflict: 'user_id,category' })
    if (error) {
      setMessage('コピーできませんでした')
      return
    }
    setAllBudgets(previousMap => {
      const next = { ...previousMap }
      rows.forEach(row => { next[row.category] = row.amount })
      return next
    })
    setMessage('前の期間からコピーしました')
  }

  const card = { background: surface, border: `1px solid ${border}`, borderRadius: '14px', padding: '14px 16px' }
  const warning = income > 0 && categoryBudgetTotal > usableMoney
    ? `カテゴリ予算が使えるお金を¥${(categoryBudgetTotal - usableMoney).toLocaleString()}超えています`
    : creditLimit > 0 && creditSpent > creditLimit
      ? `クレカを¥${(creditSpent - creditLimit).toLocaleString()}使いすぎています`
      : remainingMoney < 0
        ? `使えるお金を¥${Math.abs(remainingMoney).toLocaleString()}超えています`
        : ''

  if (loading) {
    return <div style={{ minHeight: '100vh', background: bg, color: muted, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>読み込み中...</div>
  }

  return (
    <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '92px' }}>
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '14px 16px 12px' }}>
        <div style={{ fontSize: '20px', fontWeight: '800', marginBottom: '12px' }}>予算</div>
        <div style={{ display: 'flex', background: surface, border: `1px solid ${border}`, borderRadius: '10px', padding: '3px', marginBottom: '10px' }}>
          {[
            { key: 'calendar', label: 'カレンダー月' },
            { key: 'cycle', label: '給料日サイクル' },
          ].map(option => (
            <button key={option.key} onClick={() => changeMode(option.key)} style={{
              flex: 1, padding: '7px', border: 'none', borderRadius: '7px', cursor: 'pointer',
              background: mode === option.key ? accent : 'transparent',
              color: mode === option.key ? '#fff' : muted,
              fontSize: '12px', fontWeight: mode === option.key ? '700' : '500',
            }}>{option.label}</button>
          ))}
        </div>
        {mode === 'cycle' && (
          <div style={{ ...card, padding: '9px 12px', marginBottom: '10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11px', color: muted }}>給料日</span>
            {editingPayday ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                <input type="number" min="1" max="28" value={paydayInput} onChange={event => setPaydayInput(event.target.value)}
                  style={{ width: '48px', padding: '5px', border: `1px solid ${accent}`, borderRadius: '6px', background: inputBg, color: ink, textAlign: 'center' }} />
                <span style={{ fontSize: '11px', color: muted }}>日</span>
                <button onClick={savePayday} style={{ border: 'none', borderRadius: '6px', background: accent, color: '#fff', padding: '5px 9px', cursor: 'pointer' }}>保存</button>
              </div>
            ) : (
              <button onClick={() => setEditingPayday(true)} style={{ border: 'none', background: 'transparent', color: accent, cursor: 'pointer', fontWeight: '700' }}>毎月{payday}日・変更</button>
            )}
          </div>
        )}
        <div style={{ ...card, padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <button onClick={() => setCurrentDate(date => subMonths(date, 1))} style={{ border: 'none', background: accentLight, color: accent, borderRadius: '50%', width: '32px', height: '32px', cursor: 'pointer', fontSize: '18px' }}>‹</button>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '15px', fontWeight: '800' }}>{periodLabel}</div>
            <div style={{ fontSize: '9px', color: muted }}>ホームにも同じ期間を反映</div>
          </div>
          <button onClick={() => setCurrentDate(date => addMonths(date, 1))} style={{ border: 'none', background: accentLight, color: accent, borderRadius: '50%', width: '32px', height: '32px', cursor: 'pointer', fontSize: '18px' }}>›</button>
        </div>
      </div>

      <div style={{ padding: '12px 16px 0' }}>
        <div style={{ display: 'flex', background: surface, border: `1px solid ${border}`, borderRadius: '10px', padding: '3px' }}>
          {[
            { key: 'status', label: '今月の状況' },
            { key: 'settings', label: '予算を決める' },
          ].map(option => (
            <button key={option.key} onClick={() => setTab(option.key)} style={{
              flex: 1, padding: '8px', border: 'none', borderRadius: '7px', cursor: 'pointer',
              background: tab === option.key ? accent : 'transparent',
              color: tab === option.key ? '#fff' : muted,
              fontSize: '12px', fontWeight: tab === option.key ? '700' : '500',
            }}>{option.label}</button>
          ))}
        </div>
      </div>

      <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {message && <div style={{ background: accentLight, border: `1px solid ${accent}44`, color: accent, borderRadius: '9px', padding: '8px 12px', fontSize: '11px' }}>{message}</div>}

        {tab === 'status' && (
          <>
            <div style={{ ...card, background: remainingMoney < 0 ? (dm ? '#301818' : '#fff5f5') : surface }}>
              <div style={{ fontSize: '11px', color: muted, marginBottom: '5px' }}>今残っている生活費</div>
              <div style={{ fontSize: '30px', fontWeight: '900', color: remainingMoney < 0 ? '#dc2626' : accent }}>
                {remainingMoney < 0 ? '-' : ''}¥{Math.abs(remainingMoney).toLocaleString()}
              </div>
              <div style={{ background: surface2, borderRadius: '9px', padding: '9px 10px', marginTop: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginBottom: '5px' }}>
                  <span style={{ color: muted }}>普段の生活に使えるお金</span>
                  <span style={{ color: ink, fontWeight: '700' }}>¥{dailyLifeMoney.toLocaleString()}</span>
                </div>
                <div style={{ fontSize: '9px', color: muted, marginBottom: '7px' }}>
                  手元 ¥{income.toLocaleString()} − 貯金 ¥{savingTarget.toLocaleString()} − クレカ確保分 ¥{reservedCredit.toLocaleString()}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', paddingTop: '7px', borderTop: `1px solid ${border}` }}>
                  <span style={{ color: muted }}>すでに使った現金・デビット</span>
                  <span style={{ color: ink, fontWeight: '700' }}>−¥{cashSpent.toLocaleString()}</span>
                </div>
              </div>
            </div>

            {warning && <div style={{ background: dm ? '#301818' : '#fff5f5', border: '1px solid #fca5a5', color: dm ? '#f87171' : '#dc2626', borderRadius: '10px', padding: '10px 12px', fontSize: '12px', fontWeight: '700' }}>{warning}</div>}

            <div style={card}>
              <div style={{ fontSize: '13px', fontWeight: '800', marginBottom: '12px' }}>支払い方法のバランス</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '10px' }}>
                <div style={{ background: accentLight, borderRadius: '10px', padding: '10px' }}>
                  <div style={{ fontSize: '10px', color: muted }}>現金・デビット</div>
                  <div style={{ fontSize: '18px', fontWeight: '800', color: accent, marginTop: '2px' }}>¥{cashSpent.toLocaleString()}</div>
                  <div style={{ fontSize: '10px', color: muted }}>{cashRate}%</div>
                </div>
                <div style={{ background: surface2, borderRadius: '10px', padding: '10px' }}>
                  <div style={{ fontSize: '10px', color: muted }}>クレカ・後払い</div>
                  <div style={{ fontSize: '18px', fontWeight: '800', color: creditLimit > 0 && creditSpent > creditLimit ? '#dc2626' : ink, marginTop: '2px' }}>¥{creditSpent.toLocaleString()}</div>
                  <div style={{ fontSize: '10px', color: muted }}>{100 - cashRate}%</div>
                </div>
              </div>
              <Progress value={cashSpent} max={Math.max(1, totalSpent)} color={accent} track={border} />
              <div style={{ fontSize: '10px', color: muted, marginTop: '6px' }}>色の部分が現金・デビットの割合です</div>
            </div>

            <div style={card}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <div style={{ fontSize: '13px', fontWeight: '800' }}>クレカ利用</div>
                <div style={{ fontSize: '12px', color: creditLimit > 0 && creditSpent > creditLimit ? '#dc2626' : muted }}>
                  ¥{creditSpent.toLocaleString()} / {creditLimit > 0 ? `¥${creditLimit.toLocaleString()}` : '上限未設定'}
                </div>
              </div>
              <Progress value={creditSpent} max={creditLimit || Math.max(1, creditSpent)} color={creditLimit > 0 && creditSpent > creditLimit ? '#dc2626' : '#c47880'} track={border} />
              <button onClick={() => setTab('settings')} style={{ marginTop: '9px', border: 'none', background: 'transparent', color: accent, cursor: 'pointer', fontSize: '11px', fontWeight: '700', padding: 0 }}>クレカ予算を変更する →</button>
            </div>

            <div style={card}>
              <div style={{ fontSize: '13px', fontWeight: '800', marginBottom: '10px' }}>貯金</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end' }}>
                <div>
                  <div style={{ fontSize: '10px', color: muted }}>先取り予定</div>
                  <div style={{ fontSize: '20px', fontWeight: '800', color: ink }}>¥{savingTarget.toLocaleString()}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '10px', color: muted }}>貯金として記録済み</div>
                  <div style={{ fontSize: '16px', fontWeight: '700', color: dm ? '#4ade80' : '#16a34a' }}>¥{savedActual.toLocaleString()}</div>
                </div>
              </div>
            </div>

            <div style={card}>
              <div style={{ fontSize: '13px', fontWeight: '800', marginBottom: '10px' }}>カテゴリ別</div>
              {expenseCategories
                .map(category => ({
                  ...category,
                  spent: categorySpending[category.name] || 0,
                  limit: budgets[categoryKey(category.name)] || 0,
                }))
                .filter(category => category.spent > 0 || category.limit > 0)
                .sort((a, b) => b.spent - a.spent)
                .map(category => {
                  const over = category.limit > 0 && category.spent > category.limit
                  return (
                    <div key={category.id || category.name} style={{ marginBottom: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '7px', marginBottom: '5px' }}>
                        {category.icon && <CatIcon id={category.icon} size={14} color={category.color || accent} />}
                        <span style={{ flex: 1, fontSize: '12px' }}>{category.name}</span>
                        <span style={{ fontSize: '11px', color: over ? '#dc2626' : muted }}>
                          ¥{category.spent.toLocaleString()} {category.limit > 0 ? `/ ¥${category.limit.toLocaleString()}` : ''}
                        </span>
                      </div>
                      {category.limit > 0 && <Progress value={category.spent} max={category.limit} color={over ? '#dc2626' : (category.color || accent)} track={border} />}
                    </div>
                  )
                })}
              <button onClick={() => setTab('settings')} style={{ border: 'none', background: 'transparent', color: accent, cursor: 'pointer', fontSize: '11px', fontWeight: '700', padding: 0 }}>カテゴリ予算を変更する →</button>
            </div>
          </>
        )}

        {tab === 'settings' && (
          <>
            <div style={card}>
              <div style={{ fontSize: '14px', fontWeight: '800' }}>最初に決める3つ</div>
              <div style={{ fontSize: '10px', color: muted, marginTop: '3px' }}>手元のお金から貯金とクレカ上限を先に確保し、残りを普段の生活費にします</div>
              <MoneySetting label="今期の手元のお金" description="この期間の生活に使う元のお金" value={income} accent={accent} ink={ink} muted={muted} border={border} inputBg={inputBg} surface2={surface2} onSave={value => saveBudget(incomeKey, value)} />
              <MoneySetting label="先取り貯金" description="使う前に確保しておく金額" value={savingTarget} accent={accent} ink={ink} muted={muted} border={border} inputBg={inputBg} surface2={surface2} onSave={value => saveBudget(savingKey, value)} />
              <MoneySetting label="クレカで使ってよい上限" description="予定額ではなく、これ以上使わないための上限" value={creditLimit} accent={accent} ink={ink} muted={muted} border={border} inputBg={inputBg} surface2={surface2} onSave={value => saveBudget(creditKey, value)} />
              <div style={{ paddingTop: '12px', display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                <span style={{ color: muted }}>貯金後の生活費上限</span>
                <span style={{ fontWeight: '800', color: accent }}>¥{usableMoney.toLocaleString()}</span>
              </div>
            </div>

            <div style={card}>
              <div style={{ fontSize: '13px', fontWeight: '800', marginBottom: '4px' }}>カテゴリ支出にクレカを</div>
              <div style={{ fontSize: '10px', color: muted, marginBottom: '10px' }}>クレカ上限とは別に、カテゴリ予算の使用額へ含めるか選びます</div>
              <div style={{ display: 'flex', background: surface2, border: `1px solid ${border}`, borderRadius: '9px', padding: '3px' }}>
                {[
                  { value: false, label: '含めない' },
                  { value: true, label: '含める' },
                ].map(option => (
                  <button key={option.label} onClick={() => saveBudget(DEFERRED_BUDGET_KEY, option.value ? 1 : 0)} style={{
                    flex: 1, padding: '7px', border: 'none', borderRadius: '7px', cursor: 'pointer',
                    background: includeDeferred === option.value ? accent : 'transparent',
                    color: includeDeferred === option.value ? '#fff' : muted,
                    fontSize: '11px', fontWeight: '700',
                  }}>{option.label}</button>
                ))}
              </div>
            </div>

            <div style={card}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: '800' }}>カテゴリ予算</div>
                  <div style={{ fontSize: '10px', color: muted, marginTop: '2px' }}>{configuredCount}/{expenseCategories.length}カテゴリ設定済み</div>
                </div>
                <div style={{ display: 'flex', gap: '5px' }}>
                  <button onClick={() => setShowOnlyUnset(value => !value)} style={{ border: `1px solid ${showOnlyUnset ? accent : border}`, background: showOnlyUnset ? accentLight : surface2, color: showOnlyUnset ? accent : muted, borderRadius: '7px', padding: '6px 8px', cursor: 'pointer', fontSize: '10px', fontWeight: '700' }}>
                    {showOnlyUnset ? 'すべて表示' : '未設定だけ'}
                  </button>
                  <button onClick={copyPreviousBudgets} style={{ border: `1px solid ${accent}55`, background: accentLight, color: accent, borderRadius: '7px', padding: '6px 8px', cursor: 'pointer', fontSize: '10px', fontWeight: '700' }}>
                    前回からコピー
                  </button>
                </div>
              </div>
              {categoryBudgetTotal > usableMoney && income > 0 && (
                <div style={{ background: dm ? '#301818' : '#fff5f5', color: dm ? '#f87171' : '#dc2626', borderRadius: '8px', padding: '8px 10px', fontSize: '10px', marginBottom: '8px' }}>
                  カテゴリ予算の合計が、貯金後に使えるお金を超えています
                </div>
              )}
              {expenseCategories
                .filter(category => !showOnlyUnset || !(budgets[categoryKey(category.name)] > 0))
                .map(category => {
                  const value = budgets[categoryKey(category.name)] || 0
                  const editing = editingCategory === category.name
                  return (
                    <div key={category.id || category.name} style={{ display: 'flex', alignItems: 'center', gap: '9px', padding: '10px 0', borderTop: `1px solid ${border}` }}>
                      <div style={{ width: '28px', height: '28px', borderRadius: '8px', background: (category.color || accent) + '20', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {category.icon ? <CatIcon id={category.icon} size={15} color={category.color || accent} /> : <span style={{ color: category.color || accent }}>{category.name.charAt(0)}</span>}
                      </div>
                      <span style={{ flex: 1, fontSize: '12px', fontWeight: '600' }}>{category.name}</span>
                      {editing ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <input type="number" min="0" value={categoryInput} onChange={event => setCategoryInput(event.target.value)} autoFocus
                            style={{ width: '84px', padding: '6px', border: `1px solid ${category.color || accent}`, borderRadius: '7px', background: inputBg, color: ink, textAlign: 'right' }} />
                          <button onClick={async () => { if (await saveBudget(categoryKey(category.name), categoryInput)) setEditingCategory(null) }}
                            style={{ border: 'none', borderRadius: '7px', padding: '6px 8px', background: category.color || accent, color: '#fff', cursor: 'pointer' }}>保存</button>
                          <button onClick={() => setEditingCategory(null)} style={{ border: 'none', background: surface2, color: muted, borderRadius: '7px', padding: '6px 7px', cursor: 'pointer' }}>×</button>
                        </div>
                      ) : (
                        <button onClick={() => { setEditingCategory(category.name); setCategoryInput(value > 0 ? String(value) : '') }}
                          style={{ border: `1px solid ${border}`, background: surface2, color: value > 0 ? ink : accent, borderRadius: '7px', padding: '6px 9px', cursor: 'pointer', fontSize: '11px', fontWeight: '700' }}>
                          {value > 0 ? `¥${value.toLocaleString()}` : '設定'}
                        </button>
                      )}
                    </div>
                  )
                })}
              {showOnlyUnset && configuredCount === expenseCategories.length && (
                <div style={{ textAlign: 'center', color: muted, fontSize: '11px', padding: '18px 0 6px' }}>すべて設定済みです</div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '12px', borderTop: `1px solid ${border}`, fontSize: '12px' }}>
                <span style={{ color: muted }}>カテゴリ予算の合計</span>
                <span style={{ fontWeight: '800' }}>¥{categoryBudgetTotal.toLocaleString()}</span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
