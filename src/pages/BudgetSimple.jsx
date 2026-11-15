import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { spendAmount } from '../lib/advances'
import { addDays, addMonths, endOfMonth, format, startOfMonth, subMonths } from 'date-fns'
import { readCache, supabase } from '../lib/supabaseOffline'
import { byManualOrder } from '../lib/cachedOrder'
import { CatIcon } from '../lib/catIcons'
import { getReadableColors, getTheme, mixColor } from '../lib/theme'
import { PickerRow, SubPage } from '../components/FormPicker'
import ConfirmDialog from '../components/ConfirmDialog'
import {
  calculateCashBudgetSpending,
  calculateSimpleBudgetPlan,
  makeBudgetPeriodKey,
  resolveBudgetPeriod,
} from '../lib/budgetPeriods'

const yen = value => `${value < 0 ? '-' : ''}¥${Math.abs(value).toLocaleString()}`

function Progress({ value, max, color, track }) {
  const pct = max > 0 ? Math.min(100, Math.round(value / max * 100)) : 0
  return (
    <div style={{ height: '7px', borderRadius: '4px', background: track, overflow: 'hidden' }}>
      <div className="bar-grow" style={{ width: `${pct}%`, height: '100%', borderRadius: '4px', background: color, transition: 'width .25s ease' }} />
    </div>
  )
}

