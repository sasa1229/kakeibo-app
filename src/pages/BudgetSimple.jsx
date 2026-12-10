import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { spendAmount } from '../lib/advances'
import { addDays, addMonths, endOfMonth, format, startOfMonth, subMonths } from 'date-fns'
import { readCache, supabase } from '../lib/supabaseOffline'
import { byManualOrder } from '../lib/cachedOrder'
import { CatIcon, resolveCategoryIcon } from '../lib/catIcons'
import { getReadableColors, getTheme, mixColor } from '../lib/theme'
import { PickerRow, SubPage } from '../components/FormPicker'
import ConfirmDialog from '../components/ConfirmDialog'
import AmountDialog from '../components/AmountDialog'
import { useCountUp } from '../hooks/useCountUp'
import {
  calculateCashBudgetSpending,
  calculateSimpleBudgetPlan,
  makeBudgetPeriodKey,
  resolveBudgetPeriod,
} from '../lib/budgetPeriods'

const yen = value => `${value < 0 ? '-' : ''}¥${Math.abs(value).toLocaleString()}`

function Progress({ value, max, color, track }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, Math.round(value / max * 100))) : 0
  return (
    <div style={{ height: '7px', borderRadius: '4px', background: track, overflow: 'hidden' }}>
      <div className="bar-grow" style={{ width: `${pct}%`, height: '100%', borderRadius: '4px', background: color, transition: 'width .25s ease' }} />
    </div>
  )
}