function MoneySetting({ label, description, value, accent, ink, muted, border, inputBg, surface2, onSave, children }) {
  const [editing, setEditing] = useState(false)
  const [input, setInput] = useState('')
  return (
    <div style={{ padding: '12px 0', borderBottom: `1px solid ${border}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '15px', fontWeight: '700', color: ink }}>{label}</div>
          <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>{description}</div>
        </div>
        {editing ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ fontSize: '15px', color: muted }}>¥</span>
            <input
              type="number"
              min="0"
              value={input}
              onChange={event => setInput(event.target.value)}
              autoFocus
              style={{ width: '92px', padding: '6px 8px', border: `1px solid ${accent}`, borderRadius: '8px', background: inputBg, color: ink, textAlign: 'right', outline: 'none' }}
            />
            <button onClick={async () => { if (await onSave(input)) setEditing(false) }}
              style={{ padding: '6px 9px', border: 'none', borderRadius: '8px', background: accent, color: '#fff', cursor: 'pointer', fontSize: '13px', fontWeight: '700' }}>
              保存
            </button>
            <button onClick={() => setEditing(false)}
              style={{ padding: '6px 8px', border: 'none', borderRadius: '8px', background: surface2, color: muted, cursor: 'pointer' }}>
              ×
            </button>
          </div>
        ) : (
          <button onClick={() => { setInput(value > 0 ? String(value) : ''); setEditing(true) }}
            style={{ border: `1px solid ${border}`, borderRadius: '8px', background: surface2, color: value > 0 ? ink : accent, padding: '7px 10px', cursor: 'pointer', fontSize: '15px', fontWeight: '700' }}>
            {value > 0 ? `¥${value.toLocaleString()}` : '設定する'}
          </button>
        )}
      </div>
      {children}
    </div>
  )
}

export default function BudgetSimple({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const location = useLocation()
  const budgetSub = location.state?.budgetSub || null
  const [currentDate, setCurrentDate] = useState(new Date())
  const [mode, setMode] = useState(() => localStorage.getItem('budgetUseCycle') === 'true' ? 'cycle' : 'calendar')
  const [tab, setTab] = useState('status')
  const [transactions, setTransactions] = useState([])
  const [categories, setCategories] = useState([])
  const [assets, setAssets] = useState([])
  const [allBudgets, setAllBudgets] = useState({})
  const [payday, setPayday] = useState(25)
  const [paydayInput, setPaydayInput] = useState('25')
  const [editingPayday, setEditingPayday] = useState(false)
  const [editingCategory, setEditingCategory] = useState(null)
  const [categoryInput, setCategoryInput] = useState('')
  const [showOnlyUnset, setShowOnlyUnset] = useState(false)
  const [loading, setLoading] = useState(true)
  const [reloadKey, setReloadKey] = useState(0)
  const [message, setMessage] = useState('')
  const [dialog, setDialog] = useState(null)

  const { dm, accentLight, bg, surface, ink, border, inputBg } = getTheme(darkMode, accentColor)
  const { accent, muted, danger } = getReadableColors(darkMode, accentColor)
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
  const handKey = mode === 'cycle' ? '__cyc_hand_amount' : '__hand_amount'
  const incomeKey = mode === 'cycle' ? '__cyc_income' : '__income'
  const cardPaymentKey = mode === 'cycle' ? '__cyc_card_payment_due' : '__card_payment_due'
  const savingKey = mode === 'cycle' ? '__cyc_saving_target' : '__saving_target'
  const creditKey = mode === 'cycle' ? '__cyc_deferredtotal' : '__deferredtotal'
  const handAmount = budgets[handKey] || 0
  const income = budgets[incomeKey] || 0
  const cardPaymentDue = budgets[cardPaymentKey] || 0
  const savingTarget = budgets[savingKey] || 0
  const creditLimit = budgets[creditKey] || 0
  const livingAssetsConfigured = allBudgets.__living_assets_configured === 1
  const selectedLivingAssetIds = new Set(
    assets
      .filter(asset => livingAssetsConfigured
        ? allBudgets[`__living_asset:${asset.id}`] === 1
        : asset.include_in_balance !== false)
      .map(asset => asset.id)
  )
  const livingAccountBalance = assets
    .filter(asset => selectedLivingAssetIds.has(asset.id))
    .reduce((sum, asset) => sum + (Number(asset.balance) || 0), 0)

  const cashSpent = periodTransactions
    .filter(item => item.type === 'expense')
    .reduce((sum, item) => sum + spendAmount(item), 0)
  const creditSpent = periodTransactions
    .filter(item => ['credit', 'deferred'].includes(item.type))
    .reduce((sum, item) => sum + spendAmount(item), 0)
  const totalSpent = cashSpent + creditSpent
  const cashRate = totalSpent > 0 ? Math.round(cashSpent / totalSpent * 100) : 0
  const categoryBudgetTotal = expenseCategories.reduce((sum, category) => sum + (budgets[categoryKey(category.name)] || 0), 0)
  const { categorySpending } = calculateCashBudgetSpending(
    periodTransactions,
    expenseCategories,
    {},
    true,
  )
  const categorySpentTotal = Object.values(categorySpending).reduce((sum, value) => sum + value, 0)
  const budgetRemaining = categoryBudgetTotal - categorySpentTotal
  const { cashUsable, usableMoney, unallocated } = calculateSimpleBudgetPlan({
    handAmount,
    income,
    cardPaymentDue,
    savingTarget,
    creditLimit,
    categoryBudgetTotal,
  })
  const moneyConfigured = handAmount > 0 || income > 0
  const configuredCount = expenseCategories.filter(category => (budgets[categoryKey(category.name)] || 0) > 0).length

  useEffect(() => { window.scrollTo(0, 0) }, [budgetSub])

  useEffect(() => {
    function applyBudgetRows(rows) {
      const budgetMap = {}
      ;(rows || []).forEach(item => { budgetMap[item.category] = item.amount })
      setAllBudgets(budgetMap)
    }
    async function load() {
      // 開いた直後は前回の内容をすぐ出し、最新の内容はこのあと読み込んで入れ替える
      if (reloadKey === 0) {
        const [cTx, cCats, cBudgets, cAssets] = await Promise.all(['transactions', 'categories', 'budgets', 'assets'].map(table => readCache(table, session.user.id)))
        if (cTx && cCats && cBudgets) {
          setTransactions(cTx)
          setCategories(byManualOrder(cCats))
          setAssets(byManualOrder(cAssets || []))
          applyBudgetRows(cBudgets)
          setLoading(false)
        }
      }
      const [{ data: tx }, { data: cats }, { data: storedBudgets }, { data: profile }, { data: storedAssets }] = await Promise.all([
        supabase.from('transactions').select('*').eq('user_id', session.user.id),
        supabase.from('categories').select('*').eq('user_id', session.user.id).order('sort_order').order('created_at'),
        supabase.from('budgets').select('*').eq('user_id', session.user.id),
        supabase.from('profiles').select('payday, budget_mode').eq('id', session.user.id).single(),
        supabase.from('assets').select('id,name,type,balance,include_in_balance').eq('user_id', session.user.id).order('sort_order').order('created_at'),
      ])
      setTransactions(tx || [])
      setCategories(cats || [])
      setAssets(storedAssets || [])
      applyBudgetRows(storedBudgets)
      if (profile?.payday) {
        setPayday(profile.payday)
        setPaydayInput(String(profile.payday))
      }
      // この端末で選んでいる予算の期間を、通知の計算用にデータベースへそろえる
      if (profile && profile.budget_mode !== mode) {
        supabase.from('profiles').update({ budget_mode: mode }).eq('id', session.user.id).then(() => {})
      }
      setLoading(false)
    }
    load()
  }, [session.user.id, reloadKey])
  // 下に引っ張って更新
  useEffect(() => {
    const handler = () => setReloadKey(key => key + 1)
    window.addEventListener('app-refresh', handler)
    return () => window.removeEventListener('app-refresh', handler)
  }, [])

  function changeMode(nextMode) {
    setMode(nextMode)
    const useCycle = nextMode === 'cycle'
    localStorage.setItem('budgetUseCycle', String(useCycle))
    localStorage.setItem('homeBudgetMode', nextMode)
    supabase.from('profiles').update({ budget_mode: nextMode }).eq('id', session.user.id).then(() => {})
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

  async function toggleLivingAsset(assetId) {
    const nextSelected = !selectedLivingAssetIds.has(assetId)
    const rows = [
      { user_id: session.user.id, category: '__living_assets_configured', amount: 1 },
      { user_id: session.user.id, category: `__living_asset:${assetId}`, amount: nextSelected ? 1 : 0 },
    ]
    const { error } = await supabase.from('budgets').upsert(rows, { onConflict: 'user_id,category' })
    if (error) {
      setMessage('口座の選択を保存できませんでした')
      return
    }
    setAllBudgets(previous => ({
      ...previous,
      __living_assets_configured: 1,
      [`__living_asset:${assetId}`]: nextSelected ? 1 : 0,
    }))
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
      setMessage('前の期間にカテゴリ予算がありません')
      return
    }
    if (configuredCount > 0) {
      setDialog({
        title: '前の期間からコピーしますか？',
        message: '現在のカテゴリ予算を、前の期間の内容で上書きします。',
        confirmLabel: '上書きする', danger: true,
        onConfirm: () => copyPreviousBudgetsConfirmed(rows),
      })
      return
    }
    await copyPreviousBudgetsConfirmed(rows)
  }

  async function copyPreviousBudgetsConfirmed(rows) {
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

  const pageColors = { accent, accentLight, surface, border, ink, muted, danger }
  const openBudgetSub = kind => navigate('/budget', { state: { budgetSub: kind } })
  const closeBudgetSub = () => navigate(-1)
  const overCategoryCount = expenseCategories.filter(category => {
    const limit = budgets[categoryKey(category.name)] || 0
    return limit > 0 && (categorySpending[category.name] || 0) > limit
  }).length
  const card = { background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '14px 16px' }
  // 予算の割り振りすぎは「使えるお金の設定」の「まだ割り振れる」で分かるので、ここでは使いすぎだけ知らせる
  const warning = creditLimit > 0 && creditSpent > creditLimit
    ? `クレカを¥${(creditSpent - creditLimit).toLocaleString()}使いすぎています`
    : budgetRemaining < 0
      ? `予算を¥${Math.abs(budgetRemaining).toLocaleString()}超えています`
      : ''

  if (loading) {
    return <div style={{ minHeight: '100vh', background: bg, color: muted, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>読み込み中...</div>
  }

  if (budgetSub === 'period') {
    return (
      <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '92px' }}>
        <SubPage title={`予算の期間（${periodLabel}）`} onBack={closeBudgetSub} colors={pageColors}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {message && <div style={{ background: accentLight, border: `1px solid ${accent}44`, color: accent, borderRadius: '8px', padding: '8px 12px', fontSize: '13px' }}>{message}</div>}
            <div style={card}>
              <div style={{ fontSize: '15px', fontWeight: '800', marginBottom: '10px' }}>予算の期間</div>
              <div style={{ display: 'flex', background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '3px', marginBottom: '10px' }}>
                {[
                  { key: 'calendar', label: 'カレンダー月' },
                  { key: 'cycle', label: '給料日サイクル' },
                ].map(option => (
                  <button key={option.key} onClick={() => changeMode(option.key)} style={{
                    flex: 1, padding: '7px', border: 'none', borderRadius: '8px', cursor: 'pointer',
                    background: mode === option.key ? accent : 'transparent',
                    color: mode === option.key ? '#fff' : muted,
                    fontSize: '15px', fontWeight: mode === option.key ? '700' : '500',
                  }}>{option.label}</button>
                ))}
              </div>
              {mode === 'cycle' && (
                <div style={{ ...card, padding: '9px 12px', marginBottom: '10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '13px', color: muted }}>給料日</span>
                  {editingPayday ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <input type="number" min="1" max="28" value={paydayInput} onChange={event => setPaydayInput(event.target.value)}
                        style={{ width: '48px', padding: '5px', border: `1px solid ${accent}`, borderRadius: '8px', background: inputBg, color: ink, textAlign: 'center' }} />
                      <span style={{ fontSize: '13px', color: muted }}>日</span>
                      <button onClick={savePayday} style={{ border: 'none', borderRadius: '8px', background: accent, color: '#fff', padding: '5px 9px', cursor: 'pointer' }}>保存</button>
                    </div>
                  ) : (
                    <button onClick={() => setEditingPayday(true)} style={{ border: 'none', background: 'transparent', color: accent, cursor: 'pointer', fontWeight: '700' }}>毎月{payday}日・変更</button>
                  )}
                </div>
              )}

              <div style={{ fontSize: '13px', color: muted }}>ホームの「予算ひと目」も同じ期間になります</div>
            </div>

          </div>
        </SubPage>
        <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
      </div>
    )
  }

  if (budgetSub === 'living') {
    return (
      <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '92px' }}>
        <SubPage title={`普段使う口座（${periodLabel}）`} onBack={closeBudgetSub} colors={pageColors}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {message && <div style={{ background: accentLight, border: `1px solid ${accent}44`, color: accent, borderRadius: '8px', padding: '8px 12px', fontSize: '13px' }}>{message}</div>}
            <div style={card}>
              <div style={{ fontSize: '15px', fontWeight: '800' }}>普段使う口座</div>
              <div style={{ fontSize: '13px', color: muted, marginTop: '3px', marginBottom: '10px' }}>財布・デビット用口座など、普段の生活に使う口座だけ選びます</div>
              {assets.length === 0 ? (
                <div style={{ color: muted, fontSize: '13px', padding: '8px 0' }}>資産ページで口座を登録してください</div>
              ) : assets.map(asset => {
                const selected = selectedLivingAssetIds.has(asset.id)
                return (
                  <button key={asset.id} onClick={() => toggleLivingAsset(asset.id)} style={{
                    width: '100%', display: 'flex', alignItems: 'center', gap: '9px', padding: '9px 0',
                    border: 'none', borderTop: `1px solid ${border}`, background: 'transparent', color: ink, cursor: 'pointer', textAlign: 'left',
                  }}>
                    <span style={{
                      width: '20px', height: '20px', borderRadius: '8px', flexShrink: 0,
                      border: `2px solid ${selected ? accent : border}`, background: selected ? accent : 'transparent',
                      color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '15px', fontWeight: '800',
                    }}>{selected ? '✓' : ''}</span>
                    <span style={{ flex: 1 }}>
                      <span style={{ display: 'block', fontSize: '15px', fontWeight: '700' }}>{asset.name}</span>
                      <span style={{ display: 'block', fontSize: '13px', color: muted, marginTop: '1px' }}>{asset.type === 'cash' ? '現金' : asset.type === 'bank' ? '銀行口座' : '口座'}</span>
                    </span>
                    <span style={{ fontSize: '15px', fontWeight: '700', color: selected ? accent : muted }}>¥{(Number(asset.balance) || 0).toLocaleString()}</span>
                  </button>
                )
              })}
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '10px', borderTop: `1px solid ${border}`, fontSize: '15px' }}>
                <span style={{ color: muted }}>選択口座の合計</span>
                <span style={{ fontWeight: '800', color: accent }}>¥{livingAccountBalance.toLocaleString()}</span>
              </div>
            </div>

          </div>
        </SubPage>
        <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
      </div>
    )
  }

  if (budgetSub === 'money') {
    return (
      <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '92px' }}>
        <SubPage title={`使えるお金の設定（${periodLabel}）`} onBack={closeBudgetSub} colors={pageColors}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {message && <div style={{ background: accentLight, border: `1px solid ${accent}44`, color: accent, borderRadius: '8px', padding: '8px 12px', fontSize: '13px' }}>{message}</div>}
            <div style={card}>
              <MoneySetting label="月初の手元の金額" description="月の初めに口座にあるお金" value={handAmount} accent={accent} ink={ink} muted={muted} border={border} inputBg={inputBg} surface2={surface2} onSave={value => saveBudget(handKey, value)}>
                {livingAccountBalance > 0 && livingAccountBalance !== handAmount && (
                  <button onClick={() => saveBudget(handKey, livingAccountBalance)}
                    style={{ marginTop: '8px', border: `1px solid ${accent}55`, background: accentLight, color: mixColor(accent, ink, 0.35), borderRadius: '8px', padding: '6px 9px', cursor: 'pointer', fontSize: '13px', fontWeight: '700' }}>
                    今の口座合計 ¥{livingAccountBalance.toLocaleString()} を入れる
                  </button>
                )}
              </MoneySetting>
              <MoneySetting label="今月の収入（予定）" description="予想の給料など。実際の額が分かったら直せます" value={income} accent={accent} ink={ink} muted={muted} border={border} inputBg={inputBg} surface2={surface2} onSave={value => saveBudget(incomeKey, value)} />
              <MoneySetting label="今月のクレカ支払い" description="今月引き落とされる金額" value={cardPaymentDue} accent={accent} ink={ink} muted={muted} border={border} inputBg={inputBg} surface2={surface2} onSave={value => saveBudget(cardPaymentKey, value)} />
              <MoneySetting label="先取り貯金" description="使う前に確保しておく金額" value={savingTarget} accent={accent} ink={ink} muted={muted} border={border} inputBg={inputBg} surface2={surface2} onSave={value => saveBudget(savingKey, value)} />
              <MoneySetting label="今月のクレカ上限" description="今月クレカで使ってよい金額。来月の支払いになります" value={creditLimit} accent={accent} ink={ink} muted={muted} border={border} inputBg={inputBg} surface2={surface2} onSave={value => saveBudget(creditKey, value)} />
              <div style={{ paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '15px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                  <span style={{ color: muted }}>現金で使えるお金</span>
                  <span style={{ fontWeight: '700', color: cashUsable < 0 ? danger : ink }}>{yen(cashUsable)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                  <span style={{ color: muted }}>使えるお金（クレカ上限を含む）</span>
                  <span style={{ fontWeight: '800', color: usableMoney < 0 ? danger : accent, flexShrink: 0 }}>{yen(usableMoney)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', paddingTop: '8px', borderTop: `1px solid ${border}` }}>
                  <span style={{ color: muted }}>カテゴリ予算の合計</span>
                  <span style={{ fontWeight: '700', color: ink }}>{yen(categoryBudgetTotal)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                  <span style={{ color: muted }}>まだ割り振れる</span>
                  <span style={{ fontWeight: '800', color: unallocated < 0 ? danger : accent }}>{yen(unallocated)}</span>
                </div>
              </div>
            </div>

          </div>
        </SubPage>
        <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
      </div>
    )
  }

  if (budgetSub === 'categoryBudget') {
    return (
      <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '92px' }}>
        <SubPage title={`カテゴリ予算（${periodLabel}）`} onBack={closeBudgetSub} colors={pageColors}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {message && <div style={{ background: accentLight, border: `1px solid ${accent}44`, color: accent, borderRadius: '8px', padding: '8px 12px', fontSize: '13px' }}>{message}</div>}
            <div style={card}>
              <div style={{ fontSize: '15px', fontWeight: '800', marginBottom: '4px' }}>カテゴリ支出の集計</div>
              <div style={{ fontSize: '13px', color: muted }}>現金・デビット・クレカ・後払いをすべて含めます。支払い方法が違っても、使ったカテゴリは同じ支出として管理します。</div>
            </div>

            <div style={card}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                <div>
                  <div style={{ fontSize: '15px', fontWeight: '800' }}>カテゴリ予算</div>
                  <div style={{ fontSize: '13px', color: muted, marginTop: '2px' }}>{configuredCount}/{expenseCategories.length}カテゴリ設定済み</div>
                </div>
                <div style={{ display: 'flex', gap: '5px' }}>
                  <button onClick={() => setShowOnlyUnset(value => !value)} style={{ border: `1px solid ${showOnlyUnset ? accent : border}`, background: showOnlyUnset ? accentLight : surface2, color: showOnlyUnset ? accent : muted, borderRadius: '8px', padding: '6px 8px', cursor: 'pointer', fontSize: '13px', fontWeight: '700' }}>
                    {showOnlyUnset ? 'すべて表示' : '未設定だけ'}
                  </button>
                  <button onClick={copyPreviousBudgets} style={{ border: `1px solid ${accent}55`, background: accentLight, color: mixColor(accent, ink, 0.35), borderRadius: '8px', padding: '6px 8px', cursor: 'pointer', fontSize: '13px', fontWeight: '700' }}>
                    前回からコピー
                  </button>
                </div>
              </div>
              {moneyConfigured && unallocated < 0 && (
                <div style={{ background: dm ? '#301818' : '#fff5f5', color: dm ? '#f87171' : '#b42318', borderRadius: '8px', padding: '8px 10px', fontSize: '13px', marginBottom: '8px' }}>
                  カテゴリ予算の合計が、使えるお金を超えています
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
                      <span style={{ flex: 1, fontSize: '15px', fontWeight: '700' }}>{category.name}</span>
                      {editing ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <input type="number" min="0" value={categoryInput} onChange={event => setCategoryInput(event.target.value)} autoFocus
                            style={{ width: '84px', padding: '6px', border: `1px solid ${category.color || accent}`, borderRadius: '8px', background: inputBg, color: ink, textAlign: 'right' }} />
                          <button onClick={async () => { if (await saveBudget(categoryKey(category.name), categoryInput)) setEditingCategory(null) }}
                            style={{ border: 'none', borderRadius: '8px', padding: '6px 8px', background: category.color || accent, color: '#fff', cursor: 'pointer' }}>保存</button>
                          <button onClick={() => setEditingCategory(null)} style={{ border: 'none', background: surface2, color: muted, borderRadius: '8px', padding: '6px 7px', cursor: 'pointer' }}>×</button>
                        </div>
                      ) : (
                        <button onClick={() => { setEditingCategory(category.name); setCategoryInput(value > 0 ? String(value) : '') }}
                          style={{ border: `1px solid ${border}`, background: surface2, color: value > 0 ? ink : accent, borderRadius: '8px', padding: '6px 9px', cursor: 'pointer', fontSize: '13px', fontWeight: '700' }}>
                          {value > 0 ? `¥${value.toLocaleString()}` : '設定'}
                        </button>
                      )}
                    </div>
                  )
                })}
              {showOnlyUnset && configuredCount === expenseCategories.length && (
                <div style={{ textAlign: 'center', color: muted, fontSize: '13px', padding: '18px 0 6px' }}>すべて設定済みです</div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '12px', borderTop: `1px solid ${border}`, fontSize: '15px' }}>
                <span style={{ color: muted }}>カテゴリ予算の合計</span>
                <span style={{ fontWeight: '800' }}>¥{categoryBudgetTotal.toLocaleString()}</span>
              </div>
            </div>
          </div>
        </SubPage>
        <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
      </div>
    )
  }

  return (
    <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '92px' }}>
      <div style={{ background: accentLight, borderBottom: `1px solid ${border}`, padding: '14px 16px 12px' }}>
        <div style={{ fontSize: '18px', fontWeight: '800', marginBottom: '12px' }}>予算</div>
        <div style={{ ...card, padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <button onClick={() => setCurrentDate(date => subMonths(date, 1))} style={{ border: 'none', background: accentLight, color: accent, borderRadius: '50%', width: '44px', height: '44px', cursor: 'pointer', fontSize: '18px' }}>‹</button>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '15px', fontWeight: '800' }}>{periodLabel}</div>
          </div>
          <button onClick={() => setCurrentDate(date => addMonths(date, 1))} style={{ border: 'none', background: accentLight, color: accent, borderRadius: '50%', width: '44px', height: '44px', cursor: 'pointer', fontSize: '18px' }}>›</button>
        </div>
      </div>

      <div style={{ padding: '12px 16px 0' }}>
        <div style={{ display: 'flex', background: surface, border: `1px solid ${border}`, borderRadius: '12px', padding: '3px' }}>
          {[
            { key: 'status', label: '今月の状況' },
            { key: 'settings', label: '予算を決める' },
          ].map(option => (
            <button key={option.key} onClick={() => setTab(option.key)} style={{
              flex: 1, padding: '8px', border: 'none', borderRadius: '8px', cursor: 'pointer',
              background: tab === option.key ? accent : 'transparent',
              color: tab === option.key ? '#fff' : muted,
              fontSize: '15px', fontWeight: tab === option.key ? '700' : '500',
            }}>{option.label}</button>
          ))}
        </div>
      </div>

      <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {message && <div style={{ background: accentLight, border: `1px solid ${accent}44`, color: accent, borderRadius: '8px', padding: '8px 12px', fontSize: '13px' }}>{message}</div>}

        {tab === 'status' && (
          <>
            <div style={{ ...card, background: budgetRemaining < 0 ? (dm ? '#301818' : '#fff5f5') : accentLight, borderColor: budgetRemaining < 0 ? '#fca5a5' : `${accent}44` }}>
              <div style={{ fontSize: '15px', color: muted, marginBottom: '2px' }}>予算の残り</div>
              {categoryBudgetTotal > 0 ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                  <span style={{ fontSize: '18px', fontWeight: '800', color: budgetRemaining < 0 ? danger : accent, lineHeight: 1.3 }}>{yen(budgetRemaining)}</span>
                  <span style={{ fontSize: '13px', color: muted, textAlign: 'right', lineHeight: 1.5, flexShrink: 0 }}>
                    使った {yen(categorySpentTotal)}<br />予算 {yen(categoryBudgetTotal)}
                  </span>
                </div>
              ) : (
                <div style={{ fontSize: '15px', color: muted }}>カテゴリ予算が未設定です（使った {yen(categorySpentTotal)}）</div>
              )}
            </div>

            {warning && <div style={{ background: dm ? '#301818' : '#fff5f5', border: '1px solid #fca5a5', color: danger, borderRadius: '12px', padding: '10px 12px', fontSize: '15px', fontWeight: '700' }}>{warning}</div>}

            <div style={{ ...card, padding: '4px 14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '9px 0', fontSize: '15px' }}>
                <span style={{ color: muted }}>現金・デビット</span>
                <span style={{ color: ink, fontWeight: '700' }}>¥{cashSpent.toLocaleString()}{totalSpent > 0 ? `（${cashRate}%）` : ''}</span>
              </div>
              <div style={{ padding: '9px 0', borderTop: `1px solid ${border}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '15px', marginBottom: creditLimit > 0 ? '6px' : 0 }}>
                  <span style={{ color: muted }}>クレカ・後払い</span>
                  <span style={{ color: creditLimit > 0 && creditSpent > creditLimit ? danger : ink, fontWeight: '700' }}>¥{creditSpent.toLocaleString()}{creditLimit > 0 ? ` / ¥${creditLimit.toLocaleString()}` : ''}</span>
                </div>
                {creditLimit > 0 && <Progress value={creditSpent} max={creditLimit} color={creditSpent > creditLimit ? danger : accent} track={border} />}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '9px 0', fontSize: '15px', borderTop: `1px solid ${border}` }}>
                <span style={{ color: muted }}>先取り貯金</span>
                <span style={{ color: ink, fontWeight: '700' }}>¥{savingTarget.toLocaleString()}</span>
              </div>
            </div>

            <div style={card}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '10px', marginBottom: '12px' }}>
                <span style={{ fontSize: '15px', fontWeight: '800' }}>カテゴリ別</span>
                <span style={{ fontSize: '15px', color: muted }}>
                  ¥{categorySpentTotal.toLocaleString()}{categoryBudgetTotal > 0 ? ` / ¥${categoryBudgetTotal.toLocaleString()}` : ''}
                </span>
              </div>
              {overCategoryCount > 0 && (
                <div style={{ background: dm ? '#301818' : '#fff5f5', color: danger, borderRadius: '8px', padding: '7px 10px', fontSize: '15px', marginBottom: '12px' }}>{overCategoryCount}つのカテゴリが予算を超えています</div>
              )}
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
                    <div key={category.id || category.name} style={{ marginBottom: '14px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                        {category.icon && !category.icon.startsWith('ti-')
                          ? <CatIcon id={category.icon} size={16} color={category.color || accent} />
                          : <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: category.color || accent, flexShrink: 0 }} />}
                        <span style={{ flex: 1, minWidth: 0, fontSize: '15px', fontWeight: '700' }}>{category.name}</span>
                        <span style={{ fontSize: '15px', fontWeight: '700', color: over ? danger : ink, flexShrink: 0 }}>¥{category.spent.toLocaleString()}</span>
                      </div>
                      {category.limit > 0 ? (
                        <>
                          <Progress value={category.spent} max={category.limit} color={over ? danger : (category.color || accent)} track={border} />
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: over ? danger : muted, marginTop: '4px' }}>
                            <span>{over ? `¥${(category.spent - category.limit).toLocaleString()} 超過` : `残り ¥${(category.limit - category.spent).toLocaleString()}`}</span>
                            <span style={{ color: muted }}>予算 ¥{category.limit.toLocaleString()}</span>
                          </div>
                        </>
                      ) : (
                        <div style={{ fontSize: '13px', color: muted }}>予算は未設定</div>
                      )}
                    </div>
                  )
                })}
              <button onClick={() => openBudgetSub('categoryBudget')} style={{ border: 'none', background: 'transparent', color: accent, cursor: 'pointer', fontSize: '15px', fontWeight: '700', padding: 0 }}>カテゴリ予算を変更する →</button>
            </div>
          </>
        )}

        {tab === 'settings' && (
          <div>
            <PickerRow label="使えるお金の設定" value={moneyConfigured ? `使える ${yen(usableMoney)}` : ''} placeholder="未設定" required onClick={() => openBudgetSub('money')} colors={pageColors} />
            <PickerRow label="カテゴリ予算" value={`${configuredCount}/${expenseCategories.length} 設定済み`} onClick={() => openBudgetSub('categoryBudget')} colors={pageColors} />
            <PickerRow label="普段使う口座" value={`${selectedLivingAssetIds.size}口座 · ¥${livingAccountBalance.toLocaleString()}`} onClick={() => openBudgetSub('living')} colors={pageColors} />
            <PickerRow label="予算の期間" value={mode === 'cycle' ? `給料日（毎月${payday}日）` : 'カレンダー月'} onClick={() => openBudgetSub('period')} colors={pageColors} style={{ marginBottom: 0 }} />
          </div>
        )}
      </div>
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
    </div>
  )
}