export default function BudgetSimple({ session, darkMode, accentColor = 'rose' }) {
  const navigate = useNavigate()
  const location = useLocation()
  const budgetSub = location.state?.budgetSub || null
  const [currentDate, setCurrentDate] = useState(new Date())
  const [mode, setMode] = useState(() => localStorage.getItem('budgetUseCycle') === 'true' ? 'cycle' : 'calendar')
  const [transactions, setTransactions] = useState([])
  const [categories, setCategories] = useState([])
  const [assets, setAssets] = useState([])
  const [allBudgets, setAllBudgets] = useState({})
  const [payday, setPayday] = useState(25)
  const [paydayInput, setPaydayInput] = useState('25')
  const [editingPayday, setEditingPayday] = useState(false)
  // 金額を入れる小窓（カテゴリの予算・使えるお金の各項目）
  const [amountDialog, setAmountDialog] = useState(null)
  const [showUnset, setShowUnset] = useState(false)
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
  const handManualKey = mode === 'cycle' ? '__cyc_hand_manual' : '__hand_manual'
  const incomeKey = mode === 'cycle' ? '__cyc_income' : '__income'
  const cardPaymentKey = mode === 'cycle' ? '__cyc_card_payment_due' : '__card_payment_due'
  const savingKey = mode === 'cycle' ? '__cyc_saving_target' : '__saving_target'
  const creditKey = mode === 'cycle' ? '__cyc_deferredtotal' : '__deferredtotal'
  const handAmount = budgets[handKey] || 0
  const handManual = budgets[handManualKey] === 1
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

  const creditSpent = periodTransactions
    .filter(item => ['credit', 'deferred'].includes(item.type))
    .reduce((sum, item) => sum + spendAmount(item), 0)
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
  const previousPeriodId = mode === 'cycle'
    ? format(subMonths(periodStart, 1), 'yyyy-MM-dd')
    : format(subMonths(currentDate, 1), 'yyyy-MM')
  const previousBudgets = useMemo(() => resolveBudgetPeriod(allBudgets, mode, previousPeriodId), [allBudgets, mode, previousPeriodId])
  const shownRemaining = useCountUp(budgetRemaining)
  const shownUsable = useCountUp(usableMoney)
  const previousStartKey = format(mode === 'cycle' ? subMonths(periodStart, 1) : startOfMonth(subMonths(currentDate, 1)), 'yyyy-MM-dd')
  const lastIncome = transactions
    .filter(item => item.type === 'income' && item.date >= previousStartKey && item.date < startKey)
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  const billingMonthKey = format(mode === 'cycle' ? periodEnd : currentDate, 'yyyy-MM')
  const thisMonthBill = transactions
    .filter(item => (item.is_credit || item.type === 'credit' || item.type === 'deferred') && item.billing_month?.trim() === billingMonthKey)
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  const configuredCount = expenseCategories.filter(category => (budgets[categoryKey(category.name)] || 0) > 0).length

  // 「月初の手元」は、今の口座残高から自動で取ってくる。手で変えたら、その期間はもう自動で上書きしない
  useEffect(() => {
    if (loading || handManual) return
    if (handAmount !== livingAccountBalance) saveBudget(handKey, livingAccountBalance, { silent: true })
  }, [loading, handManual, handKey, handAmount, livingAccountBalance])
  // 「クレカの支払い」は今月の請求額そのものなので、常に自動（手で変える項目ではない）
  useEffect(() => {
    if (loading) return
    if (cardPaymentDue !== thisMonthBill) saveBudget(cardPaymentKey, thisMonthBill, { silent: true })
  }, [loading, cardPaymentKey, cardPaymentDue, thisMonthBill])

  // 「月初の手元」を手で保存した時：以後その期間は自動更新しない。
  // 先に「手動」フラグを立ててから金額を保存する（逆だと、間に自動更新が割り込んで上書きしてしまう）
  async function saveHandAmountManually(value) {
    const flagged = await saveBudget(handManualKey, 1, { silent: true })
    if (!flagged) return false
    return saveBudget(handKey, value)
  }
  // 「自動」ボタン：今の口座残高に戻し、また自動追従に戻す
  async function useAutomaticHandAmount() {
    await saveBudget(handManualKey, 0, { silent: true })
    await saveBudget(handKey, livingAccountBalance, { silent: true })
    setAmountDialog(null)
  }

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

  async function saveBudget(baseKey, rawValue, { silent = false } = {}) {
    const amount = Math.max(0, parseInt(rawValue) || 0)
    const storageKey = makeBudgetPeriodKey(baseKey, mode, periodId)
    const { error } = await supabase.from('budgets').upsert(
      { user_id: session.user.id, category: storageKey, amount },
      { onConflict: 'user_id,category' },
    )
    if (error) {
      if (!silent) setMessage('保存できませんでした。通信状態を確認してください。')
      return false
    }
    setAllBudgets(previous => ({ ...previous, [storageKey]: amount }))
    if (!silent) {
      setMessage('保存しました')
      setTimeout(() => setMessage(''), 1400)
    }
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
  const card = { background: surface, border: `1px solid ${border}`, borderRadius: '16px', padding: '14px 16px' }

  if (loading) {
    return <div style={{ minHeight: '100vh', background: bg, color: muted, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>読み込み中...</div>
  }

  if (budgetSub === 'living') {
    return (
      <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '92px' }}>
        <SubPage title={`普段使う口座（${periodLabel}）`} onBack={closeBudgetSub} colors={pageColors}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {message && <div style={{ background: accentLight, border: `1px solid ${accent}44`, color: accent, borderRadius: '8px', padding: '8px 12px', fontSize: '13px' }}>{message}</div>}
            <div style={card}>
              <div style={{ fontSize: '15px', fontWeight: '800' }}>普段使う口座</div>
              <div style={{ fontSize: '13px', color: muted, marginTop: '3px', marginBottom: '10px' }}>普段使う口座を選ぶ</div>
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

  const dialogColors = { surface, surface2, border, ink, muted, accent, inputBg, danger }
  const openMoney = (key, title, value, chips) => setAmountDialog({ key, title, initial: value, chips, isHand: key === handKey })

  if (budgetSub === 'money') {
    const inflow = handAmount + income
    const outflow = cardPaymentDue + savingTarget
    const scale = Math.max(inflow, outflow, 1)
    const short = outflow - inflow
    const allocationOver = categoryBudgetTotal - usableMoney
    const moneyRow = (key, label, value, sign, chips, { readOnly = false, manual = false } = {}) => readOnly ? (
      <div key={key} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 0', borderTop: `1px solid ${border}`, color: ink, fontSize: '15px' }}>
        <span style={{ flex: 1 }}>{label}</span>
        <b style={{ color: value > 0 ? ink : muted }}>{value > 0 ? `${sign}¥${value.toLocaleString()}` : '未設定'}</b>
        <span style={{ fontSize: '13px', color: muted }}>自動</span>
      </div>
    ) : (
      <button key={key} type="button" onClick={() => openMoney(key, label, value, chips)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 0', border: 'none', borderTop: `1px solid ${border}`, background: 'transparent', color: ink, cursor: 'pointer', textAlign: 'left', fontSize: '15px' }}>
        <span style={{ flex: 1 }}>{label}{manual && <span style={{ marginLeft: '6px', fontSize: '12px', color: muted }}>（手動）</span>}</span>
        <b style={{ color: value > 0 ? ink : muted }}>{value > 0 ? `${sign}¥${value.toLocaleString()}` : '未設定'}</b>
        <span aria-hidden="true" style={{ color: muted, fontSize: '18px' }}>›</span>
      </button>
    )
    const group = (title, color, rows) => (
      <div style={{ ...card, padding: '12px 16px 2px' }}>
        <div style={{ fontSize: '13px', fontWeight: '800', color, marginBottom: '2px' }}>{title}</div>
        {rows}
      </div>
    )
    const legend = (color, label) => (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}><span style={{ width: '10px', height: '10px', borderRadius: '3px', background: color }} />{label}</span>
    )
    const greenText = dm ? '#4ade80' : '#15803d'
    return (
      <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '92px' }}>
        <SubPage title="使えるお金" onBack={closeBudgetSub} colors={pageColors}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {/* 答え：いくら使えるか */}
            <div style={{ ...card, textAlign: 'center' }}>
              <div style={{ fontSize: '13px', color: muted }}>{periodLabel} 使えるお金</div>
              <div style={{ fontSize: '32px', fontWeight: '800', color: usableMoney < 0 ? danger : accent, lineHeight: 1.3 }}>{shownUsable < 0 ? '-' : ''}¥{Math.abs(shownUsable).toLocaleString()}</div>
              {inflow > 0 && (
                <>
                  <div style={{ display: 'flex', height: '22px', borderRadius: '6px', overflow: 'hidden', background: border, margin: '10px 0 6px' }}>
                    {[[cardPaymentDue, '#ea580c'], [savingTarget, '#3b82f6'], [Math.max(0, cashUsable), '#16a34a']].map(([value, color]) => value > 0 && (
                      <div key={color} className="bar-grow" style={{ width: `${value / scale * 100}%`, background: color }} />
                    ))}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: '12px', fontSize: '13px', color: muted }}>
                    {legend('#ea580c', 'クレカ支払い')}{legend('#3b82f6', '貯金')}{legend('#16a34a', '使える')}
                  </div>
                  {short > 0 && <div style={{ fontSize: '13px', color: danger, fontWeight: '700', marginTop: '8px' }}>引くお金が ¥{short.toLocaleString()} 多いです</div>}
                </>
              )}
              {creditLimit > 0 && <div style={{ fontSize: '13px', color: muted, marginTop: '8px' }}>現金 ¥{cashUsable.toLocaleString()} ＋ クレカ ¥{creditLimit.toLocaleString()}</div>}
            </div>

            {group('入るお金', greenText, [
              moneyRow(handKey, '月初の手元', handAmount, '', livingAccountBalance > 0 ? [{ label: `今の口座の合計 ¥${livingAccountBalance.toLocaleString()}`, value: livingAccountBalance }] : [], { manual: handManual }),
              moneyRow(incomeKey, '収入（予定）', income, '', [
                ...(lastIncome > 0 ? [{ label: `先月の収入 ¥${lastIncome.toLocaleString()}`, value: lastIncome }] : []),
                ...((previousBudgets[incomeKey] || 0) > 0 ? [{ label: `前回と同じ ¥${previousBudgets[incomeKey].toLocaleString()}`, value: previousBudgets[incomeKey] }] : []),
              ]),
            ])}
            {group('先に引くお金', '#ea580c', [
              moneyRow(cardPaymentKey, 'クレカの支払い', cardPaymentDue, '−', [], { readOnly: true }),
              moneyRow(savingKey, '先取り貯金', savingTarget, '−', (previousBudgets[savingKey] || 0) > 0 ? [{ label: `前回と同じ ¥${previousBudgets[savingKey].toLocaleString()}`, value: previousBudgets[savingKey] }] : []),
            ])}
            {group('クレカで使っていい額', accent, [
              moneyRow(creditKey, '今月の上限', creditLimit, '+', (previousBudgets[creditKey] || 0) > 0 ? [{ label: `前回と同じ ¥${previousBudgets[creditKey].toLocaleString()}`, value: previousBudgets[creditKey] }] : []),
            ])}

            {/* カテゴリ予算との比べ方 */}
            <div style={card}>
              <div style={{ fontSize: '13px', fontWeight: '800', marginBottom: '8px' }}>カテゴリ予算への割り振り</div>
              <div style={{ height: '14px', borderRadius: '7px', overflow: 'hidden', background: border }}>
                <div className="bar-grow" style={{ height: '100%', width: `${usableMoney > 0 ? Math.min(100, categoryBudgetTotal / usableMoney * 100) : (categoryBudgetTotal > 0 ? 100 : 0)}%`, background: allocationOver > 0 ? danger : '#16a34a', borderRadius: '7px' }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: '8px', fontSize: '13px' }}>
                <span style={{ color: muted }}>割り振り ¥{categoryBudgetTotal.toLocaleString()}</span>
                {allocationOver > 0
                  ? <b style={{ fontSize: '15px', color: danger }}>¥{allocationOver.toLocaleString()} 多い</b>
                  : <b style={{ fontSize: '15px', color: greenText }}>あと ¥{Math.abs(allocationOver).toLocaleString()} 割り振れる</b>}
              </div>
            </div>
          </div>
        </SubPage>
        {amountDialog && (
          <AmountDialog title={amountDialog.title} initial={amountDialog.initial} chips={amountDialog.chips} allowClear={amountDialog.initial > 0}
            colors={dialogColors} onClose={() => setAmountDialog(null)}
            onSave={value => amountDialog.isHand ? saveHandAmountManually(value) : saveBudget(amountDialog.key, value)}
            onAuto={amountDialog.isHand ? useAutomaticHandAmount : undefined} />
        )}
        <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
      </div>
    )
  }

  const RING = 2 * Math.PI * 42
  const usedRatio = categoryBudgetTotal > 0 ? Math.min(1, categorySpentTotal / categoryBudgetTotal) : 0
  const ringColor = budgetRemaining < 0 ? danger : accent
  const categoryRows = expenseCategories.map(category => ({
    ...category,
    spent: categorySpending[category.name] || 0,
    limit: budgets[categoryKey(category.name)] || 0,
  }))
  // 残りが少ない（超えた）カテゴリを上に
  const budgetedRows = categoryRows.filter(row => row.limit > 0).sort((a, b) => (a.limit - a.spent) / a.limit - (b.limit - b.spent) / b.limit)
  const unsetRows = categoryRows.filter(row => row.limit <= 0).sort((a, b) => b.spent - a.spent)
  const monthButton = { width: '36px', height: '36px', borderRadius: '50%', background: surface, border: `1px solid ${border}`, color: accent, fontSize: '18px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, padding: 0 }

  function openSheet(row) {
    const previous = previousBudgets[categoryKey(row.name)] || 0
    setAmountDialog({
      key: categoryKey(row.name), title: row.name, dotColor: row.color || accent, note: `使った ¥${row.spent.toLocaleString()}`, initial: row.limit,
      chips: [
        ...(previous > 0 ? [{ label: `前回と同じ ¥${previous.toLocaleString()}`, value: previous }] : []),
        { label: '+1,000', add: 1000 }, { label: '+5,000', add: 5000 }, { label: '+10,000', add: 10000 },
      ],
    })
  }

  const categoryLine = row => {
    const over = row.limit > 0 && row.spent > row.limit
    // 残りわずか（予算の1割未満）はオレンジ。ホームと同じ決まり
    const low = !over && row.limit > 0 && row.limit - row.spent < row.limit * 0.1
    const warn = dm ? '#fb923c' : '#c2410c'
    const color = row.color || accent
    const iconId = resolveCategoryIcon(row.name, row.icon)
    return (
      <button key={row.id || row.name} type="button" onClick={() => openSheet(row)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '10px', padding: '11px 0', border: 'none', borderTop: `1px solid ${border}`, background: 'transparent', color: ink, cursor: 'pointer', textAlign: 'left' }}>
        <span style={{ width: '28px', height: '28px', borderRadius: '50%', background: `${color}1c`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          {iconId
            ? <CatIcon id={iconId} size={15} color={color} />
            : <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: color }} />}
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', fontSize: '15px' }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.name}</span>
            {row.limit > 0
              ? <span style={{ flexShrink: 0, fontWeight: '700', color: over ? danger : low ? warn : ink }}>{over ? `¥${(row.spent - row.limit).toLocaleString()} 超過` : `あと ¥${(row.limit - row.spent).toLocaleString()}`}</span>
              : <span style={{ flexShrink: 0, color: muted }}>¥{row.spent.toLocaleString()}</span>}
          </span>
          {row.limit > 0 && (
            <>
              <span style={{ display: 'block', marginTop: '6px' }}><Progress value={row.spent} max={row.limit} color={over ? danger : low ? warn : color} track={border} /></span>
              <span style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: muted, marginTop: '4px' }}>
                <span>使った ¥{row.spent.toLocaleString()}</span>
                <span>予算 ¥{row.limit.toLocaleString()}</span>
              </span>
            </>
          )}
        </span>
      </button>
    )
  }

  return (
    <div style={{ minHeight: '100vh', background: bg, color: ink, paddingBottom: '92px', maxWidth: '860px', margin: '0 auto' }}>
      {/* 月の切り替えを1行に */}
      <div className="page-header" style={{ background: accentLight, borderBottom: `1px solid ${border}`, '--header-border': border, padding: '10px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button className="compact" aria-label="前の期間" onClick={() => setCurrentDate(date => subMonths(date, 1))} style={monthButton}>‹</button>
          <div style={{ fontSize: '18px', fontWeight: '700', minWidth: '3.2em', textAlign: 'center' }}>{format(currentDate, currentDate.getFullYear() === new Date().getFullYear() ? 'M月' : 'yyyy年M月')}</div>
          <button className="compact" aria-label="次の期間" onClick={() => setCurrentDate(date => addMonths(date, 1))} style={monthButton}>›</button>
          {format(currentDate, 'yyyy-MM') !== format(new Date(), 'yyyy-MM') && (
            <button className="compact" onClick={() => setCurrentDate(new Date())} style={{ height: '30px', padding: '0 10px', borderRadius: '999px', border: `1px solid ${accent}55`, background: surface, color: accent, fontSize: '12px', fontWeight: '700', cursor: 'pointer', flexShrink: 0 }}>
              今月
            </button>
          )}
          <div style={{ flex: 1 }} />
          <span style={{ fontSize: '13px', color: muted, whiteSpace: 'nowrap' }}>{format(periodStart, 'M月d日')}〜{format(periodEnd, 'M月d日')}</span>
        </div>
      </div>

      <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {message && <div className="toast-in" style={{ position: 'fixed', left: '50%', bottom: 'calc(84px + env(safe-area-inset-bottom, 0px))', transform: 'translateX(-50%)', zIndex: 1100, background: ink, color: bg, borderRadius: '999px', padding: '8px 16px', fontSize: '13px', fontWeight: '700', whiteSpace: 'nowrap' }}>{message}</div>}

        {/* あといくら使えるか：リング */}
        <div className="card-elevated" style={{ ...card, display: 'flex', alignItems: 'center', gap: '16px' }}>
          <svg width="112" height="112" viewBox="0 0 100 100" role="img" aria-label={`予算のあと ${yen(budgetRemaining)}`} style={{ flexShrink: 0 }}>
            <circle cx="50" cy="50" r="42" fill="none" stroke={border} strokeWidth="10" />
            {categoryBudgetTotal > 0 && (
              <circle className="ring-grow" cx="50" cy="50" r="42" fill="none" stroke={ringColor} strokeWidth="10" strokeLinecap="round"
                strokeDasharray={RING} transform="rotate(-90 50 50)"
                style={{ '--ring': RING, strokeDashoffset: RING * (1 - usedRatio), transition: 'stroke-dashoffset 0.6s ease, stroke 0.3s' }} />
            )}
            <text x="50" y="44" textAnchor="middle" fontSize="10" fill={muted}>{budgetRemaining < 0 ? '超過' : 'あと'}</text>
            <text x="50" y="61" textAnchor="middle" fontSize={Math.abs(shownRemaining) >= 100000 ? 12 : 14} fontWeight="800" fill={categoryBudgetTotal > 0 ? ringColor : muted}>¥{Math.abs(shownRemaining).toLocaleString()}</text>
          </svg>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '13px', color: muted }}>使った</div>
            <div style={{ fontSize: '18px', fontWeight: '800' }}>¥{categorySpentTotal.toLocaleString()}</div>
            <div style={{ fontSize: '13px', color: muted, marginTop: '6px' }}>予算</div>
            {categoryBudgetTotal > 0
              ? <div style={{ fontSize: '18px', fontWeight: '800' }}>¥{categoryBudgetTotal.toLocaleString()}</div>
              : <div style={{ fontSize: '15px', color: accent, fontWeight: '700' }}>下のカテゴリをタップして決める</div>}
          </div>
        </div>

        {/* クレカ：上限を決めているときだけ */}
        {creditLimit > 0 && (
          <div style={{ ...card, padding: '12px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '15px', marginBottom: '6px' }}>
              <span style={{ color: muted }}>クレカ</span>
              <span style={{ fontWeight: '700', color: creditSpent > creditLimit ? danger : ink }}>¥{creditSpent.toLocaleString()} <span style={{ color: muted, fontWeight: '400' }}>/ ¥{creditLimit.toLocaleString()}</span></span>
            </div>
            <Progress value={creditSpent} max={creditLimit} color={creditSpent > creditLimit ? danger : accent} track={border} />
          </div>
        )}

        {/* カテゴリ：タップでその場で予算を入れる */}
        <div style={{ ...card, padding: '12px 16px 4px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
            <span style={{ fontSize: '15px', fontWeight: '800' }}>カテゴリ</span>
            <button className="compact" onClick={copyPreviousBudgets} style={{ border: 'none', background: 'none', color: accent, fontSize: '13px', fontWeight: '700', cursor: 'pointer', padding: '4px 0' }}>前回からコピー</button>
          </div>
          {budgetedRows.map(categoryLine)}
          {unsetRows.length > 0 && (
            <>
              <button type="button" onClick={() => setShowUnset(value => !value)} style={{ width: '100%', padding: '11px 0', border: 'none', borderTop: `1px solid ${border}`, background: 'transparent', color: muted, fontSize: '13px', cursor: 'pointer' }}>
                予算なし {unsetRows.length}件 {showUnset ? '▴' : '▾'}
              </button>
              {showUnset && unsetRows.map(categoryLine)}
            </>
          )}
        </div>

        {/* 設定 */}
        <div style={{ marginTop: '4px' }}>
          <PickerRow label="使えるお金" value={moneyConfigured ? yen(usableMoney) : ''} placeholder="未設定" onClick={() => openBudgetSub('money')} colors={pageColors} />
          <PickerRow label="普段使う口座" value={`${selectedLivingAssetIds.size}口座`} onClick={() => openBudgetSub('living')} colors={pageColors} />
          <div style={{ ...card, padding: '12px 14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '15px', color: muted, flexShrink: 0 }}>期間</span>
              <div style={{ flex: 1, display: 'flex', background: bg, borderRadius: '999px', padding: '3px' }}>
                {[{ key: 'calendar', label: '月ごと' }, { key: 'cycle', label: '給料日ごと' }].map(option => (
                  <button key={option.key} type="button" className="compact" onClick={() => mode !== option.key && changeMode(option.key)} style={{
                    flex: 1, padding: '7px 6px', border: 'none', borderRadius: '999px', cursor: 'pointer', fontSize: '13px',
                    background: mode === option.key ? accent : 'transparent', color: mode === option.key ? '#fff' : muted, fontWeight: mode === option.key ? '700' : '400',
                  }}>{option.label}</button>
                ))}
              </div>
            </div>
            {mode === 'cycle' && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px', marginTop: '10px', fontSize: '13px', color: muted }}>
                <span>給料日 毎月</span>
                {editingPayday ? (
                  <>
                    <input type="number" inputMode="numeric" min="1" max="28" aria-label="給料日" value={paydayInput} onChange={event => setPaydayInput(event.target.value)}
                      style={{ width: '56px', padding: '5px', border: `1px solid ${accent}`, borderRadius: '8px', background: inputBg, color: ink, textAlign: 'center' }} />
                    <span>日</span>
                    <button className="compact" onClick={savePayday} style={{ border: 'none', borderRadius: '8px', background: accent, color: '#fff', padding: '5px 10px', cursor: 'pointer', fontWeight: '700' }}>保存</button>
                  </>
                ) : (
                  <button className="compact" onClick={() => setEditingPayday(true)} style={{ border: 'none', background: 'none', color: accent, fontWeight: '700', cursor: 'pointer', padding: '2px 0' }}>{payday}日 ›</button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* カテゴリの予算を入れる小窓（画面の真ん中） */}
      {amountDialog && (
        <AmountDialog title={amountDialog.title} dotColor={amountDialog.dotColor} note={amountDialog.note} initial={amountDialog.initial} chips={amountDialog.chips} allowClear={amountDialog.initial > 0}
          colors={dialogColors} onClose={() => setAmountDialog(null)} onSave={value => saveBudget(amountDialog.key, value)} />
      )}
      <ConfirmDialog dialog={dialog} darkMode={dm} accent={accent} onClose={() => setDialog(null)} />
    </div>
  )
}
